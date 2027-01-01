// WhatsApp gateway for Meem restaurant.
// Links the restaurant WhatsApp number with a QR code (Baileys / WhatsApp Web),
// keeps the session on this machine, and sends messages on its own.
//
// Two jobs run here, not in the dashboard:
//   1. Cart reminders — reads abandoned carts from the site data and sends the reminder.
//   2. Campaigns — the dashboard posts a list of messages, this process sends them.
// So both keep working after the dashboard tab is closed.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import pino from 'pino';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from 'baileys';
import { createAnalyticsStore } from './analytics-store.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// On a hosted server DATA_DIR points at the permanent disk. Without it the files
// sit next to this script, like on the restaurant computer.
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT;
const AUTH_DIR = path.join(DATA_DIR, 'auth');
const LOG_FILE = path.join(DATA_DIR, 'sent-log.json');
// Optional password. When set, every route except /health needs it, so nobody who
// finds the public address can send messages from the restaurant number.
const GATEWAY_TOKEN = String(process.env.GATEWAY_TOKEN || '').trim();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 8787;
// Minimum time between two outgoing messages. A burst is the fastest way to get banned.
const SEND_GAP_MS = Number(process.env.SEND_GAP_MS) || 1800;
// The published site (or the local dev server) that holds settings, carts and customers.
const SITE_URL = String(process.env.SITE_URL || 'http://127.0.0.1:5199').replace(/\/+$/, '');
const SCHEDULER_ON = String(process.env.SCHEDULER || '1') !== '0';
const POLL_MINUTES = Math.max(1, Number(process.env.POLL_MINUTES) || 5);

const logger = pino({ level: process.env.LOG_LEVEL || 'warn' });
const analyticsStore = createAnalyticsStore({ dataDir: DATA_DIR, siteUrl: SITE_URL });

const state = {
  sock: null,
  connected: false,
  me: null,
  qrRaw: '',
  qrImage: '',
  qrAt: 0,
  lastError: '',
  starting: false,
  reconnectTimer: null,
  lastSendAt: 0,
  scheduler: {
    enabled: SCHEDULER_ON,
    siteUrl: SITE_URL,
    lastRunAt: 0,
    lastSent: 0,
    lastError: '',
    candidates: 0,
    nextRunAt: 0,
  },
  jobs: new Map(),
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00966')) digits = digits.slice(2);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
  if (digits.length < 10 || digits.length > 15) return '';
  return digits;
}

// ─────────── Send log (survives a restart) ───────────

let logCache = null;

async function readLog() {
  if (logCache) return logCache;
  try {
    const raw = await fs.readFile(LOG_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    logCache = Array.isArray(parsed) ? parsed : [];
  } catch {
    logCache = [];
  }
  return logCache;
}

async function appendLog(entry) {
  const list = await readLog();
  const record = {
    id: `gw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    source: 'gateway',
    ...entry,
  };
  logCache = [record, ...list].slice(0, 400);
  try {
    await fs.writeFile(LOG_FILE, JSON.stringify(logCache));
  } catch {
    // a broken log file must never stop a send
  }
  return record;
}

// ─────────── Site data ───────────

// Records come newest first. stopBeforeMs ends the read early, so the 5-minute
// poll never walks the whole history.
async function fetchSiteCollection(name, { maxPages = 40, stopBeforeMs = 0 } = {}) {
  const all = [];
  let cursor = '';
  for (let page = 0; page < maxPages; page += 1) {
    const qs = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : '?limit=100';
    const res = await fetch(`${SITE_URL}/.herenow/data/${name}${qs}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`site data ${name}: HTTP ${res.status}`);
    const body = await res.json();
    const batch = Array.isArray(body.records) ? body.records : [];
    all.push(...batch);
    if (!body.nextCursor || batch.length === 0) break;
    if (stopBeforeMs > 0) {
      const oldest = batch.reduce((min, rec) => {
        const ts = Number(rec?.data?.ts) || (rec.createdAt ? new Date(rec.createdAt).getTime() : 0);
        return ts > 0 && ts < min ? ts : min;
      }, Infinity);
      if (oldest < stopBeforeMs) break;
    }
    cursor = body.nextCursor;
  }
  return all;
}

const DEFAULT_TEMPLATES = {
  recovery:
    'أهلاً {{name}} 👋\nلاحظنا أنك تركت سلتك في مطعم ميم بدون إتمام الطلب.\n🛒 {{items}}\n💰 الإجمالي: {{total}} ﷼\n{{offer}}\nطلبك محفوظ، ونقدر نجهزه لك الآن.\nاطلب الآن: {{menuUrl}}',
  orderReply:
    'أهلاً بك في مطعم ميم 🟡\nتم استلام طلبك بنجاح، وجاري تجهيزه ومراجعته الآن.\nشكراً لاختيارك مطعم ميم!\nللاطلاع على المنيو: {{menuUrl}}',
  generalReply:
    'أهلاً بك في مطعم ميم 🟡\nشكراً لتواصلك معنا، سيتم الرد عليك في أقرب وقت.\nللطلب السريع من المنيو: {{menuUrl}}',
};

