import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  MapPin,
  Clock,
  ExternalLink,
  MessageCircle,
  Truck,
  Store,
  Plus,
  Minus,
  Check,
  ChevronLeft,
  ShoppingBag,
  Trash2,
  LocateFixed,
  Loader2,
  Banknote,
  CreditCard,
} from 'lucide-react';
import { BRANCHES, SOCIAL_LINKS } from '../data/menuData';
import { DEFAULT_DELIVERY_SETTINGS } from '../data/storeConfig';
import { extractLocationArea, reverseGeocodeArea, saveCartContact } from '../data/analytics';
import { upsertCustomer } from '../data/customers';
import MeemLogo from './MeemLogo';
import MapLocationPicker from './MapLocationPicker';

function useNativeDialog(isOpen, onClose) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    const handleClose = () => onClose();
    dialog.addEventListener('close', handleClose);

    let cleanupOutside = () => {};
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
        );
      };
      const onDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupOutside = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupOutside();
    };
  }, [onClose]);

  return ref;
}

function useGeolocationCapture(isAr, onCaptured) {
  const [locLoading, setLocLoading] = useState(false);
  const [locError, setLocError] = useState('');
  const watchIdRef = useRef(null);
  const timerRef = useRef(null);

  const stopWatch = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => stopWatch, []);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setLocError(isAr ? 'المتصفح لا يدعم تحديد الموقع' : 'Geolocation not supported');
      return;
    }
    stopWatch();
    setLocLoading(true);
    setLocError('');
    let bestAcc = Infinity;
    let lastPos = null;

    const commitPosition = (pos) => {
      const lat = pos.coords.latitude.toFixed(6);
      const lng = pos.coords.longitude.toFixed(6);
      const accuracy = Math.round(pos.coords.accuracy || 0);
      const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
      onCaptured({ lat, lng, mapsUrl, accuracy });
      reverseGeocodeArea(lat, lng).then((neighborhood) => {
        if (neighborhood) {
          onCaptured({ lat, lng, mapsUrl, accuracy, neighborhood });
        }
      });
    };

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const acc = Number(pos.coords.accuracy) || 9999;
        if (!lastPos || acc < bestAcc) {
          bestAcc = acc;
          lastPos = pos;
          commitPosition(pos);
        }
        if (acc <= 50) {
          stopWatch();
          setLocLoading(false);
        }
      },
      () => {
        if (!lastPos) {
          stopWatch();
          setLocLoading(false);
          setLocError(
            isAr
              ? 'تعذر الوصول للموقع. يرجى السماح بالوصول للموقع أو تحديد موقعك يدوياً على الخريطة.'
              : 'Location access denied. Please allow permission or pin your location on the map.'
          );
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
    );

    timerRef.current = setTimeout(() => {
      stopWatch();
      setLocLoading(false);
    }, 4500);
  };

  return { locLoading, locError, captureGps };
}

