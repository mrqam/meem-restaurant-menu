// WhatsApp helpers for MEEM restaurant: abandoned-cart recovery, promo offers,
// and reminders for long-absent customers.
// Sending modes:
//   manual -> opens pre-filled wa.me links (default: free, zero server, zero ban risk)
//   cloud  -> sends via here.now Proxy Route (/api/whatsapp/send) -> Meta WhatsApp Cloud API
const LOG_KEY = 'meem_whatsapp_log_v1';
const CAMPAIGNS_KEY = 'meem_whatsapp_campaigns_v1';
const MAX_LOG = 600;

export const CLOUD_PROXY_PATH = '/api/whatsapp/send';

export const DEFAULT_WHATSAPP_SETTINGS = {
  enabled: true,
  mode: 'manual', // 'manual' | 'cloud'
  recoveryEnabled: true,
  recoveryDelayMinutes: 20,
  recoveryCooldownHours: 24,
  recoveryMaxPerRun: 10,
  discountEnabled: false,
  discountPercent: 10,
  discountCode: '',
  discountText: '',
  cloudTemplateLang: 'ar',
  cloudTemplates: {
    recovery: 'meem_abandoned_cart',
    offer: 'meem_promo_offer',
    winback: 'meem_winback_reminder',
  },
  templates: {
    recovery:
      'أهلاً {{name}} 👋\nلاحظنا أنك تركت سلتك في مطعم ميم بدون إتمام الطلب.\n🛒 {{items}}\n💰 الإجمالي: {{total}} ﷼\n{{offer}}\nطلبك محفوظ، ونقدر نجهزه لك الآن.\nاطلب الآن: {{menuUrl}}',
    offer:
      'أهلاً {{name}} 👋\nعرض جديد في مطعم ميم 🟡\n{{offer}}\nاطلب الآن: {{menuUrl}}',
    winback:
      'أهلاً {{name}} 👋\nاشتقنالك في مطعم ميم! مرّ {{days}} يوم منذ آخر طلب لك.\n{{offer}}\nاطلب الآن: {{menuUrl}}',
  },
};

const SETTING_KEYS = [
  'enabled',
  'mode',
  'recoveryEnabled',
  'recoveryDelayMinutes',
  'recoveryCooldownHours',
  'recoveryMaxPerRun',
  'discountEnabled',
  'discountPercent',
  'discountCode',
  'discountText',
  'cloudTemplateLang',
];