const DEFAULT_SETTINGS = {
  enabled: true,
  mode: 'gateway',
  recoveryEnabled: true,
  recoveryDelayMinutes: 20,
  recoveryCooldownHours: 168, // 1 full week (7 days) before re-reminding
  recoveryMaxPerRun: 10,
  discountEnabled: false,
  discountPercent: 10,
  discountCode: '',
  discountText: '',
  autoReplyEnabled: true,
  autoReplyOrderEnabled: true,
  autoReplyGeneralEnabled: false,
  autoReplyCooldownHours: 6,
  ownerAlertsEnabled: false,
  ownerAlertOrders: true,
  ownerAlertAbandoned: false,
  ownerPhone: '',
  templates: DEFAULT_TEMPLATES,
};

let settingsCache = { at: 0, value: null };
async function getSettingsCached(maxAgeMs = 60000) {
  if (settingsCache.value && Date.now() - settingsCache.at < maxAgeMs) {
    return settingsCache.value;
  }
  try {
    const fresh = await loadSettings();
    settingsCache = { at: Date.now(), value: fresh };
    return fresh;
  } catch {
    return settingsCache.value || DEFAULT_SETTINGS;
  }
}

const lastAutoReplyByJid = new Map();
const lastOrderReplyByJid = new Map();
const botSentIds = new Set();

const CHAT_ACTIVITY_FILE = path.join(DATA_DIR, 'chat-activity.json');
let chatActivityLoaded = false;
let chatActivitySaveTimer = null;
let chatActivity = {
  lastChatByPhone: {}, // normalized phone -> last human message timestamp (ms)
  lidToPhone: {}, // lid digits -> normalized phone
};

async function loadChatActivity() {
  if (chatActivityLoaded) return chatActivity;
  chatActivityLoaded = true;
  try {
    const raw = await fs.readFile(CHAT_ACTIVITY_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      chatActivity = {
        lastChatByPhone: parsed.lastChatByPhone || {},
        lidToPhone: parsed.lidToPhone || {},
      };
    }
  } catch {
    // file does not exist yet
  }
  return chatActivity;
}

function scheduleChatActivitySave() {
  if (chatActivitySaveTimer) return;
  chatActivitySaveTimer = setTimeout(async () => {
    chatActivitySaveTimer = null;
    try {
      const cutoff = Date.now() - 35 * 24 * 3600 * 1000;
      for (const [p, ts] of Object.entries(chatActivity.lastChatByPhone)) {
        if ((Number(ts) || 0) < cutoff) delete chatActivity.lastChatByPhone[p];
      }
      await fs.mkdir(DATA_DIR, { recursive: true }).catch(() => {});
      await fs.writeFile(CHAT_ACTIVITY_FILE, JSON.stringify(chatActivity), 'utf8');
    } catch {
      // ignore disk errors
    }
  }, 2000);
}

function markHumanChat(phone, ts = Date.now()) {
  const norm = normalizePhone(phone);
  if (!norm) return;
  if (!chatActivity.lastChatByPhone[norm] || ts > chatActivity.lastChatByPhone[norm]) {
    chatActivity.lastChatByPhone[norm] = ts;
    scheduleChatActivitySave();
  }
}

function jidUserDigits(jid) {
  return String(jid || '').split('@')[0].split(':')[0].replace(/[^\d]/g, '');
}

async function resolvePhoneFromMsg(msg) {
  await loadChatActivity();
  const key = msg?.key || {};
  const remoteJid = String(key.remoteJid || '');
  const isLid = remoteJid.endsWith('@lid');
  const lidDigits = isLid ? jidUserDigits(remoteJid) : '';

  const candidates = [
    key.remoteJidAlt,
    key.participantAlt,
    key.senderPn,
    !isLid ? remoteJid : '',
  ];
  for (const cand of candidates) {
    const digits = jidUserDigits(cand);
    const norm = normalizePhone(digits);
    if (norm && !String(cand || '').endsWith('@lid')) {
      if (lidDigits && chatActivity.lidToPhone[lidDigits] !== norm) {
        chatActivity.lidToPhone[lidDigits] = norm;
        scheduleChatActivitySave();
      }
      return { phone: norm, isRealPhone: true, replyJid: remoteJid };
    }
  }

  // Fallback 1: cached LID mapping
  if (lidDigits && chatActivity.lidToPhone[lidDigits]) {
    return { phone: chatActivity.lidToPhone[lidDigits], isRealPhone: true, replyJid: remoteJid };
  }

  // Fallback 2: Baileys signalRepository lidMapping (v7)
  if (isLid && state.sock?.signalRepository?.lidMapping?.getPNForLID) {
    try {
      const pnJid = await state.sock.signalRepository.lidMapping.getPNForLID(remoteJid);
      const norm = normalizePhone(jidUserDigits(pnJid));
      if (norm) {
        chatActivity.lidToPhone[lidDigits] = norm;
        scheduleChatActivitySave();
        return { phone: norm, isRealPhone: true, replyJid: remoteJid };
      }
    } catch {
      // ignore mapping errors
    }
  }

  // Unresolved LID — keep replyJid for replying, do not pretend LID is a phone
  return { phone: isLid ? `LID-${lidDigits}` : jidUserDigits(remoteJid), isRealPhone: false, replyJid: remoteJid };
}