export function ProductDetailDialog({ item, isAr, onAddToCart, onClose }) {
  const dialogRef = useNativeDialog(Boolean(item), onClose);
  const [variantIdx, setVariantIdx] = useState(0);
  const [option, setOption] = useState('');
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (item) {
      setVariantIdx(0);
      setOption(item.options?.[0] || '');
      setQty(1);
      setNotes('');
    }
  }, [item]);

  const currentVariant = item?.variants?.[variantIdx];
  const activeImage = currentVariant?.image || item?.image;
  const unitPrice = currentVariant?.price ?? item?.price ?? 0;
  const totalPrice = unitPrice * qty;
  const isAvailable = item?.available !== false;

  const handleAdd = () => {
    if (!item || !onAddToCart) return;
    onAddToCart({
      id: item.id,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      image: activeImage,
      variantLabelAr:
        item.variants?.length > 1 && currentVariant ? currentVariant.labelAr : '',
      variantLabelEn:
        item.variants?.length > 1 && currentVariant ? currentVariant.labelEn : '',
      option: option || '',
      notes: notes.trim(),
      unitPrice,
      qty,
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="m-auto w-[92vw] max-w-md rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/70 overflow-hidden"
    >
      {item && (
        <div dir={isAr ? 'rtl' : 'ltr'} className="flex flex-col max-h-[88vh]">
          <div className="relative h-52 sm:h-60 bg-meem-950 flex-shrink-0">
            <img
              src={activeImage}
              alt={isAr ? item.nameAr : item.nameEn}
              className="w-full h-full object-cover transition-opacity duration-200"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/70 text-white hover:bg-black flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
            {item.badgeAr && (
              <span className="absolute bottom-3 right-3 px-3 py-1 rounded-full bg-gold-400 text-meem-950 font-black text-xs shadow">
                {isAr ? item.badgeAr : item.badgeEn}
              </span>
            )}
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-xl font-black text-meem-950">
                  {isAr ? item.nameAr : item.nameEn}
                </h3>
                <span className="text-lg font-black text-meem-950 bg-gold-400/25 px-3 py-0.5 rounded-xl whitespace-nowrap">
                  {unitPrice} {isAr ? '﷼' : 'SAR'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-meem-600 mt-1.5 leading-relaxed">
                {isAr ? item.descAr : item.descEn}
              </p>
            </div>

            {item.variants && item.variants.length > 1 && (
              <div>
                <p className="text-xs font-extrabold text-meem-700 mb-2">
                  {isAr ? 'اختر النوع / الحجم' : 'Select Size / Option'}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {item.variants.map((v, idx) => {
                    const active = idx === variantIdx;
                    return (
                      <button
                        key={v.labelAr}
                        type="button"
                        onClick={() => setVariantIdx(idx)}
                        className={`px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-between transition-all ${
                          active
                            ? 'bg-meem-950 text-gold-400 border-meem-950 shadow-sm'
                            : 'bg-meem-50 text-meem-800 border-meem-200 hover:border-meem-400'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                              active ? 'border-gold-400 bg-gold-400 text-meem-950' : 'border-meem-400'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                          </span>
                          <span>{isAr ? v.labelAr : v.labelEn}</span>
                        </span>
                        <span>
                          {v.price} {isAr ? '﷼' : 'SAR'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {item.options && item.options.length > 0 && (
              <div>
                <p className="text-xs font-extrabold text-meem-700 mb-2">
                  {isAr ? item.optionsTitleAr || 'خيارات إضافية' : 'Options'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {item.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setOption(opt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all ${
                        option === opt
                          ? 'bg-meem-950 text-gold-400 border-meem-950'
                          : 'bg-meem-50 text-meem-700 border-meem-200'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-extrabold text-meem-700 mb-1.5">
                {isAr ? 'ملاحظات خاصة (اختياري)' : 'Special Notes (Optional)'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={isAr ? 'مثال: بدون مخلل، زيادة ثوم...' : 'e.g. No pickles, extra garlic...'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold text-meem-950 focus:outline-none focus:border-gold-500"
              />
            </div>

            <div className="pt-2 flex items-center gap-3">
              <div className="flex items-center bg-meem-100 rounded-xl p-1 border border-meem-200">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-lg bg-white text-meem-950 flex items-center justify-center shadow-sm"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-9 text-center font-black text-sm">{qty}</span>
                <button
                  type="button"
                  onClick={() => setQty((q) => q + 1)}
                  className="w-9 h-9 rounded-lg bg-white text-meem-950 flex items-center justify-center shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                disabled={!isAvailable}
                onClick={handleAdd}
                className="flex-1 py-3 px-4 rounded-xl bg-meem-950 hover:bg-meem-900 text-gold-400 font-black text-sm flex items-center justify-between shadow-dark disabled:opacity-50 transition-all"
              >
                <span>
                  {isAvailable
                    ? isAr
                      ? 'إضافة للسلة'
                      : 'Add to Cart'
                    : isAr
                    ? 'غير متوفر'
                    : 'Unavailable'}
                </span>
                <span>
                  {totalPrice} {isAr ? '﷼' : 'SAR'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

export function BranchSelectorDialog({
  open,
  isAr,
  branches = BRANCHES,
  orderMode,
  deliveryLocation,
  onUpdateDeliveryLocation,
  onSelectOrderMode,
  onClose,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const autoTriedRef = useRef(false);
  const singleBranch = branches.find((b) => b.status === 'open') || branches[0];

  const { locLoading, locError, captureGps } = useGeolocationCapture(isAr, (coords) => {
    onUpdateDeliveryLocation((prev) => ({
      ...(prev || {}),
      lat: coords.lat,
      lng: coords.lng,
      mapsUrl: coords.mapsUrl,
      ...(coords.accuracy !== undefined ? { accuracy: coords.accuracy } : {}),
      ...(coords.neighborhood ? { neighborhood: coords.neighborhood } : {}),
    }));
  });

  useEffect(() => {
    if (open && orderMode === 'delivery' && !deliveryLocation?.lat && !autoTriedRef.current) {
      autoTriedRef.current = true;
      captureGps();
    }
  }, [open, orderMode, deliveryLocation?.lat]);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="m-auto w-[92vw] max-w-md rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/70 overflow-hidden"
    >
      <div dir={isAr ? 'rtl' : 'ltr'} className="p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-black text-meem-950">
            {isAr ? 'طريقة الطلب والموقع' : 'Order Mode & Location'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-meem-100 text-meem-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Delivery vs Pickup */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onSelectOrderMode('delivery')}
            className={`p-3.5 rounded-2xl border font-extrabold text-xs flex flex-col items-center gap-1.5 transition-all ${
              orderMode === 'delivery'
                ? 'bg-meem-950 text-gold-400 border-meem-950 shadow'
                : 'bg-meem-50 text-meem-700 border-meem-200'
            }`}
          >
            <Truck className="w-5 h-5" />
            <span>{isAr ? 'توصيل الطلب' : 'Delivery'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectOrderMode('pickup')}
            className={`p-3.5 rounded-2xl border font-extrabold text-xs flex flex-col items-center gap-1.5 transition-all ${
              orderMode === 'pickup'
                ? 'bg-meem-950 text-gold-400 border-meem-950 shadow'
                : 'bg-meem-50 text-meem-700 border-meem-200'
            }`}
          >
            <Store className="w-5 h-5" />
            <span>{isAr ? 'استلام من المطعم' : 'Store Pickup'}</span>
          </button>
        </div>

        {orderMode === 'delivery' ? (
          <div className="space-y-3 p-4 rounded-2xl bg-meem-50 border border-meem-200 max-h-[68vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black text-meem-950">
                {isAr ? 'موقع التوصيل على الخريطة:' : 'Delivery Location on Map:'}
              </p>
              <button
                type="button"
                onClick={captureGps}
                disabled={locLoading}
                className="px-2.5 py-1.5 rounded-lg bg-gold-400 hover:bg-gold-300 text-meem-950 font-black text-[11px] flex items-center gap-1 shadow-sm transition-colors disabled:opacity-60"
              >
                {locLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'تحديث GPS' : 'Refresh GPS'}</span>
              </button>
            </div>

            {open && (
              <MapLocationPicker
                lat={deliveryLocation?.lat}
                lng={deliveryLocation?.lng}
                isAr={isAr}
                onSelectCoordinates={(coords) => {
                  onUpdateDeliveryLocation((prev) => ({
                    ...(prev || {}),
                    lat: coords.lat,
                    lng: coords.lng,
                    mapsUrl: coords.mapsUrl,
                    accuracy: 0,
                  }));
                  reverseGeocodeArea(coords.lat, coords.lng).then((neighborhood) => {
                    if (neighborhood) {
                      onUpdateDeliveryLocation((prev) => ({
                        ...(prev || {}),
                        neighborhood,
                      }));
                    }
                  });
                }}
              />
            )}

            {locLoading ? (
              <div className="p-2.5 rounded-xl bg-gold-50 border border-gold-300 flex items-center gap-2 text-[11px] font-bold text-meem-900">
                <Loader2 className="w-4 h-4 animate-spin text-gold-600 flex-shrink-0" />
                <span>
                  {isAr ? 'جاري تحديد موقعك تلقائياً...' : 'Detecting your location automatically...'}
                </span>
              </div>
            ) : deliveryLocation?.mapsUrl ? (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1 text-[11px] font-bold text-emerald-800">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Check className="w-4 h-4 flex-shrink-0" />
                    <span>
                      {deliveryLocation.neighborhood
                        ? isAr
                          ? `الموقع: ${deliveryLocation.neighborhood}`
                          : `Location: ${deliveryLocation.neighborhood}`
                        : isAr
                        ? 'تم تحديد موقعك على الخريطة ✓'
                        : 'Location set on map ✓'}
                    </span>
                  </span>
                  <a
                    href={deliveryLocation.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline flex items-center gap-1 flex-shrink-0"
                  >
                    <span>{isAr ? 'عرض' : 'View'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                {Number(deliveryLocation.accuracy) > 350 && (
                  <p className="text-[10px] text-amber-700">
                    {isAr
                      ? `ملاحظة: دقة الشبكة تقريبية (${deliveryLocation.accuracy}م) — اسحب الدبوس على الخريطة فوق لموقع منزلك بدقة.`
                      : `Note: Approximate network accuracy (${deliveryLocation.accuracy}m) — drag the pin to your exact spot.`}
                  </p>
                )}
              </div>
            ) : locError ? (
              <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2">
                {isAr
                  ? 'اضغط على الخريطة أو اسحب الدبوس لتحديد موقع التوصيل'
                  : 'Tap on the map or drag the pin to set your delivery location'}
              </p>
            ) : null}

            <div>
              <label className="block text-[11px] font-bold text-meem-600 mb-1">
                {isAr ? 'الحي / اسم الشارع / رقم المنزل (اختياري)' : 'Neighborhood / Street / House'}
              </label>
              <input
                type="text"
                value={deliveryLocation?.address || ''}
                onChange={(e) =>
                  onUpdateDeliveryLocation((prev) => ({
                    ...(prev || {}),
                    address: e.target.value,
                  }))
                }
                placeholder={isAr ? 'مثال: حي الروضة، شارع الأمير...' : 'e.g. Street, Building...'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-meem-200 text-xs font-bold text-meem-950 focus:outline-none focus:border-gold-500"
              />
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-xs"
            >
              {isAr ? 'تأكيد والمتابعة للطلب' : 'Confirm & Continue'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="p-4 rounded-2xl border border-gold-500 bg-gold-50/40 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-black text-sm text-meem-950">
                    {isAr ? singleBranch?.nameAr : singleBranch?.nameEn}
                  </h4>
                  <p className="text-xs text-meem-600 mt-0.5">
                    {isAr ? singleBranch?.addressAr : singleBranch?.addressEn}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800">
                  {isAr ? 'مفتوح' : 'Open'}
                </span>
              </div>

              <div className="flex items-center gap-3 pt-2 border-t border-meem-200/70 text-xs">
                {singleBranch?.hours && (
                  <span className="flex items-center gap-1 text-meem-600 font-bold">
                    <Clock className="w-3.5 h-3.5" />
                    {isAr ? singleBranch.hours : singleBranch.hoursEn}
                  </span>
                )}
                {singleBranch?.mapsUrl && (
                  <a
                    href={singleBranch.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mr-auto text-meem-950 font-extrabold flex items-center gap-1 hover:underline"
                  >
                    <MapPin className="w-3.5 h-3.5 text-gold-600" />
                    <span>{isAr ? 'موقع المطعم' : 'Map'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-xs"
            >
              {isAr ? 'تأكيد الاستلام من المطعم' : 'Confirm Store Pickup'}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

export function MobileNavDialog({
  open,
  isAr,
  onToggleLang,
  onClose,
  onOpenOrderMenu,
  onOpenBranchSelector,
}) {
  const dialogRef = useNativeDialog(open, onClose);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="m-0 h-full max-h-full w-80 max-w-[85vw] bg-meem-950 text-white p-0 shadow-2xl backdrop:bg-black/70"
    >
      <div dir={isAr ? 'rtl' : 'ltr'} className="h-full flex flex-col justify-between p-5">
        <div className="space-y-6">
          <div className="flex items-center justify-between pb-4 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <MeemLogo className="w-10 h-10" showWordmark={false} variant="gold" />
              <div>
                <span className="block font-black text-base text-gold-400">MEEM</span>
                <span className="block text-[11px] text-meem-300">
                  {isAr ? 'مطعم ميم' : 'MEEM Restaurant'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOrderMenu('all');
              }}
              className="w-full p-3.5 rounded-2xl bg-gold-400 text-meem-950 font-black text-sm flex items-center justify-between"
            >
              <span>{isAr ? 'تصفح المنيو والطلب' : 'Browse Menu & Order'}</span>
              <ChevronLeft className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBranchSelector();
              }}
              className="w-full p-3.5 rounded-2xl bg-white/10 hover:bg-white/15 font-bold text-sm flex items-center justify-between"
            >
              <span>{isAr ? 'التوصيل والاستلام' : 'Delivery & Pickup'}</span>
              <MapPin className="w-4 h-4 text-gold-400" />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onToggleLang();
              }}
              className="w-full p-3.5 rounded-2xl bg-white/10 hover:bg-white/15 font-bold text-sm flex items-center justify-between"
            >
              <span>{isAr ? 'تغيير اللغة (English)' : 'Switch to Arabic (عربي)'}</span>
              <span className="text-xs font-black text-gold-400">{isAr ? 'EN' : 'AR'}</span>
            </button>
          </nav>

          <div className="pt-2 space-y-2">
            <p className="text-xs font-bold text-meem-400">
              {isAr ? 'تواصل وتابعنا' : 'Connect With Us'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <a
                href={SOCIAL_LINKS.snapchat}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-xl bg-[#FFFC00] text-meem-950 font-black text-xs text-center"
              >
                Snapchat
              </a>
              <a
                href={SOCIAL_LINKS.tiktok}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-xl bg-white/10 text-white font-extrabold text-xs text-center"
              >
                TikTok
              </a>
            </div>
            <a
              href={SOCIAL_LINKS.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full p-2.5 rounded-xl bg-white/10 text-gold-400 font-extrabold text-xs text-center"
            >
              {isAr ? 'موقع المطعم على الخريطة' : 'Google Maps Location'}
            </a>
          </div>
        </div>

        <p className="text-[11px] text-meem-500 text-center">
          {isAr ? 'هاتف الطلبات: 0539550554' : 'Order Phone: 0539550554'}
        </p>
      </div>
    </dialog>
  );
}

const CUSTOMER_PROFILE_KEY = 'meem_customer_profile_v1';

function normalizeDigits(str) {
  return String(str || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

function isValidCustomerPhone(phone) {
  const digits = normalizeDigits(phone).replace(/[^\d]/g, '');
  if (/^05\d{8}$/.test(digits)) return true;
  if (/^5\d{8}$/.test(digits)) return true;
  if (/^9665\d{8}$/.test(digits)) return true;
  return digits.length >= 9 && digits.length <= 15;
}

export function CartDialog({
  open,
  isAr,
  cart = [],
  branches = BRANCHES,
  selectedBranchId,
  orderMode,
  deliveryLocation,
  deliverySettings,
  whatsapp,
  onUpdateDeliveryLocation,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCompleted,
  onOpenBranchSelector,
  onClose,
}) {
  const dialogRef = useNativeDialog(open, onClose);
  const [customerName, setCustomerName] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_PROFILE_KEY) || '{}');
      return saved.name || '';
    } catch {
      return '';
    }
  });
  const [customerPhone, setCustomerPhone] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_PROFILE_KEY) || '{}');
      return saved.phone || '';
    } catch {
      return '';
    }
  });
  const lastSubmitRef = useRef({ key: '', at: 0 });
  const [formError, setFormError] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('card'); // 'card' | 'cash' | 'split'
  const [splitCash, setSplitCash] = useState('');
  const [splitCard, setSplitCard] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState('');
  const [couponError, setCouponError] = useState('');

  const configuredCode = String(whatsapp?.discountCode || '').trim().toUpperCase();
  const configuredPercent = Math.max(1, Math.min(90, Number(whatsapp?.discountPercent) || 10));
  const discountFeatureOn = Boolean(whatsapp?.discountEnabled && configuredCode);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlCode = String(params.get('code') || '').trim().toUpperCase();
      if (urlCode && discountFeatureOn && urlCode === configuredCode) {
        setCouponInput(urlCode);
        setAppliedCoupon(urlCode);
      }
    } catch {
      // ignore
    }
  }, [discountFeatureOn, configuredCode]);

  useEffect(() => {
    if (!open) return;
    try {
      const saved = JSON.parse(localStorage.getItem(CUSTOMER_PROFILE_KEY) || '{}');
      if (saved.phone && !customerPhone) setCustomerPhone(saved.phone);
      if (saved.name && !customerName) setCustomerName(saved.name);
    } catch {
      // ignore
    }
  }, [open]);

  useEffect(() => {
    try {
      localStorage.setItem(
        CUSTOMER_PROFILE_KEY,
        JSON.stringify({ name: customerName.trim(), phone: customerPhone.trim() })
      );
    } catch {
      // ignore
    }
    // Keep the contact with the cart so an abandoned cart can be recovered on WhatsApp.
    if (customerName.trim() || customerPhone.trim()) {
      saveCartContact({ name: customerName, phone: customerPhone });
    }
  }, [customerName, customerPhone]);

  const activeBranch =
    branches.find((b) => b.id === selectedBranchId) || branches[0];
  const deliv = { ...DEFAULT_DELIVERY_SETTINGS, ...(deliverySettings || {}) };
  const subtotal = cart.reduce((sum, entry) => sum + entry.unitPrice * entry.qty, 0);
  const appliedDeliveryFee =
    orderMode === 'delivery' && deliv.deliveryFeeEnabled
      ? Math.max(0, Number(deliv.deliveryFee) || 0)
      : 0;
  const isDiscountApplied =
    discountFeatureOn && appliedCoupon && appliedCoupon.toUpperCase() === configuredCode;
  const discountAmount = isDiscountApplied
    ? Math.round(subtotal * (configuredPercent / 100) * 100) / 100
    : 0;
  const grandTotal = Math.max(0, Math.round((subtotal - discountAmount + appliedDeliveryFee) * 100) / 100);
  const minOrderAmount =
    orderMode === 'delivery' && deliv.minOrderEnabled
      ? Math.max(0, Number(deliv.minOrderAmount) || 0)
      : 0;
  const belowMinOrder = minOrderAmount > 0 && subtotal < minOrderAmount;
  const remainingForMin = Math.max(0, minOrderAmount - subtotal);

  const hasValidLocation =
    orderMode !== 'delivery' || Boolean(deliveryLocation?.mapsUrl && deliveryLocation?.lat && deliveryLocation?.lng);

  const handleCheckoutWhatsApp = () => {
    if (cart.length === 0 || belowMinOrder) return;

    const cleanName = customerName.trim();
    const cleanPhone = normalizeDigits(customerPhone).trim();

    if (cleanName.length < 2) {
      setFormError(isAr ? 'يرجى إدخال اسم الزبون (إلزامي).' : 'Please enter your name (required).');
      return;
    }
    if (!isValidCustomerPhone(cleanPhone)) {
      setFormError(
        isAr
          ? 'يرجى إدخال رقم جوال صحيح (مثال: 05xxxxxxxx) — إلزامي.'
          : 'Please enter a valid mobile number (required).'
      );
      return;
    }
    if (orderMode === 'delivery' && !hasValidLocation) {
      setFormError(
        isAr
          ? 'يرجى تحديد موقع التوصيل على الخريطة أولاً (إلزامي).'
          : 'Please set your delivery location on the map first (required).'
      );
      return;
    }

    // A double click used to record the same order two or three times.
    const submitKey = [cleanPhone, orderMode, grandTotal, cart.map((e) => `${e.cartKey || e.id}x${e.qty}`).join('|')].join('#');
    const nowMs = Date.now();
    if (lastSubmitRef.current.key === submitKey && nowMs - lastSubmitRef.current.at < 120000) {
      setFormError(isAr ? 'تم إرسال هذا الطلب بالفعل.' : 'This order was already sent.');
      return;
    }
    lastSubmitRef.current = { key: submitKey, at: nowMs };
    setFormError('');

    const lines = [];
    lines.push(isAr ? '🟡 *طلب جديد — مطعم ميم (MEEM)*' : '🟡 *New Order — MEEM Restaurant*');
    lines.push(
      isAr
        ? `📍 *نوع الطلب:* ${orderMode === 'delivery' ? 'توصيل' : 'استلام من المطعم'}`
        : `📍 *Order Type:* ${orderMode === 'delivery' ? 'Delivery' : 'Pickup'}`
    );
    lines.push(isAr ? `👤 *الاسم:* ${cleanName}` : `👤 *Name:* ${cleanName}`);
    lines.push(isAr ? `📱 *الجوال:* ${cleanPhone}` : `📱 *Phone:* ${cleanPhone}`);
    if (orderMode === 'delivery') {
      if (deliveryLocation?.neighborhood?.trim()) {
        lines.push(
          isAr
            ? `🏘️ *الحي / الحارة:* ${deliveryLocation.neighborhood.trim()}`
            : `🏘️ *Neighborhood:* ${deliveryLocation.neighborhood.trim()}`
        );
      }
      if (deliveryLocation?.address?.trim()) {
        lines.push(
          isAr
            ? `🏠 *العنوان:* ${deliveryLocation.address.trim()}`
            : `🏠 *Address:* ${deliveryLocation.address.trim()}`
        );
      }
      if (deliveryLocation?.mapsUrl) {
        lines.push(
          isAr
            ? `🗺️ *موقع الزبون (GPS):* ${deliveryLocation.mapsUrl}`
            : `🗺️ *Customer GPS:* ${deliveryLocation.mapsUrl}`
        );
      }
    }
    lines.push('');
    lines.push(isAr ? '*الأصناف:*' : '*Items:*');

    cart.forEach((entry, i) => {
      const name = isAr ? entry.nameAr : entry.nameEn;
      const variant = isAr ? entry.variantLabelAr : entry.variantLabelEn;
      const details = [variant, entry.option].filter(Boolean).join(' • ');
      const sub = entry.unitPrice * entry.qty;
      lines.push(
        `${i + 1}. ${name}${details ? ` (${details})` : ''} × ${entry.qty} = ${sub} ${
          isAr ? '﷼' : 'SAR'
        }`
      );
      if (entry.notes) {
        lines.push(`   📝 ${entry.notes}`);
      }
    });

    const splitDetailsAr =
      paymentMethod === 'split' && (splitCash.trim() || splitCard.trim())
        ? ` (كاش: ${splitCash.trim() || 0} ﷼ | شبكة: ${splitCard.trim() || 0} ﷼)`
        : '';
    const splitDetailsEn =
      paymentMethod === 'split' && (splitCash.trim() || splitCard.trim())
        ? ` (Cash: ${splitCash.trim() || 0} SAR | Card: ${splitCard.trim() || 0} SAR)`
        : '';
    const paymentLabel =
      paymentMethod === 'cash'
        ? isAr
          ? 'كاش (نقداً)'
          : 'Cash'
        : paymentMethod === 'split'
        ? isAr
          ? `دفع جزئي (كاش + شبكة)${splitDetailsAr}`
          : `Split Payment (Cash + Card)${splitDetailsEn}`
        : isAr
        ? 'شبكة (مدى / بطاقة)'
        : 'Card (Mada / POS)';

    lines.push('');
    lines.push(isAr ? `💳 *طريقة الدفع:* ${paymentLabel}` : `💳 *Payment Method:* ${paymentLabel}`);
    if (discountAmount > 0) {
      lines.push(
        isAr
          ? `🎁 *كود الخصم (${appliedCoupon} - ${configuredPercent}%):* -${discountAmount} ﷼`
          : `🎁 *Discount (${appliedCoupon} - ${configuredPercent}%):* -${discountAmount} SAR`
      );
    }
    if (appliedDeliveryFee > 0) {
      lines.push(
        isAr
          ? `🛵 *رسوم التوصيل:* ${appliedDeliveryFee} ريال`
          : `🛵 *Delivery Fee:* ${appliedDeliveryFee} SAR`
      );
    }
    lines.push(isAr ? `💰 *الإجمالي:* ${grandTotal} ريال` : `💰 *Total:* ${grandTotal} SAR`);

    const phone = activeBranch?.whatsapp || '966539550554';
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
    const orderArea = orderMode === 'delivery' ? extractLocationArea(deliveryLocation) : '';
    const orderAddr = orderMode === 'delivery' ? String(deliveryLocation?.address || '').trim() : '';
    const orderMaps = orderMode === 'delivery' ? String(deliveryLocation?.mapsUrl || '').trim() : '';

    onOrderCompleted?.({
      cart,
      grandTotal,
      orderMode,
      paymentMethod,
      deliveryLocation,
      customerName: cleanName,
      customerPhone: cleanPhone,
    });
    upsertCustomer({
      name: customerName.trim(),
      phone: customerPhone.trim(),
      area: orderArea,
      address: orderAddr,
      mapsUrl: orderMaps,
      orderTotal: grandTotal,
      incrementOrder: true,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      className="m-auto w-[94vw] max-w-lg rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/70 overflow-hidden"
    >
      <div dir={isAr ? 'rtl' : 'ltr'} className="flex flex-col max-h-[90vh]">
        <div className="p-4 sm:p-5 bg-meem-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-gold-400" />
            <h3 className="font-black text-base sm:text-lg">
              {isAr ? 'سلة الطلبات' : 'Your Order Cart'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {cart.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="text-xs font-bold text-red-400 hover:text-red-300 px-2 py-1"
              >
                {isAr ? 'إفراغ' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {cart.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShoppingBag className="w-12 h-12 mx-auto text-meem-300" />
              <p className="font-black text-meem-700">
                {isAr ? 'السلة فارغة حالياً' : 'Your cart is empty'}
              </p>
              <p className="text-xs text-meem-500">
                {isAr ? 'أضف وجباتك المفضلة من المنيو للبدء' : 'Add items from the menu to get started'}
              </p>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenBranchSelector}
                className="w-full p-3.5 rounded-2xl bg-meem-50 border border-meem-200 hover:border-gold-400 flex items-center justify-between gap-3 text-start transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {orderMode === 'delivery' ? (
                    <Truck className="w-4 h-4 text-gold-600 flex-shrink-0" />
                  ) : (
                    <Store className="w-4 h-4 text-gold-600 flex-shrink-0" />
                  )}
                  <div className="min-w-0">
                    <span className="block text-xs font-black text-meem-950">
                      {orderMode === 'delivery'
                        ? isAr
                          ? 'توصيل الطلب'
                          : 'Delivery'
                        : isAr
                        ? 'استلام من المطعم'
                        : 'Pickup'}
                    </span>
                    {orderMode === 'delivery' && (
                      <span
                        className={`block text-[11px] font-bold truncate mt-0.5 ${
                          deliveryLocation?.address?.trim() || deliveryLocation?.mapsUrl
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {deliveryLocation?.address?.trim()
                          ? deliveryLocation.address.trim()
                          : deliveryLocation?.mapsUrl
                          ? isAr
                            ? 'تم تحديد موقعك على الخريطة ✓'
                            : 'Location set on map ✓'
                          : isAr
                          ? 'اضغط لتحديد موقع التوصيل'
                          : 'Tap to set delivery location'}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs font-black text-gold-700 underline flex-shrink-0">
                  {isAr ? 'تغيير' : 'Change'}
                </span>
              </button>

              <div className="space-y-2.5">
                {cart.map((entry) => (
                  <div
                    key={entry.cartKey}
                    className="p-3 rounded-2xl border border-meem-200 bg-white flex items-center gap-3"
                  >
                    <img
                      src={entry.image}
                      alt={isAr ? entry.nameAr : entry.nameEn}
                      className="w-14 h-14 rounded-xl object-cover bg-meem-950 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="font-black text-xs sm:text-sm text-meem-950 truncate">
                        {isAr ? entry.nameAr : entry.nameEn}
                      </h4>
                      {(entry.variantLabelAr || entry.option) && (
                        <p className="text-[11px] font-bold text-meem-500">
                          {[isAr ? entry.variantLabelAr : entry.variantLabelEn, entry.option]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}
                      {entry.notes && (
                        <p className="text-[10px] text-meem-400 truncate">{entry.notes}</p>
                      )}
                      <p className="text-xs font-black text-meem-950 mt-1">
                        {entry.unitPrice * entry.qty} {isAr ? '﷼' : 'SAR'}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.cartKey, -1)}
                        className="w-7 h-7 rounded-lg bg-meem-100 text-meem-950 flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center font-black text-xs">{entry.qty}</span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.cartKey, 1)}
                        className="w-7 h-7 rounded-lg bg-meem-100 text-meem-950 flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(entry.cartKey)}
                        className="w-7 h-7 rounded-lg text-red-500 hover:bg-red-50 flex items-center justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Customer Details + Payment Method */}
              <div className="space-y-3 pt-2 border-t border-meem-200">
                <p className="text-xs font-black text-meem-900">
                  {isAr ? 'بيانات الزبون (إلزامي)' : 'Customer Details (Required)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder={isAr ? 'اسم الزبون * (إلزامي)' : 'Customer Name *'}
                    className="px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                  />
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder={isAr ? 'رقم الجوال * (05xxxxxxxx)' : 'Mobile * (05xxxxxxxx)'}
                    className="px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                  />
                </div>

                {/* Payment Method (شبكة / كاش / جزئي) */}
                <div className="space-y-2">
                  <p className="text-xs font-black text-meem-900">
                    {isAr ? 'طريقة الدفع' : 'Payment Method'}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('card')}
                      className={`py-2.5 px-2 rounded-xl border font-black text-xs flex flex-col items-center justify-center gap-1 transition-all ${
                        paymentMethod === 'card'
                          ? 'bg-meem-950 text-gold-400 border-meem-950 shadow-sm'
                          : 'bg-meem-50 text-meem-800 border-meem-200 hover:border-meem-400'
                      }`}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>{isAr ? 'شبكة' : 'Card'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('cash')}
                      className={`py-2.5 px-2 rounded-xl border font-black text-xs flex flex-col items-center justify-center gap-1 transition-all ${
                        paymentMethod === 'cash'
                          ? 'bg-meem-950 text-gold-400 border-meem-950 shadow-sm'
                          : 'bg-meem-50 text-meem-800 border-meem-200 hover:border-meem-400'
                      }`}
                    >
                      <Banknote className="w-4 h-4" />
                      <span>{isAr ? 'كاش' : 'Cash'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('split')}
                      className={`py-2.5 px-2 rounded-xl border font-black text-xs flex flex-col items-center justify-center gap-1 transition-all ${
                        paymentMethod === 'split'
                          ? 'bg-meem-950 text-gold-400 border-meem-950 shadow-sm'
                          : 'bg-meem-50 text-meem-800 border-meem-200 hover:border-meem-400'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <Banknote className="w-3.5 h-3.5" />
                        <CreditCard className="w-3.5 h-3.5" />
                      </div>
                      <span>{isAr ? 'جزئي (كاش+شبكة)' : 'Split'}</span>
                    </button>
                  </div>

                  {paymentMethod === 'split' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={splitCash}
                        onChange={(e) => setSplitCash(e.target.value)}
                        placeholder={isAr ? 'مبلغ الكاش (اختياري)' : 'Cash amount (opt)'}
                        className="px-3 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                      />
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={splitCard}
                        onChange={(e) => setSplitCard(e.target.value)}
                        placeholder={isAr ? 'مبلغ الشبكة (اختياري)' : 'Card amount (opt)'}
                        className="px-3 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                      />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-4 sm:p-5 border-t border-meem-200 bg-meem-50 space-y-2.5">
            {belowMinOrder && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-extrabold text-center">
                {isAr
                  ? `الحد الأدنى لطلبات التوصيل ${minOrderAmount} ﷼ — أضف أصنافاً بقيمة ${remainingForMin} ﷼ أو اختر الاستلام من المطعم.`
                  : `Minimum delivery order is ${minOrderAmount} SAR — add ${remainingForMin} SAR more or switch to Store Pickup.`}
              </div>
            )}

            {discountFeatureOn && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value);
                      if (couponError) setCouponError('');
                    }}
                    placeholder={isAr ? 'أدخل كود الخصم' : 'Discount code'}
                    dir="ltr"
                    className="flex-1 px-3 py-2 rounded-xl bg-white border border-meem-200 text-xs font-black text-meem-950 focus:outline-none focus:border-gold-500 uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const code = couponInput.trim().toUpperCase();
                      if (!code) return;
                      if (code === configuredCode) {
                        setAppliedCoupon(code);
                        setCouponError('');
                      } else {
                        setAppliedCoupon('');
                        setCouponError(isAr ? 'كود الخصم غير صحيح.' : 'Invalid discount code.');
                      }
                    }}
                    className="px-4 py-2 rounded-xl bg-meem-950 text-gold-400 text-xs font-black"
                  >
                    {isAr ? 'تطبيق' : 'Apply'}
                  </button>
                </div>
                {isDiscountApplied && (
                  <p className="text-[11px] font-black text-emerald-700">
                    {isAr
                      ? `تم تطبيق خصم ${configuredPercent}% (${appliedCoupon}) — وفّرت ${discountAmount} ﷼ ✓`
                      : `Applied ${configuredPercent}% discount (${appliedCoupon}) ✓`}
                  </p>
                )}
                {couponError && (
                  <p className="text-[11px] font-black text-red-600">{couponError}</p>
                )}
              </div>
            )}

            {(appliedDeliveryFee > 0 || discountAmount > 0) && (
              <div className="space-y-1 text-xs font-bold text-meem-600">
                <div className="flex items-center justify-between">
                  <span>{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                  <span>
                    {subtotal} {isAr ? '﷼' : 'SAR'}
                  </span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex items-center justify-between text-emerald-700 font-black">
                    <span>
                      {isAr ? `الخصم (${configuredPercent}%)` : `Discount (${configuredPercent}%)`}
                    </span>
                    <span>
                      -{discountAmount} {isAr ? '﷼' : 'SAR'}
                    </span>
                  </div>
                )}
                {appliedDeliveryFee > 0 && (
                  <div className="flex items-center justify-between">
                    <span>{isAr ? 'تكلفة التوصيل' : 'Delivery Fee'}</span>
                    <span>
                      {appliedDeliveryFee} {isAr ? '﷼' : 'SAR'}
                    </span>
                  </div>
                )}
              </div>
            )}

            {formError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-extrabold flex items-center justify-between gap-2">
                <span>{formError}</span>
                {orderMode === 'delivery' && !hasValidLocation && (
                  <button
                    type="button"
                    onClick={onOpenBranchSelector}
                    className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-black flex-shrink-0"
                  >
                    {isAr ? 'تحديد الموقع' : 'Set Location'}
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between font-black text-base text-meem-950">
              <span>{isAr ? 'الإجمالي' : 'Total'}</span>
              <span>
                {grandTotal} {isAr ? '﷼' : 'SAR'}
              </span>
            </div>
            <button
              type="button"
              disabled={belowMinOrder}
              onClick={handleCheckoutWhatsApp}
              className="w-full py-3.5 px-5 rounded-2xl bg-meem-950 hover:bg-meem-900 text-gold-400 font-black text-sm flex items-center justify-center gap-2 shadow-dark transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <MessageCircle className="w-5 h-5" />
              <span>{isAr ? 'إرسال الطلب عبر واتساب' : 'Send Order via WhatsApp'}</span>
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
