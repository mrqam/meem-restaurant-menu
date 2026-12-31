// WhatsApp helpers for MEEM restaurant.
// Supports the 24/7 QR-code Baileys gateway (Oracle Cloud / PC) and direct wa.me links.
const LOG_KEY = 'meem_whatsapp_log_v1';
const CAMPAIGNS_KEY = 'meem_whatsapp_campaigns_v1';
const MAX_LOG = 600;

export const DEFAULT_GATEWAY_URL = '';

export const DEFAULT_WHATSAPP_SETTINGS = {
  enabled: true,
  mode: 'gateway', // 'gateway' | 'manual'
  gatewayUrl: '',
  gatewayToken: '',
  recoveryEnabled: true,
  recoveryDelayMinutes: 20,
  recoveryCooldownHours: 168, // 1 full week (7 days)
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
  templates: {
    recovery:
      'أهلاً {{name}} 👋\nلاحظنا أنك تركت سلتك في مطعم ميم بدون إتمام الطلب.\n🛒 {{items}}\n💰 الإجمالي: {{total}} ﷼\n{{offer}}\nاطلب الآن: {{menuUrl}}',
    offer:
      'أهلاً {{name}} 👋\nعرض جديد في مطعم ميم 🟡\n{{offer}}\nاطلب الآن: {{menuUrl}}',
    winback:
      'أهلاً {{name}} 👋\nاشتقنالك في مطعم ميم! مرّ {{days}} يوم منذ آخر طلب لك.\n{{offer}}\nاطلب الآن: {{menuUrl}}',
    orderReply:
      'أهلاً بك في مطعم ميم 🟡\nتم استلام طلبك بنجاح، وجاري تجهيزه ومراجعته الآن.\nشكراً لاختيارك مطعم ميم!\nللاطلاع على المنيو: {{menuUrl}}',
    generalReply:
      'أهلاً بك في مطعم ميم 🟡\nشكراً لتواصلك معنا، سيتم الرد عليك في أقرب وقت.\nللطلب السريع من المنيو: {{menuUrl}}',
  },
};

const SETTING_KEYS = [
  'enabled',
  'mode',
  'gatewayUrl',
  'gatewayToken',
  'recoveryEnabled',
  'recoveryDelayMinutes',
  'recoveryCooldownHours',
  'recoveryMaxPerRun',
  'discountEnabled',
  'discountPercent',
  'discountCode',
  'discountText',
  'autoReplyEnabled',
  'autoReplyOrderEnabled',
  'autoReplyGeneralEnabled',
  'autoReplyCooldownHours',
  'ownerAlertsEnabled',
  'ownerAlertOrders',
  'ownerAlertAbandoned',
  'ownerPhone',
];

export function mergeWhatsAppSettings(settings) {
  const s = settings || {};
  const out = { ...DEFAULT_WHATSAPP_SETTINGS };
  for (const key of SETTING_KEYS) {
    if (s[key] !== undefined && s[key] !== null) out[key] = s[key];
  }
  out.mode = s.mode === 'manual' ? 'manual' : 'gateway';
  out.templates = {
    recovery: String(s.templates?.recovery || DEFAULT_WHATSAPP_SETTINGS.templates.recovery),
    offer: String(s.templates?.offer || DEFAULT_WHATSAPP_SETTINGS.templates.offer),
    winback: String(s.templates?.winback || DEFAULT_WHATSAPP_SETTINGS.templates.winback),
    orderReply: String(s.templates?.orderReply || DEFAULT_WHATSAPP_SETTINGS.templates.orderReply),
    generalReply: String(s.templates?.generalReply || DEFAULT_WHATSAPP_SETTINGS.templates.generalReply),
  };
  return out;
}