function extractIncomingText(msg) {
  const m = msg?.message;
  if (!m) return '';
  return String(
    m.conversation ||
      m.extendedTextMessage?.text ||
      m.imageMessage?.caption ||
      m.videoMessage?.caption ||
      m.documentMessage?.caption ||
      ''
  ).trim();
}

function isOrderMessage(msg, text) {
  const t = String(text || '');
  const hasLocation = Boolean(msg?.message?.locationMessage || msg?.message?.liveLocationMessage);
  const hasOrderWords = /طلب\s*جديد|الإجمالي|الاجمالي|سلة|موقع\s*التوصيل|طريقة\s*الدفع|order|total|maps\.google|google\.com\/maps/i.test(
    t
  );
  return hasOrderWords || (hasLocation && t.length > 0);
}

async function handleIncomingMessage(msg) {
  try {
    if (!msg?.key) return;
    const jid = String(msg.key.remoteJid || '');
    if (!jid || jid.endsWith('@g.us') || jid.endsWith('@newsletter') || jid === 'status@broadcast') {
      return;
    }

    const msgId = String(msg.key.id || '');
    const msgTsMs = (Number(msg.messageTimestamp) || 0) * 1000 || Date.now();
    const resolved = await resolvePhoneFromMsg(msg);
    const senderPhone = resolved.phone;

    // Record human chat activity for BOTH customer messages AND manual owner replies
    // (including 'append' events emitted when the owner replies from the phone app!).
    if (msg.key.fromMe) {
      if (msgId && botSentIds.has(msgId)) return;
      if (resolved.isRealPhone) markHumanChat(senderPhone, msgTsMs);
      return;
    }
    if (resolved.isRealPhone) markHumanChat(senderPhone, msgTsMs);

    // Only auto-reply on live 'notify' messages (never on history 'append' sync)
    if (msg.__eventType && msg.__eventType !== 'notify') return;

    // Ignore old messages replayed on reconnect (older than 2 minutes)
    if (msgTsMs > 0 && Date.now() - msgTsMs > 2 * 60 * 1000) return;

    const settings = await getSettingsCached();
    if (!settings.enabled || (!settings.autoReplyEnabled && !settings.ownerAlertsEnabled)) return;

    const ownerPhone = normalizePhone(settings.ownerPhone || '');

    // Never auto-reply to the owner's own phone to prevent loops
    if (ownerPhone && resolved.isRealPhone && senderPhone === ownerPhone) return;

    const text = extractIncomingText(msg);
    const hasLocation = Boolean(msg?.message?.locationMessage || msg?.message?.liveLocationMessage);
    if (!text && !hasLocation) return;

    const looksLikeOrder = isOrderMessage(msg, text);
    const now = Date.now();
    const senderName = String(msg.pushName || '').trim() || 'عميل';

    if (looksLikeOrder) {
      // Deduplicate order replies within 30 minutes per sender so follow-up chats don't spam
      const prevOrderTs = lastOrderReplyByJid.get(jid) || 0;
      if (now - prevOrderTs < 30 * 60 * 1000) return;
      lastOrderReplyByJid.set(jid, now);

      if (settings.autoReplyEnabled && settings.autoReplyOrderEnabled) {
        const replyText = renderMessage(settings.templates?.orderReply || DEFAULT_TEMPLATES.orderReply, {
          name: senderName,
          menuUrl: SITE_URL,
          restaurant: 'مطعم ميم',
        });
        const res = await sendText({
          to: resolved.isRealPhone ? senderPhone : '',
          replyJid: resolved.replyJid,
          message: replyText,
        });
        await appendLog({
          kind: 'auto_reply_order',
          phone: senderPhone,
          name: senderName,
          message: replyText,
          status: res.status === 200 ? 'sent' : 'failed',
          error: res.status === 200 ? '' : res.body?.error || '',
        });
      }

      if (settings.ownerAlertsEnabled && settings.ownerAlertOrders && ownerPhone) {
        const snippet = (text || 'موقع جديد').slice(0, 600);
        const phoneLine = resolved.isRealPhone ? senderPhone : 'غير ظاهر (خصوصية واتساب)';
        const alertMsg = `🔔 طلب جديد وصل على واتساب المطعم\n👤 ${senderName}\n📱 ${phoneLine}\n\n${snippet}`;
        const alertRes = await sendText({ to: ownerPhone, message: alertMsg });
        await appendLog({
          kind: 'owner_alert',
          phone: ownerPhone,
          name: 'صاحب المطعم',
          message: alertMsg,
          status: alertRes.status === 200 ? 'sent' : 'failed',
          error: alertRes.status === 200 ? '' : alertRes.body?.error || '',
        });
      }
      return;
    }

    // General auto-reply (respects cooldown hours)
    if (settings.autoReplyEnabled && settings.autoReplyGeneralEnabled) {
      const cooldownMs = Math.max(1, Number(settings.autoReplyCooldownHours) || 6) * 3600 * 1000;
      const lastTs = lastAutoReplyByJid.get(jid) || 0;
      if (now - lastTs < cooldownMs) return;
      lastAutoReplyByJid.set(jid, now);

      const replyText = renderMessage(settings.templates?.generalReply || DEFAULT_TEMPLATES.generalReply, {
        name: senderName,
        menuUrl: SITE_URL,
        restaurant: 'مطعم ميم',
      });
      const res = await sendText({
        to: resolved.isRealPhone ? senderPhone : '',
        replyJid: resolved.replyJid,
        message: replyText,
      });
      await appendLog({
        kind: 'auto_reply_general',
        phone: senderPhone,
        name: senderName,
        message: replyText,
        status: res.status === 200 ? 'sent' : 'failed',
        error: res.status === 200 ? '' : res.body?.error || '',
      });
    }
  } catch (err) {
    console.error('[gateway] incoming message handler error:', err?.message || err);
  }
}

