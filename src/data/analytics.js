export const SITE_DATA_BASE = '/.herenow/data';

const ANALYTICS_KEY = 'meem_analytics_v1';
const VISIT_COUNTED_KEY = 'meem_visit_counted_v1';
const SESSION_ID_KEY = 'meem_analytics_session_id_v1';
const CART_CONTACT_KEY = 'meem_cart_contact_v1';

// The logs below are only for the admin list. All KPIs (orders, sales, abandoned
// carts) come from counters that are never cut, so numbers can only go up.
const MAX_ORDER_LOG = 200;
const MAX_ABANDONED_LOG = 100;

// Guards a double submit in the same page, so one cart never becomes two orders.
let lastOrderSignature = { ts: 0, total: 0, items: 0 };

function normalizeEventPhone(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
  return digits.length >= 10 ? digits.slice(-12) : '';
}

function createEmptyAnalytics() {
  return {
    totalVisits: 0,
    dailyVisits: {},
    menuOpens: 0,
    cartOpens: 0,
    totalAddToCart: 0,
    productStats: {},
    locationStats: {},
    orderModes: { delivery: 0, pickup: 0 },
    paymentMethods: { card: 0, cash: 0, split: 0 },
    completedOrders: [],
    abandonedCarts: [],
    ordersCount: 0,
    totalRevenue: 0,
    abandonedCount: 0,
    abandonedValue: 0,
    activeSessionCart: null,
  };
}

function syncAbandonedTotals(data) {
  data.abandonedCount = data.abandonedCarts.length;
  data.abandonedValue =
    Math.round(data.abandonedCarts.reduce((s, c) => s + (Number(c.total) || 0), 0) * 100) / 100;
}

export function saveCartContact({ name, phone }) {
  try {
    const cleanName = String(name || '').trim().slice(0, 120);
    const cleanPhone = String(phone || '').trim().slice(0, 40);
    if (!cleanName && !cleanPhone) return;
    sessionStorage.setItem(CART_CONTACT_KEY, JSON.stringify({ name: cleanName, phone: cleanPhone }));
  } catch {
    // ignore
  }
}

export function getCartContact() {
  try {
    const raw = sessionStorage.getItem(CART_CONTACT_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return { name: parsed?.name || '', phone: parsed?.phone || '' };
  } catch {
    return { name: '', phone: '' };
  }
}

export function clearCartContact() {
  try {
    sessionStorage.removeItem(CART_CONTACT_KEY);
  } catch {
    // ignore
  }
}

function makeIdempotencyKey() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getSessionId() {
  try {
    let sid = sessionStorage.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      sessionStorage.setItem(SESSION_ID_KEY, sid);
    }
    return sid;
  } catch {
    return `sess-${Date.now()}`;
  }
}

export function rotateSessionId() {
  try {
    sessionStorage.removeItem(SESSION_ID_KEY);
  } catch {
    // ignore
  }
}

const GEOCODE_CACHE_KEY = 'meem_geocode_cache_v1';

