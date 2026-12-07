import { SITE_DATA_BASE } from './analytics';

let settingsRecordId = null;
const itemRecordIds = new Map();

function makeIdempotencyKey() {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `cfg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function fetchAllRecords(collection, maxPages = 15) {
  const all = [];
  let cursor = '';
  for (let page = 0; page < maxPages; page += 1) {
    const qs = cursor
      ? `?limit=100&cursor=${encodeURIComponent(cursor)}`
      : '?limit=100';
    const res = await fetch(`${SITE_DATA_BASE}/${collection}${qs}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Site Data error ${res.status}`);
    const json = await res.json();
    const batch = Array.isArray(json.records) ? json.records : [];
    all.push(...batch);
    if (!json.nextCursor || batch.length === 0) break;
    cursor = json.nextCursor;
  }
  return all;
}

function jsonByteLength(obj) {
  try {
    return new TextEncoder().encode(JSON.stringify(obj)).length;
  } catch {
    return JSON.stringify(obj).length * 2;
  }
}

function sanitizeItemPayload(item, prevItem) {
  const clean = { ...item };
  const wrapper = {
    item_key: String(clean.id || '').slice(0, 80),
    payload: clean,
    updated_ms: Date.now(),
  };
  if (jsonByteLength(wrapper) <= 14500) {
    return clean;
  }

  // Strip oversized inline base64 data URIs so Site Data 16 KB record limit is never exceeded
  if (typeof clean.image === 'string' && clean.image.startsWith('data:') && clean.image.length > 1000) {
    clean.image =
      prevItem?.image && !prevItem.image.startsWith('data:') ? prevItem.image : '';
  }
  if (clean.variantImages && typeof clean.variantImages === 'object') {
    const nextVarImgs = {};
    for (const [k, v] of Object.entries(clean.variantImages)) {
      if (typeof v === 'string' && v.startsWith('data:') && v.length > 1000) {
        const prevVal = prevItem?.variantImages?.[k];
        nextVarImgs[k] = prevVal && !prevVal.startsWith('data:') ? prevVal : '';
      } else {
        nextVarImgs[k] = v;
      }
    }
    clean.variantImages = nextVarImgs;
  }
  return clean;
}

export async function fetchSiteConfig(defaultItems = []) {
  try {
    const [settingsRes, itemRecords] = await Promise.all([
      fetch(`${SITE_DATA_BASE}/store_settings?limit=10`, { cache: 'no-store' }),
      fetchAllRecords('menu_items', 15),
    ]);

    if (!settingsRes.ok) throw new Error('store_settings fetch failed');
    const settingsJson = await settingsRes.json();
    const settingsList = Array.isArray(settingsJson.records) ? settingsJson.records : [];
    const mainRecord =
      settingsList.find((r) => r?.data?.setting_key === 'main') || settingsList[0] || null;

    if (mainRecord?.id) {
      settingsRecordId = mainRecord.id;
    }

    itemRecordIds.clear();
    const remoteItemMap = new Map();
    for (const rec of itemRecords) {
      const key = rec?.data?.item_key || rec?.data?.payload?.id;
      if (key && rec?.data?.payload) {
        itemRecordIds.set(key, rec.id);
        remoteItemMap.set(key, rec.data.payload);
      }
    }

    if (!mainRecord && remoteItemMap.size === 0) {
      return null;
    }

    const s = mainRecord?.data || {};
    const defaultMap = new Map(defaultItems.map((it) => [it.id, it]));
    let mergedItems = null;

    if (Array.isArray(s.item_order) && s.item_order.length > 0) {
      const ordered = [];
      const seen = new Set();
      for (const id of s.item_order) {
        if (seen.has(id)) continue;
        const resolved = remoteItemMap.get(id) || defaultMap.get(id);
        if (resolved) {
          ordered.push(resolved);
          seen.add(id);
        }
      }
      for (const [id, payload] of remoteItemMap.entries()) {
        if (!seen.has(id)) {
          ordered.push(payload);
          seen.add(id);
        }
      }
      mergedItems = ordered;
    } else if (remoteItemMap.size > 0) {
      const seen = new Set();
      const combined = defaultItems.map((it) => {
        seen.add(it.id);
        return remoteItemMap.get(it.id) || it;
      });
      for (const [id, payload] of remoteItemMap.entries()) {
        if (!seen.has(id)) {
          combined.push(payload);
        }
      }
      mergedItems = combined;
    }

    const remoteBranches = Array.isArray(s.branches?.list)
      ? s.branches.list
      : Array.isArray(s.branches)
      ? s.branches
      : undefined;

    return {
      theme: s.theme || undefined,
      appearance: s.appearance || undefined,
      deliverySettings: s.delivery_settings || undefined,
      branches: remoteBranches,
      adminPassword:
        typeof s.admin_password === 'string' && s.admin_password.length > 0
          ? s.admin_password
          : undefined,
      items: mergedItems || undefined,
    };
  } catch {
    return null;
  }
}

export async function syncSettingsToSiteData(config) {
  if (!config) return;
  try {
    const body = {
      setting_key: 'main',
      updated_ms: Date.now(),
    };
    if (config.theme) body.theme = config.theme;
    if (config.appearance) body.appearance = config.appearance;
    if (config.deliverySettings) body.delivery_settings = config.deliverySettings;
    if (Array.isArray(config.branches)) body.branches = { list: config.branches };
    if (typeof config.adminPassword === 'string' && config.adminPassword.length > 0) {
      body.admin_password = config.adminPassword.slice(0, 80);
    }
    if (Array.isArray(config.items)) {
      body.item_order = config.items.map((it) => it.id).filter(Boolean);
    }

    if (!settingsRecordId) {
      const probe = await fetch(`${SITE_DATA_BASE}/store_settings?limit=10`, { cache: 'no-store' });
      if (probe.ok) {
        const probeJson = await probe.json();
        const found = (probeJson.records || []).find((r) => r?.data?.setting_key === 'main');
        if (found?.id) settingsRecordId = found.id;
      }
    }

    if (settingsRecordId) {
      const res = await fetch(
        `${SITE_DATA_BASE}/store_settings/${encodeURIComponent(settingsRecordId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      );
      if (res.ok) return;
      if (res.status === 404) settingsRecordId = null;
    }

    const createRes = await fetch(`${SITE_DATA_BASE}/store_settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': makeIdempotencyKey(),
      },
      body: JSON.stringify(body),
    });
    if (createRes.ok) {
      const created = await createRes.json();
      if (created?.record?.id) settingsRecordId = created.record.id;
    }
  } catch {
    // ignore network errors
  }
}

export async function syncItemsDiffToSiteData(prevItems = [], nextItems = [], fullConfig = null) {
  try {
    const prevMap = new Map(prevItems.map((it) => [it.id, it]));
    const nextMap = new Map(nextItems.map((it) => [it.id, it]));
    const tasks = [];

    for (const nextItem of nextItems) {
      if (!nextItem?.id) continue;
      const prevItem = prevMap.get(nextItem.id);
      if (prevItem && JSON.stringify(prevItem) === JSON.stringify(nextItem)) {
        continue;
      }

      const itemKey = String(nextItem.id).slice(0, 80);
      const cleanPayload = sanitizeItemPayload(nextItem, prevItem);
      const recordBody = {
        item_key: itemKey,
        payload: cleanPayload,
        updated_ms: Date.now(),
      };

      const existingRecordId = itemRecordIds.get(itemKey);
      if (existingRecordId) {
        tasks.push(
          fetch(`${SITE_DATA_BASE}/menu_items/${encodeURIComponent(existingRecordId)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(recordBody),
          }).catch(() => {})
        );
      } else {
        tasks.push(
          fetch(`${SITE_DATA_BASE}/menu_items`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': makeIdempotencyKey(),
            },
            body: JSON.stringify(recordBody),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((json) => {
              if (json?.record?.id) itemRecordIds.set(itemKey, json.record.id);
            })
            .catch(() => {})
        );
      }
    }

    for (const prevItem of prevItems) {
      if (!prevItem?.id || nextMap.has(prevItem.id)) continue;
      const existingRecordId = itemRecordIds.get(prevItem.id);
      if (existingRecordId) {
        itemRecordIds.delete(prevItem.id);
        tasks.push(
          fetch(`${SITE_DATA_BASE}/menu_items/${encodeURIComponent(existingRecordId)}`, {
            method: 'DELETE',
          }).catch(() => {})
        );
      }
    }

    if (fullConfig) {
      tasks.push(syncSettingsToSiteData(fullConfig));
    }
    await Promise.all(tasks);
  } catch {
    // ignore network errors
  }
}

export async function resetSiteConfig() {
  try {
    const [settingsRecords, itemRecords] = await Promise.all([
      fetchAllRecords('store_settings', 5),
      fetchAllRecords('menu_items', 15),
    ]);
    settingsRecordId = null;
    itemRecordIds.clear();

    const deletes = [
      ...settingsRecords.map((r) => ({ col: 'store_settings', id: r.id })),
      ...itemRecords.map((r) => ({ col: 'menu_items', id: r.id })),
    ];

    for (let i = 0; i < deletes.length; i += 5) {
      const chunk = deletes.slice(i, i + 5);
      await Promise.all(
        chunk.map((d) =>
          fetch(`${SITE_DATA_BASE}/${d.col}/${encodeURIComponent(d.id)}`, {
            method: 'DELETE',
          }).catch(() => {})
        )
      );
    }
  } catch {
    // ignore network errors
  }
}
