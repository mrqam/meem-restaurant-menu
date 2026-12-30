import fs from 'node:fs/promises';
import path from 'node:path';

const MAX_ORDER_LOG = 100;
const MAX_ABANDONED_LOG = 100;
const MAX_ABANDONED_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_DAILY_DAYS = 730; // Keep 2 years of daily buckets for full monthly comparisons
const MAX_SEEN_IDS = 60000;

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
  return digits.length >= 10 ? digits.slice(-12) : '';
}

function emptyDayBucket() {
  return {
    visits: 0,
    menuOpens: 0,
    addToCart: 0,
    ordersCount: 0,
    revenue: 0,
    delivery: 0,
    pickup: 0,
    card: 0,
    cash: 0,
    split: 0,
    abandonedCount: 0,
    abandonedValue: 0,
  };
}

function emptyState() {
  return {
    version: 2,
    resetAfterMs: 0,
    lastSyncMs: 0,
    totalEventsProcessed: 0,
    seenIds: [],
    counters: {
      totalVisits: 0,
      dailyVisits: {},
      dailyBuckets: {},
      menuOpens: 0,
      cartOpens: 0,
      totalAddToCart: 0,
      ordersCount: 0,
      totalRevenue: 0,
      orderModes: { delivery: 0, pickup: 0 },
      paymentMethods: { card: 0, cash: 0, split: 0 },
      productStats: {},
      locationStats: {},
    },
    visitSessions: [],
    menuSessions: [],
    cartSessions: [],
    orderedSessions: [],
    lastOrderBySession: {}, // sid -> { ts, total }
    lastOrderByPhone: {}, // phone -> { ts, total }
    orderHistoryByPhone: {}, // phone -> [{ ts, total }] (for recovery attribution)
    abandonedMap: {}, // sid -> cart object
    completedOrders: [],
    geocodeCache: {},
  };
}