function loadGeocodeCache() {
  try {
    const raw = localStorage.getItem(GEOCODE_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveGeocodeCache(cache) {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore
  }
}

export async function reverseGeocodeArea(latInput, lngInput) {
  const lat = Number(latInput);
  const lng = Number(lngInput);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return '';

  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cache = loadGeocodeCache();
  if (cache[key]) return cache[key];

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=ar&zoom=16`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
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
      cache[key] = area;
      saveGeocodeCache(cache);
    }
    return area;
  } catch {
    return '';
  }
}

export function extractLocationArea(deliveryLocation) {
  const neigh = String(deliveryLocation?.neighborhood || '').replace(/\s+/g, ' ').trim();
  if (neigh) return neigh.slice(0, 80);

  const addr = String(deliveryLocation?.address || '').replace(/\s+/g, ' ').trim();
  if (addr) {
    const parts = addr
      .split(/[,،\-]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      const picked =
        parts[0].length < 4 && parts.length > 1 ? `${parts[0]} - ${parts[1]}` : parts[0];
      return picked.slice(0, 80);
    }
    return addr.slice(0, 80);
  }
  const lat = Number(deliveryLocation?.lat);
  const lng = Number(deliveryLocation?.lng);
  if (
    deliveryLocation?.lat !== null &&
    deliveryLocation?.lat !== undefined &&
    deliveryLocation?.lng !== null &&
    deliveryLocation?.lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    const cache = loadGeocodeCache();
    const cached = cache[`${lat.toFixed(3)},${lng.toFixed(3)}`];
    if (cached) return cached;
    return `منطقة (${lat.toFixed(2)}, ${lng.toFixed(2)})`;
  }
  return '';
}

export function getAnalytics() {
  const base = createEmptyAnalytics();
  try {
    const raw = localStorage.getItem(ANALYTICS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      dailyVisits: parsed.dailyVisits || {},
      productStats: parsed.productStats || {},
      locationStats: parsed.locationStats || {},
      orderModes: { ...base.orderModes, ...(parsed.orderModes || {}) },
      paymentMethods: { ...base.paymentMethods, ...(parsed.paymentMethods || {}) },
      completedOrders: Array.isArray(parsed.completedOrders) ? parsed.completedOrders : [],
      abandonedCarts: Array.isArray(parsed.abandonedCarts) ? parsed.abandonedCarts : [],
    };
  } catch {
    return base;
  }
}

function saveAnalytics(data) {
  try {
    localStorage.setItem(ANALYTICS_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function resetAnalytics() {
  const empty = createEmptyAnalytics();
  try {
    localStorage.removeItem(ANALYTICS_KEY);
  } catch {
    // ignore
  }
  return empty;
}

function buildEventBody(type, payload = {}) {
  const record = {
    event_type: String(type || 'visit').slice(0, 40),
    day_key: getTodayKey(),
    session_id: String(payload.sessionId || getSessionId()).slice(0, 80),
    ts: Date.now(),
  };

  if (payload.id) record.item_id = String(payload.id).slice(0, 80);
  if (payload.nameAr) record.item_name = String(payload.nameAr).slice(0, 160);
  if (payload.qty !== undefined) {
    record.qty = Math.min(1000, Math.max(0, Math.round(Number(payload.qty) || 0)));
  }
  if (payload.total !== undefined) {
    record.total = Math.min(1000000, Math.max(0, Number(payload.total) || 0));
  }
  if (payload.itemsCount !== undefined) {
    record.items_count = Math.min(1000, Math.max(0, Math.round(Number(payload.itemsCount) || 0)));
  }
  if (payload.orderMode) record.order_mode = String(payload.orderMode).slice(0, 24);
  if (payload.paymentMethod) record.payment_method = String(payload.paymentMethod).slice(0, 24);
  if (payload.itemsSummary) record.items_summary = String(payload.itemsSummary).slice(0, 1200);
  if (payload.customerName) record.customer_name = String(payload.customerName).slice(0, 120);
  if (payload.customerPhone) record.customer_phone = String(payload.customerPhone).slice(0, 40);
  if (Array.isArray(payload.items)) record.order_items = { items: payload.items };
  if (payload.locationArea) record.location_area = String(payload.locationArea).slice(0, 120);
  if (payload.locationAddress) record.location_address = String(payload.locationAddress).slice(0, 240);
  if (payload.locationMapsUrl) record.location_maps_url = String(payload.locationMapsUrl).slice(0, 300);

  const lat = Number(payload.locationLat);
  if (
    payload.locationLat !== null &&
    payload.locationLat !== undefined &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90
  ) {
    record.location_lat = lat;
  }
  const lng = Number(payload.locationLng);
  if (
    payload.locationLng !== null &&
    payload.locationLng !== undefined &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180
  ) {
    record.location_lng = lng;
  }

  return record;
}

function sendServerEvent(type, payload = {}, useBeacon = false) {
  const body = JSON.stringify(buildEventBody(type, payload));
  const url = `${SITE_DATA_BASE}/analytics_events`;
  try {
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) return;
    }
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': makeIdempotencyKey(),
      },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

// Returns { records, truncated }. truncated means the page cap stopped the read, so
// the oldest events are missing and the totals can look lower than the truth.
async function fetchAllAnalyticsRecords(maxPages = 200) {
  const all = [];
  let cursor = '';
  for (let page = 0; page < maxPages; page += 1) {
    const qs = cursor
      ? `?limit=100&cursor=${encodeURIComponent(cursor)}`
      : '?limit=100';
    const res = await fetch(`${SITE_DATA_BASE}/analytics_events${qs}`, { cache: 'no-store' });
    if (res.status === 429) {
      const err = new Error('rate_limited');
      err.code = 'rate_limited';
      throw err;
    }
    if (!res.ok) throw new Error(`Site Data error ${res.status}`);
    const json = await res.json();
    const batch = Array.isArray(json.records) ? json.records : [];
    all.push(...batch);
    if (!json.nextCursor || batch.length === 0) return { records: all, truncated: false };
    cursor = json.nextCursor;
  }
  return { records: all, truncated: true };
}

let summaryRecordId = null;

function buildCompactSummary(data) {
  const topProds = {};
  Object.values(data.productStats || {})
    .sort((a, b) => b.ordered * 3 + b.added * 2 + b.views - (a.ordered * 3 + a.added * 2 + a.views))
    .slice(0, 25)
    .forEach((p) => {
      topProds[p.id] = p;
    });

  const topLocs = {};
  Object.values(data.locationStats || {})
    .sort((a, b) => (b.count || 0) - (a.count || 0))
    .slice(0, 25)
    .forEach((l) => {
      topLocs[l.area] = l;
    });

  const recentDaily = {};
  Object.keys(data.dailyVisits || {})
    .sort()
    .slice(-30)
    .forEach((k) => {
      recentDaily[k] = data.dailyVisits[k];
    });

  return {
    totalVisits: data.totalVisits || 0,
    menuOpens: data.menuOpens || 0,
    cartOpens: data.cartOpens || 0,
    totalAddToCart: data.totalAddToCart || 0,
    ordersCount: data.ordersCount || 0,
    totalRevenue: data.totalRevenue || 0,
    abandonedCount: data.abandonedCount || 0,
    abandonedValue: data.abandonedValue || 0,
    orderModes: data.orderModes || { delivery: 0, pickup: 0 },
    paymentMethods: data.paymentMethods || { card: 0, cash: 0, split: 0 },
    funnel: data.funnel || null,
    dailyVisits: recentDaily,
    productStats: topProds,
    locationStats: topLocs,
  };
}

async function fetchAnalyticsSummary() {
  try {
    const res = await fetch(`${SITE_DATA_BASE}/analytics_summary?limit=5`, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    const rec = (json.records || []).find((r) => r?.data?.summary_key === 'main') || json.records?.[0];
    if (!rec?.data?.snapshot) return null;
    summaryRecordId = rec.id;
    return {
      snapshot: rec.data.snapshot,
      updatedMs: Number(rec.data.updated_ms) || 0,
    };
  } catch {
    return null;
  }
}

async function saveAnalyticsSummary(data) {
  try {
    const snapshot = buildCompactSummary(data);
    const body = {
      summary_key: 'main',
      snapshot,
      updated_ms: Date.now(),
    };
    if (new TextEncoder().encode(JSON.stringify(body)).length > 14500) return;

    if (summaryRecordId) {
      const r = await fetch(`${SITE_DATA_BASE}/analytics_summary/${encodeURIComponent(summaryRecordId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (r.ok) return;
      summaryRecordId = null;
    }
    const createRes = await fetch(`${SITE_DATA_BASE}/analytics_summary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': `sum-${Date.now()}`,
      },
      body: JSON.stringify(body),
    });
    if (createRes.ok) {
      const created = await createRes.json();
      if (created?.record?.id) summaryRecordId = created.record.id;
    }
  } catch {
    // ignore background summary save errors
  }
}

export function replayAnalyticsRecords(recordsNewestFirst) {
  const data = createEmptyAnalytics();
  const ordered = [...recordsNewestFirst].reverse(); // oldest -> newest
  const abandonedMap = new Map(); // sessionId -> latest abandoned cart
  const orderedSessions = new Set(); // a session that ordered once cannot leave a cart
  const visitSessions = new Set();
  const menuSessions = new Set();
  const cartSessions = new Set();
  const lastOrderBySession = new Map(); // guards old duplicate order events
  const lastOrderByPhone = new Map(); // guards the same order sent from two sessions

  const ensureProduct = (id, nameAr) => {
    if (!data.productStats[id]) {
      data.productStats[id] = {
        id,
        nameAr: nameAr || id,
        views: 0,
        added: 0,
        ordered: 0,
      };
    } else if (nameAr) {
      data.productStats[id].nameAr = nameAr;
    }
    return data.productStats[id];
  };

  for (const rec of ordered) {
    const d = rec?.data || {};
    const type = d.event_type;
    const ts = Number(d.ts) || (rec.createdAt ? new Date(rec.createdAt).getTime() : Date.now());
    const dayKey = d.day_key || new Date(ts).toISOString().slice(0, 10);

    const sid = d.session_id ? String(d.session_id) : '';
    if (type === 'visit') {
      data.totalVisits += 1;
      if (sid) visitSessions.add(sid);
      data.dailyVisits[dayKey] = (data.dailyVisits[dayKey] || 0) + 1;
    } else if (type === 'menu_open') {
      data.menuOpens += 1;
      if (sid) menuSessions.add(sid);
    } else if (type === 'cart_open') {
      data.cartOpens += 1;
    } else if (type === 'product_view' && d.item_id) {
      const prod = ensureProduct(d.item_id, d.item_name);
      prod.views += 1;
    } else if (type === 'add_to_cart') {
      const qty = Math.max(1, Number(d.qty) || 1);
      data.totalAddToCart += qty;
      if (sid) cartSessions.add(sid);
      if (d.item_id) {
        const prod = ensureProduct(d.item_id, d.item_name);
        prod.added += qty;
      }
    } else if (type === 'cart_abandoned') {
      const sid = String(d.session_id || rec.id);
      if (orderedSessions.has(sid)) {
        // ignored: old clients sent an abandon event right after the order
      } else if ((Number(d.items_count) || 0) > 0) {
        abandonedMap.set(sid, {
          id: sid,
          timestamp: ts,
          itemsCount: Number(d.items_count) || 0,
          total: Number(d.total) || 0,
          itemsSummary: d.items_summary || '',
          customerName: d.customer_name || '',
          customerPhone: d.customer_phone || '',
        });
      }
    } else if (type === 'order_completed') {
      const orderTotalValue = Number(d.total) || 0;
      const sid = d.session_id ? String(d.session_id) : '';
      const phone = normalizeEventPhone(d.customer_phone);
      if (sid) {
        const last = lastOrderBySession.get(sid);
        // The site sends one order per session. A second one in the same session
        // is a double click, whatever the amount says.
        if (last && ts - last.ts <= 30 * 60 * 1000) continue;
        lastOrderBySession.set(sid, { ts, total: orderTotalValue });
        orderedSessions.add(sid);
        abandonedMap.delete(sid);
      }
      if (phone) {
        const lastPhone = lastOrderByPhone.get(phone);
        // Same phone, same amount, a few minutes apart: one order, not two.
        if (
          lastPhone &&
          lastPhone.total === orderTotalValue &&
          Math.abs(ts - lastPhone.ts) <= 5 * 60 * 1000
        ) {
          continue;
        }
        lastOrderByPhone.set(phone, { ts, total: orderTotalValue });
        // A cart from the same phone just before its order is not abandoned.
        for (const [cartId, cart] of abandonedMap) {
          if (normalizeEventPhone(cart.customerPhone) === phone && cart.timestamp <= ts) {
            abandonedMap.delete(cartId);
          }
        }
      }
      if (d.order_mode === 'pickup') data.orderModes.pickup += 1;
      else data.orderModes.delivery += 1;

      if (d.payment_method === 'cash') data.paymentMethods.cash += 1;
      else if (d.payment_method === 'split') data.paymentMethods.split += 1;
      else data.paymentMethods.card += 1;

      const orderItems = Array.isArray(d.order_items?.items)
        ? d.order_items.items
        : Array.isArray(d.order_items)
        ? d.order_items
        : [];
      for (const item of orderItems) {
        if (!item?.id) continue;
        const prod = ensureProduct(item.id, item.nameAr);
        prod.ordered += Math.max(1, Number(item.qty) || 1);
      }

      const orderTotal = Number(d.total) || 0;
      data.ordersCount += 1;
      data.totalRevenue = Math.round((data.totalRevenue + orderTotal) * 100) / 100;
      if (d.order_mode !== 'pickup' && d.location_area) {
        const prevLoc = data.locationStats[d.location_area] || {
          area: d.location_area,
          count: 0,
          totalSales: 0,
          mapsUrl: '',
          lastTimestamp: 0,
        };
        data.locationStats[d.location_area] = {
          area: d.location_area,
          count: prevLoc.count + 1,
          totalSales: prevLoc.totalSales + orderTotal,
          mapsUrl: d.location_maps_url || prevLoc.mapsUrl,
          lastTimestamp: Math.max(prevLoc.lastTimestamp, ts),
        };
      }

      const orderRecord = {
        id: rec.id || `ord-${ts}`,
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
      data.completedOrders = [orderRecord, ...data.completedOrders].slice(0, MAX_ORDER_LOG);
    }
  }

  const abandonedList = [...abandonedMap.values()].sort((a, b) => b.timestamp - a.timestamp);
  data.abandonedCarts = abandonedList.slice(0, MAX_ABANDONED_LOG);
  data.abandonedCount = abandonedList.length;
  data.abandonedValue =
    Math.round(abandonedList.reduce((s, c) => s + (Number(c.total) || 0), 0) * 100) / 100;

  // Funnel counts unique sessions so every bar is a true share of visits (0-100%)
  const uniqueVisits = visitSessions.size > 0 ? Math.max(visitSessions.size, data.totalVisits) : data.totalVisits;
  data.funnel = {
    visits: uniqueVisits,
    menuOpens: menuSessions.size > 0 ? Math.min(menuSessions.size, uniqueVisits) : Math.min(data.menuOpens, uniqueVisits),
    addedToCart: cartSessions.size > 0 ? Math.min(cartSessions.size, uniqueVisits) : Math.min(data.totalAddToCart, uniqueVisits),
    completedOrders: Math.min(data.ordersCount, uniqueVisits),
  };

  return data;
}

function parseCoordsFromRecord(d) {
  if (Number.isFinite(Number(d?.location_lat)) && Number.isFinite(Number(d?.location_lng))) {
    return { lat: Number(d.location_lat), lng: Number(d.location_lng) };
  }
  const url = String(d?.location_maps_url || '');
  const m = url.match(/[?&]q=([-+]?\d+(?:\.\d+)?),([-+]?\d+(?:\.\d+)?)/);
  if (m) return { lat: Number(m[1]), lng: Number(m[2]) };
  return null;
}

async function fetchGatewayAnalytics({ gatewayUrl, gatewayToken, sync = true }) {
  const base = String(gatewayUrl || '').trim().replace(/\/+$/, '');
  if (!base) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${base}/analytics${sync ? '?sync=1' : ''}`, {
      headers: gatewayToken ? { 'x-gateway-token': String(gatewayToken).trim() } : {},
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    if (!json?.ok || !json?.data) return null;
    return json.data;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchServerAnalytics({
  forceFull = false,
  gatewayUrl = '',
  gatewayToken = '',
} = {}) {
  // Fastest path: read incremental pre-computed counters from the 24/7 cloud server (< 400ms)
  if (gatewayUrl) {
    const gwData = await fetchGatewayAnalytics({ gatewayUrl, gatewayToken, sync: true });
    if (gwData) {
      const merged = {
        ...createEmptyAnalytics(),
        ...gwData,
        syncError: '',
        syncUpdatedAt: Number(gwData.syncUpdatedAt) || Date.now(),
      };
      saveAnalytics(merged);
      return merged;
    }
  }

  // Fallback fast path: load the pre-computed snapshot from here.now (1 request, < 300ms)
  if (!forceFull) {
    const summary = await fetchAnalyticsSummary();
    if (summary?.snapshot && Date.now() - summary.updatedMs < 10 * 60 * 1000) {
      const cached = getAnalytics();
      const merged = {
        ...cached,
        ...summary.snapshot,
        syncError: '',
        syncUpdatedAt: summary.updatedMs,
      };
      saveAnalytics(merged);
      return merged;
    }
  }

  try {
    const { records, truncated } = await fetchAllAnalyticsRecords(200);
    // Resolve at most 3 missing coordinate names per refresh so the UI stays snappy
    const toResolve = [];
    for (const rec of records) {
      const d = rec?.data;
      if (d?.event_type === 'order_completed' && d?.order_mode !== 'pickup') {
        const curArea = String(d.location_area || '');
        if (!curArea || curArea.startsWith('منطقة (')) {
          const coords = parseCoordsFromRecord(d);
          if (coords) toResolve.push({ d, coords });
        }
      }
      if (toResolve.length >= 3) break;
    }
    for (const item of toResolve) {
      const areaName = await reverseGeocodeArea(item.coords.lat, item.coords.lng);
      if (areaName) {
        item.d.location_area = areaName;
      }
    }
    const aggregated = replayAnalyticsRecords(records);
    if (truncated) {
      const cached = getAnalytics();
      aggregated.ordersCount = Math.max(aggregated.ordersCount, Number(cached.ordersCount) || 0);
      aggregated.totalRevenue = Math.max(
        aggregated.totalRevenue,
        Number(cached.totalRevenue) || 0
      );
    }
    aggregated.syncError = '';
    aggregated.syncUpdatedAt = Date.now();
    saveAnalytics(aggregated);
    // Save compact summary in background for instant loads on all devices
    saveAnalyticsSummary(aggregated);
    return aggregated;
  } catch (err) {
    const fallback = getAnalytics();
    const isRateLimit = err?.code === 'rate_limited';
    return {
      ...fallback,
      syncError: isRateLimit ? 'rate_limited' : 'network_error',
    };
  }
}

export async function resetServerAnalytics({ gatewayUrl = '', gatewayToken = '' } = {}) {
  const empty = resetAnalytics();
  const base = String(gatewayUrl || '').trim().replace(/\/+$/, '');
  if (base) {
    fetch(`${base}/analytics/reset`, {
      method: 'POST',
      headers: gatewayToken ? { 'x-gateway-token': String(gatewayToken).trim() } : {},
    }).catch(() => {});
  }
  try {
    const { records } = await fetchAllAnalyticsRecords(200);
    for (let i = 0; i < records.length; i += 5) {
      const chunk = records.slice(i, i + 5);
      await Promise.all(
        chunk.map((rec) =>
          fetch(`${SITE_DATA_BASE}/analytics_events/${encodeURIComponent(rec.id)}`, {
            method: 'DELETE',
          }).catch(() => {})
        )
      );
    }
  } catch {
    // ignore network errors during reset
  }
  return empty;
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function summarizeCart(cart) {
  const itemsCount = cart.reduce((sum, entry) => sum + (Number(entry.qty) || 1), 0);
  const total = cart.reduce(
    (sum, entry) => sum + (Number(entry.unitPrice) || 0) * (Number(entry.qty) || 1),
    0
  );
  const itemsSummary = cart
    .map((entry) => {
      const label = entry.variantLabelAr ? ` (${entry.variantLabelAr})` : '';
      return `${entry.nameAr}${label} × ${entry.qty}`;
    })
    .join('، ');
  return { itemsCount, total, itemsSummary };
}

export function trackVisit() {
  try {
    if (sessionStorage.getItem(VISIT_COUNTED_KEY)) return;
    sessionStorage.setItem(VISIT_COUNTED_KEY, '1');
  } catch {
    // proceed
  }
  const data = getAnalytics();
  const today = getTodayKey();
  data.totalVisits += 1;
  data.dailyVisits[today] = (data.dailyVisits[today] || 0) + 1;
  saveAnalytics(data);
  sendServerEvent('visit');
}

export function trackMenuOpen() {
  const data = getAnalytics();
  data.menuOpens += 1;
  saveAnalytics(data);
  sendServerEvent('menu_open');
}

export function trackProductView(item) {
  if (!item?.id) return;
  const data = getAnalytics();
  const prev = data.productStats[item.id] || {
    id: item.id,
    nameAr: item.nameAr || item.id,
    views: 0,
    added: 0,
    ordered: 0,
  };
  data.productStats[item.id] = {
    ...prev,
    nameAr: item.nameAr || prev.nameAr,
    views: prev.views + 1,
  };
  saveAnalytics(data);
  sendServerEvent('product_view', { id: item.id, nameAr: item.nameAr });
}

export function trackAddToCart(entry, currentCart) {
  const data = getAnalytics();
  const qty = Number(entry?.qty) || 1;
  data.totalAddToCart += qty;
  if (entry?.id) {
    const prev = data.productStats[entry.id] || {
      id: entry.id,
      nameAr: entry.nameAr || entry.id,
      views: 0,
      added: 0,
      ordered: 0,
    };
    data.productStats[entry.id] = {
      ...prev,
      nameAr: entry.nameAr || prev.nameAr,
      added: prev.added + qty,
    };
  }
  if (Array.isArray(currentCart) && currentCart.length > 0) {
    const summary = summarizeCart(currentCart);
    data.activeSessionCart = {
      id: getSessionId(),
      timestamp: Date.now(),
      ...summary,
    };
  }
  saveAnalytics(data);
  sendServerEvent('add_to_cart', { id: entry?.id, nameAr: entry?.nameAr, qty });
}

export function trackCartOpen() {
  const data = getAnalytics();
  data.cartOpens += 1;
  saveAnalytics(data);
  sendServerEvent('cart_open');
}

export function trackCartAbandoned(cart, useBeacon = false) {
  if (!Array.isArray(cart) || cart.length === 0) return;
  const data = getAnalytics();
  const sessionId = getSessionId();
  const summary = summarizeCart(cart);
  const contact = getCartContact();
  const record = {
    id: sessionId,
    timestamp: Date.now(),
    ...summary,
    customerName: contact.name,
    customerPhone: contact.phone,
  };
  const filtered = data.abandonedCarts.filter((c) => c.id !== sessionId);
  data.abandonedCarts = [record, ...filtered].slice(0, MAX_ABANDONED_LOG);
  syncAbandonedTotals(data);
  data.activeSessionCart = record;
  saveAnalytics(data);
  sendServerEvent(
    'cart_abandoned',
    {
      sessionId,
      ...summary,
      customerName: contact.name,
      customerPhone: contact.phone,
    },
    useBeacon
  );
}

export function trackOrderCompleted({
  cart,
  grandTotal,
  orderMode,
  paymentMethod,
  deliveryLocation,
  customerName = '',
  customerPhone = '',
}) {
  if (!Array.isArray(cart) || cart.length === 0) return;
  const data = getAnalytics();
  const sessionId = getSessionId();
  const summary = summarizeCart(cart);
  const now = Date.now();
  const orderTotal = Number(grandTotal) || summary.total;

  // A double click must not become a second order.
  const signature = { total: Math.round(orderTotal * 100) / 100, items: summary.itemsCount };
  if (
    now - lastOrderSignature.ts < 60000 &&
    lastOrderSignature.total === signature.total &&
    lastOrderSignature.items === signature.items
  ) {
    return;
  }
  lastOrderSignature = { ts: now, ...signature };

  const isDelivery = orderMode !== 'pickup';
  const locationArea = isDelivery ? extractLocationArea(deliveryLocation) : '';
  const locationAddress = isDelivery ? String(deliveryLocation?.address || '').trim() : '';
  const locationMapsUrl = isDelivery ? String(deliveryLocation?.mapsUrl || '').trim() : '';
  const locationLat = isDelivery ? deliveryLocation?.lat : null;
  const locationLng = isDelivery ? deliveryLocation?.lng : null;

  data.abandonedCarts = data.abandonedCarts.filter((c) => c.id !== sessionId);
  data.activeSessionCart = null;

  if (orderMode === 'pickup') data.orderModes.pickup += 1;
  else data.orderModes.delivery += 1;

  if (paymentMethod === 'cash') data.paymentMethods.cash += 1;
  else if (paymentMethod === 'split') data.paymentMethods.split += 1;
  else data.paymentMethods.card += 1;

  cart.forEach((entry) => {
    if (!entry?.id) return;
    const prev = data.productStats[entry.id] || {
      id: entry.id,
      nameAr: entry.nameAr || entry.id,
      views: 0,
      added: 0,
      ordered: 0,
    };
    data.productStats[entry.id] = {
      ...prev,
      nameAr: entry.nameAr || prev.nameAr,
      ordered: prev.ordered + (Number(entry.qty) || 1),
    };
  });

  if (isDelivery && locationArea) {
    const prevLoc = data.locationStats[locationArea] || {
      area: locationArea,
      count: 0,
      totalSales: 0,
      mapsUrl: '',
      lastTimestamp: 0,
    };
    data.locationStats[locationArea] = {
      area: locationArea,
      count: prevLoc.count + 1,
      totalSales: prevLoc.totalSales + orderTotal,
      mapsUrl: locationMapsUrl || prevLoc.mapsUrl,
      lastTimestamp: now,
    };
  }

  const orderRecord = {
    id: `ord-${now}`,
    timestamp: now,
    total: orderTotal,
    itemsCount: summary.itemsCount,
    orderMode: orderMode || 'delivery',
    paymentMethod: paymentMethod || 'card',
    itemsSummary: summary.itemsSummary,
    locationArea,
    locationAddress,
    locationMapsUrl,
  };
  data.completedOrders = [orderRecord, ...data.completedOrders].slice(0, MAX_ORDER_LOG);
  data.ordersCount = (data.ordersCount || 0) + 1;
  data.totalRevenue = Math.round(((data.totalRevenue || 0) + orderTotal) * 100) / 100;
  syncAbandonedTotals(data);
  data.activeSessionCart = null;
  saveAnalytics(data);
  clearCartContact();

  sendServerEvent('order_completed', {
    sessionId,
    total: orderRecord.total,
    itemsCount: summary.itemsCount,
    orderMode: orderRecord.orderMode,
    paymentMethod: orderRecord.paymentMethod,
    itemsSummary: summary.itemsSummary,
    items: cart.map((e) => ({ id: e.id, nameAr: e.nameAr, qty: e.qty })),
    locationArea,
    locationAddress,
    locationMapsUrl,
    locationLat,
    locationLng,
    customerName,
    customerPhone,
  });
  // New session id, so the finished cart cannot come back as an abandoned one.
  rotateSessionId();
}
