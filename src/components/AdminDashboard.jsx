import React, { useEffect, useMemo, useState } from 'react';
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
  LayoutGrid,
  List,
  ChevronUp,
  ChevronDown,
  Truck,
  BarChart3,
  TrendingUp,
  ShoppingCart,
  AlertTriangle,
  Image as ImageIcon,
  ArrowUpDown,
  Printer,
  ExternalLink,
} from 'lucide-react';
import { CATEGORIES } from '../data/menuData';
import {
  DEFAULT_ADMIN_PASSWORD,
  DEFAULT_APPEARANCE,
  DEFAULT_DELIVERY_SETTINGS,
  DEFAULT_THEME,
  THEME_PRESETS,
} from '../data/storeConfig';
import {
  fetchServerAnalytics,
  getAnalytics,
  resetServerAnalytics,
} from '../data/analytics';
import MeemLogo from './MeemLogo';

function encodeCanvasWithBudget(canvas, maxChars = 48000) {
  const probe = canvas.toDataURL('image/webp', 0.82);
  const mime = probe.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  if (probe.startsWith(`data:${mime}`) && probe.length <= maxChars) {
    return probe;
  }
  for (const q of [0.74, 0.64, 0.52]) {
    const attempt = canvas.toDataURL(mime, q);
    if (attempt.length <= maxChars) return attempt;
  }
  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = Math.max(1, Math.round(canvas.width * 0.72));
  smallCanvas.height = Math.max(1, Math.round(canvas.height * 0.72));
  smallCanvas.getContext('2d').drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
  return smallCanvas.toDataURL(mime, 0.68);
}

