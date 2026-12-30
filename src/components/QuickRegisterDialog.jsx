import React, { useEffect, useRef, useState } from 'react';
import { User, X } from 'lucide-react';
import {
  readCustomerProfile,
  saveCustomerProfile,
  isValidSaudiPhone,
  normalizePhoneDigits,
} from '../data/customerProfile';
import { saveCartContact } from '../data/analytics';

export default function QuickRegisterDialog({ open, isAr, onSuccess, onClose }) {
  const ref = useRef(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      const saved = readCustomerProfile();
      setName(saved.name || '');
      setPhone(saved.phone || '');
      setError('');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const handleClose = () => onClose?.();
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanPhone = normalizePhoneDigits(phone);

    if (cleanName.length < 2) {
      setError(isAr ? 'يرجى إدخال اسمك للمتابعة.' : 'Please enter your name.');
      return;
    }
    if (!isValidSaudiPhone(cleanPhone)) {
      setError(
        isAr
          ? 'يرجى إدخال رقم واتساب صحيح (مثال: 05xxxxxxxx).'
          : 'Please enter a valid WhatsApp number (05xxxxxxxx).'
      );
      return;
    }

    saveCustomerProfile({ name: cleanName, phone: cleanPhone });
    saveCartContact({ name: cleanName, phone: cleanPhone });
    setError('');
    onSuccess?.({ name: cleanName, phone: cleanPhone });
  };

  return (
    <dialog
      ref={ref}
      closedby="any"
      className="m-auto w-[92vw] max-w-sm rounded-3xl bg-white p-0 shadow-2xl backdrop:bg-black/70 overflow-hidden"
    >
      <div dir={isAr ? 'rtl' : 'ltr'} className="overflow-hidden">
        <div className="bg-meem-950 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <User className="w-5 h-5 text-gold-400" />
            <h3 className="font-black text-base">
              {isAr ? 'سجّل بياناتك' : 'Your Details'}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <p className="text-xs font-bold text-meem-600">
            {isAr
              ? 'أدخل اسمك ورقم الواتساب مرة واحدة فقط لتسهيل الطلب.'
              : 'Enter your name and WhatsApp once to continue ordering.'}
          </p>

          <label className="space-y-1 block">
            <span className="text-[11px] font-black text-meem-700">
              {isAr ? 'الاسم *' : 'Name *'}
            </span>
            <input
              type="text"
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder={isAr ? 'مثال: محمد العتيبي' : 'Your name'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-meem-200 text-xs font-bold text-meem-950 focus:outline-none focus:border-gold-500"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[11px] font-black text-meem-700">
              {isAr ? 'رقم الواتساب *' : 'WhatsApp Number *'}
            </span>
            <input
              type="tel"
              inputMode="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError('');
              }}
              placeholder="05xxxxxxxx"
              className="w-full px-3.5 py-2.5 rounded-xl border border-meem-200 text-xs font-black text-meem-950 focus:outline-none focus:border-gold-500 text-right"
            />
          </label>

          {error && <p className="text-[11px] font-black text-red-600">{error}</p>}

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-xs hover:bg-meem-900 transition-colors"
          >
            {isAr ? 'متابعة' : 'Continue'}
          </button>
        </form>
      </div>
    </dialog>
  );
}
