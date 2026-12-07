import { SITE_DATA_BASE } from './analytics';

let settingsRecordId = null;
const itemRecordIds = new Map();

const MEDIA_REF_PREFIX = 'sitedata-media:';
const CHUNK_SIZE = 12000;
const mediaCache = new Map(); // mediaId -> full dataUrl
const dataUrlToMediaId = new Map(); // full dataUrl -> mediaId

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

async function uploadMediaDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return dataUrl;
  }
  if (dataUrlToMediaId.has(dataUrl)) {
    return `${MEDIA_REF_PREFIX}${dataUrlToMediaId.get(dataUrl)}`;
  }

  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  const mimeType = (match?.[1] || 'image/jpeg').slice(0, 40);
  const b64 = match?.[2] || dataUrl.split(',')[1] || '';
  if (!b64) return dataUrl;

  const chunks = [];
  for (let i = 0; i < b64.length && chunks.length < 30; i += CHUNK_SIZE) {
    chunks.push(b64.slice(i, i + CHUNK_SIZE));
  }
  if (chunks.length === 0) return dataUrl;

  const mediaId = `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const totalChunks = chunks.length;

  for (let start = 0; start < chunks.length; start += 4) {
    const batch = chunks.slice(start, start + 4);
    const responses = await Promise.all(
      batch.map((chunkData, offset) =>
        fetch(`${SITE_DATA_BASE}/media_chunks`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': makeIdempotencyKey(),
          },
          body: JSON.stringify({
            media_id: mediaId,
            chunk_index: start + offset,
            total_chunks: totalChunks,
            mime_type: mimeType,
            chunk_data: chunkData,
          }),
        })
      )
    );
    for (const r of responses) {
      if (!r.ok) {
        throw new Error(`Chunk upload failed: ${r.status}`);
      }
    }
  }

  mediaCache.set(mediaId, dataUrl);
  dataUrlToMediaId.set(dataUrl, mediaId);
  return `${MEDIA_REF_PREFIX}${mediaId}`;
}

function reassembleMediaChunks(chunkRecords = []) {
  const groups = new Map();
  for (const rec of chunkRecords) {
    const d = rec?.data;
    if (!d?.media_id || typeof d.chunk_data !== 'string') continue;
    if (!groups.has(d.media_id)) groups.set(d.media_id, []);
    groups.get(d.media_id).push(d);
  }

  const result = new Map();
  for (const [mediaId, parts] of groups.entries()) {
    const expectedTotal = Number(parts[0]?.total_chunks) || parts.length;
    parts.sort((a, b) => (Number(a.chunk_index) || 0) - (Number(b.chunk_index) || 0));
    if (parts.length < expectedTotal) continue;
    const joined = parts.map((p) => p.chunk_data).join('');
    const mime = parts[0]?.mime_type || 'image/jpeg';
    const dataUrl = `data:${mime};base64,${joined}`;
    result.set(mediaId, dataUrl);
    mediaCache.set(mediaId, dataUrl);
    dataUrlToMediaId.set(dataUrl, mediaId);
  }
  return result;
}

function resolveMediaRef(val, mediaMap) {
  if (typeof val !== 'string' || !val.startsWith(MEDIA_REF_PREFIX)) return val;
  const mediaId = val.slice(MEDIA_REF_PREFIX.length);
  return mediaMap.get(mediaId) || mediaCache.get(mediaId) || val;
}

function resolveItemMediaRefs(item, mediaMap) {
  if (!item || typeof item !== 'object') return item;
  const resolved = { ...item };
  if (typeof resolved.image === 'string') {
    resolved.image = resolveMediaRef(resolved.image, mediaMap);
  }
  if (Array.isArray(resolved.variants)) {
    resolved.variants = resolved.variants.map((v) =>
      v && typeof v.image === 'string'
        ? { ...v, image: resolveMediaRef(v.image, mediaMap) }
        : v
    );
  }
  return resolved;
}

async function prepareRemoteItemPayload(item) {
  const clean = { ...item };
  if (typeof clean.image === 'string' && clean.image.startsWith('data:image/')) {
    clean.image = await uploadMediaDataUrl(clean.image);
  }
  if (Array.isArray(clean.variants)) {
    clean.variants = await Promise.all(
      clean.variants.map(async (v) => {
        if (v && typeof v.image === 'string' && v.image.startsWith('data:image/')) {
          const ref = await uploadMediaDataUrl(v.image);
          return { ...v, image: ref };
        }
        return v;
      })
    );
  }
  return clean;
}

export async function fetchSiteConfig(defaultItems = []) {
  try {
    const [settingsRes, itemRecords, chunkRecords] = await Promise.all([
      fetch(`${SITE_DATA_BASE}/store_settings?limit=10`, { cache: 'no-store' }),
      fetchAllRecords('menu_items', 15),
      fetchAllRecords('media_chunks', 30).catch(() => []),
    ]);

    if (!settingsRes.ok) throw new Error('store_settings fetch failed');
    const settingsJson = await settingsRes.json();
    const settingsList = Array.isArray(settingsJson.records) ? settingsJson.records : [];
    const mainRecord =
      settingsList.find((r) => r?.data?.setting_key === 'main') || settingsList[0] || null;

    if (mainRecord?.id) {
      settingsRecordId = mainRecord.id;
    }

    const mediaMap = reassembleMediaChunks(chunkRecords);

    itemRecordIds.clear();
    const remoteItemMap = new Map();
    for (const rec of itemRecords) {
      const key = rec?.data?.item_key || rec?.data?.payload?.id;
      if (key && rec?.data?.payload) {
        itemRecordIds.set(key, rec.id);
        remoteItemMap.set(key, resolveItemMediaRefs(rec.data.payload, mediaMap));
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
      tasks.push(
        (async () => {
          const cleanPayload = await prepareRemoteItemPayload(nextItem);
          const recordBody = {
            item_key: itemKey,
            payload: cleanPayload,
            updated_ms: Date.now(),
          };

          const existingRecordId = itemRecordIds.get(itemKey);
          if (existingRecordId) {
            const res = await fetch(
              `${SITE_DATA_BASE}/menu_items/${encodeURIComponent(existingRecordId)}`,
              {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(recordBody),
              }
            );
            if (res.ok || res.status !== 404) return;
            itemRecordIds.delete(itemKey);
          }

          const createRes = await fetch(`${SITE_DATA_BASE}/menu_items`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Idempotency-Key': makeIdempotencyKey(),
            },
            body: JSON.stringify(recordBody),
          });
          if (createRes.ok) {
            const json = await createRes.json();
            if (json?.record?.id) itemRecordIds.set(itemKey, json.record.id);
          }
        })().catch(() => {})
      );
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
    const [settingsRecords, itemRecords, mediaRecords] = await Promise.all([
      fetchAllRecords('store_settings', 5),
      fetchAllRecords('menu_items', 15),
      fetchAllRecords('media_chunks', 30).catch(() => []),
    ]);
    settingsRecordId = null;
    itemRecordIds.clear();
    mediaCache.clear();
    dataUrlToMediaId.clear();

    const deletes = [
      ...settingsRecords.map((r) => ({ col: 'store_settings', id: r.id })),
      ...itemRecords.map((r) => ({ col: 'menu_items', id: r.id })),
      ...mediaRecords.map((r) => ({ col: 'media_chunks', id: r.id })),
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
