export const API_BASE = 'https://meem-restaurant-menu.onrender.com';

const ANALYTICS_KEY = 'meem_analytics_v1';
const VISIT_COUNTED_KEY = 'meem_visit_counted_v1';
const SESSION_ID_KEY = 'meem_analytics_session_id_v1';

function createEmptyAnalytics() {
  return {
    totalVisits: 0,
    dailyVisits: {},
    menuOpens: 0,
    cartOpens: 0,
    totalAddToCart: 0,
    productStats: {},
    orderModes: { delivery: 0, pickup: 0 },
    paymentMethods: { card: 0, cash: 0, split: 0 },
    completedOrders: [],
    abandonedCarts: [],
    activeSessionCart: null,
  };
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

function sendServerEvent(type, payload = {}, useBeacon = false) {
  const body = JSON.stringify({ type, payload });
  const url = `${API_BASE}/api/analytics/event`;
  try {
    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon(url, blob)) return;
    }
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore network errors
  }
}

export async function fetchServerAnalytics() {
  try {
    const res = await fetch(`${API_BASE}/api/analytics`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to fetch analytics');
    const serverData = await res.json();
    const base = createEmptyAnalytics();
    const merged = {
      ...base,
      ...serverData,
      dailyVisits: serverData.dailyVisits || {},
      productStats: serverData.productStats || {},
      orderModes: { ...base.orderModes, ...(serverData.orderModes || {}) },
      paymentMethods: { ...base.paymentMethods, ...(serverData.paymentMethods || {}) },
      completedOrders: Array.isArray(serverData.completedOrders) ? serverData.completedOrders : [],
      abandonedCarts: Array.isArray(serverData.abandonedCarts) ? serverData.abandonedCarts : [],
    };
    saveAnalytics(merged);
    return merged;
  } catch {
    return getAnalytics();
  }
}

export async function resetServerAnalytics() {
  const empty = resetAnalytics();
  try {
    const res = await fetch(`${API_BASE}/api/analytics/reset`, { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      saveAnalytics(data);
      return data;
    }
  } catch {
    // fallback to local reset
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
  const record = {
    id: sessionId,
    timestamp: Date.now(),
    ...summary,
  };
  const filtered = data.abandonedCarts.filter((c) => c.id !== sessionId);
  data.abandonedCarts = [record, ...filtered].slice(0, 30);
  data.activeSessionCart = record;
  saveAnalytics(data);
  sendServerEvent('cart_abandoned', { sessionId, ...summary }, useBeacon);
}

export function trackOrderCompleted({ cart, grandTotal, orderMode, paymentMethod }) {
  if (!Array.isArray(cart) || cart.length === 0) return;
  const data = getAnalytics();
  const sessionId = getSessionId();
  const summary = summarizeCart(cart);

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

  const orderRecord = {
    id: `ord-${Date.now()}`,
    timestamp: Date.now(),
    total: Number(grandTotal) || summary.total,
    itemsCount: summary.itemsCount,
    orderMode: orderMode || 'delivery',
    paymentMethod: paymentMethod || 'card',
    itemsSummary: summary.itemsSummary,
  };
  data.completedOrders = [orderRecord, ...data.completedOrders].slice(0, 30);
  saveAnalytics(data);

  sendServerEvent('order_completed', {
    sessionId,
    total: orderRecord.total,
    itemsCount: summary.itemsCount,
    orderMode: orderRecord.orderMode,
    paymentMethod: orderRecord.paymentMethod,
    itemsSummary: summary.itemsSummary,
    items: cart.map((e) => ({ id: e.id, nameAr: e.nameAr, qty: e.qty })),
  });
}