async function loadSettings() {
  const records = await fetchSiteCollection('store_settings', { maxPages: 3 });
  const main = records.find((r) => r?.data?.setting_key === 'main') || records[0];
  const saved = main?.data?.whatsapp || {};
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    templates: { ...DEFAULT_TEMPLATES, ...(saved.templates || {}) },
  };
}

// Same rules as the dashboard: a cart is abandoned only if the same session did not order.
function buildAbandonedCarts(records) {
  const ordered = [...records].reverse();
  const abandoned = new Map();
  const orderedSessions = new Set();
  const lastOrderBySession = new Map();
  const lastOrderByPhone = new Map();

  for (const rec of ordered) {
    const d = rec?.data || {};
    const type = d.event_type;
    const ts = Number(d.ts) || (rec.createdAt ? new Date(rec.createdAt).getTime() : Date.now());

    if (type === 'cart_abandoned') {
      const sid = String(d.session_id || rec.id);
      if (orderedSessions.has(sid)) continue;
      if ((Number(d.items_count) || 0) > 0) {
        abandoned.set(sid, {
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
      const sid = d.session_id ? String(d.session_id) : '';
      const phone = normalizePhone(d.customer_phone);
      if (sid) {
        const last = lastOrderBySession.get(sid);
        if (last && ts - last.ts <= 30 * 60 * 1000) continue;
        lastOrderBySession.set(sid, { ts });
        orderedSessions.add(sid);
        abandoned.delete(sid);
      }
      if (phone) {
        const total = Number(d.total) || 0;
        const last = lastOrderByPhone.get(phone);
        if (last && last.total === total && Math.abs(ts - last.ts) <= 5 * 60 * 1000) continue;
        lastOrderByPhone.set(phone, { ts, total });
        for (const [id, cart] of abandoned) {
          if (
            normalizePhone(cart.customerPhone) === phone &&
            (Number(cart.timestamp) || 0) <= ts + 10 * 60 * 1000
          ) {
            abandoned.delete(id);
          }
        }
      }
    }
  }
  return [...abandoned.values()].sort((a, b) => b.timestamp - a.timestamp);
}

function renderMessage(template, vars = {}) {
  return String(template || '')
    .replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const value = vars[key];
      return value === undefined || value === null ? '' : String(value);
    })
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildDiscountLine(s) {
  if (!s.discountEnabled) return '';
  if (s.discountText && String(s.discountText).trim()) return String(s.discountText).trim();
  const percent = Math.max(1, Math.min(90, Number(s.discountPercent) || 10));
  const code = String(s.discountCode || '').trim();
  return `🎁 خصم ${percent}٪ على طلبك القادم${code ? ` — كود: ${code}` : ''}`;
}

function buildRecoveryMessage(cart, s) {
  const qs = ['src=recovery'];
  if (s.discountEnabled && s.discountCode && String(s.discountCode).trim()) {
    qs.push(`code=${encodeURIComponent(String(s.discountCode).trim())}`);
  }
  const trackingUrl = `${SITE_URL}/?${qs.join('&')}`;
  return renderMessage(s.templates.recovery, {
    restaurant: 'مطعم ميم',
    menuUrl: trackingUrl,
    name: cart?.customerName || 'عميلنا',
    items: cart?.itemsSummary || '',
    total: Math.round(Number(cart?.total) || 0),
    offer: buildDiscountLine(s),
  });
}

// A cart older than this is left alone. A late reminder annoys the customer.
const CART_MAX_AGE_MS = 14 * 24 * 3600 * 1000;

function pickCandidates(carts, settings, log) {
  if (!settings.enabled || !settings.recoveryEnabled) return [];
  const delayMs = Math.max(0, Number(settings.recoveryDelayMinutes) || 0) * 60 * 1000;
  // Re-reminder cooldown: minimum 1 full week (168 hours) unless changed in settings
  const cooldownMs = Math.max(24, Number(settings.recoveryCooldownHours) || 168) * 3600 * 1000;
  const now = Date.now();

  // Count successful recovery reminders per cartId (max 2: initial + 1 re-reminder after 1 week)
  const remindersByCart = new Map(); // cartId -> { count, lastTs }
  const lastByPhone = new Map(); // phone -> latest non-failed recovery/campaign ts
  for (const e of log) {
    if (e.status === 'failed') continue;
    const ts = Number(e.ts) || 0;
    if (e.kind === 'recovery' && e.cartId) {
      const id = String(e.cartId);
      const prev = remindersByCart.get(id) || { count: 0, lastTs: 0 };
      remindersByCart.set(id, { count: prev.count + 1, lastTs: Math.max(prev.lastTs, ts) });
    }
    const norm = normalizePhone(e.phone);
    if (norm && e.kind === 'recovery') {
      if (!lastByPhone.has(norm) || ts > lastByPhone.get(norm)) lastByPhone.set(norm, ts);
    }
  }

  return carts
    .filter((cart) => normalizePhone(cart.customerPhone))
    .filter((cart) => now - (Number(cart.timestamp) || 0) >= delayMs)
    .filter((cart) => now - (Number(cart.timestamp) || 0) <= CART_MAX_AGE_MS)
    .filter((cart) => {
      const phone = normalizePhone(cart.customerPhone);
      const cartTs = Number(cart.timestamp) || 0;
      const lastChat = Number(chatActivity.lastChatByPhone[phone]) || 0;
      const cartInfo = remindersByCart.get(String(cart.id)) || { count: 0, lastTs: 0 };

      // 1) Never remind if there was ANY active chat with the customer after the cart was left
      //    (or after the previous reminder).
      const refTs = Math.max(cartTs, cartInfo.lastTs);
      if (lastChat > 0 && lastChat >= refTs) return false;
      if (lastChat > 0 && now - lastChat < cooldownMs) return false;

      // 2) Allow initial reminder (count === 0), OR at most ONE re-reminder (count === 1)
      //    ONLY after 1 full week (cooldownMs) has passed with no order and no chat!
      if (cartInfo.count >= 2) return false;
      if (cartInfo.count === 1 && now - cartInfo.lastTs < cooldownMs) return false;

      // 3) Global per-phone cooldown (at least 1 week between recovery reminders)
      const lastPhoneTs = lastByPhone.get(phone) || 0;
      if (lastPhoneTs > 0 && now - lastPhoneTs < cooldownMs) return false;

      return true;
    });
}

// ─────────── WhatsApp socket ───────────

async function clearAuth() {
  try {
    await fs.rm(AUTH_DIR, { recursive: true, force: true });
  } catch {
    // ignore
  }
}

async function startSocket({ fresh = false } = {}) {
  if (state.starting) return;
  state.starting = true;
  try {
    if (fresh) await clearAuth();
    const { state: authState, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const version = await fetchLatestBaileysVersion()
      .then((r) => r.version)
      .catch(() => undefined);

    const sock = makeWASocket({
      auth: authState,
      version,
      logger,
      browser: Browsers?.ubuntu ? Browsers.ubuntu('Meem Bot') : ['Meem Bot', 'Chrome', '1.0.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
      connectTimeoutMs: 30000,
      defaultQueryTimeoutMs: 60000,
      keepAliveIntervalMs: 25000,
    });

    state.sock = sock;
    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('messages.upsert', async (event) => {
      const evType = event?.type;
      if ((evType !== 'notify' && evType !== 'append') || !Array.isArray(event.messages)) return;
      for (const msg of event.messages) {
        if (msg && typeof msg === 'object') msg.__eventType = evType;
        // eslint-disable-next-line no-await-in-loop
        await handleIncomingMessage(msg);
      }
    });

    sock.ev.on('connection.update', async (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        state.qrRaw = qr;
        state.qrAt = Date.now();
        try {
          state.qrImage = await QRCode.toDataURL(qr, { margin: 1, width: 320 });
        } catch {
          state.qrImage = '';
        }
        console.log('[gateway] QR ready — open the dashboard WhatsApp tab and scan it');
      }

      if (connection === 'open') {
        state.connected = true;
        state.me = sock.user?.id || '';
        state.qrRaw = '';
        state.qrImage = '';
        state.lastError = '';
        console.log(`[gateway] connected as ${state.me}`);
      }

      if (connection === 'close') {
        state.connected = false;
        state.me = null;
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        state.lastError = String(lastDisconnect?.error?.message || '').slice(0, 300);
        console.log(`[gateway] connection closed (${statusCode || 'no code'})`);

        if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
          await clearAuth();
          state.qrRaw = '';
          state.qrImage = '';
          console.log('[gateway] logged out — a new QR will appear in the dashboard');
          // Show a new QR by itself. Nobody has to restart the gateway.
          state.starting = false;
          setTimeout(() => startSocket({ fresh: true }).catch(() => {}), 1500);
          return;
        }

        clearTimeout(state.reconnectTimer);
        state.reconnectTimer = setTimeout(() => {
          state.starting = false;
          startSocket().catch((err) => console.error('[gateway] restart failed', err));
        }, 4000);
        state.starting = false;
        return;
      }
    });

    // v7 needs an explicit connect().
    if (typeof sock.connect === 'function') await sock.connect();
  } catch (err) {
    state.lastError = String(err?.message || err).slice(0, 300);
    console.error('[gateway] start failed:', state.lastError);
  } finally {
    state.starting = false;
  }
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    // Lets an https dashboard reach this local gateway.
    'Access-Control-Allow-Private-Network': 'true',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2000000) throw new Error('body too large');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('bad json');
  }
}