function compressImageFile(file, maxDim = 600, maxChars = 48000) {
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
        resolve(encodeCanvasWithBudget(canvas, maxChars));
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const EDITABLE_CATEGORIES = CATEGORIES.filter((c) => c.id !== 'all' && c.id !== 'featured');

const ADMIN_SESSION_KEY = 'meem_admin_session_v1';
const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

export default function AdminDashboard({
  isAr,
  items,
  branches,
  theme,
  appearance,
  deliverySettings,
  adminPassword,
  onSaveItems,
  onSaveBranches,
  onSaveTheme,
  onSaveAppearance,
  onSaveDeliverySettings,
  onSavePassword,
  onResetAll,
  onBackToStore,
}) {
  const uiAppearance = { ...DEFAULT_APPEARANCE, ...(appearance || {}) };
  const uiDelivery = { ...DEFAULT_DELIVERY_SETTINGS, ...(deliverySettings || {}) };
  const [unlocked, setUnlocked] = useState(() => {
    try {
      const raw = localStorage.getItem(ADMIN_SESSION_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Number(parsed?.expiresAt) > Date.now();
    } catch {
      return false;
    }
  });
  const [passInput, setPassInput] = useState('');
  const [passError, setPassError] = useState(false);
  const [showPass, setShowPass] = useState(false);

  const [tab, setTab] = useState('products'); // 'products' | 'branches' | 'theme'
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');

  const [editingItem, setEditingItem] = useState(null);
  const [savingItem, setSavingItem] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passMsg, setPassMsg] = useState('');

  const [importText, setImportText] = useState('');
  const [backupMsg, setBackupMsg] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [analyticsData, setAnalyticsData] = useState(() => getAnalytics());
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [confirmResetStats, setConfirmResetStats] = useState(false);

  const loadAnalyticsFromServer = async () => {
    setAnalyticsLoading(true);
    const fresh = await fetchServerAnalytics();
    setAnalyticsData(fresh);
    setAnalyticsLoading(false);
  };

  useEffect(() => {
    if (unlocked && tab === 'analytics') {
      loadAnalyticsFromServer();
    }
  }, [unlocked, tab]);

  const handleUnlock = (e) => {
    e.preventDefault();
    const expected = adminPassword || DEFAULT_ADMIN_PASSWORD;
    if (passInput === expected) {
      setUnlocked(true);
      setPassError(false);
      try {
        localStorage.setItem(
          ADMIN_SESSION_KEY,
          JSON.stringify({ expiresAt: Date.now() + SESSION_DURATION_MS })
        );
      } catch {
        // ignore
      }
    } else {
      setPassError(true);
    }
  };

  const handleLock = () => {
    localStorage.removeItem(ADMIN_SESSION_KEY);
    setUnlocked(false);
    setPassInput('');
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

  const getItemMinPrice = (item) => {
    if (Array.isArray(item.variants) && item.variants.length > 0) {
      return Math.min(...item.variants.map((v) => Number(v.price) || 0));
    }
    return Number(item.price) || 0;
  };

  const handleSortByPriceAsc = async () => {
    const sorted = [...items].sort((a, b) => {
      if (a.category === b.category) {
        return getItemMinPrice(a) - getItemMinPrice(b);
      }
      return 0;
    });
    await onSaveItems(sorted);
  };

  const handleMoveItem = async (id, direction) => {
    const visibleList = filteredItems;
    const visIdx = visibleList.findIndex((i) => i.id === id);
    if (visIdx === -1) return;
    const targetVisIdx = visIdx + direction;
    if (targetVisIdx < 0 || targetVisIdx >= visibleList.length) return;

    const targetId = visibleList[targetVisIdx].id;
    const next = [...items];
    const idxA = next.findIndex((i) => i.id === id);
    const idxB = next.findIndex((i) => i.id === targetId);
    if (idxA === -1 || idxB === -1) return;

    [next[idxA], next[idxB]] = [next[idxB], next[idxA]];
    if (uiAppearance.menuSortMode !== 'custom' && onSaveAppearance) {
      onSaveAppearance({ ...uiAppearance, menuSortMode: 'custom' });
    }
    await onSaveItems(next);
  };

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

  const handleSaveProductForm = async (e) => {
    e.preventDefault();
    if (!editingItem || !editingItem.nameAr.trim() || savingItem) return;
    const fallbackPrice = Number(editingItem.price) || 0;
    const rawVariants =
      Array.isArray(editingItem.variants) && editingItem.variants.length > 0
        ? editingItem.variants
        : [{ labelAr: 'حجم قياسي', labelEn: 'Standard', price: fallbackPrice }];

    const cleanedVariants = rawVariants.map((v) => ({
      labelAr: (v.labelAr || '').trim() || 'حجم قياسي',
      labelEn: (v.labelEn || '').trim() || (v.labelAr || '').trim() || 'Standard',
      price: Math.max(0, Number(v.price) || 0),
      ...(v.image ? { image: v.image } : {}),
    }));

    const minPrice = Math.min(...cleanedVariants.map((v) => v.price));
    const cleaned = {
      ...editingItem,
      price: minPrice,
      variants: cleanedVariants,
    };

    const exists = items.some((i) => i.id === cleaned.id);
    const nextItems = exists
      ? items.map((i) => (i.id === cleaned.id ? cleaned : i))
      : [cleaned, ...items];

    setSavingItem(true);
    try {
      await onSaveItems(nextItems);
      setEditingItem(null);
    } finally {
      setSavingItem(false);
    }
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
      await navigator.clipboard.writeText(
        JSON.stringify(
          { items, branches, theme, appearance: uiAppearance, deliverySettings: uiDelivery },
          null,
          2
        )
      );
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
      if (parsed.appearance && onSaveAppearance) onSaveAppearance(parsed.appearance);
      if (parsed.deliverySettings && onSaveDeliverySettings) {
        onSaveDeliverySettings(parsed.deliverySettings);
      }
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

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLock}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-meem-200 font-bold text-xs flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{isAr ? 'قفل' : 'Lock'}</span>
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="px-3.5 py-2 rounded-xl bg-gold-400 text-meem-950 font-black text-xs flex items-center gap-1.5"
            >
              <ArrowRight className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
              <span>{isAr ? 'عرض المتجر' : 'View Store'}</span>
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="max-w-4xl mx-auto px-4 flex gap-2 pb-3 overflow-x-auto no-scrollbar">
          {[
            { id: 'products', icon: Package, label: isAr ? 'الأصناف' : 'Products' },
            { id: 'branches', icon: MapPin, label: isAr ? 'الفروع' : 'Branches' },
            { id: 'theme', icon: Palette, label: isAr ? 'الإعدادات والمظهر' : 'Settings & Design' },
            { id: 'print-menu', icon: Printer, label: isAr ? 'المنيو الورقي (A4)' : 'Print Menu (A4)' },
            { id: 'analytics', icon: BarChart3, label: isAr ? 'التحليلات' : 'Analytics' },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  if (t.id === 'analytics') {
                    setAnalyticsData(getAnalytics());
                  }
                }}
                className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 transition-all ${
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
                    image: '/images/products/pizza-pepperoni.jpg',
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

            {/* Sort Mode & Quick Ascending Price Sort Bar */}
            <div className="bg-white rounded-2xl border border-meem-200 p-3.5 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-meem-800 flex items-center gap-1.5">
                  <ArrowUpDown className="w-4 h-4 text-gold-600" />
                  {isAr ? 'ترتيب المنيو والمطبوعات:' : 'Menu Sort Order:'}
                </span>
                <div className="inline-flex rounded-xl bg-meem-100 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSaveAppearance?.({ ...uiAppearance, menuSortMode: 'price_asc' })
                    }
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-all ${
                      uiAppearance.menuSortMode !== 'custom'
                        ? 'bg-meem-950 text-gold-400 shadow-sm'
                        : 'text-meem-600 hover:text-meem-950'
                    }`}
                  >
                    {isAr ? 'الأرخص ← الأغلى (تلقائي)' : 'Price: Low to High'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveAppearance?.({ ...uiAppearance, menuSortMode: 'custom' })
                    }
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-all ${
                      uiAppearance.menuSortMode === 'custom'
                        ? 'bg-meem-950 text-gold-400 shadow-sm'
                        : 'text-meem-600 hover:text-meem-950'
                    }`}
                  >
                    {isAr ? 'ترتيب يدوي مخصص' : 'Custom Order'}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSortByPriceAsc}
                className="px-3 py-1.5 rounded-xl bg-gold-400/20 hover:bg-gold-400/35 text-meem-950 text-[11px] font-black transition-colors"
              >
                {isAr ? 'ترتيب الأصناف تصاعدياً حسب السعر' : 'Sort Items Low → High'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredItems.map((item, idx) => {
                const prices =
                  item.variants && item.variants.length > 0
                    ? item.variants.map((v) => Number(v.price) || 0)
                    : [Number(item.price) || 0];
                const minP = Math.min(...prices);
                const maxP = Math.max(...prices);
                const priceDisplay = minP === maxP ? `${minP} ﷼` : `${minP} - ${maxP} ﷼`;
                return (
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
                    <p className="text-xs font-bold text-meem-600">{priceDisplay}</p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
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
                      {item.variants && item.variants.length > 1 && (
                        <span className="px-2 py-0.5 rounded-md bg-gold-400/20 text-meem-900 text-[10px] font-black">
                          {item.variants.length} {isAr ? 'أحجام/خيارات' : 'options'}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="flex flex-col gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveItem(item.id, -1)}
                        title={isAr ? 'تحريك للأعلى' : 'Move Up'}
                        className="w-6 h-5 rounded bg-meem-100 hover:bg-meem-200 disabled:opacity-30 text-meem-800 flex items-center justify-center"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === filteredItems.length - 1}
                        onClick={() => handleMoveItem(item.id, 1)}
                        title={isAr ? 'تحريك للأسفل' : 'Move Down'}
                        className="w-6 h-5 rounded bg-meem-100 hover:bg-meem-200 disabled:opacity-30 text-meem-800 flex items-center justify-center"
                      >
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingItem({
                          ...item,
                          variants:
                            Array.isArray(item.variants) && item.variants.length > 0
                              ? item.variants.map((v) => ({ ...v }))
                              : [{ labelAr: 'حجم قياسي', labelEn: 'Standard', price: item.price }],
                        })
                      }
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
                );
              })}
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

        {/* ================= THEME & APPEARANCE TAB ================= */}
        {tab === 'theme' && (
          <div className="space-y-6">
            {/* Delivery Minimum Order & Delivery Fee */}
            {onSaveDeliverySettings && (
              <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Truck className="w-5 h-5 text-gold-600" />
                  <h2 className="font-black text-base">
                    {isAr
                      ? 'إعدادات التوصيل والحد الأدنى للطلب'
                      : 'Delivery Fee & Minimum Order'}
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Minimum Order Amount */}
                  <div className="p-3.5 rounded-2xl bg-meem-50 border border-meem-200 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-black text-meem-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(uiDelivery.minOrderEnabled)}
                        onChange={(e) =>
                          onSaveDeliverySettings({
                            ...uiDelivery,
                            minOrderEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>
                        {isAr
                          ? 'تفعيل حد أدنى لطلبات التوصيل'
                          : 'Enable Minimum Delivery Order'}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        disabled={!uiDelivery.minOrderEnabled}
                        value={uiDelivery.minOrderAmount}
                        onChange={(e) =>
                          onSaveDeliverySettings({
                            ...uiDelivery,
                            minOrderAmount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-meem-200 text-xs font-black disabled:opacity-45"
                      />
                      <span className="text-xs font-bold text-meem-600 whitespace-nowrap">
                        {isAr ? '﷼' : 'SAR'}
                      </span>
                    </div>
                  </div>

                  {/* Delivery Fee */}
                  <div className="p-3.5 rounded-2xl bg-meem-50 border border-meem-200 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-black text-meem-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(uiDelivery.deliveryFeeEnabled)}
                        onChange={(e) =>
                          onSaveDeliverySettings({
                            ...uiDelivery,
                            deliveryFeeEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>
                        {isAr ? 'إضافة تكلفة التوصيل للطلب' : 'Add Delivery Fee'}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        disabled={!uiDelivery.deliveryFeeEnabled}
                        value={uiDelivery.deliveryFee}
                        onChange={(e) =>
                          onSaveDeliverySettings({
                            ...uiDelivery,
                            deliveryFee: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-white border border-meem-200 text-xs font-black disabled:opacity-45"
                      />
                      <span className="text-xs font-bold text-meem-600 whitespace-nowrap">
                        {isAr ? '﷼' : 'SAR'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Layout & Appearance Customization */}
            {onSaveAppearance && (
              <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-black text-base">
                    {isAr ? 'تخصيص شكل ومظهر الموقع' : 'Storefront Design & Layout'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onSaveAppearance({ ...DEFAULT_APPEARANCE })}
                    className="text-[11px] font-bold text-meem-600 hover:text-meem-950 underline"
                  >
                    {isAr ? 'استعادة الافتراضي' : 'Reset'}
                  </button>
                </div>

                {/* Menu Layout */}
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-meem-700">
                    {isAr ? 'نمط عرض الأصناف في المنيو' : 'Menu Items Layout'}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onSaveAppearance({ ...uiAppearance, menuLayout: 'list' })
                      }
                      className={`p-3 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all ${
                        uiAppearance.menuLayout !== 'grid'
                          ? 'bg-meem-950 text-gold-400 border-meem-950'
                          : 'bg-meem-50 text-meem-700 border-meem-200'
                      }`}
                    >
                      <List className="w-4 h-4" />
                      <span>{isAr ? 'قائمة أفقية' : 'Horizontal List'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveAppearance({ ...uiAppearance, menuLayout: 'grid' })
                      }
                      className={`p-3 rounded-xl border text-xs font-black flex items-center justify-center gap-2 transition-all ${
                        uiAppearance.menuLayout === 'grid'
                          ? 'bg-meem-950 text-gold-400 border-meem-950'
                          : 'bg-meem-50 text-meem-700 border-meem-200'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                      <span>{isAr ? 'شبكة عمودية' : 'Vertical Grid'}</span>
                    </button>
                  </div>
                </div>

                {/* Card Radius */}
                <div className="space-y-2">
                  <p className="text-xs font-extrabold text-meem-700">
                    {isAr ? 'شكل حواف البطاقات' : 'Card Corner Style'}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'sharp', label: isAr ? 'حادة' : 'Sharp' },
                      { id: 'rounded', label: isAr ? 'متوسطة' : 'Rounded' },
                      { id: 'pill', label: isAr ? 'دائرية ناعمة' : 'Soft Pill' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onSaveAppearance({ ...uiAppearance, cardRadius: opt.id })
                        }
                        className={`py-2.5 px-3 rounded-xl border text-xs font-black transition-all ${
                          uiAppearance.cardRadius === opt.id
                            ? 'bg-meem-950 text-gold-400 border-meem-950'
                            : 'bg-meem-50 text-meem-700 border-meem-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Home Sections Order & Visibility */}
                <div className="space-y-2.5 pt-2 border-t border-meem-100">
                  <p className="text-xs font-extrabold text-meem-700">
                    {isAr
                      ? 'ترتيب وإظهار أقسام الصفحة الرئيسية'
                      : 'Home Sections Order & Visibility'}
                  </p>
                  <div className="space-y-2">
                    {(
                      Array.isArray(uiAppearance.homeSectionsOrder) &&
                      uiAppearance.homeSectionsOrder.length > 0
                        ? uiAppearance.homeSectionsOrder
                        : DEFAULT_APPEARANCE.homeSectionsOrder
                    ).map((secId, idx, arr) => {
                      const metaMap = {
                        promo: {
                          label: isAr ? 'سلايدر العروض المميزة' : 'Promo Carousel',
                          key: 'showPromoCarousel',
                          enabled: uiAppearance.showPromoCarousel === true,
                        },
                        categories: {
                          label: isAr ? 'أقسام المنيو' : 'Menu Categories',
                          key: 'showCategoriesGrid',
                          enabled: uiAppearance.showCategoriesGrid !== false,
                        },
                        featured: {
                          label: isAr ? 'الأكثر طلباً في ميم' : 'Best Sellers',
                          key: 'showFeaturedSection',
                          enabled: uiAppearance.showFeaturedSection !== false,
                        },
                        branch: {
                          label: isAr ? 'بيانات الفرع والتواصل' : 'Branch & Social Card',
                          key: 'showBranchSection',
                          enabled: uiAppearance.showBranchSection !== false,
                        },
                      };
                      const info = metaMap[secId];
                      if (!info) return null;

                      const moveSection = (dir) => {
                        const targetIdx = idx + dir;
                        if (targetIdx < 0 || targetIdx >= arr.length) return;
                        const nextOrder = [...arr];
                        const [moved] = nextOrder.splice(idx, 1);
                        nextOrder.splice(targetIdx, 0, moved);
                        onSaveAppearance({
                          ...uiAppearance,
                          homeSectionsOrder: nextOrder,
                        });
                      };

                      return (
                        <div
                          key={secId}
                          className="p-2.5 rounded-xl bg-meem-50 border border-meem-200 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSection(-1)}
                                aria-label={isAr ? 'تحريك لأعلى' : 'Move up'}
                                className="w-7 h-7 rounded-lg bg-white border border-meem-200 hover:border-meem-950 flex items-center justify-center disabled:opacity-30"
                              >
                                <ChevronUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === arr.length - 1}
                                onClick={() => moveSection(1)}
                                aria-label={isAr ? 'تحريك لأسفل' : 'Move down'}
                                className="w-7 h-7 rounded-lg bg-white border border-meem-200 hover:border-meem-950 flex items-center justify-center disabled:opacity-30"
                              >
                                <ChevronDown className="w-4 h-4" />
                              </button>
                            </div>
                            <span className="text-xs font-black text-meem-950">
                              {info.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              onSaveAppearance({
                                ...uiAppearance,
                                [info.key]: !info.enabled,
                              })
                            }
                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                              info.enabled
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-meem-200 text-meem-600 hover:bg-meem-300'
                            }`}
                          >
                            {info.enabled
                              ? isAr
                                ? '✓ مفعّل'
                                : '✓ Active'
                              : isAr
                              ? 'مخفي'
                              : 'Hidden'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Extra Hero & Splash Toggles */}
                <div className="space-y-2 pt-2 border-t border-meem-100">
                  <p className="text-xs font-extrabold text-meem-700">
                    {isAr ? 'عناصر إضافية' : 'Extra Elements'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-bold">
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-meem-50 border border-meem-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uiAppearance.showHeroShowcaseCard !== false}
                        onChange={(e) =>
                          onSaveAppearance({
                            ...uiAppearance,
                            showHeroShowcaseCard: e.target.checked,
                          })
                        }
                      />
                      <span>
                        {isAr
                          ? 'بطاقة الشعار والأكثر مبيعاً في البانر الرئيسي'
                          : 'Hero Showcase Card (Logo & Dishes)'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 p-2.5 rounded-xl bg-meem-50 border border-meem-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={uiAppearance.showSplashScreen !== false}
                        onChange={(e) =>
                          onSaveAppearance({
                            ...uiAppearance,
                            showSplashScreen: e.target.checked,
                          })
                        }
                      />
                      <span>
                        {isAr ? 'شاشة البداية المتحركة (Splash Screen)' : 'Animated Splash Screen'}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Hero & Page Background Styles */}
                <div className="space-y-3 pt-2 border-t border-meem-100">
                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-meem-700">
                      {isAr ? 'نمط خلفية البانر الرئيسي' : 'Hero Background Style'}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        { id: 'solid', label: isAr ? 'لون موحد' : 'Solid' },
                        { id: 'grid', label: isAr ? 'شبكة هندسية' : 'Grid' },
                        { id: 'dots', label: isAr ? 'نقاط زخرفية' : 'Dots' },
                        { id: 'gradient', label: isAr ? 'تدرج لوني' : 'Gradient' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onSaveAppearance({ ...uiAppearance, heroBgStyle: opt.id })
                          }
                          className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                            uiAppearance.heroBgStyle === opt.id
                              ? 'bg-meem-950 text-gold-400 border-meem-950'
                              : 'bg-meem-50 text-meem-700 border-meem-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-extrabold text-meem-700">
                      {isAr ? 'نمط خلفية الصفحة الرئيسية' : 'Page Background Pattern'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: 'plain', label: isAr ? 'سادة نظيفة' : 'Plain' },
                        { id: 'soft-dots', label: isAr ? 'نقاط خفيفة' : 'Soft Dots' },
                        { id: 'soft-grid', label: isAr ? 'مربعات ناعمة' : 'Soft Grid' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onSaveAppearance({ ...uiAppearance, pageBgPattern: opt.id })
                          }
                          className={`py-2 px-3 rounded-xl border text-xs font-black transition-all ${
                            uiAppearance.pageBgPattern === opt.id
                              ? 'bg-meem-950 text-gold-400 border-meem-950'
                              : 'bg-meem-50 text-meem-700 border-meem-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Hero Copy Editing */}
                <div className="space-y-2.5 pt-2 border-t border-meem-100">
                  <p className="text-xs font-extrabold text-meem-700">
                    {isAr ? 'نصوص الواجهة الرئيسية' : 'Hero Texts (Arabic)'}
                  </p>
                  <input
                    type="text"
                    value={uiAppearance.heroBadgeAr}
                    onChange={(e) =>
                      onSaveAppearance({ ...uiAppearance, heroBadgeAr: e.target.value })
                    }
                    placeholder={isAr ? 'شارة الحالة (مثال: مفتوح الآن)' : 'Status Badge'}
                    className="w-full px-3.5 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                  />
                  <input
                    type="text"
                    value={uiAppearance.heroTitleAr}
                    onChange={(e) =>
                      onSaveAppearance({ ...uiAppearance, heroTitleAr: e.target.value })
                    }
                    placeholder={isAr ? 'العنوان الرئيسي' : 'Hero Title'}
                    className="w-full px-3.5 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                  />
                  <textarea
                    rows={2}
                    value={uiAppearance.heroSubAr}
                    onChange={(e) =>
                      onSaveAppearance({ ...uiAppearance, heroSubAr: e.target.value })
                    }
                    placeholder={isAr ? 'النص الترحيبي' : 'Hero Subtitle'}
                    className="w-full px-3.5 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                  />
                </div>
              </div>
            )}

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

        {/* ================= PRINT MENU A4 TAB ================= */}
        {tab === 'print-menu' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Printer className="w-5 h-5 text-gold-600" />
                  <div>
                    <h2 className="font-black text-base text-meem-950">
                      {isAr ? 'التحكم في المنيو الورقي (A4)' : 'Printable A4 Menu Control'}
                    </h2>
                    <p className="text-xs text-meem-500">
                      {isAr
                        ? 'أي تعديل في الأسعار أو ترتيب الأصناف ينعكس تلقائياً على نسخ الطباعة أدناه.'
                        : 'Any price or order edits sync automatically to the printable A4 menus below.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="px-3.5 py-2 rounded-xl bg-meem-100 hover:bg-meem-200 text-xs font-black text-meem-950"
                >
                  {isAr ? 'تعديل الأسعار وترتيب الأصناف' : 'Edit Prices & Item Order'}
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-meem-50 border border-meem-200 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-black text-meem-900">
                    {isAr ? 'نظام ترتيب الأصناف في المنيو:' : 'Menu Item Sorting Mode:'}
                  </div>
                  <div className="text-[11px] text-meem-500 font-bold">
                    {uiAppearance.menuSortMode !== 'custom'
                      ? isAr
                        ? 'مرتبة حالياً تصاعدياً من الأرخص إلى الأغلى داخل كل قسم.'
                        : 'Currently sorted from cheapest to most expensive per category.'
                      : isAr
                      ? 'مرتبة حالياً حسب الترتيب اليدوي المخصص الذي اخترته في تبويب الأصناف.'
                      : 'Currently using your custom manual order from the Products tab.'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSaveAppearance?.({ ...uiAppearance, menuSortMode: 'price_asc' })
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-black ${
                      uiAppearance.menuSortMode !== 'custom'
                        ? 'bg-meem-950 text-gold-400'
                        : 'bg-white border border-meem-200 text-meem-700'
                    }`}
                  >
                    {isAr ? 'الأرخص ← الأغلى' : 'Cheapest First'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveAppearance?.({ ...uiAppearance, menuSortMode: 'custom' })
                    }
                    className={`px-3 py-2 rounded-xl text-xs font-black ${
                      uiAppearance.menuSortMode === 'custom'
                        ? 'bg-meem-950 text-gold-400'
                        : 'bg-white border border-meem-200 text-meem-700'
                    }`}
                  >
                    {isAr ? 'ترتيب خاص (يدوي)' : 'Custom Order'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSortByPriceAsc}
                    className="px-3 py-2 rounded-xl bg-gold-400 text-meem-950 text-xs font-black hover:brightness-95"
                  >
                    {isAr ? 'ترتيب الأصناف تصاعدياً الآن' : 'Sort Items Now'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                {
                  titleAr: 'الخيار الأول — التصميم الجانبي الفاخر',
                  titleEn: 'Option 1 — Asymmetric Dark Luxury',
                  descAr: 'ترويسة علوية يمين مع أطباق مفرغة في الزاوية وتوزيع عمودين في صفحة A4 واحدة.',
                  htmlUrl: '/print-menu-a4-dark-1.html',
                  pdfUrl: '/MEEM_Menu_A4_Dark_Option1.pdf',
                },
                {
                  titleAr: 'الخيار الثاني — التاج المتماثل',
                  titleEn: 'Option 2 — Centered Crown Dark Luxury',
                  descAr: 'عنوان مركزي متوازن في الأعلى تحيط به الأطباق المفرغة في صفحة A4 واحدة.',
                  htmlUrl: '/print-menu-a4-dark-2.html',
                  pdfUrl: '/MEEM_Menu_A4_Dark_Option2.pdf',
                },
              ].map((opt) => (
                <div
                  key={opt.htmlUrl}
                  className="bg-meem-950 text-white rounded-2xl border border-gold-400/40 p-5 space-y-3 shadow-sm"
                >
                  <h3 className="font-black text-sm text-gold-400">
                    {isAr ? opt.titleAr : opt.titleEn}
                  </h3>
                  <p className="text-xs text-meem-300 leading-relaxed">{opt.descAr}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href={opt.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-gold-400 text-meem-950 font-black text-xs flex items-center justify-center gap-1.5 hover:brightness-95"
                    >
                      <Printer className="w-4 h-4" />
                      <span>{isAr ? 'فتح وطباعة (محدّث تلقائياً)' : 'Open & Print Live'}</span>
                    </a>
                    <a
                      href={opt.pdfUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-black text-xs flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= ANALYTICS TAB ================= */}
        {tab === 'analytics' && (() => {
          const completed = analyticsData.completedOrders || [];
          const abandoned = analyticsData.abandonedCarts || [];
          const totalRevenue = completed.reduce((s, o) => s + (Number(o.total) || 0), 0);
          const avgOrder = completed.length > 0 ? Math.round(totalRevenue / completed.length) : 0;
          const abandonedValue = abandoned.reduce((s, c) => s + (Number(c.total) || 0), 0);
          const conversionRate =
            analyticsData.totalVisits > 0
              ? ((completed.length / analyticsData.totalVisits) * 100).toFixed(1)
              : '0.0';

          const funnelSteps = [
            {
              label: isAr ? 'زيارات الموقع' : 'Site Visits',
              value: analyticsData.totalVisits || 0,
              color: 'bg-meem-950',
            },
            {
              label: isAr ? 'فتح المنيو' : 'Menu Opens',
              value: analyticsData.menuOpens || 0,
              color: 'bg-gold-500',
            },
            {
              label: isAr ? 'إضافات للسلة' : 'Add to Cart',
              value: analyticsData.totalAddToCart || 0,
              color: 'bg-amber-500',
            },
            {
              label: isAr ? 'إتمام الطلب' : 'Completed Orders',
              value: completed.length,
              color: 'bg-emerald-600',
            },
          ];
          const maxFunnel = Math.max(1, ...funnelSteps.map((s) => s.value));

          const topProducts = Object.values(analyticsData.productStats || {})
            .sort(
              (a, b) =>
                b.ordered * 3 + b.added * 2 + b.views - (a.ordered * 3 + a.added * 2 + a.views)
            )
            .slice(0, 6);

          const topLocations = Object.values(analyticsData.locationStats || {})
            .sort(
              (a, b) =>
                (b.count || 0) - (a.count || 0) || (b.totalSales || 0) - (a.totalSales || 0)
            )
            .slice(0, 10);
          const totalLocatedOrders = topLocations.reduce(
            (sum, loc) => sum + (loc.count || 0),
            0
          );
          const maxLocCount = topLocations[0]?.count || 1;

          const totalModes =
            (analyticsData.orderModes?.delivery || 0) + (analyticsData.orderModes?.pickup || 0);
          const totalPay =
            (analyticsData.paymentMethods?.card || 0) +
            (analyticsData.paymentMethods?.cash || 0) +
            (analyticsData.paymentMethods?.split || 0);

          const formatTime = (ts) => {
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
          };

          const paymentLabel = (m) => {
            if (m === 'cash') return isAr ? 'كاش' : 'Cash';
            if (m === 'split') return isAr ? 'جزئي' : 'Split';
            return isAr ? 'شبكة' : 'Card';
          };

          return (
            <div className="space-y-6">
              {/* Top Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-gold-600" />
                  <h2 className="font-black text-base">
                    {isAr ? 'تحليلات الزوار والطلبات' : 'Visitor & Order Analytics'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={analyticsLoading}
                    onClick={loadAnalyticsFromServer}
                    className="px-3.5 py-2 rounded-xl bg-white border border-meem-200 hover:border-meem-400 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`} />
                    <span>{analyticsLoading ? (isAr ? 'جاري التحديث...' : 'Loading...') : isAr ? 'تحديث' : 'Refresh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirmResetStats) {
                        setConfirmResetStats(true);
                        return;
                      }
                      const fresh = await resetServerAnalytics();
                      setAnalyticsData(fresh);
                      setConfirmResetStats(false);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-black"
                  >
                    {confirmResetStats
                      ? isAr
                        ? 'اضغط للتأكيد'
                        : 'Confirm Reset'
                      : isAr
                      ? 'تصفير الإحصائيات'
                      : 'Reset Stats'}
                  </button>
                </div>
              </div>

              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-1 shadow-sm">
                  <span className="text-[11px] font-bold text-meem-500">
                    {isAr ? 'إجمالي الزيارات' : 'Total Visits'}
                  </span>
                  <div className="text-2xl font-black text-meem-950">
                    {analyticsData.totalVisits || 0}
                  </div>
                  <span className="text-[10px] font-bold text-meem-400">
                    {isAr ? `فتح المنيو: ${analyticsData.menuOpens || 0}` : `Menu opens: ${analyticsData.menuOpens || 0}`}
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-1 shadow-sm">
                  <span className="text-[11px] font-bold text-meem-500">
                    {isAr ? 'الطلبات المكتملة' : 'Completed Orders'}
                  </span>
                  <div className="text-2xl font-black text-emerald-700">{completed.length}</div>
                  <span className="text-[10px] font-bold text-emerald-600">
                    {isAr ? `نسبة التحويل: ${conversionRate}%` : `Conversion: ${conversionRate}%`}
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-1 shadow-sm">
                  <span className="text-[11px] font-bold text-meem-500">
                    {isAr ? 'السلات المتروكة' : 'Abandoned Carts'}
                  </span>
                  <div className="text-2xl font-black text-amber-600">{abandoned.length}</div>
                  <span className="text-[10px] font-bold text-amber-700">
                    {isAr ? `بقيمة: ${abandonedValue} ﷼` : `Value: ${abandonedValue} SAR`}
                  </span>
                </div>

                <div className="bg-white rounded-2xl border border-meem-200 p-4 space-y-1 shadow-sm">
                  <span className="text-[11px] font-bold text-meem-500">
                    {isAr ? 'إجمالي المبيعات' : 'Total Sales'}
                  </span>
                  <div className="text-2xl font-black text-meem-950">{totalRevenue} ﷼</div>
                  <span className="text-[10px] font-bold text-meem-500">
                    {isAr ? `متوسط الطلب: ${avgOrder} ﷼` : `Avg order: ${avgOrder} SAR`}
                  </span>
                </div>
              </div>

              {/* Conversion Funnel & Order/Payment Breakdown */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3.5">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-gold-600" />
                    <h3 className="font-black text-sm">
                      {isAr ? 'مسار تحويل الزبائن' : 'Customer Conversion Funnel'}
                    </h3>
                  </div>
                  <div className="space-y-2.5">
                    {funnelSteps.map((step) => {
                      const pct = Math.round((step.value / maxFunnel) * 100);
                      return (
                        <div key={step.label} className="space-y-1">
                          <div className="flex justify-between text-xs font-bold">
                            <span>{step.label}</span>
                            <span className="font-black">{step.value}</span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-meem-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${step.color}`}
                              style={{ width: `${Math.max(pct, step.value > 0 ? 6 : 0)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-4">
                  <h3 className="font-black text-sm">
                    {isAr ? 'اختيارات التوصيل والدفع' : 'Order Mode & Payment Preferences'}
                  </h3>

                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold text-meem-500">
                      {isAr ? 'طريقة الاستلام' : 'Order Mode'}
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs font-black">
                      <div className="p-2.5 rounded-xl bg-meem-50 border border-meem-200 flex justify-between">
                        <span>{isAr ? 'توصيل' : 'Delivery'}</span>
                        <span>
                          {analyticsData.orderModes?.delivery || 0}
                          {totalModes > 0
                            ? ` (${Math.round(
                                ((analyticsData.orderModes?.delivery || 0) / totalModes) * 100
                              )}%)`
                            : ''}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-meem-50 border border-meem-200 flex justify-between">
                        <span>{isAr ? 'استلام' : 'Pickup'}</span>
                        <span>
                          {analyticsData.orderModes?.pickup || 0}
                          {totalModes > 0
                            ? ` (${Math.round(
                                ((analyticsData.orderModes?.pickup || 0) / totalModes) * 100
                              )}%)`
                            : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-extrabold text-meem-500">
                      {isAr ? 'طريقة الدفع' : 'Payment Methods'}
                    </p>
                    <div className="grid grid-cols-3 gap-2 text-xs font-black">
                      {[
                        { key: 'card', label: isAr ? 'شبكة' : 'Card' },
                        { key: 'cash', label: isAr ? 'كاش' : 'Cash' },
                        { key: 'split', label: isAr ? 'جزئي' : 'Split' },
                      ].map((pm) => {
                        const count = analyticsData.paymentMethods?.[pm.key] || 0;
                        return (
                          <div
                            key={pm.key}
                            className="p-2.5 rounded-xl bg-meem-50 border border-meem-200 flex flex-col items-center gap-0.5"
                          >
                            <span className="text-[11px] text-meem-600">{pm.label}</span>
                            <span>
                              {count}
                              {totalPay > 0 ? ` (${Math.round((count / totalPay) * 100)}%)` : ''}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Top Products */}
              <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3">
                <h3 className="font-black text-sm">
                  {isAr ? 'الأصناف الأكثر تفاعلاً وطلباً' : 'Most Viewed & Ordered Items'}
                </h3>
                {topProducts.length === 0 ? (
                  <p className="text-xs text-meem-500 py-3">
                    {isAr
                      ? 'لا توجد بيانات تفاعل للأصناف بعد.'
                      : 'No product interaction data yet.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {topProducts.map((p) => (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-meem-50 border border-meem-200 flex items-center justify-between gap-2"
                      >
                        <span className="font-black text-xs text-meem-950 truncate">
                          {p.nameAr}
                        </span>
                        <div className="flex items-center gap-2 text-[10px] font-extrabold flex-shrink-0">
                          <span className="px-2 py-0.5 rounded bg-white border border-meem-200">
                            {isAr ? `${p.views} مشاهدة` : `${p.views} views`}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-gold-100 text-meem-950">
                            {isAr ? `${p.added} سلة` : `${p.added} cart`}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                            {isAr ? `${p.ordered} طلب` : `${p.ordered} ord`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Most Frequent Order Locations / Areas */}
              <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-gold-600" />
                    <h3 className="font-black text-sm">
                      {isAr
                        ? 'مواقع ومناطق الطلبات الأكثر تكراراً'
                        : 'Most Frequent Order Areas & Locations'}
                    </h3>
                  </div>
                  {totalLocatedOrders > 0 && (
                    <span className="text-[11px] font-bold text-meem-500">
                      {isAr
                        ? `${totalLocatedOrders} طلب توصيل بموقع`
                        : `${totalLocatedOrders} located deliveries`}
                    </span>
                  )}
                </div>
                {topLocations.length === 0 ? (
                  <p className="text-xs text-meem-500 py-3">
                    {isAr
                      ? 'لا توجد مواقع طلبات توصيل مسجلة بعد.'
                      : 'No delivery location data recorded yet.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {topLocations.map((loc, idx) => {
                      const pct =
                        totalLocatedOrders > 0
                          ? Math.round(((loc.count || 0) / totalLocatedOrders) * 100)
                          : 0;
                      const barPct = Math.max(
                        8,
                        Math.round(((loc.count || 0) / maxLocCount) * 100)
                      );
                      return (
                        <div
                          key={loc.area}
                          className="p-3 rounded-xl bg-meem-50 border border-meem-200 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-lg bg-meem-950 text-gold-400 text-[11px] font-black flex items-center justify-center flex-shrink-0">
                                #{idx + 1}
                              </span>
                              <span className="font-black text-xs text-meem-950 truncate">
                                {loc.area}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-extrabold flex-shrink-0">
                              <span className="px-2 py-0.5 rounded bg-gold-100 text-meem-950">
                                {isAr ? `${loc.count} طلب (${pct}%)` : `${loc.count} (${pct}%)`}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                {Math.round(loc.totalSales || 0)} ﷼
                              </span>
                              {loc.mapsUrl && (
                                <a
                                  href={loc.mapsUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-2 py-0.5 rounded bg-white border border-meem-300 text-meem-900 hover:border-gold-500 transition-colors"
                                >
                                  {isAr ? 'الخريطة' : 'Map'}
                                </a>
                              )}
                            </div>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-meem-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gold-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Completed Orders & Abandoned Carts Logs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-emerald-600" />
                    <h3 className="font-black text-sm">
                      {isAr ? 'آخر الطلبات المكتملة' : 'Recent Completed Orders'}
                    </h3>
                  </div>
                  {completed.length === 0 ? (
                    <p className="text-xs text-meem-500 py-3">
                      {isAr ? 'لا توجد طلبات مكتملة مسجلة بعد.' : 'No completed orders yet.'}
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {completed.map((ord) => (
                        <div
                          key={ord.id}
                          className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-1"
                        >
                          <div className="flex items-center justify-between text-xs font-black">
                            <span className="text-emerald-800">{ord.total} ﷼</span>
                            <span className="text-[10px] text-meem-500">
                              {formatTime(ord.timestamp)}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-meem-800 line-clamp-2">
                            {ord.itemsSummary}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] font-bold text-meem-600">
                            <span>
                              {ord.orderMode === 'pickup'
                                ? isAr
                                  ? 'استلام'
                                  : 'Pickup'
                                : isAr
                                ? 'توصيل'
                                : 'Delivery'}
                            </span>
                            <span>•</span>
                            <span>{paymentLabel(ord.paymentMethod)}</span>
                          </div>
                          {(ord.locationArea || ord.locationAddress) && (
                            <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-bold text-meem-700 border-t border-emerald-200/70">
                              <span className="flex items-center gap-1 min-w-0 truncate">
                                <MapPin className="w-3 h-3 text-gold-600 flex-shrink-0" />
                                <span className="truncate">
                                  {ord.locationAddress || ord.locationArea}
                                </span>
                              </span>
                              {ord.locationMapsUrl && (
                                <a
                                  href={ord.locationMapsUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-gold-700 underline flex-shrink-0"
                                >
                                  {isAr ? 'الخريطة' : 'Map'}
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-meem-200 p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <h3 className="font-black text-sm">
                      {isAr
                        ? 'السلات المتروكة (تراجعوا قبل الإرسال)'
                        : 'Abandoned Carts'}
                    </h3>
                  </div>
                  {abandoned.length === 0 ? (
                    <p className="text-xs text-meem-500 py-3">
                      {isAr ? 'لا توجد سلات متروكة حالياً.' : 'No abandoned carts recorded.'}
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
                      {abandoned.map((cartItem) => (
                        <div
                          key={cartItem.id}
                          className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1"
                        >
                          <div className="flex items-center justify-between text-xs font-black">
                            <span className="text-amber-800">{cartItem.total} ﷼</span>
                            <span className="text-[10px] text-meem-500">
                              {formatTime(cartItem.timestamp)}
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-meem-800 line-clamp-2">
                            {cartItem.itemsSummary}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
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

            <div className="grid grid-cols-1 gap-2.5">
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
            </div>

            {/* Variants / Sizes / Meal Pricing Editor */}
            <div className="p-3.5 rounded-2xl bg-meem-50 border border-meem-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-meem-950">
                  {isAr ? 'الأحجام / الخيارات والأسعار (﷼)' : 'Sizes / Options & Prices (SAR)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const current = editingItem.variants || [];
                    const base = Number(current[0]?.price ?? editingItem.price) || 10;
                    setEditingItem({
                      ...editingItem,
                      variants: [
                        ...current,
                        { labelAr: '', labelEn: '', price: base },
                      ],
                    });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-meem-950 text-gold-400 font-black text-[11px] flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAr ? 'إضافة حجم / خيار' : 'Add Option'}</span>
                </button>
              </div>

              {/* 1-Tap Variant Presets */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: isAr ? 'صغير / كبير' : 'Small / Large',
                    build: (base) => [
                      { labelAr: 'صغير', labelEn: 'Small', price: base },
                      { labelAr: 'كبير', labelEn: 'Large', price: base + 5 },
                    ],
                  },
                  {
                    label: isAr ? 'ساندوتش / وجبة' : 'Single / Meal',
                    build: (base) => [
                      { labelAr: 'عادي (ساندوتش)', labelEn: 'Single Sandwich', price: base },
                      {
                        labelAr: 'وجبة (مع بطاطس ومشروب)',
                        labelEn: 'Meal (Fries & Drink)',
                        price: base + 5,
                      },
                    ],
                  },
                  {
                    label: isAr ? 'بدون جبن / مع جبن (+1)' : 'No Cheese / +Cheese',
                    build: (base) => [
                      { labelAr: 'بدون جبن', labelEn: 'Without Cheese', price: base },
                      {
                        labelAr: 'مع إضافة جبن (+1 ﷼)',
                        labelEn: 'With Cheese (+1 SAR)',
                        price: base + 1,
                      },
                    ],
                  },
                  {
                    label: isAr ? 'خبز مدور / خبز كبير' : 'Round / Large Bread',
                    build: (base) => [
                      { labelAr: 'صغير (خبز مدور)', labelEn: 'Small (Round Bread)', price: base },
                      { labelAr: 'كبير (خبز كبير)', labelEn: 'Large (Large Bread)', price: base + 3 },
                    ],
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      const base =
                        Number(editingItem.variants?.[0]?.price ?? editingItem.price) || 10;
                      setEditingItem({
                        ...editingItem,
                        variants: preset.build(base),
                      });
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-meem-200 hover:border-gold-500 text-[10px] font-extrabold text-meem-800"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {(editingItem.variants || []).map((v, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-white border border-meem-200 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        value={v.labelAr}
                        onChange={(e) => {
                          const next = editingItem.variants.map((row, i) =>
                            i === idx ? { ...row, labelAr: e.target.value } : row
                          );
                          setEditingItem({ ...editingItem, variants: next });
                        }}
                        placeholder={isAr ? 'مثال: صغير / وجبة / مع جبن' : 'Option label'}
                        className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-bold"
                      />
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        required
                        value={v.price}
                        onChange={(e) => {
                          const next = editingItem.variants.map((row, i) =>
                            i === idx ? { ...row, price: e.target.value } : row
                          );
                          setEditingItem({ ...editingItem, variants: next });
                        }}
                        placeholder={isAr ? 'السعر' : 'Price'}
                        className="w-20 px-2.5 py-2 rounded-xl bg-meem-50 border border-meem-200 text-xs font-black text-center"
                      />
                      <button
                        type="button"
                        disabled={(editingItem.variants || []).length <= 1}
                        onClick={() => {
                          const next = editingItem.variants.filter((_, i) => i !== idx);
                          setEditingItem({ ...editingItem, variants: next });
                        }}
                        aria-label={isAr ? 'حذف الخيار' : 'Remove option'}
                        className="w-8 h-8 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 flex items-center justify-center disabled:opacity-30"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Per-variant custom image (e.g. Meal photo vs Single sandwich photo) */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-meem-100">
                      <div className="flex items-center gap-2 min-w-0">
                        {v.image && (
                          <img
                            src={v.image}
                            alt=""
                            className="w-9 h-9 rounded-lg object-cover bg-meem-950 flex-shrink-0 border border-meem-200"
                          />
                        )}
                        <label className="px-2.5 py-1.5 rounded-lg bg-meem-100 hover:bg-meem-200 text-[11px] font-extrabold text-meem-800 flex items-center gap-1.5 cursor-pointer truncate">
                          <ImageIcon className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="truncate">
                            {v.image
                              ? isAr
                                ? 'تغيير صورة الخيار'
                                : 'Change option image'
                              : isAr
                              ? 'صورة خاصة لهذا الخيار (مثل صورة الوجبة)'
                              : 'Custom image for this option'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const input = e.target;
                              const file = input.files?.[0];
                              if (!file) return;
                              try {
                                const dataUrl = await compressImageFile(file, 480);
                                setEditingItem((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        variants: prev.variants.map((row, i) =>
                                          i === idx ? { ...row, image: dataUrl } : row
                                        ),
                                      }
                                    : prev
                                );
                              } catch {
                                // ignore invalid image file
                              } finally {
                                input.value = '';
                              }
                            }}
                          />
                        </label>
                      </div>
                      {v.image && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = editingItem.variants.map((row, i) => {
                              if (i !== idx) return row;
                              const copy = { ...row };
                              delete copy.image;
                              return copy;
                            });
                            setEditingItem({ ...editingItem, variants: next });
                          }}
                          className="text-[10px] font-bold text-red-600 hover:underline flex-shrink-0"
                        >
                          {isAr ? 'حذف الصورة' : 'Remove'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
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
                    const input = e.target;
                    const file = input.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await compressImageFile(file);
                      setEditingItem((prev) => (prev ? { ...prev, image: dataUrl } : prev));
                    } catch {
                      // ignore invalid image file
                    } finally {
                      input.value = '';
                    }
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
              disabled={savingItem}
              className="w-full py-3 rounded-xl bg-meem-950 text-gold-400 font-black text-sm disabled:opacity-60"
            >
              {savingItem
                ? isAr
                  ? 'جاري رفع الصورة وحفظ التغييرات...'
                  : 'Uploading & saving...'
                : isAr
                ? 'حفظ التغييرات'
                : 'Save Changes'}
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
