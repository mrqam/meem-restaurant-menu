import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageCircle,
  Send,
  Megaphone,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  Users,
  Clock,
  Trash2,
  Save,
  QrCode,
  Unplug,
  SkipForward,
  Check,
  Settings2,
  Bell,
} from 'lucide-react';
import {
  mergeWhatsAppSettings,
  getRecoveryCandidates,
  buildRecoveryMessage,
  buildWhatsAppLink,
  buildCampaignMessage,
  sendRecoveryMessage,
  sendGatewayCampaign,
  segmentCustomers,
  readSendLog,
  mergeSendLog,
  logSend,
  normalizeWhatsAppPhone,
  fetchGatewayStatus,
  logoutGateway,
  sendTestOwnerAlert,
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
  const [saveMsg, setSaveMsg] = useState('');
  const [localLog, setLog] = useState(() => readSendLog());
  const [status, setStatus] = useState({ online: false, connected: false });
  const [statusLoading, setStatusLoading] = useState(false);
  const [busyCartId, setBusyCartId] = useState('');
  const [notice, setNotice] = useState('');
  const [panel, setPanel] = useState('recovery');
  const [showConnFields, setShowConnFields] = useState(false);
  const [showRecoverySettings, setShowRecoverySettings] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const choseTab = useRef(false);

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

  const log = useMemo(() => mergeSendLog(localLog, status.recent), [localLog, status.recent]);

  useEffect(() => {
    setForm(saved);
    setTemplates(saved.templates);
  }, [saved]);

  useEffect(() => {
    setCampaignTemplate(segment === 'inactive' ? templates.winback : templates.offer);
  }, [segment]);

  const activeSettings = useMemo(
    () => mergeWhatsAppSettings({ ...form, templates }),
    [form, templates]
  );

  const isAutoConnected = activeSettings.mode === 'gateway' && status.connected;

  const candidates = useMemo(
    () => getRecoveryCandidates(abandonedCarts, activeSettings, log),
    [abandonedCarts, activeSettings, log]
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
    () => JSON.stringify({ ...form, templates }) !== JSON.stringify(saved),
    [form, templates, saved]
  );

  const refreshStatus = async () => {
    if (!String(form.gatewayUrl || '').trim()) {
      setStatus({ online: false, connected: false, missingUrl: true });
      return;
    }
    setStatusLoading(true);
    const next = await fetchGatewayStatus(form.gatewayUrl, form.gatewayToken);
    setStatus(next);
    setStatusLoading(false);
    if (!choseTab.current && next.connected) {
      choseTab.current = true;
      setPanel('recovery');
    }
  };

  useEffect(() => {
    if (!String(form.gatewayUrl || '').trim()) return undefined;
    let active = true;
    let timer = null;
    const tick = async () => {
      const next = await fetchGatewayStatus(form.gatewayUrl, form.gatewayToken);
      if (!active) return;
      setStatus(next);
      timer = setTimeout(tick, next.connected ? 25000 : next.online ? 6000 : 20000);
    };
    tick();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [form.gatewayUrl, form.gatewayToken]);

  const handleSave = () => {
    onSave?.({ ...form, templates });
    setSaveMsg(isAr ? 'تم الحفظ ✓' : 'Saved ✓');
    setTimeout(() => setSaveMsg(''), 2500);
  };

  const markLog = (entry) => {
    logSend(entry);
    setLog(readSendLog());
  };

  const handleLogout = async () => {
    setStatusLoading(true);
    await logoutGateway(form.gatewayUrl, form.gatewayToken);
    await refreshStatus();
    setNotice(isAr ? 'تم فصل الرقم — امسح الرمز الجديد لإعادة الربط.' : 'Unlinked.');
  };

  const handleSendRecovery = async (cart) => {
    setBusyCartId(cart.id);
    setNotice('');
    const message = buildRecoveryMessage(cart, activeSettings);
    if (isAutoConnected) {
      const result = await sendRecoveryMessage({ cart, settings: activeSettings });
      setNotice(
        result.ok
          ? isAr
            ? `تم إرسال التذكير إلى ${cart.customerName || cart.customerPhone} ✓`
            : 'Sent ✓'
          : describeSendError(result.error)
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

  const sendToCustomer = (customer) => {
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
  };

  const nextUnsentCustomer = useMemo(
    () =>
      recipients.find((c) => !sentQueueKeys.has(c.customerKey || c.id || c.phone)) || null,
    [recipients, sentQueueKeys]
  );

  const handleStartAutoCampaign = async () => {
    if (recipients.length === 0) return;
    setCampaignBusy(true);
    setNotice('');
    setProgress({ done: 0, total: recipients.length });
    const res = await sendGatewayCampaign({
      customers: recipients,
      template: campaignTemplate,
      settings: activeSettings,
      segment,
      offer,
      inactiveDays: Number(inactiveDays) || 30,
      onProgress: (done, total) => setProgress({ done, total }),
    });
    setCampaignBusy(false);
    await refreshStatus();
    setNotice(
      res.stopped
        ? describeSendError(res.error)
        : isAr
        ? `تم إرسال الحملة — نجح: ${res.sent}، فشل: ${res.failed}`
        : `Done — sent: ${res.sent}, failed: ${res.failed}`
    );
  };

  const handleSaveCampaign = () => {
    const rec = saveCampaign({
      name: campaignName,
      segment,
      inactiveDays,
      minOrders,
      offer,
      template: campaignTemplate,
    });
    setSavedCampaigns(readCampaigns());
    if (rec && !campaignName) setCampaignName(rec.name);
    setNotice(isAr ? 'تم حفظ الحملة ✓' : 'Saved ✓');
  };

  const applyCampaign = (campaign) => {
    setCampaignName(campaign.name || '');
    setSegment(campaign.segment || 'all');
    setInactiveDays(Number(campaign.inactiveDays) || 30);
    setMinOrders(Number(campaign.minOrders) || 3);
    setOffer(campaign.offer || '');
    setCampaignTemplate(campaign.template || templates.offer);
    setSentQueueKeys(new Set());
  };

  const tabs = [
    { id: 'recovery', icon: Clock, label: isAr ? `السلات المتروكة (${candidates.length})` : `Carts (${candidates.length})` },
    { id: 'campaigns', icon: Megaphone, label: isAr ? 'العروض والتذكير' : 'Campaigns' },
    { id: 'automation', icon: Bell, label: isAr ? 'الردود والتنبيهات' : 'Auto & Alerts' },
    { id: 'connect', icon: QrCode, label: isAr ? 'ربط الرقم' : 'Link Phone' },
    { id: 'log', icon: CheckCircle2, label: isAr ? 'السجل' : 'Log' },
  ];

  return (
    <div className="space-y-4">
      {/* Clean Header */}
      <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-600" />
            <h2 className="font-black text-base">{isAr ? 'الواتساب' : 'WhatsApp'}</h2>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                isAutoConnected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-meem-100 text-meem-700'
              }`}
            >
              {isAutoConnected
                ? isAr ? 'متصل' : 'Connected'
                : isAr ? 'غير مرتبط' : 'Not linked'}
            </span>
          </div>
          {dirty && (
            <button
              type="button"
              onClick={handleSave}
              className={`${btnBase} bg-meem-950 text-gold-400 border-meem-950`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isAr ? 'حفظ التغييرات' : 'Save'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const activeTab = panel === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  choseTab.current = true;
                  setPanel(tab.id);
                }}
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
        <div className="space-y-4">
          <div className={cardClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-black text-sm">
                  {isAr ? 'السلات المتروكة' : 'Abandoned Carts'}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    form.recoveryEnabled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-700'
                  }`}
                >
                  {form.recoveryEnabled
                    ? isAr ? 'التذكير مفعّل' : 'Active'
                    : isAr ? 'متوقف' : 'Paused'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRecoverySettings((v) => !v)}
                  className={`${btnBase} bg-white text-meem-800 border-meem-200`}
                >
                  <Settings2 className="w-3 h-3" />
                  <span>{isAr ? 'إعدادات التذكير والخصم' : 'Settings'}</span>
                </button>
                <button
                  type="button"
                  onClick={onRefreshCarts}
                  className={`${btnBase} bg-white text-meem-800 border-meem-200`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{isAr ? 'تحديث' : 'Refresh'}</span>
                </button>
              </div>
            </div>

            {showRecoverySettings && (
              <div className="p-4 rounded-2xl bg-meem-50 border border-meem-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-black text-meem-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.recoveryEnabled)}
                      onChange={(e) => setForm({ ...form, recoveryEnabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>
                      {isAr ? 'تشغيل إرسال تذكير السلات المتروكة تلقائياً' : 'Enable automatic reminders'}
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 block">
                    <span className={labelClass}>{isAr ? 'الانتظار قبل التذكير (دقيقة)' : 'Delay (minutes)'}</span>
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      className={inputClass}
                      value={form.recoveryDelayMinutes ?? 20}
                      onChange={(e) =>
                        setForm({ ...form, recoveryDelayMinutes: Number(e.target.value) || 20 })
                      }
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className={labelClass}>{isAr ? 'عدم تكرار لنفس الرقم قبل (ساعة)' : 'Cooldown (hours)'}</span>
                    <input
                      type="number"
                      min="1"
                      max="168"
                      className={inputClass}
                      value={form.recoveryCooldownHours ?? 24}
                      onChange={(e) =>
                        setForm({ ...form, recoveryCooldownHours: Number(e.target.value) || 24 })
                      }
                    />
                  </label>
                </div>

                <label className="space-y-1 block">
                  <span className={labelClass}>{isAr ? 'نص رسالة التذكير' : 'Reminder message'}</span>
                  <textarea
                    rows={4}
                    className={inputClass}
                    value={templates.recovery}
                    onChange={(e) => setTemplates({ ...templates, recovery: e.target.value })}
                  />
                  <span className="text-[10px] font-bold text-meem-500 block">
                    {isAr
                      ? 'المتغيرات المتاحة: {{name}} الاسم · {{items}} الأصناف · {{total}} الإجمالي · {{offer}} الخصم · {{menuUrl}} الرابط'
                      : 'Vars: {{name}}, {{items}}, {{total}}, {{offer}}, {{menuUrl}}'}
                  </span>
                </label>

                <div className="pt-2 border-t border-meem-200 space-y-2.5">
                  <label className="flex items-center gap-2 text-xs font-black text-meem-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(form.discountEnabled)}
                      onChange={(e) => setForm({ ...form, discountEnabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    <span>{isAr ? 'تفعيل خصم وتطبيقه على السلة' : 'Enable discount code'}</span>
                  </label>

                  {form.discountEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label className="space-y-1 block">
                        <span className={labelClass}>{isAr ? 'نسبة الخصم (%)' : 'Discount (%)'}</span>
                        <input
                          type="number"
                          min="1"
                          max="90"
                          className={inputClass}
                          value={form.discountPercent ?? 10}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              discountPercent: Math.max(1, Math.min(90, Number(e.target.value) || 10)),
                            })
                          }
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className={labelClass}>{isAr ? 'كود الخصم' : 'Discount Code'}</span>
                        <input
                          className={inputClass}
                          value={form.discountCode || ''}
                          onChange={(e) => setForm({ ...form, discountCode: e.target.value })}
                          placeholder="MEEM10"
                          dir="ltr"
                        />
                      </label>
                      <label className="space-y-1 block">
                        <span className={labelClass}>{isAr ? 'سطر خصم مخصص (اختياري)' : 'Custom text (opt)'}</span>
                        <input
                          className={inputClass}
                          value={form.discountText || ''}
                          onChange={(e) => setForm({ ...form, discountText: e.target.value })}
                          placeholder={isAr ? 'مثال: خصم 10% اليوم فقط' : 'Optional text'}
                        />
                      </label>
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="px-5 py-2 rounded-xl bg-meem-950 text-gold-400 text-xs font-black flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isAr ? 'حفظ الإعدادات' : 'Save Settings'}</span>
                  </button>
                </div>
              </div>
            )}

            {candidates.length === 0 ? (
              <p className="text-xs text-meem-500 font-bold py-6 text-center">
                {isAr ? 'لا توجد سلات متروكة بانتظار التذكير.' : 'No pending abandoned carts.'}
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
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        disabled={busyCartId === cart.id}
                        onClick={() => handleSendRecovery(cart)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isAutoConnected ? <Send className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                        <span>{isAr ? 'إرسال تذكير' : 'Send'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => dismissRecovery(cart)}
                        className="px-2.5 py-2 rounded-xl bg-white border border-meem-200 text-meem-600 text-[11px] font-bold hover:bg-meem-100"
                      >
                        {isAr ? 'تجاهل' : 'Skip'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============ 2. CAMPAIGNS & WIN-BACK ============ */}
      {panel === 'campaigns' && (
        <div className="space-y-4">
          <div className={cardClass}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'inactive', label: isAr ? 'العملاء الغائبون' : 'Absent customers' },
                { id: 'all', label: isAr ? 'كل العملاء' : 'All customers' },
                { id: 'vip', label: isAr ? 'الأكثر طلباً' : 'Top customers' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSegment(item.id);
                    setSentQueueKeys(new Set());
                  }}
                  className={`px-3 py-2.5 rounded-xl text-xs font-black border ${
                    segment === item.id
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-meem-50 text-meem-800 border-meem-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {segment === 'inactive' && (
                <label className="space-y-1 block">
                  <span className={labelClass}>{isAr ? 'غائب منذ (يوم)' : 'Absent days'}</span>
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
                  <span className={labelClass}>{isAr ? 'أقل عدد طلبات' : 'Min orders'}</span>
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
                  <span className={labelClass}>{isAr ? 'الحارة / المنطقة' : 'Area'}</span>
                  <select
                    value={areaFilter}
                    onChange={(e) => {
                      setAreaFilter(e.target.value);
                      setSentQueueKeys(new Set());
                    }}
                    className={inputClass}
                  >
                    <option value="">{isAr ? 'الكل' : 'All'}</option>
                    {availableAreas.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="space-y-1 block">
              <span className={labelClass}>{isAr ? 'نص العرض' : 'Offer'}</span>
              <input
                className={inputClass}
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                placeholder={isAr ? 'مثال: خصم 15% اليوم على جميع الطلبات' : 'e.g. 15% off today'}
              />
            </label>

            <label className="space-y-1 block">
              <span className={labelClass}>{isAr ? 'نص الرسالة' : 'Message'}</span>
              <textarea
                rows={4}
                className={inputClass}
                value={campaignTemplate}
                onChange={(e) => setCampaignTemplate(e.target.value)}
              />
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="px-3 py-2 rounded-xl bg-meem-950 text-white text-[11px] font-black flex items-center gap-1">
                <Users className="w-3 h-3" />
                {recipients.length} {isAr ? 'عميل' : 'customers'}
              </span>

              {isAutoConnected ? (
                <button
                  type="button"
                  disabled={campaignBusy || recipients.length === 0}
                  onClick={handleStartAutoCampaign}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {campaignBusy
                      ? isAr ? 'جاري الإرسال...' : 'Sending...'
                      : isAr ? `إرسال للجميع (${recipients.length})` : `Send to all (${recipients.length})`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!nextUnsentCustomer}
                  onClick={() => nextUnsentCustomer && sendToCustomer(nextUnsentCustomer)}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
                >
                  <SkipForward className="w-4 h-4" />
                  <span>
                    {nextUnsentCustomer
                      ? isAr
                        ? `إرسال للتالي (${nextUnsentCustomer.name || nextUnsentCustomer.phone})`
                        : `Next: ${nextUnsentCustomer.name || nextUnsentCustomer.phone}`
                      : isAr
                      ? 'تم الإرسال للكل ✓'
                      : 'Done ✓'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSaveCampaign}
                className={`${btnBase} bg-white text-meem-800 border-meem-200`}
              >
                <Save className="w-3 h-3" />
                <span>{isAr ? 'حفظ الحملة' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={onRefreshCustomers}
                className={`${btnBase} bg-white text-meem-800 border-meem-200`}
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>

            {isAutoConnected && progress.total > 0 && (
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
          </div>

          {/* Customers List */}
          {recipients.length > 0 && (
            <div className={cardClass}>
              <div className="max-h-72 overflow-y-auto space-y-1.5">
                {recipients.map((customer) => {
                  const key = customer.customerKey || customer.id || customer.phone;
                  const done = sentQueueKeys.has(key);
                  return (
                    <div
                      key={key}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                        done ? 'bg-emerald-50/70 border-emerald-200' : 'bg-meem-50 border-meem-200'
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
                      </div>
                      <button
                        type="button"
                        onClick={() => sendToCustomer(customer)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 flex-shrink-0 ${
                          done ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                        <span>{done ? (isAr ? 'تم' : 'Done') : isAr ? 'إرسال' : 'Send'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {savedCampaigns.length > 0 && (
            <div className={cardClass}>
              <p className={labelClass}>{isAr ? 'حملات محفوظة' : 'Saved campaigns'}</p>
              <div className="space-y-1.5">
                {savedCampaigns.slice(0, 8).map((campaign) => (
                  <div
                    key={campaign.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-meem-50 border border-meem-200"
                  >
                    <span className="text-xs font-black text-meem-950 truncate">{campaign.name}</span>
                    <div className="flex items-center gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => applyCampaign(campaign)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-meem-200 text-[10px] font-black"
                      >
                        {isAr ? 'اختيار' : 'Load'}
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
            </div>
          )}
        </div>
      )}

      {/* ============ 2.5. AUTO-REPLIES & OWNER ALERTS ============ */}
      {panel === 'automation' && (
        <div className="space-y-4">
          <div className={cardClass}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-sm">
                  {isAr ? 'الردود الآلية للزبائن' : 'Auto-Replies'}
                </h3>
                <p className="text-[11px] text-meem-500 font-bold">
                  {isAr
                    ? 'يرد رقم المطعم تلقائياً عند وصول طلب أو رسالة من الزبون.'
                    : 'Automatically replies when customers message.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.autoReplyEnabled)}
                  onChange={(e) => setForm({ ...form, autoReplyEnabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>{form.autoReplyEnabled ? (isAr ? 'مفعّل' : 'On') : (isAr ? 'موقوف' : 'Off')}</span>
              </label>
            </div>

            {form.autoReplyEnabled && (
              <div className="space-y-3 pt-2 border-t border-meem-100">
                <label className="flex items-center gap-2 text-xs font-black text-meem-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.autoReplyOrderEnabled)}
                    onChange={(e) => setForm({ ...form, autoReplyOrderEnabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>{isAr ? 'رد تلقائي عند وصول طلب جديد وموقع' : 'Auto-reply to new orders'}</span>
                </label>

                {form.autoReplyOrderEnabled && (
                  <label className="space-y-1 block">
                    <span className={labelClass}>{isAr ? 'نص رسالة تأكيد استلام الطلب' : 'Order reply text'}</span>
                    <textarea
                      rows={3}
                      className={inputClass}
                      value={templates.orderReply}
                      onChange={(e) => setTemplates({ ...templates, orderReply: e.target.value })}
                    />
                  </label>
                )}

                <label className="flex items-center gap-2 text-xs font-black text-meem-800 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(form.autoReplyGeneralEnabled)}
                    onChange={(e) => setForm({ ...form, autoReplyGeneralEnabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>{isAr ? 'رد ترحيبي عام لأي رسالة أخرى' : 'General welcome reply'}</span>
                </label>

                {form.autoReplyGeneralEnabled && (
                  <div className="space-y-2">
                    <label className="space-y-1 block">
                      <span className={labelClass}>{isAr ? 'نص الرد الترحيبي العام' : 'General reply text'}</span>
                      <textarea
                        rows={3}
                        className={inputClass}
                        value={templates.generalReply}
                        onChange={(e) => setTemplates({ ...templates, generalReply: e.target.value })}
                      />
                    </label>
                    <label className="space-y-1 block max-w-[200px]">
                      <span className={labelClass}>{isAr ? 'لا يُكرر لنفس الزبون قبل (ساعات)' : 'Cooldown (hours)'}</span>
                      <input
                        type="number"
                        min="1"
                        max="72"
                        className={inputClass}
                        value={form.autoReplyCooldownHours ?? 6}
                        onChange={(e) =>
                          setForm({ ...form, autoReplyCooldownHours: Number(e.target.value) || 6 })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className={cardClass}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-sm">
                  {isAr ? 'تنبيهات صاحب العمل' : 'Owner Alerts'}
                </h3>
                <p className="text-[11px] text-meem-500 font-bold">
                  {isAr
                    ? 'تصلك رسالة تنبيه فورية من رقم المطعم عند وصول طلب جديد.'
                    : 'Receive instant WhatsApp alerts from the restaurant number.'}
                </p>
              </div>
              <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.ownerAlertsEnabled)}
                  onChange={(e) => setForm({ ...form, ownerAlertsEnabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>{form.ownerAlertsEnabled ? (isAr ? 'مفعّل' : 'On') : (isAr ? 'موقوف' : 'Off')}</span>
              </label>
            </div>

            <div className="space-y-3 pt-2 border-t border-meem-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="space-y-1 block">
                  <span className={labelClass}>{isAr ? 'رقم واتساب صاحب العمل' : 'Owner WhatsApp Phone'}</span>
                  <input
                    className={inputClass}
                    value={form.ownerPhone || ''}
                    onChange={(e) => setForm({ ...form, ownerPhone: e.target.value })}
                    placeholder="05xxxxxxxx"
                    dir="ltr"
                  />
                </label>
                <button
                  type="button"
                  disabled={testingAlert || !String(form.ownerPhone || '').trim()}
                  onClick={async () => {
                    setTestingAlert(true);
                    setNotice('');
                    const res = await sendTestOwnerAlert({
                      gatewayUrl: form.gatewayUrl,
                      gatewayToken: form.gatewayToken,
                      phone: form.ownerPhone,
                    });
                    setTestingAlert(false);
                    setNotice(
                      res.ok
                        ? isAr
                          ? 'تم إرسال رسالة التنبيه التجريبي إلى جوالك ✓'
                          : 'Test alert sent ✓'
                        : describeSendError(res.error)
                    );
                  }}
                  className={`${btnBase} bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 py-2.5 disabled:opacity-50`}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{testingAlert ? (isAr ? 'جاري الإرسال...' : 'Sending...') : (isAr ? 'إرسال تنبيه تجريبي' : 'Send Test Alert')}</span>
                </button>
              </div>

              <label className="flex items-center gap-2 text-xs font-black text-meem-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.ownerAlertOrders)}
                  onChange={(e) => setForm({ ...form, ownerAlertOrders: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>{isAr ? 'تنبيه عند وصول طلب جديد على واتساب المطعم' : 'Alert on new order'}</span>
              </label>

              <label className="flex items-center gap-2 text-xs font-black text-meem-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.ownerAlertAbandoned)}
                  onChange={(e) => setForm({ ...form, ownerAlertAbandoned: e.target.checked })}
                  className="w-4 h-4 accent-emerald-600"
                />
                <span>{isAr ? 'تنبيه عند إرسال تذكير لسلات متروكة' : 'Alert on abandoned cart reminders'}</span>
              </label>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2.5 rounded-xl bg-meem-950 text-gold-400 text-xs font-black flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isAr ? 'حفظ الإعدادات' : 'Save Settings'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============ 3. CONNECT QR ============ */}
      {panel === 'connect' && (
        <div className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-sm">{isAr ? 'ربط رقم واتساب المطعم' : 'Link WhatsApp'}</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowConnFields((v) => !v)}
                className={`${btnBase} bg-white text-meem-700 border-meem-200`}
              >
                <Settings2 className="w-3 h-3" />
                <span>{isAr ? 'إعدادات الربط' : 'Settings'}</span>
              </button>
              <button
                type="button"
                onClick={refreshStatus}
                className={`${btnBase} bg-white text-meem-800 border-meem-200`}
              >
                <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'تحديث' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {status.connected ? (
            <div className="text-center space-y-2 py-6 bg-emerald-50 rounded-2xl border border-emerald-200">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              <p className="text-sm font-black text-emerald-900">
                {isAr ? 'واتساب المطعم متصل وجاهز' : 'Connected & ready'}
              </p>
              <p className="text-xs font-bold text-meem-700" dir="ltr">
                {String(status.me || '').split(':')[0].split('@')[0]}
              </p>
              <button
                type="button"
                onClick={handleLogout}
                className={`${btnBase} bg-white text-red-600 border-red-200 mx-auto mt-2`}
              >
                <Unplug className="w-3 h-3" />
                <span>{isAr ? 'فصل الرقم' : 'Unlink'}</span>
              </button>
            </div>
          ) : status.online && status.qr ? (
            <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-meem-50 border border-meem-200">
              <img
                src={status.qr}
                alt="WhatsApp QR"
                className="w-52 h-52 bg-white rounded-xl border border-meem-200 p-2 flex-shrink-0"
              />
              <ol className="text-xs font-bold text-meem-800 space-y-2 list-decimal list-inside">
                <li>{isAr ? 'افتح واتساب على جوال المطعم' : 'Open WhatsApp on phone'}</li>
                <li>{isAr ? 'الإعدادات ← الأجهزة المرتبطة' : 'Settings → Linked devices'}</li>
                <li>{isAr ? 'اضغط «ربط جهاز» وامسح الرمز' : 'Tap Link a device and scan'}</li>
              </ol>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-meem-50 border border-meem-200 text-xs font-bold text-meem-700 text-center space-y-2">
              <QrCode className="w-8 h-8 text-meem-400 mx-auto" />
              <p>
                {status.authError
                  ? isAr ? 'كلمة مرور الربط غير صحيحة.' : 'Invalid password.'
                  : !String(form.gatewayUrl || '').trim()
                  ? isAr ? 'أدخل رابط الربط من «إعدادات الربط» بالأعلى لإظهار رمز QR.' : 'Enter link URL in Settings above.'
                  : isAr ? 'بانتظار الاتصال وظهور رمز QR...' : 'Waiting for connection...'}
              </p>
            </div>
          )}

          {(showConnFields || !String(form.gatewayUrl || '').trim()) && (
            <div className="pt-3 border-t border-meem-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'رابط الربط' : 'Connection URL'}</span>
                <input
                  className={inputClass}
                  value={form.gatewayUrl || ''}
                  onChange={(e) => setForm({ ...form, gatewayUrl: e.target.value })}
                  placeholder="https://..."
                  dir="ltr"
                />
              </label>
              <label className="space-y-1 block">
                <span className={labelClass}>{isAr ? 'كلمة المرور' : 'Password'}</span>
                <input
                  className={inputClass}
                  type="password"
                  value={form.gatewayToken || ''}
                  onChange={(e) => setForm({ ...form, gatewayToken: e.target.value })}
                  dir="ltr"
                />
              </label>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onSave?.({ ...form, mode: 'gateway', templates });
                    setSaveMsg(isAr ? 'تم الحفظ ✓' : 'Saved ✓');
                    setTimeout(() => setSaveMsg(''), 2500);
                    refreshStatus();
                  }}
                  className="px-4 py-2 rounded-xl bg-meem-950 text-gold-400 text-xs font-black"
                >
                  {isAr ? 'حفظ واتصال' : 'Save & Connect'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============ 4. LOG ============ */}
      {panel === 'log' && (
        <div className={cardClass}>
          <h3 className="font-black text-sm">{isAr ? 'سجل الإرسال' : 'Send Log'}</h3>
          {log.length === 0 ? (
            <p className="text-xs text-meem-500 font-bold py-6 text-center">
              {isAr ? 'لا توجد رسائل مسجلة بعد.' : 'No messages logged yet.'}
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
                    {entry.message && <p className="text-meem-600 line-clamp-2">{entry.message}</p>}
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
                        ? isAr ? 'مرسل' : 'Sent'
                        : entry.status === 'link'
                        ? isAr ? 'تم الفتح' : 'Opened'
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