async function waitForSocket(timeoutMs = 8000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (state.sock && state.connected) return state.sock;
    await sleep(250);
  }
  return null;
}

// One send at a time, so a reminder and a campaign never run together.
let sendChain = Promise.resolve();
function withSendLock(task) {
  const run = sendChain.then(task, task);
  sendChain = run.catch(() => {});
  return run;
}

async function sendText(payload) {
  return withSendLock(() => doSendText(payload));
}

async function doSendText({ to, replyJid, message }) {
  const isDirectJid = Boolean(replyJid && String(replyJid).includes('@'));
  const phone = normalizePhone(to);
  if (!isDirectJid && !phone) return { status: 400, body: { ok: false, error: 'invalid_phone' } };
  if (!String(message || '').trim()) return { status: 400, body: { ok: false, error: 'empty_message' } };

  const sock = await waitForSocket(3000);
  if (!sock) {
    return {
      status: 409,
      body: {
        ok: false,
        error: 'not_connected',
        hint: 'Open the dashboard WhatsApp tab and scan the QR code first.',
      },
    };
  }

  const jid = isDirectJid ? String(replyJid) : `${phone}@s.whatsapp.net`;
  try {
    // Only check onWhatsApp for standard @s.whatsapp.net numbers (not @lid JIDs)
    if (jid.endsWith('@s.whatsapp.net')) {
      const check = await sock.onWhatsApp(jid).catch(() => null);
      if (Array.isArray(check) && check.length > 0 && check[0]?.exists === false) {
        return { status: 404, body: { ok: false, error: 'not_on_whatsapp' } };
      }
    }

    const gap = SEND_GAP_MS - (Date.now() - state.lastSendAt);
    if (gap > 0) await sleep(gap);

    const sent = await sock.sendMessage(jid, { text: String(message) });
    if (sent?.key?.id) {
      botSentIds.add(String(sent.key.id));
      if (botSentIds.size > 1000) {
        const first = botSentIds.values().next().value;
        botSentIds.delete(first);
      }
    }
    state.lastSendAt = Date.now();
    return {
      status: 200,
      body: {
        ok: true,
        id: sent?.key?.id || '',
        phone: phone || jidUserDigits(jid),
        at: state.lastSendAt,
      },
    };
  } catch (err) {
    const msg = String(err?.message || err);
    state.lastError = msg.slice(0, 300);
    if (/not registered|not on whatsapp/i.test(msg)) {
      return { status: 404, body: { ok: false, error: 'not_on_whatsapp', message: msg } };
    }
    return { status: 502, body: { ok: false, error: 'send_failed', message: msg.slice(0, 300) } };
  }
}