export function normalizeWhatsAppPhone(raw) {
  let digits = String(raw || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00966')) digits = digits.slice(2);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('05') && digits.length === 10) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : '';
}

export function renderMessage(template, vars = {}) {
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

export function buildWhatsAppLink(phone, message) {
  const normalized = normalizeWhatsAppPhone(phone);
  const text = encodeURIComponent(String(message || ''));
  return normalized ? `https://wa.me/${normalized}?text=${text}` : '';
}

export function getDefaultVars(settings, extra = {}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    menuUrl: origin || '',
    name: 'عميلنا',
    items: '',
    total: '',
    days: '',
    offer: '',
    ...extra,
  };
}

function gatewayBase(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function gatewayAuth(token) {
  const t = String(token || '').trim();
  return t ? { 'x-gateway-token': t } : {};
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGatewayStatus(gatewayUrl, gatewayToken) {
  const base = gatewayBase(gatewayUrl);
  if (!base) return { online: false, connected: false, missingUrl: true };
  try {
    const res = await fetchWithTimeout(
      `${base}/status`,
      { headers: gatewayAuth(gatewayToken), cache: 'no-store' },
      7000
    );
    if (res.status === 401 || res.status === 403) {
      return { online: true, connected: false, authError: true };
    }
    if (!res.ok) return { online: false, connected: false };
    const data = await res.json().catch(() => ({}));
    return {
      online: true,
      connected: Boolean(data?.connected),
      qr: data?.qr || '',
      me: data?.me || '',
      recent: Array.isArray(data?.recent) ? data.recent : [],
      scheduler: data?.scheduler || null,
    };
  } catch {
    return { online: false, connected: false };
  }
}

export async function logoutGateway(gatewayUrl, gatewayToken) {
  const base = gatewayBase(gatewayUrl);
  if (!base) return false;
  try {
    const res = await fetchWithTimeout(
      `${base}/logout`,
      { method: 'POST', headers: gatewayAuth(gatewayToken) },
      10000
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function sendTestOwnerAlert({ gatewayUrl, gatewayToken, phone }) {
  const base = gatewayBase(gatewayUrl);
  if (!base) return { ok: false, error: 'gateway_offline' };
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return { ok: false, error: 'invalid_phone' };
  try {
    const res = await fetchWithTimeout(
      `${base}/test-alert`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...gatewayAuth(gatewayToken) },
        body: JSON.stringify({ phone: normalized }),
      },
      15000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return { ok: false, error: String(data?.error || `HTTP ${res.status}`) };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'gateway_offline' };
  }
}

export function describeSendError(error) {
  const code = String(error || '');
  switch (code) {
    case 'invalid_phone':
      return 'رقم الجوال غير صحيح';
    case 'whatsapp_disabled':
      return 'الإرسال موقوف من الإعدادات';
    case 'empty_message':
      return 'اكتب نص الرسالة أولاً';
    case 'not_connected':
      return 'امسح رمز QR من تبويب «الربط» أولاً';
    case 'gateway_offline':
      return 'غير متصل بالواتساب حالياً';
    case 'too_many_failures':
      return 'توقف الإرسال بعد عدة محاولات فاشلة';
    case 'timeout':
      return 'انتهت مهلة الاتصال';
    default:
      return String(error || 'تعذر الإرسال');
  }
}

export async function sendWhatsAppMessage({ settings, phone, message }) {
  const s = mergeWhatsAppSettings(settings);
  const normalized = normalizeWhatsAppPhone(phone);
  const link = buildWhatsAppLink(normalized, message);
  if (!normalized) return { ok: false, error: 'invalid_phone', link: '' };
  if (!s.enabled) return { ok: false, error: 'whatsapp_disabled', link };
  if (!String(message || '').trim()) return { ok: false, error: 'empty_message', link };

  const base = gatewayBase(s.gatewayUrl);
  if (s.mode === 'manual' || !base) {
    return { ok: true, manual: true, phone: normalized, link };
  }

  try {
    const res = await fetchWithTimeout(
      `${base}/send`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...gatewayAuth(s.gatewayToken) },
        body: JSON.stringify({ to: normalized, message }),
      },
      25000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) {
      return {
        ok: false,
        error: String(data?.error || `HTTP ${res.status}`),
        link,
      };
    }
    return { ok: true, id: String(data?.id || ''), phone: normalized, link };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'timeout' : 'gateway_offline',
      link,
    };
  }
}

export function mergeSendLog(localEntries = [], gatewayEntries = []) {
  const seen = new Set();
  const out = [];
  for (const entry of [...(gatewayEntries || []), ...(localEntries || [])]) {
    const key = String(entry?.id || `${entry?.ts}-${entry?.phone}-${entry?.status}`);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
  }
  return out.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
}

export function readSendLog() {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function logSend(entry) {
  try {
    const list = readSendLog();
    const record = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      ...entry,
    };
    localStorage.setItem(LOG_KEY, JSON.stringify([record, ...list].slice(0, MAX_LOG)));
    return record;
  } catch {
    return null;
  }
}

function lastSentTo(phone, log, withinHours = 0) {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return null;
  const since = withinHours > 0 ? Date.now() - withinHours * 3600 * 1000 : 0;
  return (
    log.find(
      (e) =>
        e.phone === normalized &&
        e.status !== 'failed' &&
        (Number(e.ts) || 0) >= since
    ) || null
  );
}

export const MAX_CART_AGE_HOURS = 14 * 24;

export function getRecoveryCandidates(carts = [], settings, log = readSendLog()) {
  const s = mergeWhatsAppSettings(settings);
  if (!s.enabled || !s.recoveryEnabled) return [];
  const delayMs = Math.max(0, Number(s.recoveryDelayMinutes) || 0) * 60 * 1000;
  const cooldown = Math.max(1, Number(s.recoveryCooldownHours) || 24);
  const now = Date.now();
  const contactedCartIds = new Set(
    (Array.isArray(log) ? log : [])
      .filter((e) => e.cartId && e.status !== 'failed')
      .map((e) => String(e.cartId))
  );

  return (Array.isArray(carts) ? carts : [])
    .filter((cart) => cart && cart.id)
    .filter((cart) => normalizeWhatsAppPhone(cart.customerPhone))
    .filter((cart) => now - (Number(cart.timestamp) || 0) >= delayMs)
    .filter((cart) => now - (Number(cart.timestamp) || 0) <= MAX_CART_AGE_HOURS * 3600 * 1000)
    .filter((cart) => !contactedCartIds.has(String(cart.id)))
    .filter((cart) => !lastSentTo(cart.customerPhone, log, cooldown))
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
}

export function buildDiscountLine(settings) {
  const s = mergeWhatsAppSettings(settings);
  if (!s.discountEnabled) return '';
  if (s.discountText && String(s.discountText).trim()) return String(s.discountText).trim();
  const percent = Math.max(1, Math.min(90, Number(s.discountPercent) || 10));
  const code = String(s.discountCode || '').trim();
  return `🎁 خصم ${percent}٪ على طلبك القادم${code ? ` — كود: ${code}` : ''}`;
}

export function buildRecoveryMessage(cart, settings) {
  const s = mergeWhatsAppSettings(settings);
  return renderMessage(
    s.templates.recovery,
    getDefaultVars(s, {
      name: cart?.customerName || 'عميلنا',
      items: cart?.itemsSummary || '',
      total: Math.round(Number(cart?.total) || 0),
      offer: buildDiscountLine(s),
    })
  );
}

export async function sendRecoveryMessage({ cart, settings }) {
  const s = mergeWhatsAppSettings(settings);
  const message = buildRecoveryMessage(cart, s);
  const result = await sendWhatsAppMessage({ settings: s, phone: cart.customerPhone, message });
  logSend({
    kind: 'recovery',
    phone: normalizeWhatsAppPhone(cart.customerPhone),
    name: cart.customerName || '',
    message,
    status: result.ok ? (result.manual ? 'link' : 'sent') : 'failed',
    error: result.ok ? '' : result.error || '',
    cartId: String(cart.id || ''),
  });
  return { ...result, message };
}

export function segmentCustomers(
  customers = [],
  { segment = 'all', inactiveDays = 30, minOrders = 3, areaFilter = '' } = {}
) {
  let list = (Array.isArray(customers) ? customers : []).filter((c) =>
    normalizeWhatsAppPhone(c?.phone)
  );
  if (areaFilter && String(areaFilter).trim()) {
    const target = String(areaFilter).trim().toLowerCase();
    list = list.filter((c) => String(c?.area || '').toLowerCase().includes(target));
  }
  const since = Date.now() - Math.max(1, Number(inactiveDays) || 30) * 24 * 3600 * 1000;
  if (segment === 'inactive') {
    return list.filter((c) => (Number(c.lastOrderMs) || 0) <= since);
  }
  if (segment === 'vip') {
    return list.filter((c) => (Number(c.ordersCount) || 0) >= Math.max(1, Number(minOrders) || 3));
  }
  return list;
}

export function buildCampaignMessage({
  template,
  customer,
  settings,
  offer = '',
  inactiveDays = 30,
  segment = 'all',
}) {
  const s = mergeWhatsAppSettings(settings);
  const days = customer?.lastOrderMs
    ? Math.max(1, Math.round((Date.now() - Number(customer.lastOrderMs)) / (24 * 3600 * 1000)))
    : inactiveDays;
  const fallbackTpl = segment === 'inactive' ? s.templates.winback : s.templates.offer;
  return renderMessage(
    template || fallbackTpl,
    getDefaultVars(s, {
      name: customer?.name || 'عميلنا',
      offer: offer || buildDiscountLine(s),
      days,
    })
  );
}

export async function sendGatewayCampaign({
  customers = [],
  template,
  settings,
  segment = 'all',
  offer = '',
  inactiveDays = 30,
  onProgress,
  delayMs = 2600,
}) {
  const s = mergeWhatsAppSettings(settings);
  const base = gatewayBase(s.gatewayUrl);
  const items = customers
    .map((customer) => ({
      to: normalizeWhatsAppPhone(customer.phone),
      name: customer.name || '',
      message: buildCampaignMessage({ template, customer, settings: s, offer, inactiveDays, segment }),
    }))
    .filter((i) => i.to && i.message.trim());

  if (items.length === 0) return { sent: 0, failed: 0, stopped: true, error: 'empty_message' };
  if (!base) return { sent: 0, failed: 0, stopped: true, error: 'gateway_offline' };

  try {
    const res = await fetchWithTimeout(
      `${base}/campaign`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...gatewayAuth(s.gatewayToken) },
        body: JSON.stringify({ items, gapMs: delayMs }),
      },
      15000
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.id) {
      return { sent: 0, failed: 0, stopped: true, error: String(data?.error || `HTTP ${res.status}`) };
    }
    const jobId = String(data.id);
    const started = Date.now();
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, 2500));
      // eslint-disable-next-line no-await-in-loop
      const poll = await fetchWithTimeout(
        `${base}/campaign/${encodeURIComponent(jobId)}`,
        { headers: gatewayAuth(s.gatewayToken) },
        8000
      ).catch(() => null);
      const pdata = poll ? await poll.json().catch(() => ({})) : {};
      const job = pdata?.job;
      if (job) {
        if (onProgress) onProgress(Number(job.done) || 0, Number(job.total) || items.length);
        if (job.finished) {
          return {
            sent: Number(job.sent) || 0,
            failed: Number(job.failed) || 0,
            stopped: Boolean(job.stopped),
            error: job.error || '',
          };
        }
      }
      if (Date.now() - started > 30 * 60 * 1000) {
        return { sent: 0, failed: 0, stopped: true, error: 'timeout' };
      }
    }
  } catch {
    return { sent: 0, failed: 0, stopped: true, error: 'gateway_offline' };
  }
}

export function readCampaigns() {
  try {
    const raw = localStorage.getItem(CAMPAIGNS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCampaign(campaign) {
  try {
    const list = readCampaigns();
    const record = {
      id: campaign.id || `camp-${Date.now()}`,
      name: campaign.name || `حملة ${new Date().toLocaleDateString('ar-SA')}`,
      segment: campaign.segment || 'all',
      inactiveDays: Number(campaign.inactiveDays) || 30,
      minOrders: Number(campaign.minOrders) || 3,
      offer: campaign.offer || '',
      template: campaign.template || '',
      savedAt: Date.now(),
    };
    const next = [record, ...list.filter((c) => c.id !== record.id)].slice(0, 30);
    localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(next));
    return record;
  } catch {
    return null;
  }
}

export function deleteCampaign(id) {
  try {
    const next = readCampaigns().filter((c) => c.id !== id);
    localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [];
  }
}
