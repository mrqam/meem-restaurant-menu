import { SITE_DATA_BASE } from './analytics';

const CUSTOMERS_CACHE_KEY = 'meem_customers_v1';

function makeIdempotencyKey() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `cust-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeCustomerKey({ phone, name, area }) {
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '').trim();
  if (cleanPhone.length >= 6) return `p:${cleanPhone.slice(-12)}`;
  const cleanName = String(name || '').trim().toLowerCase();
  if (cleanName) return `n:${cleanName.slice(0, 70)}`;
  const cleanArea = String(area || '').trim().toLowerCase();
  if (cleanArea) return `a:${cleanArea.slice(0, 70)}`;
  return `u:${Date.now()}`;
}

function loadLocalCustomers() {
  try {
    const raw = localStorage.getItem(CUSTOMERS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalCustomers(list) {
  try {
    localStorage.setItem(CUSTOMERS_CACHE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function mapRecordToCustomer(rec) {
  const d = rec?.data || {};
  return {
    id: rec.id,
    customerKey: d.customer_key || rec.id,
    name: d.name || '',
    phone: d.phone || '',
    area: d.area || '',
    address: d.address || '',
    mapsUrl: d.maps_url || '',
    ordersCount: Number(d.orders_count) || 0,
    totalSpent: Number(d.total_spent) || 0,
    lastOrderMs: Number(d.last_order_ms) || (rec.updatedAt ? new Date(rec.updatedAt).getTime() : Date.now()),
    notes: d.notes || '',
  };
}

export async function fetchCustomers() {
  try {
    const all = [];
    let cursor = '';
    for (let page = 0; page < 15; page += 1) {
      const qs = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : '?limit=100';
      const res = await fetch(`${SITE_DATA_BASE}/customers${qs}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Customers fetch ${res.status}`);
      const json = await res.json();
      const batch = Array.isArray(json.records) ? json.records : [];
      all.push(...batch);
      if (!json.nextCursor || batch.length === 0) break;
      cursor = json.nextCursor;
    }
    const mapped = all
      .map(mapRecordToCustomer)
      .sort((a, b) => (b.lastOrderMs || 0) - (a.lastOrderMs || 0));
    saveLocalCustomers(mapped);
    return mapped;
  } catch {
    return loadLocalCustomers();
  }
}

export async function upsertCustomer({
  name = '',
  phone = '',
  area = '',
  address = '',
  mapsUrl = '',
  orderTotal = 0,
  ordersCount,
  notes = '',
  incrementOrder = false,
}) {
  const cleanName = String(name || '').trim().slice(0, 120);
  const cleanPhone = String(phone || '').trim().slice(0, 40);
  const cleanArea = String(area || '').trim().slice(0, 120);
  const cleanAddr = String(address || '').trim().slice(0, 240);
  const cleanMaps = String(mapsUrl || '').trim().slice(0, 300);
  const cleanNotes = String(notes || '').trim().slice(0, 300);

  if (!cleanName && !cleanPhone && !cleanArea && !cleanAddr) return null;

  const customerKey = normalizeCustomerKey({ phone: cleanPhone, name: cleanName, area: cleanArea || cleanAddr });
  const now = Date.now();

  try {
    const existingList = await fetchCustomers();
    const existing = existingList.find((c) => c.customerKey === customerKey);

    const payload = {
      customer_key: customerKey,
      name: cleanName || existing?.name || 'عميل ميم',
      phone: cleanPhone || existing?.phone || '',
      area: cleanArea || existing?.area || '',
      address: cleanAddr || existing?.address || '',
      maps_url: cleanMaps || existing?.mapsUrl || '',
      orders_count: incrementOrder
        ? (existing?.ordersCount || 0) + 1
        : ordersCount !== undefined
        ? Math.max(0, Math.round(Number(ordersCount) || 0))
        : existing?.ordersCount || 0,
      total_spent: incrementOrder
        ? Math.round(((existing?.totalSpent || 0) + (Number(orderTotal) || 0)) * 100) / 100
        : Number(orderTotal) > 0
        ? Number(orderTotal)
        : existing?.totalSpent || 0,
      last_order_ms: now,
      notes: cleanNotes || existing?.notes || '',
    };

    if (existing?.id && !String(existing.id).startsWith('local-')) {
      const res = await fetch(`${SITE_DATA_BASE}/customers/${encodeURIComponent(existing.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const j = await res.json();
        return j?.record ? mapRecordToCustomer(j.record) : null;
      }
    }

    const createRes = await fetch(`${SITE_DATA_BASE}/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': makeIdempotencyKey(),
      },
      body: JSON.stringify(payload),
    });
    if (createRes.ok) {
      const j = await createRes.json();
      return j?.record ? mapRecordToCustomer(j.record) : null;
    }
  } catch {
    // local fallback
  }

  const local = loadLocalCustomers();
  const idx = local.findIndex((c) => c.customerKey === customerKey);
  const nextRec = {
    id: idx >= 0 ? local[idx].id : `local-${now}`,
    customerKey,
    name: cleanName || local[idx]?.name || 'عميل ميم',
    phone: cleanPhone || local[idx]?.phone || '',
    area: cleanArea || local[idx]?.area || '',
    address: cleanAddr || local[idx]?.address || '',
    mapsUrl: cleanMaps || local[idx]?.mapsUrl || '',
    ordersCount: incrementOrder ? (local[idx]?.ordersCount || 0) + 1 : Number(ordersCount) || 0,
    totalSpent: incrementOrder ? (local[idx]?.totalSpent || 0) + (Number(orderTotal) || 0) : Number(orderTotal) || 0,
    lastOrderMs: now,
    notes: cleanNotes || local[idx]?.notes || '',
  };
  if (idx >= 0) local[idx] = nextRec;
  else local.unshift(nextRec);
  saveLocalCustomers(local);
  return nextRec;
}

export async function deleteCustomer(recordId) {
  if (!recordId) return;
  try {
    await fetch(`${SITE_DATA_BASE}/customers/${encodeURIComponent(recordId)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
  const local = loadLocalCustomers().filter((c) => c.id !== recordId);
  saveLocalCustomers(local);
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseImportedCustomersText(text, filename = '') {
  const trimmed = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];

  if (filename.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed.customers) ? parsed.customers : [];
    return arr.map((r) => ({
      name: r.name || r['الاسم'] || '',
      phone: r.phone || r['الجوال'] || r['رقم الجوال'] || '',
      area: r.area || r['الحارة'] || r['المنطقة'] || r['الحارة / المنطقة'] || '',
      address: r.address || r['العنوان'] || '',
      mapsUrl: r.mapsUrl || r.maps_url || r['الخريطة'] || '',
      ordersCount: Number(r.ordersCount ?? r.orders_count ?? r['عدد الطلبات'] ?? 0) || 0,
      orderTotal: Number(r.totalSpent ?? r.total_spent ?? r['إجمالي المشتريات'] ?? 0) || 0,
      notes: r.notes || r['ملاحظات'] || '',
    }));
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = header.some((h) =>
    ['name', 'phone', 'area', 'الاسم', 'الجوال', 'رقم الجوال', 'الحارة', 'المنطقة', 'الحارة / المنطقة'].includes(h)
  );
  const startIdx = hasHeader ? 1 : 0;

  const findCol = (aliases, fallbackIdx) => {
    if (!hasHeader) return fallbackIdx;
    const found = header.findIndex((h) => aliases.some((a) => h.includes(a)));
    return found >= 0 ? found : -1;
  };

  const cName = findCol(['الاسم', 'name'], 0);
  const cPhone = findCol(['الجوال', 'phone', 'mobile', 'tel'], 1);
  const cArea = findCol(['الحارة', 'المنطقة', 'area', 'neighborhood'], 2);
  const cAddr = findCol(['العنوان', 'address'], 3);
  const cOrders = findCol(['الطلبات', 'orders'], 4);
  const cSpent = findCol(['المشتريات', 'الإجمالي', 'spent', 'total'], 5);
  const cNotes = findCol(['ملاحظات', 'notes'], 6);

  const rows = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const getVal = (idx) => (idx >= 0 && idx < cols.length ? cols[idx] : '');
    const name = getVal(cName);
    const phone = getVal(cPhone);
    const area = getVal(cArea);
    const address = getVal(cAddr);
    if (!name && !phone && !area && !address) continue;
    rows.push({
      name,
      phone,
      area,
      address,
      ordersCount: Number(getVal(cOrders)) || 0,
      orderTotal: Number(getVal(cSpent)) || 0,
      notes: getVal(cNotes),
    });
  }
  return rows;
}

export async function importCustomersList(rows = []) {
  let count = 0;
  for (const row of rows) {
    const res = await upsertCustomer({
      ...row,
      incrementOrder: false,
    });
    if (res) count += 1;
  }
  return count;
}

export function exportCustomersCsv(customers = []) {
  const escCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'الاسم',
    'الجوال',
    'الحارة / المنطقة',
    'العنوان',
    'عدد الطلبات',
    'إجمالي المشتريات',
    'آخر طلب',
    'ملاحظات',
  ];
  const rows = customers.map((c) => [
    c.name || '',
    c.phone || '',
    c.area || '',
    c.address || '',
    c.ordersCount || 0,
    c.totalSpent || 0,
    c.lastOrderMs ? new Date(c.lastOrderMs).toISOString().slice(0, 16).replace('T', ' ') : '',
    c.notes || '',
  ]);
  const csvContent =
    '\uFEFF' + [headers.map(escCsv).join(','), ...rows.map((r) => r.map(escCsv).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meem-customers-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCustomersJson(customers = []) {
  const blob = new Blob([JSON.stringify(customers, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `meem-customers-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
