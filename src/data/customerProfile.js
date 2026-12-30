export const CUSTOMER_PROFILE_KEY = 'meem_customer_profile_v1';
export const MY_ORDERS_KEY = 'meem_my_orders_v1';
const MAX_MY_ORDERS = 30;

export function normalizePhoneDigits(raw) {
  return String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^\d]/g, '');
}

export function isValidSaudiPhone(raw) {
  const digits = normalizePhoneDigits(raw);
  return /^05\d{8}$/.test(digits) || /^5\d{8}$/.test(digits) || /^9665\d{8}$/.test(digits);
}

export function readCustomerProfile() {
  try {
    const raw = localStorage.getItem(CUSTOMER_PROFILE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      name: String(parsed?.name || ''),
      phone: String(parsed?.phone || ''),
      neighborhood: String(parsed?.neighborhood || ''),
      address: String(parsed?.address || ''),
      lat: parsed?.lat ?? null,
      lng: parsed?.lng ?? null,
      mapsUrl: String(parsed?.mapsUrl || ''),
      orderMode: parsed?.orderMode === 'pickup' ? 'pickup' : 'delivery',
      paymentMethod:
        parsed?.paymentMethod === 'cash' || parsed?.paymentMethod === 'split'
          ? parsed.paymentMethod
          : 'card',
    };
  } catch {
    return {
      name: '',
      phone: '',
      neighborhood: '',
      address: '',
      lat: null,
      lng: null,
      mapsUrl: '',
      orderMode: 'delivery',
      paymentMethod: 'card',
    };
  }
}

export function saveCustomerProfile(patch = {}) {
  try {
    const current = readCustomerProfile();
    const next = { ...current, ...patch };
    localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export function clearCustomerProfile() {
  try {
    localStorage.removeItem(CUSTOMER_PROFILE_KEY);
  } catch {
    // ignore
  }
}

export function readMyOrders() {
  try {
    const raw = localStorage.getItem(MY_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendMyOrder(order) {
  try {
    const existing = readMyOrders();
    const items = Array.isArray(order?.cart)
      ? order.cart.map((entry) => ({
          id: entry.id,
          nameAr: entry.nameAr,
          nameEn: entry.nameEn || entry.nameAr,
          variantLabelAr: entry.variantLabelAr || '',
          variantLabelEn: entry.variantLabelEn || '',
          option: entry.option || '',
          notes: entry.notes || '',
          unitPrice: Number(entry.unitPrice) || 0,
          qty: Number(entry.qty) || 1,
          image: entry.image || '',
        }))
      : [];
    const record = {
      id: `myord-${Date.now()}`,
      ts: Date.now(),
      total: Number(order?.grandTotal) || 0,
      orderMode: order?.orderMode || 'delivery',
      paymentMethod: order?.paymentMethod || 'card',
      area: order?.area || order?.deliveryLocation?.neighborhood || '',
      address: order?.address || order?.deliveryLocation?.address || '',
      itemsSummary: items
        .map((i) => `${i.nameAr}${i.variantLabelAr ? ` (${i.variantLabelAr})` : ''} × ${i.qty}`)
        .join('، '),
      items,
    };
    const next = [record, ...existing].slice(0, MAX_MY_ORDERS);
    localStorage.setItem(MY_ORDERS_KEY, JSON.stringify(next));
    return record;
  } catch {
    return null;
  }
}

export function clearMyOrders() {
  try {
    localStorage.removeItem(MY_ORDERS_KEY);
  } catch {
    // ignore
  }
}