// ─────────── Cart reminders (runs on its own timer) ───────────

let schedulerTimer = null;
let schedulerBusy = false;

async function runReminders() {
  if (!SCHEDULER_ON || schedulerBusy) return { sent: 0, skipped: 'busy' };
  schedulerBusy = true;
  const info = state.scheduler;
  info.lastRunAt = Date.now();
  info.lastSent = 0;
  info.lastError = '';
  try {
    if (!state.connected) {
      info.candidates = 0;
      return { sent: 0, skipped: 'not_connected' };
    }
    const settings = await loadSettings();
    if (!settings.enabled || !settings.recoveryEnabled || settings.mode === 'manual') {
      info.candidates = 0;
      return { sent: 0, skipped: 'disabled' };
    }
    const records = await fetchSiteCollection('analytics_events', {
      stopBeforeMs: Date.now() - CART_MAX_AGE_MS,
    });
    await loadChatActivity();
    const carts = buildAbandonedCarts(records);
    const candidates = pickCandidates(carts, settings, await readLog());
    info.candidates = candidates.length;
    const limit = Math.max(1, Number(settings.recoveryMaxPerRun) || 10);
    let sent = 0;

    for (const cart of candidates.slice(0, limit)) {
      const cartPhone = normalizePhone(cart.customerPhone);
      const latestChatTs = Number(chatActivity.lastChatByPhone[cartPhone]) || 0;
      if (latestChatTs > 0 && latestChatTs >= (Number(cart.timestamp) || 0)) {
        continue;
      }
      const message = buildRecoveryMessage(cart, settings);
      const result = await sendText({ to: cart.customerPhone, message });
      const ok = result.status === 200;
      await appendLog({
        kind: 'recovery',
        phone: normalizePhone(cart.customerPhone),
        name: cart.customerName || '',
        message,
        status: ok ? 'sent' : 'failed',
        error: ok ? '' : result.body?.error || '',
        cartId: String(cart.id || ''),
      });
      if (!ok) {
        info.lastError = String(result.body?.error || 'send_failed');
        break;
      }
      sent += 1;
      await sleep(2500 + Math.floor(Math.random() * 900));
    }
    info.lastSent = sent;
    if (sent > 0) {
      console.log(`[gateway] sent ${sent} cart reminder(s)`);
      const ownerPhone = normalizePhone(settings.ownerPhone || '');
      if (settings.ownerAlertsEnabled && settings.ownerAlertAbandoned && ownerPhone) {
        const alertMsg = `🛒 تنبيه: تم إرسال ${sent} تذكير لسلات متروكة الآن من واتساب المطعم.`;
        await sendText({ to: ownerPhone, message: alertMsg }).catch(() => {});
      }
    }
    return { sent };
  } catch (err) {
    info.lastError = String(err?.message || err).slice(0, 300);
    console.error('[gateway] reminder run failed:', info.lastError);
    return { sent: 0, error: info.lastError };
  } finally {
    schedulerBusy = false;
    info.nextRunAt = Date.now() + POLL_MINUTES * 60 * 1000;
  }
}