function parseCoords(d) {
  const lat = Number(d?.location_lat);
  const lng = Number(d?.location_lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    return { lat, lng };
  }
  const url = String(d?.location_maps_url || '');
  const m = url.match(/[?&]q=([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)/);
  if (m) return { lat: Number(m[1]), lng: Number(m[2]) };
  return null;
}

export function createAnalyticsStore({ dataDir, siteUrl }) {
  const statePath = path.join(dataDir, 'analytics_state.json');
  const siteBase = `${String(siteUrl || '').replace(/\/+$/, '')}/.herenow/data`;

  let loaded = false;
  let syncing = false;
  let saveTimer = null;

  // Live in-memory Sets/Maps for O(1) incremental updates
  let state = emptyState();
  let seenSet = new Set();
  let visitSet = new Set();
  let menuSet = new Set();
  let cartSet = new Set();
  let orderedSet = new Set();

  function hydrateSets() {
    seenSet = new Set(state.seenIds || []);
    visitSet = new Set(state.visitSessions || []);
    menuSet = new Set(state.menuSessions || []);
    cartSet = new Set(state.cartSessions || []);
    orderedSet = new Set(state.orderedSessions || []);
  }

  function pruneOldData() {
    const now = Date.now();
    // Prune abandoned carts older than 14 days
    for (const [sid, cart] of Object.entries(state.abandonedMap)) {
      if (now - (Number(cart?.timestamp) || 0) > MAX_ABANDONED_AGE_MS) {
        delete state.abandonedMap[sid];
      }
    }
    // Keep last 90 days of daily visits
    const keys = Object.keys(state.counters.dailyVisits || {}).sort();
    if (keys.length > MAX_DAILY_DAYS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_DAILY_DAYS)) {
        delete state.counters.dailyVisits[oldKey];
      }
    }
    // Cap seenIds to protect RAM/disk (keep newest)
    if (state.seenIds.length > MAX_SEEN_IDS) {
      state.seenIds = state.seenIds.slice(-MAX_SEEN_IDS);
      seenSet = new Set(state.seenIds);
    }
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    pruneOldData();
    state.visitSessions = [...visitSet];
    state.menuSessions = [...menuSet];
    state.cartSessions = [...cartSet];
    state.orderedSessions = [...orderedSet];
    await fs.mkdir(dataDir, { recursive: true }).catch(() => {});
    const tmp = `${statePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state), 'utf8');
    await fs.rename(tmp, statePath);
  }

  function scheduleSave() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveNow().catch((err) => console.error('[analytics] save error:', err?.message || err));
    }, 2000);
  }

  async function ensureLoaded() {
    if (loaded) return;
    loaded = true;
    try {
      const raw = await fs.readFile(statePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.counters) {
        state = { ...emptyState(), ...parsed };
      }
    } catch {
      state = emptyState();
    }
    hydrateSets();
  }

  function ensureProduct(id, nameAr) {
    const key = String(id).slice(0, 80);
    if (!state.counters.productStats[key]) {
      state.counters.productStats[key] = {
        id: key,
        nameAr: nameAr || key,
        views: 0,
        added: 0,
        ordered: 0,
      };
    } else if (nameAr) {
      state.counters.productStats[key].nameAr = String(nameAr).slice(0, 160);
    }
    return state.counters.productStats[key];
  }

  async function reverseGeocode(lat, lng) {
    const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (state.geocodeCache[key]) return state.geocodeCache[key];
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=ar&zoom=16`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'MEEM-Restaurant-Analytics/1.0',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return '';
      const json = await res.json();
      const addr = json?.address || {};
      let area =
        addr.neighbourhood ||
        addr.quarter ||
        addr.suburb ||
        addr.residential ||
        addr.city_district ||
        addr.hamlet ||
        addr.village ||
        addr.town ||
        addr.city ||
        addr.county ||
        '';
      if (!area && typeof json?.display_name === 'string') {
        const parts = json.display_name.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
        area = parts.find((p) => p.length > 2 && !/^\d+$/.test(p)) || parts[0] || '';
      }
      area = String(area || '').trim().slice(0, 80);
      if (area) {
        state.geocodeCache[key] = area;
        scheduleSave();
      }
      return area;
    } catch {
      return '';
    }
  }

  function applyEvent(recId, d, createdAtFallback) {
    if (recId && seenSet.has(recId)) return false;
    if (recId) {
      seenSet.add(recId);
      state.seenIds.push(recId);
    }

    const type = d?.event_type;
    const ts = Number(d?.ts) || (createdAtFallback ? new Date(createdAtFallback).getTime() : Date.now());
    if (state.resetAfterMs > 0 && ts < state.resetAfterMs) return false;
    const dayKey = d?.day_key || new Date(ts).toISOString().slice(0, 10);
    const sid = d?.session_id ? String(d.session_id) : '';
    const c = state.counters;
    if (!c.dailyBuckets) c.dailyBuckets = {};
    const ensureBucket = (k) => {
      if (!c.dailyBuckets[k]) c.dailyBuckets[k] = emptyDayBucket();
      return c.dailyBuckets[k];
    };
    const bucket = ensureBucket(dayKey);

    state.totalEventsProcessed += 1;

    if (type === 'visit') {
      c.totalVisits += 1;
      bucket.visits += 1;
      if (sid) visitSet.add(sid);
      c.dailyVisits[dayKey] = (c.dailyVisits[dayKey] || 0) + 1;
    } else if (type === 'menu_open') {
      c.menuOpens += 1;
      bucket.menuOpens += 1;
      if (sid) menuSet.add(sid);
    } else if (type === 'cart_open') {
      c.cartOpens += 1;
    } else if (type === 'product_view' && d.item_id) {
      ensureProduct(d.item_id, d.item_name).views += 1;
    } else if (type === 'add_to_cart') {
      const qty = Math.max(1, Number(d.qty) || 1);
      c.totalAddToCart += qty;
      bucket.addToCart += qty;
      if (sid) cartSet.add(sid);
      if (d.item_id) {
        ensureProduct(d.item_id, d.item_name).added += qty;
      }
    } else if (type === 'cart_abandoned') {
      const cartSid = sid || recId || `cart-${ts}`;
      if (!orderedSet.has(cartSid) && (Number(d.items_count) || 0) > 0) {
        const isNewCart = !state.abandonedMap[cartSid];
        state.abandonedMap[cartSid] = {
          id: cartSid,
          timestamp: ts,
          itemsCount: Number(d.items_count) || 0,
          total: Number(d.total) || 0,
          itemsSummary: d.items_summary || '',
          customerName: d.customer_name || '',
          customerPhone: d.customer_phone || '',
        };
        if (isNewCart) {
          bucket.abandonedCount += 1;
          bucket.abandonedValue = Math.round((bucket.abandonedValue + (Number(d.total) || 0)) * 100) / 100;
        }
      }
    } else if (type === 'order_completed') {
      const orderTotal = Number(d.total) || 0;
      const phone = normalizePhone(d.customer_phone);

      if (sid) {
        const last = state.lastOrderBySession[sid];
        if (last && ts - last.ts <= 30 * 60 * 1000) return true;
        state.lastOrderBySession[sid] = { ts, total: orderTotal };
        orderedSet.add(sid);
        delete state.abandonedMap[sid];
      }
      if (phone) {
        const lastPhone = state.lastOrderByPhone[phone];
        if (lastPhone && lastPhone.total === orderTotal && Math.abs(ts - lastPhone.ts) <= 5 * 60 * 1000) {
          return true;
        }
        state.lastOrderByPhone[phone] = { ts, total: orderTotal };
        if (!state.orderHistoryByPhone) state.orderHistoryByPhone = {};
        if (!Array.isArray(state.orderHistoryByPhone[phone])) state.orderHistoryByPhone[phone] = [];
        state.orderHistoryByPhone[phone].push({ ts, total: orderTotal });
        if (state.orderHistoryByPhone[phone].length > 50) {
          state.orderHistoryByPhone[phone] = state.orderHistoryByPhone[phone].slice(-50);
        }
        for (const [cartSid, cart] of Object.entries(state.abandonedMap)) {
          if (normalizePhone(cart.customerPhone) === phone && (Number(cart.timestamp) || 0) <= ts) {
            delete state.abandonedMap[cartSid];
          }
        }
      }

      if (d.order_mode === 'pickup') {
        c.orderModes.pickup += 1;
        bucket.pickup += 1;
      } else {
        c.orderModes.delivery += 1;
        bucket.delivery += 1;
      }

      if (d.payment_method === 'cash') {
        c.paymentMethods.cash += 1;
        bucket.cash += 1;
      } else if (d.payment_method === 'split') {
        c.paymentMethods.split += 1;
        bucket.split += 1;
      } else {
        c.paymentMethods.card += 1;
        bucket.card += 1;
      }

      const orderItems = Array.isArray(d.order_items?.items)
        ? d.order_items.items
        : Array.isArray(d.order_items)
        ? d.order_items
        : [];
      for (const item of orderItems) {
        if (!item?.id) continue;
        ensureProduct(item.id, item.nameAr).ordered += Math.max(1, Number(item.qty) || 1);
      }

      c.ordersCount += 1;
      c.totalRevenue = Math.round((c.totalRevenue + orderTotal) * 100) / 100;
      bucket.ordersCount += 1;
      bucket.revenue = Math.round((bucket.revenue + orderTotal) * 100) / 100;

      if (d.order_mode !== 'pickup') {
        let area = String(d.location_area || '').trim();
        const coords = parseCoords(d);
        if ((!area || area.startsWith('منطقة (')) && coords) {
          const cached = state.geocodeCache[`${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`];
          if (cached) area = cached;
        }
        if (area) {
          const prev = c.locationStats[area] || {
            area,
            count: 0,
            totalSales: 0,
            mapsUrl: '',
            lastTimestamp: 0,
          };
          c.locationStats[area] = {
            area,
            count: prev.count + 1,
            totalSales: Math.round((prev.totalSales + orderTotal) * 100) / 100,
            mapsUrl: d.location_maps_url || prev.mapsUrl,
            lastTimestamp: Math.max(prev.lastTimestamp, ts),
          };
        }
      }

      const orderRec = {
        id: recId || `ord-${ts}`,
        timestamp: ts,
        total: orderTotal,
        itemsCount: Number(d.items_count) || 0,
        orderMode: d.order_mode || 'delivery',
        paymentMethod: d.payment_method || 'card',
        itemsSummary: d.items_summary || '',
        locationArea: d.location_area || '',
        locationAddress: d.location_address || '',
        locationMapsUrl: d.location_maps_url || '',
      };
      state.completedOrders = [orderRec, ...state.completedOrders].slice(0, MAX_ORDER_LOG);
    }

    return true;
  }

  async function resolveMissingLocationLabels(maxLookups = 3) {
    const entries = Object.values(state.counters.locationStats || {});
    let resolved = 0;
    for (const loc of entries) {
      if (resolved >= maxLookups) break;
      if (!loc?.area?.startsWith('منطقة (')) continue;
      const m = loc.area.match(/\(([-+]?\d+(?:\.\d+)?),\s*([-+]?\d+(?:\.\d+)?)\)/);
      if (!m) continue;
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      const areaName = await reverseGeocode(lat, lng);
      if (areaName && areaName !== loc.area) {
        resolved += 1;
        const prev = state.counters.locationStats[areaName] || {
          area: areaName,
          count: 0,
          totalSales: 0,
          mapsUrl: '',
          lastTimestamp: 0,
        };
        state.counters.locationStats[areaName] = {
          area: areaName,
          count: prev.count + loc.count,
          totalSales: Math.round((prev.totalSales + loc.totalSales) * 100) / 100,
          mapsUrl: loc.mapsUrl || prev.mapsUrl,
          lastTimestamp: Math.max(prev.lastTimestamp, loc.lastTimestamp),
        };
        delete state.counters.locationStats[loc.area];
      }
    }
    if (resolved > 0) scheduleSave();
  }

  // Incremental sync from here.now: stops immediately on the first page with an already-seen ID!
  async function syncFromHereNow({ maxPages = 200, fullBackfill = false } = {}) {
    await ensureLoaded();
    if (syncing) return { skipped: true, added: 0 };
    syncing = true;
    const isInitial = state.seenIds.length === 0 || fullBackfill;
    const newRecords = [];

    try {
      let cursor = '';
      for (let page = 0; page < maxPages; page += 1) {
        const qs = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : '?limit=100';
        const res = await fetch(`${siteBase}/analytics_events${qs}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) {
          throw new Error(`here.now HTTP ${res.status}`);
        }
        const json = await res.json();
        const batch = Array.isArray(json.records) ? json.records : [];
        if (batch.length === 0) break;

        let sawExisting = false;
        for (const rec of batch) {
          if (rec?.id && seenSet.has(rec.id)) {
            sawExisting = true;
          } else {
            newRecords.push(rec);
          }
        }

        // Fast incremental stop! Since here.now returns newest-first, once we hit
        // any already-processed record we don't need to fetch older pages.
        if (!isInitial && sawExisting) break;
        if (!json.nextCursor) break;
        cursor = json.nextCursor;
      }

      // Process oldest -> newest so order/abandon deduplication is exact
      newRecords.reverse();
      let applied = 0;
      for (const rec of newRecords) {
        if (applyEvent(rec?.id, rec?.data || {}, rec?.createdAt)) {
          applied += 1;
        }
      }

      state.lastSyncMs = Date.now();
      if (applied > 0 || isInitial) {
        await saveNow();
      }
      // Resolve at most 2 missing coordinate names asynchronously
      resolveMissingLocationLabels(2).catch(() => {});
      return { ok: true, added: applied, initial: isInitial };
    } catch (err) {
      return { ok: false, error: String(err?.message || err), added: 0 };
    } finally {
      syncing = false;
    }
  }

  async function ingestEvent(eventData) {
    await ensureLoaded();
    const id = String(eventData?.id || `live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    const applied = applyEvent(id, eventData, new Date().toISOString());
    if (applied) scheduleSave();
    return { ok: true, applied };
  }

  async function getSnapshot() {
    await ensureLoaded();
    const c = state.counters;
    const abandonedList = Object.values(state.abandonedMap).sort(
      (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
    );
    const abandonedCount = abandonedList.length;
    const abandonedValue =
      Math.round(abandonedList.reduce((s, x) => s + (Number(x.total) || 0), 0) * 100) / 100;
    // Always include EVERY abandoned cart with a valid phone number so reachable
    // WhatsApp customers are never hidden behind older anonymous carts.
    const withPhone = abandonedList.filter((c) => normalizePhone(c.customerPhone));
    const withoutPhone = abandonedList.filter((c) => !normalizePhone(c.customerPhone));
    const displayedAbandoned = [...withPhone, ...withoutPhone.slice(0, MAX_ABANDONED_LOG)].sort(
      (a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)
    );

    const uniqueVisits = visitSet.size > 0 ? Math.max(visitSet.size, c.totalVisits) : c.totalVisits;
    const funnel = {
      visits: uniqueVisits,
      menuOpens: menuSet.size > 0 ? Math.min(menuSet.size, uniqueVisits) : Math.min(c.menuOpens, uniqueVisits),
      addedToCart: cartSet.size > 0 ? Math.min(cartSet.size, uniqueVisits) : Math.min(c.totalAddToCart, uniqueVisits),
      completedOrders: Math.min(c.ordersCount, uniqueVisits),
    };

    // Compute recovered abandoned cart stats from sent-log.json (48h attribution window)
    let recoveryStats = {
      remindersSent: 0,
      recoveredCount: 0,
      recoveryRate: 0,
      recoveredRevenue: 0,
    };
    try {
      const logRaw = await fs.readFile(path.join(dataDir, 'sent-log.json'), 'utf8');
      const sentEntries = JSON.parse(logRaw);
      if (Array.isArray(sentEntries)) {
        const reminders = sentEntries.filter(
          (e) =>
            e &&
            e.kind === 'recovery' &&
            e.status === 'sent' &&
            normalizePhone(e.phone) &&
            (state.resetAfterMs <= 0 || (Number(e.ts) || 0) >= state.resetAfterMs)
        );
        const orderHistory = state.orderHistoryByPhone || {};
        const usedOrders = new Set();
        let recoveredCount = 0;
        let recoveredRevenue = 0;
        const WINDOW_MS = 48 * 3600 * 1000;
        for (const rem of reminders) {
          const phone = normalizePhone(rem.phone);
          const remTs = Number(rem.ts) || 0;
          const orders = orderHistory[phone] || [];
          const match = orders.find((o) => {
            const key = `${phone}:${o.ts}`;
            return !usedOrders.has(key) && o.ts >= remTs && o.ts - remTs <= WINDOW_MS;
          });
          if (match) {
            usedOrders.add(`${phone}:${match.ts}`);
            recoveredCount += 1;
            recoveredRevenue += Number(match.total) || 0;
          }
        }
        const remindersSent = reminders.length;
        recoveryStats = {
          remindersSent,
          recoveredCount,
          recoveryRate:
            remindersSent > 0 ? Math.round((recoveredCount / remindersSent) * 1000) / 10 : 0,
          recoveredRevenue: Math.round(recoveredRevenue * 100) / 100,
        };
      }
    } catch {
      // sent-log.json may not exist yet before the first reminder is sent
    }

    return {
      totalVisits: c.totalVisits,
      dailyVisits: c.dailyVisits,
      dailyBuckets: c.dailyBuckets || {},
      menuOpens: c.menuOpens,
      cartOpens: c.cartOpens,
      totalAddToCart: c.totalAddToCart,
      ordersCount: c.ordersCount,
      totalRevenue: c.totalRevenue,
      abandonedCount,
      abandonedValue,
      orderModes: c.orderModes,
      paymentMethods: c.paymentMethods,
      productStats: c.productStats,
      locationStats: c.locationStats,
      completedOrders: state.completedOrders,
      abandonedCarts: displayedAbandoned,
      funnel,
      recoveryStats,
      resetAfterMs: state.resetAfterMs || 0,
      syncUpdatedAt: state.lastSyncMs || Date.now(),
      syncError: '',
      source: 'gateway-counters',
      eventsCount: state.totalEventsProcessed,
    };
  }

  async function reset() {
    await ensureLoaded();
    const keepGeo = state.geocodeCache || {};
    state = emptyState();
    state.resetAfterMs = Date.now();
    state.geocodeCache = keepGeo;
    hydrateSets();
    await saveNow();
    return { ok: true, resetAfterMs: state.resetAfterMs };
  }

  return {
    ensureLoaded,
    syncFromHereNow,
    ingestEvent,
    getSnapshot,
    reset,
  };
}
