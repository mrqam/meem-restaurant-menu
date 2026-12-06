import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Plus,
  Search,
  Pencil,
  Trash2,
  Package,
  MapPin,
  Palette,
  Check,
  X,
  Upload,
  RotateCcw,
  Copy,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { CATEGORIES } from '../data/menuData';
import {
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_THEME,
  THEME_PRESETS,
  isColorLight,
} from '../data/storeConfig';
import MeemLogo from './MeemLogo';

function compressImageFile(file, maxDim = 520) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/webp', 0.82));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const EDITABLE_CATEGORIES = CATEGORIES.filter((c) => c.id !== 'all' && c.id !== 'featured');

export default function AdminDashboard({
  isAr,
  items,
  branches,
  theme,
  adminPassword,
  onSaveItems,
  onSaveBranches,
  onSaveTheme,
  onSavePassword,
  onResetAll,
  onBackToStore,
}) {
  const [unlocked, setUnlocked] = useState(false);
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const [tab, setTab] = useState('products'); // 'products' | 'branches' | 'theme'
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');

  const [editingItem, setEditingItem] = useState(null);
  const [editingBranch, setEditingBranch] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState('');

  const [importText, setImportText] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const handleUnlock = (e) => {
    e.preventDefault();
    const expected = adminPassword || DEFAULT_ADMIN_PASSWORD;
    if (passInput === expected) {
      setUnlocked(true);
      setPassError(false);
    } else {
      setPassError(true);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const catMatch = filterCat === 'all' || item.category === filterCat;
      const qMatch =
        !q ||
        item.nameAr.toLowerCase().includes(q) ||
        (item.nameEn && item.nameEn.toLowerCase().includes(q));
      return catMatch && qMatch;
    });
  }, [items, search, filterCat]);

  const handleToggleAvailable = (id) => {
    onSaveItems(
      items.map((item) =>
        item.id === id ? { ...item, available: item.available === false ? true : false } : item
      )
    );
  };

  const handleDeleteItem = (id) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    onSaveItems(items.filter((i) => i.id !== id));
    setConfirmDeleteId(null);
  };

  const handleSaveProductForm = (e) => {
    e.preventDefault();
    if (!editingItem || !editingItem.nameAr.trim()) return;
    const priceNum = Number(editingItem.price) || 0;
    const cleaned = {
      ...editingItem,
      price: priceNum,
      variants:
        editingItem.variants && editingItem.variants.length > 0
          ? editingItem.variants.map((v, idx) =>
              idx === 0 && editingItem.variants.length === 1 ? { ...v, price: priceNum } : v
            )
          : [{ labelAr: 'حجم قياسي', labelEn: 'Standard', price: priceNum }],
    };

    const exists = items.some((i) => i.id === cleaned.id);
    if (exists) {
      onSaveItems(items.map((i) => (i.id === cleaned.id ? cleaned : i)));
    } else {
      onSaveItems([cleaned, ...items]);
    }
    setEditingItem(null);
  };

  const handleSaveBranchForm = (e) => {
    e.preventDefault();
    if (!editingBranch || !editingBranch.nameAr.trim()) return;
    const exists = branches.some((b) => b.id === editingBranch.id);
    if (exists) {
      onSaveBranches(branches.map((b) => (b.id === editingBranch.id ? editingBranch : b)));
    } else {
      onSaveBranches([...branches, editingBranch]);
    }
    setEditingBranch(null);
  };

  const handleUpdatePassword = (e) => {
    e.preventDefault();
    if (!newPass.trim()) {
      setPassMsg(isAr ? 'أدخل كلمة مرور صالحة' : 'Enter a valid password');
      return;
    }
    if (newPass !== confirmPass) {
      setPassMsg(isAr ? 'كلمتا المرور غير متطابقتين' : 'Passwords do not match');
      return;
    }
    onSavePassword(newPass.trim());
    setNewPass('');
    setConfirmPass('');
    setPassMsg(isAr ? 'تم تحديث كلمة المرور بنجاح!' : 'Password updated!');
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ items, branches, theme }, null, 2));
      setBackupMsg(isAr ? 'تم نسخ الإعدادات!' : 'Config copied!');
    } catch {
      setBackupMsg(isAr ? 'تعذر النسخ' : 'Copy failed');
    }
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importText);
      if (Array.isArray(parsed.items)) onSaveItems(parsed.items);
      if (Array.isArray(parsed.branches)) onSaveBranches(parsed.branches);
      if (parsed.theme) onSaveTheme(parsed.theme);
      setImportText('');
      setBackupMsg(isAr ? 'تم استيراد الإعدادات بنجاح!' : 'Settings imported!');
    } catch {
      setBackupMsg(isAr ? 'صيغة JSON غير صالحة' : 'Invalid JSON');
    }
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-meem-950 text-white flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-meem-900 border border-meem-800 rounded-3xl p-6 shadow-2xl space-y-5 text-center"
        >
          <MeemLogo className="w-20 h-20 mx-auto" showWordmark variant="gold" />
          <div>
            <h1 className="text-xl font-black text-white">
              {isAr ? 'لوحة تحكم مطعم ميم' : 'MEEM Owner Dashboard'}
            </h1>
            <p className="text-xs text-meem-400 mt-1">
              {isAr
                ? 'أدخل كلمة المرور لإدارة الأصناف والأسعار والفروع والألوان'
                : 'Enter password to manage products, prices, branches & colors'}
            </p>
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-meem-400 absolute top-1/2 -translate-y-1/2 right-3.5" />
            <input
              type={showPass ? 'text' : 'password'}
              value={passInput}
              onChange={(e) => {
                setPassInput(e.target.value);
                setPassError(false);
              }}
              placeholder={isAr ? 'أدخل كلمة المرور' : 'Enter password'}
              className="w-full py-3 pr-10 pl-10 rounded-xl bg-meem-950 border border-meem-700 text-sm font-bold text-white focus:outline-none focus:border-gold-400"
              autoFocus
            />
            <button
              type="button"
              onClick={() => setShowPass(!showPass)}
              className="absolute top-1/2 -translate-y-1/2 left-3.5 text-meem-400"
            >
              {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {passError && (
            <p className="text-xs font-bold text-red-400">
              {isAr ? 'كلمة المرور غير صحيحة' : 'Incorrect password'}
            </p>
          )}

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-gold-400 hover:bg-gold-300 text-meem-950 font-black text-sm transition-colors"
          >
            {isAr ? 'دخول للوحة التحكم' : 'Unlock Dashboard'}
          </button>

          <button
            type="button"
            onClick={onBackToStore}
            className="text-xs font-bold text-meem-400 hover:text-white"
          >
            {isAr ? 'العودة للموقع' : 'Back to Store'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-meem-50 text-meem-950 pb-16">
      {/* Admin Header */}
      <header className="sticky top-0 z-40 bg-meem-950 text-white border-b border-meem-800 shadow">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <MeemLogo className="w-9 h-9" showWordmark={false} variant="gold" />
            <div>
              <h1 className="font-black text-sm sm:text-base text-gold-400">
                {isAr ? 'لوحة تحكم مطعم ميم' : 'MEEM Admin Dashboard'}
              </h1>
              <p className="text-[10px] text-meem-400">
                {isAr ? 'إدارة المنيو والأسعار والفروع' : 'Manage Menu, Prices & Branches'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToStore}
            className="px-3.5 py-2 rounded-xl bg-gold-400 text-meem-950 font-black text-xs flex items-center gap-1.5"
          >
            <ArrowRight className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
            <span>{isAr ? 'عرض المتجر' : 'View Store'}</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="max-w-4xl mx-auto px-4 flex gap-2 pb-3">
          {[
            { id: 'products', icon: Package, label: isAr ? 'الأصناف' : 'Products' },
            { id: 'branches', icon: MapPin, label: isAr ? 'الفروع' : 'Branches' },
            { id: 'theme', icon: Palette, label: isAr ? 'الألوان والإعدادات' : 'Colors & Settings' },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all ${
                  active ? 'bg-gold-400 text-meem-950' : 'bg-white/10 text-meem-300 hover:bg-white/15'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {/* ================= PRODUCTS TAB ================= */}
        {tab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setEditingItem({
                    id: `item-${Date.now()}`,
                    category: 'pizza',
                    nameAr: '',
                    nameEn: '',
                    descAr: '',
                    descEn: '',
                    price: 10,
                    image: './images/products/pizza-pepperoni.jpg',
                    available: true,
                    featured: false,
                    badgeAr: '',
                    badgeEn: '',
                    variants: [{ labelAr: 'حجم قياسي', labelEn: 'Standard', price: 10 }],
                  })
                }
                className="px-4 py-2.5 rounded-xl bg-meem-950 text-gold-400 font-black text-xs flex items-center gap-1.5 shadow"
              >
                <Plus className="w-4 h-4" />
                <span>{isAr ? 'إضافة صنف جديد' : 'Add Product'}</span>
              </button>

              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-4 h-4 text-meem-400 absolute top-1/2 -translate-y-1/2 right-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isAr ? 'بحث في الأصناف...' : 'Search products...'}
                  className="w-full py-2.5 pr-9 pl-3 rounded-xl bg-white border border-meem-200 text-xs font-bold focus:outline-none focus:border-gold-500"
                />
              </div>

              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="py-2.5 px-3 rounded-xl bg-white border border-meem-200 text-xs font-bold"
              >
                <option value="all">{isAr ? 'كل الأقسام' : 'All Categories'}</option>
                {EDITABLE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-meem-200 p-3 flex items-center gap-3 shadow-sm"
                >
                  <img
                    src={item.image}
                    alt={item.nameAr}
                    className="w-16 h-16 rounded-xl object-cover bg-meem-950 flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <h3 className="font-black text-sm text-meem-950 truncate">{item.nameAr}</h3>
                    <p className="text-xs font-bold text-meem-600">{item.price} ﷼</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleAvailable(item.id)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                          item.available !== false
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {item.available !== false
                          ? isAr
                            ? '✓ متوفر'
                            : '✓ Available'
                          : isAr
                          ? '✕ غير متوفر'
                          : '✕ Out of stock'}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditingItem({ ...item })}
                      className="w-8 h-8 rounded-lg bg-meem-100 hover:bg-gold-400 text-meem-950 flex items-center justify-center"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      className={`px-2 h-8 rounded-lg text-xs font-bold flex items-center justify-center ${
                        confirmDeleteId === item.id
                          ? 'bg-red-600 text-white'
                          : 'bg-red-50 text-red-600 hover:bg-red-100'
                      }`}
                    >
                      {confirmDeleteId === item.id ? (
                        isAr ? (
                          'تأكيد؟'
                        ) : (
                          'Confirm?'
                        )
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= BRANCHES TAB ================= */}
        {tab === 'branches' && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() =>
                setEditingBranch({
                  id: `branch-${Date.now()}`,
                  nameAr: '',
                  nameEn: '',
                  addressAr: '',
                  addressEn: '',
                  phone: '0539550554',
                  phoneDisplay: '0539 550 554',
                  whatsapp: '966539550554',
                  mapsUrl: '',
                  hours: 'يومياً',
                  hoursEn: 'Daily',
                  status: 'open',
                })
              }
              className="px-4 py-2.5 rounded-xl bg-meem-950 text-gold-400 font-black text-xs flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{isAr ? 'إضافة فرع جديد' : 'Add Branch'}</span>
            </button>

            <div className="space-y-3">
              {branches.map((branch) => (
                <div
                  key={branch.id}
                  className="bg-white rounded-2xl border border-meem-200 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <h3 className="font-black text-sm text-meem-950">{branch.nameAr}</h3>
                    <p className="text-xs text-meem-500 mt-0.5">{branch.addressAr}</p>
                    <p className="text-xs font-bold text-meem-700 mt-1" dir="ltr">
                      {branch.phoneDisplay || branch.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingBranch({ ...branch })}
                    className="px-3 py-2 rounded-xl bg-meem-100 hover:bg-gold-400 text-meem-950 font-black text-xs flex items-center gap-1"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تعديل' : 'Edit'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= THEME & SETTINGS TAB ================= */}
        {tab === 'theme' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-4">
              <h2 className="font-black text-base">
                {isAr ? 'قوالب الألوان الجاهزة' : '1-Tap Color Presets'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {THEME_PRESETS.map((preset) => {
                  const active = theme?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSaveTheme(preset)}
                      className={`p-3.5 rounded-2xl border text-right flex items-center justify-between transition-all ${
                        active ? 'border-meem-950 bg-gold-50/40 shadow-sm' : 'border-meem-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex -space-x-1 rtl:space-x-reverse">
                          <span
                            className="w-6 h-6 rounded-full border border-black/10"
                            style={{ background: preset.primary }}
                          />
                          <span
                            className="w-6 h-6 rounded-full border border-black/10"
                            style={{ background: preset.accent }}
                          />
                        </div>
                        <span className="font-black text-xs">
                          {isAr ? preset.nameAr : preset.nameEn}
                        </span>
                      </div>
                      {active && <Check className="w-4 h-4 text-meem-950" />}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-meem-100">
                {[
                  { key: 'primary', label: isAr ? 'اللون الرئيسي' : 'Primary' },
                  { key: 'accent', label: isAr ? 'لون التمييز' : 'Accent' },
                  { key: 'pageBg', label: isAr ? 'خلفية الصفحة' : 'Page BG' },
                  { key: 'cardBg', label: isAr ? 'خلفية البطاقات' : 'Card BG' },
                ].map((c) => (
                  <label key={c.key} className="block space-y-1">
                    <span className="text-[11px] font-bold text-meem-600 block">{c.label}</span>
                    <input
                      type="color"
                      value={theme?.[c.key] || DEFAULT_THEME[c.key]}
                      onChange={(e) =>
                        onSaveTheme({ ...theme, id: 'custom', [c.key]: e.target.value })
                      }
                      className="w-full h-10 rounded-xl cursor-pointer border border-meem-200"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Password */}
            <form
              onSubmit={handleUpdatePassword}
              className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3"
            >
              <h2 className="font-black text-base">
                {isAr ? 'تغيير كلمة مرور لوحة التحكم' : 'Change Dashboard Password'}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="password"
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder={isAr ? 'كلمة المرور الجديدة' : 'New password'}
                  className="px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                />
                <input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  placeholder={isAr ? 'تأكيد كلمة المرور' : 'Confirm password'}
                  className="px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                />
              </div>
              {passMsg && <p className="text-xs font-bold text-emerald-700">{passMsg}</p>}
              <button
                type="submit"
                className="px-4 py-2.5 rounded-xl bg-meem-950 text-gold-400 font-black text-xs"
              >
                {isAr ? 'حفظ كلمة المرور' : 'Save Password'}
              </button>
            </form>

            {/* Backup & Reset */}
            <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3">
              <h2 className="font-black text-base">
                {isAr ? 'النسخ الاحتياطي واستعادة الافتراضي' : 'Backup & Reset'}
              </h2>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="px-4 py-2.5 rounded-xl bg-meem-100 hover:bg-meem-200 font-black text-xs flex items-center gap-1.5"
                >
                  <Copy className="w-4 h-4" />
                  <span>{isAr ? 'نسخ الإعدادات JSON' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmReset) {
                      setConfirmReset(true);
                      return;
                    }
                    onResetAll();
                    setConfirmReset(false);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 font-black text-xs flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {confirmReset
                      ? isAr
                        ? 'اضغط مرة أخرى للتأكيد'
                        : 'Click again to confirm'
                      : isAr
                      ? 'استعادة الإعدادات الافتراضية'
                      : 'Reset to Defaults'}
                  </span>
                </button>
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={isAr ? 'الصق كود JSON هنا للاستيراد...' : 'Paste JSON to import...'}
                rows={3}
                className="w-full p-3 rounded-xl bg-meem-50 border border-meem-200 text-xs font-mono"
              />
              <button
                type="button"
                onClick={handleImportJson}
                className="px-4 py-2 rounded-xl bg-meem-950 text-gold-400 font-black text-xs"
              >
                {isAr ? 'تطبيق الاستيراد' : 'Import JSON'}
              </button>
              {backupMsg && <p className="text-xs font-bold text-emerald-700">{backupMsg}</p>}
            </div>
          </div>
        )}
      </main>

      {/* ================= Edit Product Modal ================= */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProductForm}
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-base">
                {isAr ? 'تعديل / إضافة صنف' : 'Edit / Add Product'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-full bg-meem-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              type="text"
              required
              value={editingItem.nameAr}
              onChange={(e) => setEditingItem({ ...editingItem, nameAr: e.target.value })}
              placeholder={isAr ? 'اسم الصنف بالعربي *' : 'Arabic Name *'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />
            <input
              type="text"
              value={editingItem.nameEn || ''}
              onChange={(e) => setEditingItem({ ...editingItem, nameEn: e.target.value })}
              placeholder={isAr ? 'اسم الصنف بالإنجليزي' : 'English Name'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />

            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={editingItem.category}
                onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                className="px-3 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
              >
                {EDITABLE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.5"
                required
                value={editingItem.price}
                onChange={(e) => setEditingItem({ ...editingItem, price: e.target.value })}
                placeholder={isAr ? 'السعر (﷼)' : 'Price (SAR)'}
                className="px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
              />
            </div>

            <textarea
              value={editingItem.descAr || ''}
              onChange={(e) => setEditingItem({ ...editingItem, descAr: e.target.value })}
              placeholder={isAr ? 'وصف الصنف...' : 'Description...'}
              rows={2}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />

            <div className="flex items-center gap-3">
              <img
                src={editingItem.image}
                alt=""
                className="w-14 h-14 rounded-xl object-cover bg-meem-950"
              />
              <label className="flex-1 px-3.5 py-2.5 rounded-xl bg-meem-100 hover:bg-meem-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{isAr ? 'رفع صورة من الجهاز' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await compressImageFile(file);
                    setEditingItem({ ...editingItem, image: dataUrl });
                  }}
                />
              </label>
            </div>

            <div className="flex items-center gap-4 text-xs font-bold">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.available !== false}
                  onChange={(e) => setEditingItem({ ...editingItem, available: e.target.checked })}
                />
                <span>{isAr ? 'متوفر للطلب' : 'Available'}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingItem.featured)}
                  onChange={(e) => setEditingItem({ ...editingItem, featured: e.target.checked })}
                />
                <span>{isAr ? 'عرض في الأكثر طلباً' : 'Featured'}</span>
              </label>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-sm"
            >
              {isAr ? 'حفظ التغييرات' : 'Save Changes'}
            </button>
          </form>
        </div>
      )}

      {/* ================= Edit Branch Modal ================= */}
      {editingBranch && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveBranchForm}
            className="w-full max-w-md bg-white rounded-3xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-black text-base">{isAr ? 'بيانات الفرع' : 'Branch Details'}</h3>
              <button
                type="button"
                onClick={() => setEditingBranch(null)}
                className="w-8 h-8 rounded-full bg-meem-100 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editingBranch.nameAr}
              onChange={(e) => setEditingBranch({ ...editingBranch, nameAr: e.target.value })}
              placeholder={isAr ? 'اسم الفرع *' : 'Branch Name *'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />
            <input
              type="text"
              value={editingBranch.addressAr || ''}
              onChange={(e) => setEditingBranch({ ...editingBranch, addressAr: e.target.value })}
              placeholder={isAr ? 'العنوان' : 'Address'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />
            <input
              type="text"
              value={editingBranch.whatsapp || ''}
              onChange={(e) => setEditingBranch({ ...editingBranch, whatsapp: e.target.value })}
              placeholder={isAr ? 'رقم الواتساب (مثال: 966539550554)' : 'WhatsApp (e.g. 966539550554)'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />
            <input
              type="url"
              value={editingBranch.mapsUrl || ''}
              onChange={(e) => setEditingBranch({ ...editingBranch, mapsUrl: e.target.value })}
              placeholder={isAr ? 'رابط خرائط قوقل' : 'Google Maps URL'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
            />
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-sm"
            >
              {isAr ? 'حفظ الفرع' : 'Save Branch'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