function startScheduler() {
  if (!SCHEDULER_ON) {
    console.log('[gateway] automatic reminders are off (SCHEDULER=0)');
    return;
  }
  const tick = async () => {
    await runReminders();
    clearTimeout(schedulerTimer);
    schedulerTimer = setTimeout(tick, POLL_MINUTES * 60 * 1000);
  };
  // Wait a little after start, so the socket and the QR flow settle first.
  schedulerTimer = setTimeout(tick, 20000);
  console.log(`[gateway] automatic reminders on — every ${POLL_MINUTES} min from ${SITE_URL}`);
}

// ─────────── Campaign jobs (dashboard can close right after it starts) ───────────

const MAX_JOB_ITEMS = 2000;

function trimJobs() {
  const list = [...state.jobs.values()].sort((a, b) => b.createdAt - a.createdAt);
  for (const job of list.slice(20)) state.jobs.delete(job.id);
}

async function runJob(job) {
  for (const item of job.items) {
    if (job.canceled) {
      job.stopped = true;
      job.error = 'canceled';
      break;
    }
    const result = await sendText({ to: item.to, message: item.message });
    const ok = result.status === 200;
    item.ok = ok;
    item.error = ok ? '' : result.body?.error || 'send_failed';
    if (ok) {
      job.sent += 1;
      job.failuresInRow = 0;
    } else {
      job.failed += 1;
      job.failuresInRow += 1;
    }
    await appendLog({
      kind: 'campaign',
      phone: normalizePhone(item.to),
      name: item.name || '',
      message: item.message,
      status: ok ? 'sent' : 'failed',
      error: item.error,
      jobId: job.id,
    });

    if (!ok && (item.error === 'gateway_offline' || item.error === 'not_connected')) {
      job.stopped = true;
      job.error = item.error;
      break;
    }
    if (job.failuresInRow >= 3) {
      job.stopped = true;
      job.error = 'too_many_failures';
      break;
    }
    await sleep(job.gapMs + Math.floor(Math.random() * 900));
  }
  job.done = true;
  job.finishedAt = Date.now();
  console.log(`[gateway] campaign ${job.id} finished — sent ${job.sent}, failed ${job.failed}`);
}

function jobSummary(job) {
  return {
    id: job.id,
    total: job.items.length,
    done: job.sent + job.failed,
    sent: job.sent,
    failed: job.failed,
    finished: Boolean(job.done),
    stopped: Boolean(job.stopped),
    error: job.error || '',
    createdAt: job.createdAt,
    finishedAt: job.finishedAt || 0,
    messages: job.items.map((i) => ({
      name: i.name || '',
      phone: normalizePhone(i.to),
      ok: Boolean(i.ok),
      error: i.error || '',
    })),
  };
}

