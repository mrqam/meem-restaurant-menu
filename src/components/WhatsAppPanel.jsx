import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageCircle,
  Send,
  Megaphone,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Users,
  Clock,
  Trash2,
  Save,
  Settings2,
  Cloud,
  Smartphone,
  SkipForward,
  Check,
} from 'lucide-react';
import {
  mergeWhatsAppSettings,
  getRecoveryCandidates,
  buildRecoveryMessage,
  buildWhatsAppLink,
  buildCampaignMessage,
  sendRecoveryMessage,
  sendCloudCampaign,
  sendWhatsAppMessage,
  segmentCustomers,
  readSendLog,
  logSend,
  normalizeWhatsAppPhone,
  describeSendError,
  readCampaigns,
  saveCampaign,
  deleteCampaign,
} from '../data/whatsapp';

const inputClass =
  'w-full px-3 py-2 rounded-xl border border-meem-200 bg-white text-xs font-bold focus:outline-none focus:border-gold-500';
const cardClass = 'bg-white rounded-2xl border border-meem-200 p-4 space-y-3 shadow-sm';
const labelClass = 'text-[11px] font-black text-meem-600';
const btnBase =
  'px-3 py-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border';

function formatTime(ts, isAr) {
  try {
    return new Date(ts).toLocaleString(isAr ? 'ar-SA' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function WhatsAppPanel({
  isAr,
  settings,
  onSave,
  abandonedCarts = [],
  customers = [],
  onRefreshCarts,
  onRefreshCustomers,
}) {
  const saved = useMemo(() => mergeWhatsAppSettings(settings), [settings]);
  const [form, setForm] = useState(saved);
  const [templates, setTemplates] = useState(saved.templates);
  const [cloudTemplates, setCloudTemplates] = useState(saved.cloudTemplates);
  const [saveMsg, setSaveMsg] = useState('');
  const [log, setLog] = useState(() => readSendLog());
  const [busyCartId, setBusyCartId] = useState('');
  const [notice, setNotice] = useState('');
  const [panel, setPanel] = useState('recovery');

  // Campaigns state
  const [campaignName, setCampaignName] = useState('');
  const [segment, setSegment] = useState('inactive');
  const [inactiveDays, setInactiveDays] = useState(30);
  const [minOrders, setMinOrders] = useState(3);
  const [areaFilter, setAreaFilter] = useState('');
  const [offer, setOffer] = useState('');
  const [campaignTemplate, setCampaignTemplate] = useState(saved.templates.winback);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [campaignBusy, setCampaignBusy] = useState(false);
  const [sentQueueKeys, setSentQueueKeys] = useState(() => new Set());
  const [savedCampaigns, setSavedCampaigns] = useState(() => readCampaigns());

  // Meta Cloud API test state
  const [testPhone, setTestPhone] = useState('');
  const [testTemplateKey, setTestTemplateKey] = useState('offer');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState('');

  useEffect(() => {
    setForm(saved);
    setTemplates(saved.templates);
    setCloudTemplates(saved.cloudTemplates);
  }, [saved]);

  useEffect(() => {
    setCampaignTemplate(segment === 'inactive' ? templates.winback : templates.offer);
  }, [segment]);

  const activeSettings = useMemo(
    () => mergeWhatsAppSettings({ ...form, templates, cloudTemplates }),
    [form, templates, cloudTemplates]
  );

  const isCloud = activeSettings.mode === 'cloud';

  const candidates = useMemo(
    () => getRecoveryCandidates(abandonedCarts, activeSettings, log),
    [abandonedCarts, activeSettings, log]
  );

  const allWithPhoneCarts = useMemo(
    () => abandonedCarts.filter((c) => normalizeWhatsAppPhone(c.customerPhone)),
    [abandonedCarts]
  );

  const recipients = useMemo(
    () => segmentCustomers(customers, { segment, inactiveDays, minOrders, areaFilter }),
    [customers, segment, inactiveDays, minOrders, areaFilter]
  );

  const availableAreas = useMemo(() => {
    const set = new Set();
    customers.forEach((c) => {
      if (c?.area && String(c.area).trim()) set.add(String(c.area).trim());
    });
    return [...set];
  }, [customers]);

  const dirty = useMemo(
    () =>
      JSON.stringify({ ...form, templates, cloudTemplates }) !== JSON.stringify(saved),
    [form, templates, cloudTemplates, saved]
  );

  const handleSave = () => {
    onSave?.({ ...form, templates, cloudTemplates });
    setSaveMsg(isAr ? 'تم الحفظ ✓' : 'Saved ✓');
    setTimeout(() => setSaveMsg(''), 2500);
  };

  const markLog = (entry) => {
    logSend(entry);
    setLog(readSendLog());
  };

  const handleSendRecovery = async (cart) => {
    setBusyCartId(cart.id);
    setNotice('');
    const message = buildRecoveryMessage(cart, activeSettings);

    if (isCloud) {
      const result = await sendRecoveryMessage({ cart, settings: activeSettings });
      setNotice(
        result.ok
          ? isAr
            ? `تم إرسال التذكير تلقائياً إلى ${cart.customerName || cart.customerPhone}`
            : 'Reminder sent via Meta Cloud API'
          : `${isAr ? 'فشل الإرسال' : 'Send failed'}: ${describeSendError(result.error)}`
      );
      setLog(readSendLog());
    } else {
      const link = buildWhatsAppLink(cart.customerPhone, message);
      if (link) window.open(link, '_blank', 'noopener,noreferrer');
      markLog({
        kind: 'recovery',
        phone: normalizeWhatsAppPhone(cart.customerPhone),
        name: cart.customerName || '',
        message,
        status: 'link',
        cartId: String(cart.id || ''),
      });
      setNotice(
        isAr
          ? `تم فتح واتساب للعميل ${cart.customerName || cart.customerPhone} بالرسالة الجاهزة ✓`
          : 'WhatsApp opened with pre-filled message ✓'
      );
    }
    setBusyCartId('');
  };

  const dismissRecovery = (cart) => {
    markLog({
      kind: 'dismissed',
      phone: normalizeWhatsAppPhone(cart.customerPhone),
      name: cart.customerName || '',
      message: '',
      status: 'dismissed',
      cartId: String(cart.id || ''),
    });
  };

  const openManualForCustomer = (customer) => {
    const key = customer.customerKey || customer.id || customer.phone;
    const message = buildCampaignMessage({
      template: campaignTemplate,
      customer,
      settings: activeSettings,
      offer,
      inactiveDays,
      segment,
    });
    const link = buildWhatsAppLink(customer.phone, message);
    if (link) window.open(link, '_blank', 'noopener,noreferrer');
    markLog({
      kind: 'campaign',
      phone: normalizeWhatsAppPhone(customer.phone),
      name: customer.name || '',
      message,
      status: 'link',
    });
    setSentQueueKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
    setNotice(
      isAr
        ? `تم فتح واتساب للعميل ${customer.name || customer.phone} — اضغط إرسال في واتساب ثم انتقل للتالي ✓`
        : `Opened WhatsApp for ${customer.name || customer.phone}`
    );
  };

  const nextUnsentCustomer = useMemo(
    () =>
      recipients.find((c) => {
        const key = c.customerKey || c.id || c.phone;
        return !sentQueueKeys.has(key);
      }) || null,
    [recipients, sentQueueKeys]
  );

  const handleStartCloudCampaign = async () => {
    if (recipients.length === 0) return;
    setCampaignBusy(true);
    setNotice('');
    setProgress({ done: 0, total: recipients.length });
    const results = await sendCloudCampaign({
      customers: recipients,
      template: campaignTemplate,
      settings: activeSettings,
      segment,
      offer,
      inactiveDays: Number(inactiveDays) || 30,
      onProgress: (done, total) => setProgress({ done, total }),
    });
    setCampaignBusy(false);
    setLog(readSendLog());
    let text = isAr
      ? `انتهت الحملة — تم الإرسال: ${results.sent}، فشل: ${results.failed}`
      : `Campaign finished — sent: ${results.sent}, failed: ${results.failed}`;
    if (results.stopped) text += ` • ${describeSendError(results.error)}`;
    setNotice(text);
  };

  const handleSendTestCloud = async () => {
    const clean = normalizeWhatsAppPhone(testPhone);
    if (!clean) {
      setTestResult(isAr ? 'أدخل رقم جوال صحيحاً أولاً' : 'Enter a valid phone first');
      return;
    }
    setTestBusy(true);
    setTestResult('');
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const tplName = cloudTemplates[testTemplateKey] || cloudTemplates.offer;
    const params =
      testTemplateKey === 'recovery'
        ? ['عميل تجريبي', 'بيتزا ببروني × 1', '20', 'عرض تجريبي']
        : testTemplateKey === 'winback'
        ? ['عميل تجريبي', '30', 'خصم تجريبي 10%', origin]
        : ['عميل تجريبي', 'عرض تجريبي من مطعم ميم', origin];

    const res = await sendWhatsAppMessage({
      settings: { ...activeSettings, mode: 'cloud' },
      phone: clean,
      message: 'رسالة تجريبية من مطعم ميم',
      templateName: tplName,
      bodyParams: params,
    });
    setTestBusy(false);
    if (res.ok) {
      setTestResult(
        isAr
          ? `نجح الإرسال عبر Meta Cloud API ✓ (معرف الرسالة: ${res.id || 'OK'})`
          : `Sent ✓ (${res.id || 'OK'})`
      );
    } else {
      setTestResult(
        `${isAr ? 'فشل الإرسال:' : 'Failed:'} ${describeSendError(res.error)}${
          res.detail ? ` — ${res.detail}` : ''
        }`
      );
    }
  };

  const handleSaveCampaign = () => {
    const record = saveCampaign({
      name: campaignName,
      segment,
      inactiveDays,
      minOrders,
      offer,
      template: campaignTemplate,
    });
    setSavedCampaigns(readCampaigns());
    if (record && !campaignName) setCampaignName(record.name);
    setNotice(isAr ? 'تم حفظ الحملة — تقدر تعيد استخدامها لاحقاً ✓' : 'Campaign saved ✓');
  };

  const applyCampaign = (campaign) => {
    setCampaignName(campaign.name || '');
    setSegment(campaign.segment || 'all');
    setInactiveDays(Number(campaign.inactiveDays) || 30);
    setMinOrders(Number(campaign.minOrders) || 3);
    setOffer(campaign.offer || '');
    setCampaignTemplate(campaign.template || templates.offer);
    setSentQueueKeys(new Set());
    setNotice(isAr ? 'تم تحميل الحملة ✓' : 'Campaign loaded ✓');
  };

  const tabs = [
    { id: 'recovery', icon: Clock, label: isAr ? `السلات المتروكة (${candidates.length})` : `Carts (${candidates.length})` },
    { id: 'campaigns', icon: Megaphone, label: isAr ? 'العروض والتذكير' : 'Campaigns' },
    { id: 'settings', icon: Settings2, label: isAr ? 'وضع الإرسال و Meta' : 'Mode & Meta' },
    { id: 'log', icon: CheckCircle2, label: isAr ? 'السجل' : 'Log' },
  ];

  return (
    <div className="space-y-4">
      {/* Header + Current Mode Banner */}
      <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-600" />
            <h2 className="font-black text-base">
              {isAr ? 'رسائل وحملات الواتساب' : 'WhatsApp Recovery & Campaigns'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {dirty && (
              <span className="px-2 py-1 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                {isAr ? 'تغييرات غير محفوظة' : 'Unsaved'}
              </span>
            )}
            <button
              type="button"
              onClick={handleSave}
              className={`${btnBase} bg-meem-950 text-gold-400 border-meem-950`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Active Mode Indicator */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border text-[11px] font-bold ${
            isCloud
              ? 'bg-sky-50 border-sky-200 text-sky-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {isCloud ? <Cloud className="w-4 h-4 flex-shrink-0" /> : <Smartphone className="w-4 h-4 flex-shrink-0" />}
            <span>
              {isCloud
                ? isAr
                  ? 'الوضع الحالي: تلقائي عبر Meta Cloud API (here.now Proxy)'
                  : 'Mode: Auto via Meta Cloud API (here.now Proxy)'
                : isAr
                ? 'الوضع الحالي: إرسال يدوي سريع (wa.me) — مجاني بدون سيرفر وبدون خطر حظر'
                : 'Mode: Manual 1-click queue (wa.me) — Free, zero server, zero ban risk'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPanel('settings')}
            className="underline font-black flex-shrink-0"
          >
            {isAr ? 'تبديل الوضع' : 'Switch Mode'}
          </button>
        </div>

        {/* Sub Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const activeTab = panel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPanel(tab.id)}
                className={`px-2 py-2.5 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 border ${
                  activeTab
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-meem-50 text-meem-800 border-meem-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {saveMsg && <p className="text-xs font-black text-emerald-700">{saveMsg}</p>}
      {notice && (
        <p className="text-xs font-black text-meem-800 bg-white border border-meem-200 rounded-xl px-3 py-2">
          {notice}
        </p>
      )}

      {/* ============ 1. ABANDONED CARTS ============ */}
      {panel === 'recovery' && (
        <div className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-black text-sm">
                {isAr ? 'تذكير السلات المتروكة' : 'Abandoned Cart Recovery'}
              </h3>
              <p className="text-[11px] text-meem-500 font-bold">
                {isAr
                  ? `${candidates.length} جاهزة للتذكير من أصل ${allWithPhoneCarts.length} سلة برقم جوال.`
                  : `${candidates.length} ready out of ${allWithPhoneCarts.length} carts with phone.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshCarts}
              className={`${btnBase} bg-white text-meem-800 border-meem-200`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>{isAr ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>

          {candidates.length === 0 ? (
            <p className="text-xs text-meem-500 font-bold py-4 text-center">
              {isAr
                ? 'لا توجد سلات متروكة برقم جوال بانتظار التذكير حالياً.'
                : 'No pending abandoned carts with phone numbers right now.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {candidates.map((cart) => (
                <div
                  key={cart.id}
                  className="p-3 rounded-xl bg-meem-50 border border-meem-200 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-black text-meem-950">
                      <span>{cart.customerName || (isAr ? 'عميل' : 'Customer')}</span>
                      <span dir="ltr" className="text-meem-600">{cart.customerPhone}</span>
                      <span className="text-emerald-700">{Math.round(Number(cart.total) || 0)} ﷼</span>
                    </div>
                    <p className="text-[11px] text-meem-600 truncate">{cart.itemsSummary}</p>
                    <p className="text-[10px] text-meem-400">{formatTime(cart.timestamp, isAr)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      disabled={busyCartId === cart.id}
                      onClick={() => handleSendRecovery(cart)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {isCloud ? <Send className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                      <span>
                        {isCloud
                          ? isAr ? 'إرسال تلقائي' : 'Send Auto'
                          : isAr ? 'فتح وإرسال واتساب' : 'Open WhatsApp'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissRecovery(cart)}
                      className="px-2.5 py-2 rounded-xl bg-white border border-meem-200 text-meem-600 text-[11px] font-bold hover:bg-meem-100"
                      title={isAr ? 'تجاهل' : 'Dismiss'}
                    >
                      {isAr ? 'تجاهل' : 'Skip'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============ 2. CAMPAIGNS & WIN-BACK QUEUE ============ */}
      {panel === 'campaigns' && (
        <div className="space-y-4">
          {/* Audience Selection */}
          <div className={cardClass}>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-meem-950 text-gold-400 text-[11px] font-black flex items-center justify-center">
                ١
              </span>
              <h3 className="font-black text-sm">{isAr ? 'من سيستلم الرسالة؟' : 'Select Audience'}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'inactive', label: isAr ? 'العملاء الغائبون (تذكير)' : 'Long-absent customers' },
                { id: 'all', label: isAr ? 'كل العملاء (عروض)' : 'All customers' },
                { id: 'vip', label: isAr ? 'الأكثر طلباً (VIP)' : 'Top customers (VIP)' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSegment(item.id);
                    setSentQueueKeys(new Set());
                  }}
                  className={`px-3 py-2 rounded-xl text-[11px] font-black border ${
                    segment === item.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-meem-800 border-meem-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {segment === 'inactive' && (
                <label className="space-y-1 block">
                  <span className={labelClass}>
                    {isAr ? 'لم يطلب منذ كم يوم؟' : 'Days without order'}
                  </span>
                  <input
                    type="number"
                    min="1"
                    className={inputClass}
                    value={inactiveDays}
                    onChange={(e) => {
                      setInactiveDays(Number(e.target.value));
                      setSentQueueKeys(new Set());
                    }}
                  />
                </label>
              )}
              {segment === 'vip' && (
                <label className="space-y-1 block">
                  <span className={labelClass}>{isAr ? 'أقل عدد طلبات' : 'Minimum orders'}</span>
                  <input
                    type="number"
                    min="1"
                    className={inputClass}
                    value={minOrders}
                    onChange={(e) => {
                      setMinOrders(Number(e.target.value));
                      setSentQueueKeys(new Set());
                    }}
                  />
                </label>
              )}
              {availableAreas.length > 0 && (
                <label className="space-y-1 block">
                  <span className={labelClass}>
                    {isAr ? 'تصفية حسب الحارة / المنطقة (اختياري)' : 'Filter by area (optional)'}
                  </span>
                  <select
                    value={areaFilter}
                    onChange={(e) => {
                      setAreaFilter(e.target.value);
                      setSentQueueKeys(new Set());
                    }}
                    className={inputClass}
                  >
                    <option value="">{isAr ? 'جميع الحارات' : 'All areas'}</option>
                    {availableAreas.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-2 rounded-xl bg-meem-950 text-white text-[11px] font-black flex items-center gap-1">
                <Users className="w-3 h-3" />
                {isAr ? `${recipients.length} مستلم` : `${recipients.length} recipients`}
              </span>
              <button
                type="button"
                onClick={onRefreshCustomers}
                className={`${btnBase} bg-white text-meem-800 border-meem-200`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>{isAr ? 'تحديث العملاء' : 'Refresh customers'}</span>
              </button>
            </div>
          </div>

          {/* Message Composition */}
          <div className={cardClass}>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-meem-950 text-gold-400 text-[11px] font-black flex items-center justify-center">
                ٢
              </span>
              <h3 className="font-black text-sm">{isAr ? 'نص العرض والرسالة' : 'Message & Offer'}</h3>
            </div>
            <label className="space-y-1 block">
              <span className={labelClass}>
                {isAr ? 'نص العرض (يُضاف في {{offer}})' : 'Offer text ({{offer}})'}
              </span>
              <input
                className={inputClass}
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                placeholder={isAr ? 'مثال: خصم 15% اليوم على جميع الطلبات!' : 'e.g. 15% off today!'}
              />
            </label>
            <label className="space-y-1 block">
              <span className={labelClass}>
                {isAr ? 'قالب الرسالة (المتغيرات: {{name}} {{offer}} {{days}} {{menuUrl}})' : 'Message template'}
              </span>
              <textarea
                rows={4}
                className={inputClass}
                value={campaignTemplate}
                onChange={(e) => setCampaignTemplate(e.target.value)}
              />
            </label>
          </div>

          {/* Send Queue (Manual 1-Click or Cloud Auto) */}
          <div className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-meem-950 text-gold-400 text-[11px] font-black flex items-center justify-center">
                  ٣
                </span>
                <h3 className="font-black text-sm">
                  {isCloud
                    ? isAr ? 'الإرسال التلقائي عبر Meta' : 'Send via Meta Cloud API'
                    : isAr ? 'قائمة الإرسال السريع (ضغطة واحدة لكل عميل)' : '1-Click WhatsApp Queue'}
                </h3>
              </div>
              {!isCloud && sentQueueKeys.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSentQueueKeys(new Set())}
                  className="text-[11px] font-bold text-meem-500 underline"
                >
                  {isAr ? 'إعادة ضبط القائمة' : 'Reset queue'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isCloud ? (
                <button
                  type="button"
                  disabled={campaignBusy || recipients.length === 0}
                  onClick={handleStartCloudCampaign}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {campaignBusy
                      ? isAr ? 'جاري الإرسال...' : 'Sending...'
                      : isAr ? `إرسال تلقائي إلى ${recipients.length}` : `Send to ${recipients.length}`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!nextUnsentCustomer}
                  onClick={() => nextUnsentCustomer && openManualForCustomer(nextUnsentCustomer)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                >
                  <SkipForward className="w-4 h-4" />
                  <span>
                    {nextUnsentCustomer
                      ? isAr
                        ? `إرسال للعميل التالي (${nextUnsentCustomer.name || nextUnsentCustomer.phone})`
                        : `Next: ${nextUnsentCustomer.name || nextUnsentCustomer.phone}`
                      : isAr
                      ? 'اكتملت القائمة ✓'
                      : 'Queue complete ✓'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveCampaign}
                className={`${btnBase} bg-white text-meem-800 border-meem-200`}
              >
                <Save className="w-3 h-3" />
                <span>{isAr ? 'حفظ الحملة' : 'Save campaign'}</span>
              </button>
            </div>

            {isCloud && progress.total > 0 && (
              <div className="space-y-1">
                <div className="w-full h-2 rounded-full bg-meem-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600"
                    style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
                  />
                </div>
                <p className="text-[11px] font-bold text-meem-600">
                  {progress.done} / {progress.total}
                </p>
              </div>
            )}

            {/* Recipients 1-click list */}
            {recipients.length === 0 ? (
              <p className="text-xs text-meem-500 font-bold py-2">
                {isAr ? 'لا يوجد عملاء في هذه الشريحة حالياً.' : 'No customers match this filter.'}
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-1.5 pt-1">
                {recipients.map((customer) => {
                  const key = customer.customerKey || customer.id || customer.phone;
                  const done = sentQueueKeys.has(key);
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                        done
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-meem-50 border-meem-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-black text-meem-950">
                          <span className="truncate">{customer.name || (isAr ? 'عميل' : 'Customer')}</span>
                          <span dir="ltr" className="text-meem-600 font-bold">{customer.phone}</span>
                          {customer.area && (
                            <span className="px-1.5 py-0.5 rounded bg-gold-100 text-[10px] font-bold text-meem-900">
                              {customer.area}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] font-bold text-meem-500">
                          {customer.ordersCount || 0} {isAr ? 'طلب' : 'orders'} • {Math.round(customer.totalSpent || 0)} ﷼
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openManualForCustomer(customer)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 flex-shrink-0 ${
                          done
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                        <span>{done ? (isAr ? 'تم الفتح' : 'Opened') : (isAr ? 'واتساب' : 'Send')}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {savedCampaigns.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-meem-200">
                <p className={labelClass}>{isAr ? 'حملات محفوظة' : 'Saved campaigns'}</p>
                {savedCampaigns.slice(0, 8).map((campaign) => (
                  <div
                    key={campaign.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-meem-50 border border-meem-200"
                  >
                    <div className="min-w-0">
                      <span className="block text-[11px] font-black text-meem-950 truncate">
                        {campaign.name}
                      </span>
                      <span className="block text-[10px] text-meem-500">
                        {formatTime(campaign.savedAt, isAr)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => applyCampaign(campaign)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-meem-200 text-[10px] font-black"
                      >
                        {isAr ? 'تحميل' : 'Load'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteCampaign(campaign.id);
                          setSavedCampaigns(readCampaigns());
                        }}
                        className="p-1 rounded-lg text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ 3. MODE & META CLOUD API SWITCH ============ */}
      {panel === 'settings' && (
        <div className="space-y-4">
          <div className={cardClass}>
            <h3 className="font-black text-sm">
              {isAr ? 'اختر طريقة إرسال رسائل الواتساب' : 'Choose Sending Mode'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm({ ...form, mode: 'manual' })}
                className={`p-4 rounded-2xl border text-start space-y-1 transition-all ${
                  form.mode !== 'cloud'
                    ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500'
                    : 'bg-meem-50 border-meem-200 hover:border-meem-400'
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs text-meem-950">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  <span>{isAr ? 'يدوي سريع (wa.me) — مفعّل الآن' : 'Manual 1-Click (wa.me)'}</span>
                </div>
                <p className="text-[11px] text-meem-600 font-bold leading-relaxed">
                  {isAr
                    ? 'مجاني بالكامل بدون سيرفر أو بطاقة بنكية وبدون أي خطر حظر. يفتح واتساب بالرسالة جاهزة وتضغط إرسال.'
                    : '100% free, no server, no credit card, zero ban risk.'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setForm({ ...form, mode: 'cloud' })}
                className={`p-4 rounded-2xl border text-start space-y-1 transition-all ${
                  form.mode === 'cloud'
                    ? 'bg-sky-50 border-sky-500 ring-1 ring-sky-500'
                    : 'bg-meem-50 border-meem-200 hover:border-meem-400'
                }`}
              >
                <div className="flex items-center gap-2 font-black text-xs text-meem-950">
                  <Cloud className="w-4 h-4 text-sky-600" />
                  <span>{isAr ? 'Meta WhatsApp Cloud API (مستقبلاً)' : 'Meta Cloud API (Auto)'}</span>
                </div>
                <p className="text-[11px] text-meem-600 font-bold leading-relaxed">
                  {isAr
                    ? 'إرسال تلقائي رسمي عبر مسار here.now Proxy عند إكمال تجهيز حساب Meta والقوالب المعتمدة.'
                    : 'Official automated sending via here.now Proxy once Meta setup is complete.'}
                </p>
              </button>
            </div>
          </div>

          {/* Discount Settings */}
          <div className={cardClass}>
            <h3 className="font-black text-sm">{isAr ? 'عرض / كود الخصم (اختياري)' : 'Discount Offer'}</h3>
            <label className="flex items-center gap-2 text-xs font-black text-meem-900 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.discountEnabled)}
                onChange={(e) => setForm({ ...form, discountEnabled: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>{isAr ? 'إرفاق خصم مع رسائل التذكير بالسلة' : 'Include discount in cart reminders'}</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="number"
                min="1"
                max="90"
                className={inputClass}
                value={form.discountPercent}
                onChange={(e) => setForm({ ...form, discountPercent: Number(e.target.value) })}
                placeholder={isAr ? 'نسبة الخصم %' : 'Discount %'}
              />
              <input
                className={inputClass}
                value={form.discountCode || ''}
                onChange={(e) => setForm({ ...form, discountCode: e.target.value })}
                placeholder={isAr ? 'كود الخصم (مثال: MEEM10)' : 'Code (e.g. MEEM10)'}
              />
            </div>
          </div>

          {/* Meta Cloud API Configuration (Ready for when user finishes Meta setup) */}
          <div className={cardClass}>
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-sky-600" />
              <h3 className="font-black text-sm">
                {isAr ? 'إعدادات Meta Cloud API (عند الجاهزية)' : 'Meta Cloud API Setup'}
              </h3>
            </div>
            <p className="text-[11px] text-meem-600 font-bold leading-relaxed bg-sky-50 border border-sky-200 rounded-xl p-3">
              {isAr
                ? 'لتفعيل الإرسال التلقائي لاحقاً: (1) أضف السر WHATSAPP_TOKEN في لوحة here.now، (2) ارفع ملف .herenow/proxy.json موجهاً إلى Graph API برقم الهاتف، (3) اعتمد القوالب الثلاثة في Meta ثم بدّل الوضع إلى Meta Cloud API.'
                : 'To activate later: add WHATSAPP_TOKEN secret in here.now, deploy .herenow/proxy.json pointing to Meta Graph API, approve the 3 templates, and switch mode to Meta Cloud API.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'قالب السلة المتروكة' : 'Recovery Template'}</span>
                <input
                  dir="ltr"
                  className={inputClass}
                  value={cloudTemplates.recovery}
                  onChange={(e) =>
                    setCloudTemplates({ ...cloudTemplates, recovery: e.target.value })
                  }
                />
              </label>
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'قالب العروض' : 'Offer Template'}</span>
                <input
                  dir="ltr"
                  className={inputClass}
                  value={cloudTemplates.offer}
                  onChange={(e) =>
                    setCloudTemplates({ ...cloudTemplates, offer: e.target.value })
                  }
                />
              </label>
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'قالب العملاء الغائبين' : 'Win-back Template'}</span>
                <input
                  dir="ltr"
                  className={inputClass}
                  value={cloudTemplates.winback}
                  onChange={(e) =>
                    setCloudTemplates({ ...cloudTemplates, winback: e.target.value })
                  }
                />
              </label>
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'لغة القوالب' : 'Language Code'}</span>
                <input
                  dir="ltr"
                  className={inputClass}
                  value={form.cloudTemplateLang || 'ar'}
                  onChange={(e) => setForm({ ...form, cloudTemplateLang: e.target.value })}
                />
              </label>
            </div>

            <div className="pt-2 border-t border-meem-200 space-y-2">
              <span className={labelClass}>
                {isAr ? 'اختبار اتصال Meta Cloud API' : 'Test Meta Cloud API'}
              </span>
              <div className="flex flex-wrap gap-2">
                <input
                  type="tel"
                  dir="ltr"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="9665xxxxxxxx"
                  className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-meem-200 bg-white text-xs font-bold"
                />
                <select
                  value={testTemplateKey}
                  onChange={(e) => setTestTemplateKey(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-meem-200 bg-white text-xs font-bold"
                >
                  <option value="offer">{isAr ? 'عرض' : 'Offer'}</option>
                  <option value="recovery">{isAr ? 'سلة متروكة' : 'Recovery'}</option>
                  <option value="winback">{isAr ? 'عميل غائب' : 'Win-back'}</option>
                </select>
                <button
                  type="button"
                  disabled={testBusy}
                  onClick={handleSendTestCloud}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-black disabled:opacity-50"
                >
                  {testBusy ? (isAr ? 'جاري الفحص...' : 'Testing...') : isAr ? 'إرسال تجريبي' : 'Send Test'}
                </button>
              </div>
              {testResult && (
                <p className="text-[11px] font-bold text-meem-800 bg-meem-50 border border-meem-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0" />
                  <span>{testResult}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============ 4. LOG ============ */}
      {panel === 'log' && (
        <div className={cardClass}>
          <h3 className="font-black text-sm">{isAr ? 'سجل الإرسال' : 'Send Log'}</h3>
          {log.length === 0 ? (
            <p className="text-xs text-meem-500 font-bold py-4 text-center">
              {isAr ? 'لا توجد رسائل مسجلة بعد.' : 'No logged messages yet.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {log.slice(0, 60).map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded-xl bg-meem-50 border border-meem-200 flex items-start justify-between gap-2 text-[11px]"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-black text-meem-950 flex items-center gap-2">
                      <span>{entry.name || entry.phone}</span>
                      <span dir="ltr" className="text-meem-500 font-bold">{entry.phone}</span>
                    </div>
                    {entry.message && (
                      <p className="text-meem-600 line-clamp-2">{entry.message}</p>
                    )}
                    {entry.error && (
                      <p className="text-red-600 font-bold">{describeSendError(entry.error)}</p>
                    )}
                  </div>
                  <div className="text-end flex-shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-black ${
                        entry.status === 'sent'
                          ? 'bg-emerald-100 text-emerald-800'
                          : entry.status === 'link'
                          ? 'bg-sky-100 text-sky-800'
                          : entry.status === 'dismissed'
                          ? 'bg-meem-200 text-meem-700'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {entry.status === 'sent'
                        ? isAr ? 'مرسل (Meta)' : 'Sent'
                        : entry.status === 'link'
                        ? isAr ? 'رابط يدوي' : 'Manual link'
                        : entry.status === 'dismissed'
                        ? isAr ? 'تجاهل' : 'Skipped'
                        : isAr ? 'فشل' : 'Failed'}
                    </span>
                    <div className="text-[10px] text-meem-400">{formatTime(entry.ts, isAr)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
