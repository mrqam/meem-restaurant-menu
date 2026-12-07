import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = process.env.PORT || 3000;
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12MB

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

const { Pool } = pg;
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : null;

const memoryStore = new Map();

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
  };
}

async function initDb() {
  if (!pool) {
    console.log('DATABASE_URL not set; running with in-memory fallback.');
    return;
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS meem_kv (
      key TEXT PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);
  console.log('Connected to Postgres and verified meem_kv table.');
}

async function getKv(key, fallback) {
  if (!pool) {
    return memoryStore.has(key) ? memoryStore.get(key) : fallback;
  }
  const { rows } = await pool.query('SELECT value FROM meem_kv WHERE key = $1', [key]);
  return rows[0]?.value ?? fallback;
}

async function setKv(key, value) {
  if (!pool) {
    memoryStore.set(key, value);
    return;
  }
  await pool.query(
    `INSERT INTO meem_kv (key, value, updated_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)]
  );
}

let analyticsQueue = Promise.resolve();
function enqueueAnalyticsMutation(fn) {
  const next = analyticsQueue.then(fn, fn);
  analyticsQueue = next.catch(() => {});
  return next;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeAnalytics(raw) {
  const base = createEmptyAnalytics();
  return {
    ...base,
    ...(raw || {}),
    dailyVisits: raw?.dailyVisits || {},
    productStats: raw?.productStats || {},
    orderModes: { ...base.orderModes, ...(raw?.orderModes || {}) },
    paymentMethods: { ...base.paymentMethods, ...(raw?.paymentMethods || {}) },
    completedOrders: Array.isArray(raw?.completedOrders) ? raw.completedOrders : [],
    abandonedCarts: Array.isArray(raw?.abandonedCarts) ? raw.abandonedCarts : [],
  };
}

async function applyAnalyticsEvent(body) {
  const { type, payload = {} } = body || {};
  return enqueueAnalyticsMutation(async () => {
    const data = normalizeAnalytics(await getKv('analytics', null));
    const today = new Date().toISOString().slice(0, 10);

    if (type === 'visit') {
      data.totalVisits += 1;
      data.dailyVisits[today] = (data.dailyVisits[today] || 0) + 1;
    } else if (type === 'menu_open') {
      data.menuOpens += 1;
    } else if (type === 'cart_open') {
      data.cartOpens += 1;
    } else if (type === 'product_view' && payload.id) {
      const prev = data.productStats[payload.id] || {
        id: payload.id,
        nameAr: payload.nameAr || payload.id,
        views: 0,
        added: 0,
        ordered: 0,
      };
      data.productStats[payload.id] = {
        ...prev,
        nameAr: payload.nameAr || prev.nameAr,
        views: prev.views + 1,
      };
    } else if (type === 'add_to_cart') {
      const qty = Number(payload.qty) || 1;
      data.totalAddToCart += qty;
      if (payload.id) {
        const prev = data.productStats[payload.id] || {
          id: payload.id,
          nameAr: payload.nameAr || payload.id,
          views: 0,
          added: 0,
          ordered: 0,
        };
        data.productStats[payload.id] = {
          ...prev,
          nameAr: payload.nameAr || prev.nameAr,
          added: prev.added + qty,
        };
      }
    } else if (type === 'cart_abandoned' && payload.sessionId && payload.itemsCount > 0) {
      const record = {
        id: payload.sessionId,
        timestamp: Date.now(),
        total: Number(payload.total) || 0,
        itemsCount: Number(payload.itemsCount) || 0,
        itemsSummary: payload.itemsSummary || '',
      };
      const filtered = data.abandonedCarts.filter((c) => c.id !== payload.sessionId);
      data.abandonedCarts = [record, ...filtered].slice(0, 50);
    } else if (type === 'order_completed') {
      if (payload.sessionId) {
        data.abandonedCarts = data.abandonedCarts.filter((c) => c.id !== payload.sessionId);
      }
      if (payload.orderMode === 'pickup') data.orderModes.pickup += 1;
      else data.orderModes.delivery += 1;

      if (payload.paymentMethod === 'cash') data.paymentMethods.cash += 1;
      else if (payload.paymentMethod === 'split') data.paymentMethods.split += 1;
      else data.paymentMethods.card += 1;

      if (Array.isArray(payload.items)) {
        payload.items.forEach((entry) => {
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
      }

      const orderRecord = {
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        total: Number(payload.total) || 0,
        itemsCount: Number(payload.itemsCount) || 0,
        orderMode: payload.orderMode || 'delivery',
        paymentMethod: payload.paymentMethod || 'card',
        itemsSummary: payload.itemsSummary || '',
      };
      data.completedOrders = [orderRecord, ...data.completedOrders].slice(0, 50);
    }

    await setKv('analytics', data);
    return data;
  });
}

function buildMetaHtml(rawHtml, req, isAdmin) {
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  const origin = `${proto}://${host}`;

  const meta = isAdmin
    ? {
        title: 'لوحة تحكم الإدارة | مطعم ميم (MEEM)',
        desc: 'بوابة إدارة مطعم ميم — تعديل الأصناف والأسعار والفروع وإعدادات المتجر (خاصة بصاحب العمل).',
        image: `${origin}/og-admin.png`,
        url: `${origin}/admin`,
      }
    : {
        title: 'مطعم ميم | MEEM — المنيو الرسمي',
        desc: 'اطلب الآن من منيو مطعم ميم — بيتزا طازجة، شاورما على الصاج، برجر كرسبي، كودو، بروستد وفطائر ساخنة.',
        image: `${origin}/og-logo.png`,
        url: `${origin}/`,
      };

  return rawHtml
    .replace(/<title>.*?<\/title>/i, `<title>${meta.title}</title>`)
    .replace(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${meta.desc}" />`)
    .replace(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${meta.title}" />`)
    .replace(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${meta.desc}" />`)
    .replace(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${meta.image}" />`)
    .replace(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${meta.url}" />`)
    .replace(/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${meta.title}" />`)
    .replace(/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${meta.desc}" />`)
    .replace(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${meta.image}" />`);
}

const server = http.createServer(async (req, res) => {
  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath.startsWith('/api/')) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      if (reqPath === '/api/health' && req.method === 'GET') {
        sendJson(res, 200, { ok: true, db: pool ? 'postgres' : 'memory' });
        return;
      }

      if (reqPath === '/api/analytics' && req.method === 'GET') {
        const data = normalizeAnalytics(await getKv('analytics', null));
        sendJson(res, 200, data);
        return;
      }

      if (reqPath === '/api/analytics/event' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const updated = await applyAnalyticsEvent(body);
        sendJson(res, 200, { ok: true, analytics: updated });
        return;
      }

      if (reqPath === '/api/analytics/reset' && req.method === 'POST') {
        const empty = await enqueueAnalyticsMutation(async () => {
          const fresh = createEmptyAnalytics();
          await setKv('analytics', fresh);
          return fresh;
        });
        sendJson(res, 200, empty);
        return;
      }

      if (reqPath === '/api/config' && req.method === 'GET') {
        const config = await getKv('store_config', null);
        sendJson(res, 200, { config });
        return;
      }

      if (reqPath === '/api/config' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const cfg = body?.config !== undefined ? body.config : body;
        await setKv('store_config', cfg);
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
      return;
    } catch (err) {
      console.error('API error:', err);
      sendJson(res, 500, { error: err.message || 'Internal error' });
      return;
    }
  }

  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath);

  if (reqPath !== '/' && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const ext = path.extname(candidate).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(candidate).pipe(res);
    return;
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  fs.readFile(indexPath, 'utf8', (err, html) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Server error');
      return;
    }
    const isAdmin = reqPath.replace(/\/+$/, '') === '/admin';
    const finalHtml = buildMetaHtml(html, req, isAdmin);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(finalHtml);
  });
});

initDb()
  .catch((err) => {
    console.error('DB init warning:', err.message);
  })
  .finally(() => {
    server.listen(PORT, () => {
      console.log(`MEEM server listening on port ${PORT}`);
    });
  });