// ─────────── HTTP ───────────

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type,x-gateway-token',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Private-Network': 'true',
    });
    res.end();
    return;
  }

  try {
    // Hosting health check. It answers before the token check on purpose.
    if (req.method === 'GET' && url.pathname === '/health') {
      return json(res, 200, { ok: true, connected: Boolean(state.connected) });
    }

    // Fast real-time counter ingest (open for storefront customer events).
    if (req.method === 'POST' && url.pathname === '/analytics/event') {
      const body = await readJson(req);
      const result = await analyticsStore.ingestEvent(body);
      return json(res, 200, result);
    }

    if (GATEWAY_TOKEN) {
      const given = String(req.headers['x-gateway-token'] || url.searchParams.get('token') || '');
      if (given !== GATEWAY_TOKEN) return json(res, 401, { ok: false, error: 'unauthorized' });
    }

    // Fast pre-computed analytics snapshot (incremental counters, < 300ms).
    if (req.method === 'GET' && url.pathname === '/analytics') {
      if (url.searchParams.get('sync') === '1') {
        await analyticsStore.syncFromHereNow();
      }
      const snapshot = await analyticsStore.getSnapshot();
      return json(res, 200, { ok: true, data: snapshot });
    }

    if (req.method === 'POST' && url.pathname === '/analytics/reset') {
      const result = await analyticsStore.reset();
      return json(res, 200, result);
    }

    if (req.method === 'GET' && (url.pathname === '/status' || url.pathname === '/')) {
      // The message text is left out: the dashboard log only shows who, when and what happened.
      const recent = (await readLog())
        .slice(0, 60)
        .map(({ message, ...rest }) => rest);
      return json(res, 200, {
        ok: true,
        connected: state.connected,
        me: state.me,
        qr: state.connected ? '' : state.qrImage,
        qrRaw: state.connected ? '' : state.qrRaw,
        qrAt: state.qrAt,
        lastError: state.lastError,
        lastSendAt: state.lastSendAt,
        scheduler: { ...state.scheduler },
        recent,
      });
    }

    if (req.method === 'POST' && url.pathname === '/send') {
      const body = await readJson(req);
      const result = await sendText(body);
      return json(res, result.status, result.body);
    }

    if (req.method === 'POST' && url.pathname === '/test-alert') {
      const body = await readJson(req);
      const settings = await getSettingsCached(0);
      const target = normalizePhone(body.phone || settings.ownerPhone || '');
      if (!target) return json(res, 400, { ok: false, error: 'invalid_phone' });
      const result = await sendText({
        to: target,
        message: '✅ تنبيه تجريبي من مطعم ميم — تنبيهات صاحب العمل تعمل بنجاح!',
      });
      return json(res, result.status, result.body);
    }

    // Reminders on demand, for the "run now" button.
    if (req.method === 'POST' && url.pathname === '/reminders/run') {
      const result = await runReminders();
      return json(res, 200, { ok: true, ...result });
    }

    if (req.method === 'POST' && url.pathname === '/campaign') {
      const body = await readJson(req);
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const items = rawItems
        .slice(0, MAX_JOB_ITEMS)
        .map((item) => ({
          to: String(item?.to || ''),
          name: String(item?.name || ''),
          message: String(item?.message || ''),
          ok: false,
          error: '',
        }))
        .filter((item) => normalizePhone(item.to) && item.message.trim());
      if (items.length === 0) return json(res, 400, { ok: false, error: 'empty_campaign' });
      if (!state.connected) return json(res, 409, { ok: false, error: 'not_connected' });

      const job = {
        id: `job-${Date.now()}`,
        items,
        gapMs: Math.max(1500, Number(body.gapMs) || 2600),
        sent: 0,
        failed: 0,
        failuresInRow: 0,
        done: false,
        stopped: false,
        canceled: false,
        error: '',
        createdAt: Date.now(),
      };
      state.jobs.set(job.id, job);
      trimJobs();
      runJob(job).catch((err) => {
        job.done = true;
        job.stopped = true;
        job.error = String(err?.message || err).slice(0, 200);
      });
      return json(res, 200, { ok: true, id: job.id, total: items.length });
    }

    if (req.method === 'GET' && url.pathname.startsWith('/campaign/')) {
      const id = decodeURIComponent(url.pathname.slice('/campaign/'.length));
      const job = state.jobs.get(id);
      if (!job) return json(res, 404, { ok: false, error: 'unknown_job' });
      return json(res, 200, { ok: true, job: jobSummary(job) });
    }

    if (req.method === 'POST' && url.pathname.startsWith('/campaign/')) {
      const id = decodeURIComponent(url.pathname.slice('/campaign/'.length)).replace(/\/cancel$/, '');
      const job = state.jobs.get(id);
      if (!job) return json(res, 404, { ok: false, error: 'unknown_job' });
      job.canceled = true;
      return json(res, 200, { ok: true });
    }

    if (req.method === 'GET' && url.pathname === '/log') {
      const log = await readLog();
      return json(res, 200, { ok: true, entries: log.slice(0, 200) });
    }

    if (req.method === 'POST' && url.pathname === '/logout') {
      try {
        await state.sock?.logout?.();
      } catch {
        // ignore
      }
      await clearAuth();
      state.connected = false;
      state.me = null;
      state.qrRaw = '';
      state.qrImage = '';
      state.sock = null;
      setTimeout(() => startSocket({ fresh: true }).catch(() => {}), 500);
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { ok: false, error: 'not_found' });
  } catch (err) {
    return json(res, 400, { ok: false, error: 'bad_request', message: String(err?.message || err) });
  }
});

await fs.mkdir(AUTH_DIR, { recursive: true }).catch(() => {});

server.listen(PORT, HOST, () => {
  console.log(`[gateway] listening on http://${HOST}:${PORT}`);
  console.log(`[gateway] data folder: ${DATA_DIR}`);
  if (GATEWAY_TOKEN) console.log('[gateway] token check is on');
  console.log('[gateway] open the restaurant dashboard > WhatsApp tab to scan the QR code');
  startSocket().catch((err) => console.error('[gateway] failed to start', err));
  startScheduler();
  // Initial backfill / incremental sync for analytics counters
  analyticsStore.syncFromHereNow().then((r) => {
    console.log('[analytics] initial sync:', JSON.stringify(r));
  }).catch(() => {});
  setInterval(() => {
    analyticsStore.syncFromHereNow().catch(() => {});
  }, Math.max(2, POLL_MINUTES) * 60 * 1000).unref?.();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n[gateway] ${signal} received, closing`);
    clearTimeout(schedulerTimer);
    try {
      state.sock?.end?.(undefined);
    } catch {
      // ignore
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000);
  });
}
