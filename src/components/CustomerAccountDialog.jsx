import React, { useEffect, useRef, useState } from 'react';
import { User, ShoppingBag, X, Save, MapPin, RotateCcw, Trash2, Check } from 'lucide-react';
import {
  readCustomerProfile,
  saveCustomerProfile,
  clearCustomerProfile,
  readMyOrders,
  clearMyOrders,
  isValidSaudiPhone,
  normalizePhoneDigits,
} from '../data/customerProfile';
import { saveCartContact } from '../data/analytics';

function formatOrderDate(ts, isAr) {
  try {
    return new Date(ts).toLocaleString(isAr ? 'ar-SA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function paymentLabel(method, isAr) {
  if (method === 'cash') return isAr ? 'كاش' : 'Cash';
  if (method === 'split') return isAr ? 'جزئي (كاش + شبكة)' : 'Split';
  return isAr ? 'شبكة' : 'Card';
}

export default function CustomerAccountDialog({
  open,
  initialTab = 'profile',
  isAr,
  onClose,
  onOpenLocationPicker,
  onReorder,
  onProfileUpdated,
}) {
  const ref = useRef(null);
  const [tab, setTab] = useState(initialTab);
  const [profile, setProfile] = useState(() => readCustomerProfile());
  const [orders, setOrders] = useState(() => readMyOrders());
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      setTab(initialTab || 'profile');
      setProfile(readCustomerProfile());
      setOrders(readMyOrders());
      setError('');
      setSavedMsg('');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialTab]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const handleClose = () => onClose?.();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    const cleanPhone = normalizePhoneDigits(profile.phone);
    if (cleanPhone && !isValidSaudiPhone(cleanPhone)) {
      setError(
        isAr
          ? 'يرجى إدخال رقم جوال صحيح (مثال: 05xxxxxxxx).'
          : 'Please enter a valid mobile number (05xxxxxxxx).'
      );
      return;
    }
    const updated = saveCustomerProfile({
      name: profile.name.trim(),
      phone: cleanPhone,
      neighborhood: profile.neighborhood.trim(),
      address: profile.address.trim(),
    });
    if (cleanPhone || profile.name.trim()) {
      saveCartContact({ name: profile.name.trim(), phone: cleanPhone });
    }
    if (updated) onProfileUpdated?.(updated);
    setError('');
    setSavedMsg(isAr ? 'تم حفظ بياناتك بنجاح ✓' : 'Profile saved ✓');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const handleClearData = () => {
    clearCustomerProfile();
    clearMyOrders();
    setProfile(readCustomerProfile());
    setOrders([]);
    setSavedMsg(isAr ? 'تم مسح بياناتك من هذا الجهاز.' : 'Data cleared.');
    setTimeout(() => setSavedMsg(''), 2500);
  };

  return (
    <dialog
      ref={ref}
      closedby="any"
      className="m-auto w-[92vw] max-w-md rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/70 overflow-hidden"
    >
      <div dir={isAr ? 'rtl' : 'ltr'} className="flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="bg-meem-950 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="w-5 h-5 text-gold-400" />
            <h3 className="font-black text-base">
              {tab === 'orders' ? (isAr ? 'طلباتي السابقة' : 'My Orders') : isAr ? 'حسابي' : 'My Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 p-3 bg-meem-50 border-b border-meem-200">
          <button
            type="button"
            onClick={() => setTab('profile')}
            className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
              tab === 'profile'
                ? 'bg-meem-950 text-gold-400 shadow'
                : 'bg-white text-meem-700 border border-meem-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>{isAr ? 'حسابي' : 'My Account'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
              tab === 'orders'
                ? 'bg-meem-950 text-gold-400 shadow'
                : 'bg-white text-meem-700 border border-meem-200'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{isAr ? `طلباتي (${orders.length})` : `My Orders (${orders.length})`}</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3">
          {savedMsg && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black flex items-center gap-1.5">
              <Check className="w-4 h-4 flex-shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          {tab === 'profile' ? (
            <form onSubmit={handleSaveProfile} className="space-y-3">
              <p className="text-[11px] font-bold text-meem-600">
                {isAr
                  ? 'بياناتك محفوظة في متصفحك تلقائياً حتى لا تحتاج لإدخالها في كل طلب.'
                  : 'Your details are saved in your browser for faster checkout.'}
              </p>

              <label className="space-y-1 block">
                <span className="text-[11px] font-black text-meem-700">{isAr ? 'الاسم' : 'Name'}</span>
                <input
                  type="text"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  placeholder={isAr ? 'مثال: محمد العتيبي' : 'Your name'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] font-black text-meem-700">
                  {isAr ? 'رقم الجوال' : 'Mobile Number'}
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  value={profile.phone}
                  onChange={(e) => {
                    setProfile({ ...profile, phone: e.target.value });
                    if (error) setError('');
                  }}
                  placeholder="05xxxxxxxx"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-meem-200 text-xs font-black focus:outline-none focus:border-gold-500 text-right"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] font-black text-meem-700">
                  {isAr ? 'الحي / العنوان المحفوظ' : 'Saved Area / Address'}
                </span>
                <input
                  type="text"
                  value={profile.address || profile.neighborhood}
                  onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                  placeholder={isAr ? 'مثال: حي الخالدية، شارع الملك...' : 'Area / Street'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  onClose?.();
                  onOpenLocationPicker?.();
                }}
                className="w-full py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-meem-900 text-xs font-black flex items-center justify-center gap-1.5 hover:bg-meem-100"
              >
                <MapPin className="w-3.5 h-3.5 text-gold-600" />
                <span>
                  {profile.mapsUrl
                    ? isAr
                      ? 'تغيير موقع التوصيل على الخريطة'
                      : 'Change Map Location'
                    : isAr
                    ? 'تحديد موقع التوصيل على الخريطة'
                    : 'Set Map Location'}
                </span>
              </button>

              {error && <p className="text-[11px] font-black text-red-600">{error}</p>}

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Save className="w-4 h-4" />
                <span>{isAr ? 'حفظ البيانات' : 'Save Details'}</span>
              </button>

              {(profile.phone || profile.name || orders.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearData}
                  className="w-full py-2 rounded-xl text-[11px] font-bold text-red-600 hover:bg-red-50 flex items-center justify-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isAr ? 'مسح بياناتي من هذا الجهاز' : 'Clear saved data'}</span>
                </button>
              )}
            </form>
          ) : orders.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <ShoppingBag className="w-10 h-10 text-meem-300 mx-auto" />
              <p className="text-sm font-black text-meem-800">
                {isAr ? 'لا توجد طلبات سابقة بعد' : 'No previous orders yet'}
              </p>
              <p className="text-xs text-meem-500 font-bold">
                {isAr
                  ? 'ستظهر جميع طلباتك هنا تلقائياً لتتمكن من إعادة الطلب بضغطة واحدة.'
                  : 'Your completed orders will appear here for easy reordering.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {orders.map((ord) => (
                <div
                  key={ord.id}
                  className="p-3.5 rounded-2xl bg-meem-50 border border-meem-200 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-black text-meem-950">
                      {Math.round(Number(ord.total) || 0)} ﷼
                    </span>
                    <span className="text-[10px] font-bold text-meem-500">
                      {formatOrderDate(ord.ts, isAr)}
                    </span>
                  </div>
                  <p className="text-[11px] font-bold text-meem-700 leading-relaxed">
                    {ord.itemsSummary}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-meem-200/70">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-meem-600">
                      <span className="px-2 py-0.5 rounded-full bg-white border border-meem-200">
                        {ord.orderMode === 'pickup'
                          ? isAr
                            ? 'استلام'
                            : 'Pickup'
                          : isAr
                          ? 'توصيل'
                          : 'Delivery'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-white border border-meem-200">
                        {paymentLabel(ord.paymentMethod, isAr)}
                      </span>
                    </div>
                    {Array.isArray(ord.items) && ord.items.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onReorder?.(ord.items)}
                        className="px-3 py-1.5 rounded-xl bg-meem-950 text-gold-400 text-[11px] font-black flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isAr ? 'إعادة الطلب' : 'Reorder'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
