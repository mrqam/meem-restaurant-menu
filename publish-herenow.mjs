import fs from 'fs';
import os from 'os';
import path from 'path';

const DIST_DIR = path.resolve('dist');
const SLUG_FILE = path.resolve('.herenow-slug');

function loadApiKey() {
  const credPath = path.join(os.homedir(), '.herenow', 'credentials');
  if (!fs.existsSync(credPath)) return null;
  const raw = fs.readFileSync(credPath, 'utf8').trim();
  try {
    const parsed = JSON.parse(raw);
    return parsed.apiKey || parsed.token || parsed.key || null;
  } catch {
    return raw || null;
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html': return 'text/html; charset=utf-8';
    case '.css': return 'text/css';
    case '.js': return 'application/javascript';
    case '.json': return 'application/json';
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.svg': return 'image/svg+xml';
    case '.webp': return 'image/webp';
    case '.woff2': return 'font/woff2';
    case '.pdf': return 'application/pdf';
    case '.ico': return 'image/x-icon';
    default: return 'application/octet-stream';
  }
}

function getAllFiles(dir, base = '') {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const relPath = path.join(base, file).replace(/\\/g, '/');
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getAllFiles(fullPath, relPath));
    } else {
      results.push({
        fullPath,
        path: relPath,
        size: stat.size,
        contentType: getMimeType(fullPath),
      });
    }
  }
  return results;
}

