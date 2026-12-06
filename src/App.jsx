import React, { useEffect, useState } from 'react';
import { ShoppingBag, Check } from 'lucide-react';
import ShowcaseHome from './components/ShowcaseHome';
import OrderMenuView from './components/OrderMenuView';
import AdminDashboard from './components/AdminDashboard';
import SplashScreen from './components/SplashScreen';
import {
  ProductDetailDialog,
  BranchSelectorDialog,
  MobileNavDialog,
  CartDialog,
} from './components/NativeModals';
import {
  STORE_CONFIG_KEY,
  applyThemeToDocument,
  getInitialStoreConfig,
} from './data/storeConfig';

const CART_STORAGE_KEY = 'meem_cart_v1';

export default function App() {
  const [lang, setLang] = useState('ar');
  const isAdminRoute = () => {
    const hash = window.location.hash;
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname.replace(/\/+$/, '');
    return hash === '#admin' || params.get('admin') === '1' || path === '/admin';
  };

  const [view, setView] = useState(() => (isAdminRoute() ? 'admin' : 'home'));
  const [showSplash, setShowSplash] = useState(() => !isAdminRoute());
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedItem, setSelectedItem] = useState(null);
  const [storeConfig, setStoreConfig] = useState(() => getInitialStoreConfig());
  const [isLightPrimary, setIsLightPrimary] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState('main-branch');
  const [orderMode, setOrderMode] = useState('delivery'); // 'delivery' | 'pickup'
  const [deliveryLocation, setDeliveryLocation] = useState({
    lat: null,
    lng: null,
    mapsUrl: '',
    address: '',
  });
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [toastText, setToastText] = useState('');
  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === '#admin') setView('admin');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const info = applyThemeToDocument(storeConfig.theme);
    setIsLightPrimary(info.isLightPrimary);
    try {
      localStorage.setItem(STORE_CONFIG_KEY, JSON.stringify(storeConfig));
    } catch {
      // ignore storage quota errors
    }
  }, [storeConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    if (!toastText) return undefined;
    const t = setTimeout(() => setToastText(''), 2400);
    return () => clearTimeout(t);
  }, [toastText]);

  const isAr = lang === 'ar';
  const cartCount = cart.reduce((sum, entry) => sum + entry.qty, 0);
  const cartTotal = cart.reduce((sum, entry) => sum + entry.unitPrice * entry.qty, 0);

  const handleAddToCart = (entry) => {
    const cartKey = `${entry.id}__${entry.variantLabelAr}__${entry.option}__${entry.notes}`;
    setCart((prev) => {
      const existing = prev.find((p) => p.cartKey === cartKey);
      if (existing) {
        return prev.map((p) => (p.cartKey === cartKey ? { ...p, qty: p.qty + entry.qty } : p));
      }
      return [...prev, { ...entry, cartKey }];
    });
    setToastText(
      isAr ? `تمت إضافة "${entry.nameAr}" إلى السلة` : `Added "${entry.nameEn}" to cart`
    );
  };

  const handleUpdateCartQty = (cartKey, delta) => {
    setCart((prev) =>
      prev
        .map((p) => (p.cartKey === cartKey ? { ...p, qty: p.qty + delta } : p))
        .filter((p) => p.qty > 0)
    );
  };

  const handleRemoveCartItem = (cartKey) => {
    setCart((prev) => prev.filter((p) => p.cartKey !== cartKey));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  const handleOpenOrderMenu = (categoryId = 'all') => {
    setActiveCategory(categoryId);
    setView('menu');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleBackHome = () => {
    setView('home');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleResetStoreConfig = () => {
    localStorage.removeItem(STORE_CONFIG_KEY);
    setStoreConfig(getInitialStoreConfig());
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="min-h-screen font-tajawal antialiased bg-brand-page">
      {showSplash && <SplashScreen isAr={isAr} onDone={() => setShowSplash(false)} />}

      {view === 'admin' ? (
        <AdminDashboard
          isAr={isAr}
          items={storeConfig.items}
          branches={storeConfig.branches}
          theme={storeConfig.theme}
          adminPassword={storeConfig.adminPassword}
          onSaveItems={(items) => setStoreConfig((prev) => ({ ...prev, items }))}
          onSaveBranches={(branches) => setStoreConfig((prev) => ({ ...prev, branches }))}
          onSaveTheme={(theme) => setStoreConfig((prev) => ({ ...prev, theme }))}
          onSavePassword={(adminPassword) => setStoreConfig((prev) => ({ ...prev, adminPassword }))}
          onResetAll={handleResetStoreConfig}
          onBackToStore={handleBackHome}
        />
      ) : view === 'home' ? (
        <ShowcaseHome
          lang={lang}
          isAr={isAr}
          isLightPrimary={isLightPrimary}
          items={storeConfig.items}
          branches={storeConfig.branches}
          onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
          onOpenOrderMenu={handleOpenOrderMenu}
          onSelectItem={setSelectedItem}
          onOpenBranchSelector={() => setIsBranchModalOpen(true)}
          onOpenMobileNav={() => setIsMobileNavOpen(true)}
          cartCount={cartCount}
          onOpenCart={() => setIsCartOpen(true)}
        />
      ) : (
        <OrderMenuView
          isAr={isAr}
          isLightPrimary={isLightPrimary}
          items={storeConfig.items}
          branches={storeConfig.branches}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          selectedBranchId={selectedBranchId}
          orderMode={orderMode}
          deliveryLocation={deliveryLocation}
          onOpenBranchSelector={() => setIsBranchModalOpen(true)}
          onSelectItem={setSelectedItem}
          onBackHome={handleBackHome}
          cartCount={cartCount}
          onOpenCart={() => setIsCartOpen(true)}
        />
      )}

      {/* ================= Floating Cart Bar ================= */}
      {view !== 'admin' && cartCount > 0 && !isCartOpen && !selectedItem && (
        <div className="fixed bottom-4 left-4 right-4 z-40 max-w-md mx-auto pointer-events-none">
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="pointer-events-auto w-full py-3.5 px-4 rounded-2xl bg-meem-950 hover:bg-meem-900 text-white border border-gold-400/40 shadow-dark flex items-center justify-between gap-3 transition-transform active:scale-[0.99]"
          >
            <span className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-gold-400 text-meem-950 font-black text-sm flex items-center justify-center">
                {cartCount}
              </span>
              <span className="font-extrabold text-sm">
                {isAr ? 'عرض سلة الطلبات' : 'View Order Cart'}
              </span>
            </span>
            <span className="flex items-center gap-2 font-black text-sm text-gold-400">
              <span>
                {cartTotal} {isAr ? '﷼' : 'SAR'}
              </span>
              <ShoppingBag className="w-4 h-4" />
            </span>
          </button>
        </div>
      )}

      {/* ================= Toast Notification ================= */}
      {toastText && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[120] px-4 py-2.5 rounded-full bg-meem-950 text-gold-400 border border-gold-400/30 text-xs font-extrabold shadow-xl flex items-center gap-2 whitespace-nowrap">
          <Check className="w-4 h-4 text-gold-400" />
          <span>{toastText}</span>
        </div>
      )}

      {/* ================= Dialogs ================= */}
      <ProductDetailDialog
        item={selectedItem}
        isAr={isAr}
        onClose={() => setSelectedItem(null)}
        onAddToCart={handleAddToCart}
      />

      <BranchSelectorDialog
        open={isBranchModalOpen}
        isAr={isAr}
        branches={storeConfig.branches}
        selectedBranchId={selectedBranchId}
        orderMode={orderMode}
        deliveryLocation={deliveryLocation}
        onUpdateDeliveryLocation={setDeliveryLocation}
        onSelectBranch={setSelectedBranchId}
        onSelectOrderMode={setOrderMode}
        onClose={() => setIsBranchModalOpen(false)}
      />

      <MobileNavDialog
        open={isMobileNavOpen}
        isAr={isAr}
        lang={lang}
        branches={storeConfig.branches}
        onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
        onClose={() => setIsMobileNavOpen(false)}
        onOpenOrderMenu={handleOpenOrderMenu}
        onOpenBranchSelector={() => setIsBranchModalOpen(true)}
      />

      <CartDialog
        open={isCartOpen}
        isAr={isAr}
        cart={cart}
        branches={storeConfig.branches}
        selectedBranchId={selectedBranchId}
        orderMode={orderMode}
        deliveryLocation={deliveryLocation}
        onUpdateDeliveryLocation={setDeliveryLocation}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onOpenBranchSelector={() => {
          setIsCartOpen(false);
          setIsBranchModalOpen(true);
        }}
        onClose={() => setIsCartOpen(false)}
      />
    </div>
  );
}