export function mergeWhatsAppSettings(settings) {
  const s = settings || {};
  const out = { ...DEFAULT_WHATSAPP_SETTINGS };
  for (const key of SETTING_KEYS) {
    if (s[key] !== undefined && s[key] !== null) out[key] = s[key];
  }
  // Map legacy 'gateway' mode safely to 'manual' until Meta Cloud API is explicitly chosen
  out.mode = s.mode === 'cloud' ? 'cloud' : 'manual';
  out.cloudTemplates = {
    recovery: String(s.cloudTemplates?.recovery || DEFAULT_WHATSAPP_SETTINGS.cloudTemplates.recovery).trim(),
    offer: String(s.cloudTemplates?.offer || DEFAULT_WHATSAPP_SETTINGS.cloudTemplates.offer).trim(),
    winback: String(s.cloudTemplates?.winback || DEFAULT_WHATSAPP_SETTINGS.cloudTemplates.winback).trim(),
  };
  out.templates = {
    recovery: String(s.templates?.recovery || DEFAULT_WHATSAPP_SETTINGS.templates.recovery),
    offer: String(s.templates?.offer || DEFAULT_WHATSAPP_SETTINGS.templates.offer),
    winback: String(s.templates?.winback || DEFAULT_WHATSAPP_SETTINGS.templates.winback),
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

function cleanTemplateParam(val) {
  return (
    String(val ?? '')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{4,}/g, '   ')
      .trim() || '-'
  );
}

export function buildMetaTemplatePayload({ to, templateName, lang = 'ar', bodyParams = [] }) {
  const parameters = bodyParams.map((val) => ({
    type: 'text',
    text: cleanTemplateParam(val),
  }));
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: String(templateName || '').trim(),
      language: { code: String(lang || 'ar').trim() },
      components: parameters.length ? [{ type: 'body', parameters }] : [],
    },
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function describeSendError(error) {
  const code = String(error || '');
  switch (code) {
    case 'invalid_phone':
      return 'رقم الجوال غير صالح';
    case 'whatsapp_disabled':
      return 'إرسال الواتساب موقوف من الإعدادات';
    case 'empty_message':
      return 'نص الرسالة فارغ';
    case 'proxy_disabled':
    case 'HTTP 403':
      return 'يرجى تفعيل مسار /api/whatsapp/send من لوحة تحكم here.now';
    case 'proxy_missing':
    case 'HTTP 404':
      return 'ملف .herenow/proxy.json غير مرفوع أو غير مهيأ بعد — استخدم الوضع اليدوي حالياً';
    case 'rate_limited':
    case 'HTTP 429':
      return 'تم تجاوز حد الإرسال المؤقت — انتظر دقيقة وحاول مجدداً';
    case '131047':
      return 'العميل خارج نافذة 24 ساعة — يجب استخدام قالب Meta معتمد';
    case '132000':
    case '132001':
      return 'اسم القالب غير معتمد أو عدد المتغيرات غير مطابق في Meta';
    case '190':
      return 'انتهت صلاحية WHATSAPP_TOKEN في هنا-الآن';
    case 'too_many_failures':
      return 'توقف الإرسال بعد 3 أخطاء متتالية';
    case 'timeout':
      return 'انتهت مهلة الاتصال بـ Meta Cloud API';
    case 'network_error':
      return 'تعذر الاتصال بمسار الإرسال على here.now';
    default:
      return String(error || 'فشل الإرسال');
  }
}

export async function sendWhatsAppMessage({
  settings,
  phone,
  message,
  templateName = '',
  bodyParams = [],
}) {
  const s = mergeWhatsAppSettings(settings);
  const normalized = normalizeWhatsAppPhone(phone);
  const link = buildWhatsAppLink(normalized, message);
  if (!normalized) return { ok: false, error: 'invalid_phone', link: '' };
  if (!s.enabled) return { ok: false, error: 'whatsapp_disabled', link };
  if (!String(message || '').trim() && !templateName) {
    return { ok: false, error: 'empty_message', link };
  }

  // Default manual mode: always returns a pre-filled wa.me link
  if (s.mode !== 'cloud') {
    return { ok: true, manual: true, phone: normalized, link };
  }

  const payload = templateName
    ? buildMetaTemplatePayload({
        to: normalized,
        templateName,
        lang: s.cloudTemplateLang || 'ar',
        bodyParams,
      })
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalized,
        type: 'text',
        text: { body: String(message || '') },
      };

  try {
    const res = await fetchWithTimeout(
      CLOUD_PROXY_PATH,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      20000
    );
    const data = await res.json().catch(() => ({}));
    if (res.status === 403) return { ok: false, error: 'proxy_disabled', link };
    if (res.status === 404) return { ok: false, error: 'proxy_missing', link };
    if (res.status === 429) return { ok: false, error: 'rate_limited', link };

    if (!res.ok || data?.error) {
      const metaCode = data?.error?.code;
      return {
        ok: false,
        error: String(metaCode || `HTTP ${res.status}`),
        detail: String(data?.error?.message || ''),
        link,
      };
    }

    const msgId = Array.isArray(data?.messages) ? String(data.messages[0]?.id || '') : '';
    return { ok: true, id: msgId, phone: normalized, link };
  } catch (err) {
    return {
      ok: false,
      error: err?.name === 'AbortError' ? 'timeout' : 'network_error',
      link,
    };
  }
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
  const result = await sendWhatsAppMessage({
    settings: s,
    phone: cart.customerPhone,
    message,
    templateName: s.cloudTemplates.recovery,
    bodyParams: [
      cart?.customerName || 'عميلنا',
      cart?.itemsSummary || '-',
      String(Math.round(Number(cart?.total) || 0)),
      buildDiscountLine(s) || 'طلبك محفوظ وجاهز',
    ],
  });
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

// Auto-send campaign loop for Meta Cloud API mode only
export async function sendCloudCampaign({
  customers = [],
  template,
  settings,
  segment = 'all',
  offer = '',
  inactiveDays = 30,
  onProgress,
  delayMs = 1200,
}) {
  const s = mergeWhatsAppSettings(settings);
  const results = { sent: 0, failed: 0, stopped: false, error: '', messages: [] };
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const isWinback = segment === 'inactive';
  const tplName = isWinback ? s.cloudTemplates.winback : s.cloudTemplates.offer;

  let failuresInRow = 0;
  for (let i = 0; i < customers.length; i += 1) {
    const customer = customers[i];
    const days = customer?.lastOrderMs
      ? Math.max(1, Math.round((Date.now() - Number(customer.lastOrderMs)) / (24 * 3600 * 1000)))
      : inactiveDays;
    const message = buildCampaignMessage({
      template,
      customer,
      settings: s,
      offer,
      inactiveDays,
      segment,
    });
    const bodyParams = isWinback
      ? [
          customer?.name || 'عميلنا',
          String(days),
          offer || buildDiscountLine(s) || 'نتشرف بخدمتك اليوم',
          origin,
        ]
      : [
          customer?.name || 'عميلنا',
          offer || buildDiscountLine(s) || 'تصفح عروضنا الجديدة',
          origin,
        ];

    // eslint-disable-next-line no-await-in-loop
    const result = await sendWhatsAppMessage({
      settings: s,
      phone: customer.phone,
      message,
      templateName: tplName,
      bodyParams,
    });

    if (result.ok) {
      failuresInRow = 0;
      results.sent += 1;
    } else {
      failuresInRow += 1;
      results.failed += 1;
    }

    logSend({
      kind: 'campaign',
      phone: normalizeWhatsAppPhone(customer.phone),
      name: customer.name || '',
      message,
      status: result.ok ? 'sent' : 'failed',
      error: result.ok ? '' : result.error || '',
    });
    results.messages.push({ customer, ok: result.ok, error: result.error || '' });
    if (onProgress) onProgress(i + 1, customers.length);

    if (
      !result.ok &&
      ['proxy_disabled', 'proxy_missing', '190', '132000', '132001'].includes(result.error)
    ) {
      results.stopped = true;
      results.error = result.error;
      break;
    }
    if (failuresInRow >= 3) {
      results.stopped = true;
      results.error = 'too_many_failures';
      break;
    }
    if (i < customers.length - 1) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return results;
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