function prepareHtmlFiles(origin) {
  const mainHtmlPath = path.join(DIST_DIR, 'index.html');
  const adminDir = path.join(DIST_DIR, 'admin');
  fs.mkdirSync(adminDir, { recursive: true });
  let rawHtml = fs.readFileSync(mainHtmlPath, 'utf8');

  if (origin) {
    const cleanOrigin = origin.replace(/\/+$/, '');
    rawHtml = rawHtml
      .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${cleanOrigin}/" />`)
      .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i, `<meta property="og:image" content="${cleanOrigin}/og-logo.png" />`)
      .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i, `<meta name="twitter:image" content="${cleanOrigin}/og-logo.png" />`);
    fs.writeFileSync(mainHtmlPath, rawHtml, 'utf8');
  }

  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const adminTitle = 'لوحة تحكم الإدارة | مطعم ميم (MEEM)';
  const adminDesc =
    'بوابة إدارة مطعم ميم — تعديل الأصناف والأسعار والفروع وإعدادات المتجر (خاصة بصاحب العمل).';
  const adminImg = cleanOrigin ? `${cleanOrigin}/og-admin.png` : '/og-admin.png';
  const adminUrl = cleanOrigin ? `${cleanOrigin}/admin/` : '/admin/';

  const adminHtml = rawHtml
    .replace(/<title>.*?<\/title>/i, `<title>${adminTitle}</title>`)
    .replace(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${adminDesc}" />`)
    .replace(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${adminTitle}" />`)
    .replace(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${adminDesc}" />`)
    .replace(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${adminImg}" />`)
    .replace(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${adminUrl}" />`)
    .replace(/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${adminTitle}" />`)
    .replace(/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${adminDesc}" />`)
    .replace(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${adminImg}" />`);

  fs.writeFileSync(path.join(adminDir, 'index.html'), adminHtml, 'utf8');

  // Ensure .herenow/data.json is always copied into dist (Vite may skip dot-directories in public/)
  const srcDataManifest = path.resolve('public', '.herenow', 'data.json');
  if (fs.existsSync(srcDataManifest)) {
    const destDataDir = path.join(DIST_DIR, '.herenow');
    fs.mkdirSync(destDataDir, { recursive: true });
    fs.copyFileSync(srcDataManifest, path.join(destDataDir, 'data.json'));
  }

  // Also copy .herenow/proxy.json when configured for Meta WhatsApp Cloud API
  const srcProxyManifest = path.resolve('public', '.herenow', 'proxy.json');
  if (fs.existsSync(srcProxyManifest)) {
    const destDataDir = path.join(DIST_DIR, '.herenow');
    fs.mkdirSync(destDataDir, { recursive: true });
    fs.copyFileSync(srcProxyManifest, path.join(destDataDir, 'proxy.json'));
  }
}

async function deployOnce(apiKey, existingSlug) {
  const files = getAllFiles(DIST_DIR);
  const manifest = {
    files: files.map((f) => ({ path: f.path, size: f.size, contentType: f.contentType })),
    spaMode: true,
  };

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const endpoint = existingSlug
    ? `https://here.now/api/v1/publish/${existingSlug}`
    : 'https://here.now/api/v1/publish';
  const method = existingSlug ? 'PUT' : 'POST';

  const initRes = await fetch(endpoint, {
    method,
    headers,
    body: JSON.stringify(manifest),
  });

  if (!initRes.ok) {
    const errorText = await initRes.text();
    throw new Error(`Publish failed (${method} ${endpoint}): ${initRes.status}\n${errorText}`);
  }

  const initData = await initRes.json();
  const uploads = initData.upload?.uploads || [];
  const versionId = initData.upload?.versionId;
  const finalizeUrl = initData.upload?.finalizeUrl;

  for (const u of uploads) {
    const localFile = files.find((f) => f.path === u.path);
    if (!localFile) throw new Error(`Missing local file: ${u.path}`);
    const fileBuf = fs.readFileSync(localFile.fullPath);
    let ok = false;
    let lastStatus = 0;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const putRes = await fetch(u.url, {
        method: 'PUT',
        headers: { 'Content-Type': localFile.contentType },
        body: fileBuf,
      });
      if (putRes.ok) {
        ok = true;
        break;
      }
      lastStatus = putRes.status;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
    if (!ok) throw new Error(`Failed upload ${u.path}: ${lastStatus}`);
  }

  const finHeaders = { 'Content-Type': 'application/json' };
  if (apiKey) finHeaders['Authorization'] = `Bearer ${apiKey}`;
  const finalizeRes = await fetch(finalizeUrl, {
    method: 'POST',
    headers: finHeaders,
    body: JSON.stringify({ versionId }),
  });
  if (!finalizeRes.ok) {
    const finErr = await finalizeRes.text();
    throw new Error(`Finalize failed: ${finalizeRes.status}\n${finErr}`);
  }
  const finalizeData = await finalizeRes.json().catch(() => ({}));
  if (Array.isArray(finalizeData?.warnings) && finalizeData.warnings.length > 0) {
    console.warn('⚠️ here.now finalize warnings:', JSON.stringify(finalizeData.warnings, null, 2));
  }
  if (finalizeData?.proxyRoutesPendingEnable) {
    console.warn('⚠️ Proxy routes require one-time Enable in here.now dashboard Manage panel.');
  }

  return initData;
}

async function publish() {
  const apiKey = loadApiKey();
  console.log(apiKey ? '🔐 Using authenticated here.now account (permanent)' : '⚠️ Anonymous publish');

  let slug = fs.existsSync(SLUG_FILE) ? fs.readFileSync(SLUG_FILE, 'utf8').trim() : '';

  if (!slug) {
    prepareHtmlFiles('');
    const first = await deployOnce(apiKey, null);
    slug = first.slug;
    fs.writeFileSync(SLUG_FILE, slug, 'utf8');
  }

  const origin = `https://${slug}.here.now`;
  prepareHtmlFiles(origin);
  console.log(`🔄 Updating ${origin} with absolute WhatsApp OG URLs...`);
  const finalData = await deployOnce(apiKey, slug);

  console.log('\n🎉 Permanent deployment finalized!');
  console.log(`LIVE_URL=${finalData.siteUrl || origin + '/'}`);
  if (finalData.claimUrl) console.log(`CLAIM_URL=${finalData.claimUrl}`);
}

publish().catch((err) => {
  console.error('❌ Error during publishing:', err);
  process.exit(1);
});
