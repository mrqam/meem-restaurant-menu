import React, { useEffect, useRef, useState } from 'react';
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
  DEFAULT_THEME,
  DEFAULT_APPEARANCE,
  DEFAULT_DELIVERY_SETTINGS,
  applyThemeToDocument,
  getInitialStoreConfig,
} from './data/storeConfig';
import {
  trackVisit,
  trackMenuOpen,
  trackProductView,
  trackAddToCart,
  trackCartOpen,
  trackCartAbandoned,
  trackOrderCompleted,
} from './data/analytics';
import { mergeWhatsAppSettings } from './data/whatsapp';
import CustomerAccountDialog from './components/CustomerAccountDialog';
import QuickRegisterDialog from './components/QuickRegisterDialog';
import {
  readCustomerProfile,
  saveCustomerProfile,
  appendMyOrder,
} from './data/customerProfile';
import {
  fetchSiteConfig,
  syncSettingsToSiteData,
  syncItemsDiffToSiteData,
  resetSiteConfig,
} from './data/siteDataConfig';

const CART_STORAGE_KEY = 'meem_cart_v1';
const LOCATION_STORAGE_KEY = 'meem_delivery_location_v1';
const LOCATION_PROMPTED_SESSION_KEY = 'meem_location_prompted_v1';

export default function App() {
  const [lang, setLang] = useState('ar');
  const isAdminRoute = () => {
    const hash = window.location.hash;
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname.replace(/\/+$/, '');
    return hash === '#admin' || params.get('admin') === '1' || path === '/admin';
  };

  const orderSentAtRef = useRef(0);

  const [view, setView] = useState(() => (isAdminRoute() ? 'admin' : 'home'));
  const [storeConfig, setStoreConfig] = useState(() => getInitialStoreConfig());
  const [showSplash, setShowSplash] = useState(
    () => !isAdminRoute() && storeConfig.appearance?.showSplashScreen !== false
  );
  const pendingCartEntryRef = useRef(null);
  const pendingItemRef = useRef(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedItem, setSelectedItem] = useState(null);
  const [isLightPrimary, setIsLightPrimary] = useState(false);
  const [selectedBranchId, setSelectedBranchId] = useState('main-branch');
  const [orderMode, setOrderMode] = useState('delivery'); // 'delivery' | 'pickup'
  const [deliveryLocation, setDeliveryLocation] = useState(() => {
    try {
      const saved = sessionStorage.getItem(LOCATION_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    const prof = readCustomerProfile();
    return {
      lat: prof.lat ?? null,
      lng: prof.lng ?? null,
      mapsUrl: prof.mapsUrl || '',
      address: prof.address || '',
      neighborhood: prof.neighborhood || '',
      accuracy: null,
    };
  });
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isQuickRegOpen, setIsQuickRegOpen] = useState(false);
  const [accountModal, setAccountModal] = useState({ open: false, tab: 'profile' });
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
    try {
      sessionStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(deliveryLocation));
    } catch {
      // ignore storage quota errors
    }
  }, [deliveryLocation]);

  useEffect(() => {
    // New customers browse freely on entry; registration pops up when tapping an item.
  }, [view, showSplash]);

  const cartRef = useRef(cart);
  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const storeConfigRef = useRef(storeConfig);
  useEffect(() => {
    storeConfigRef.current = storeConfig;
  }, [storeConfig]);

  useEffect(() => {
    if (view !== 'admin') {
      trackVisit();
    }
  }, [view]);

  useEffect(() => {
    let active = true;
    fetchSiteConfig(storeConfig.items)
      .then((srv) => {
        if (!active || !srv) return;
        setStoreConfig((prev) => ({
          ...prev,
          items: Array.isArray(srv.items) && srv.items.length > 0 ? srv.items : prev.items,
          branches:
            Array.isArray(srv.branches) && srv.branches.length > 0 ? srv.branches : prev.branches,
          theme: srv.theme ? { ...DEFAULT_THEME, ...srv.theme } : prev.theme,
          appearance: srv.appearance
            ? { ...DEFAULT_APPEARANCE, ...srv.appearance }
            : prev.appearance,
          deliverySettings: srv.deliverySettings
            ? { ...DEFAULT_DELIVERY_SETTINGS, ...srv.deliverySettings }
            : prev.deliverySettings,
          whatsapp: srv.whatsapp
            ? mergeWhatsAppSettings(srv.whatsapp)
            : prev.whatsapp,
          adminPassword:
            typeof srv.adminPassword === 'string' && srv.adminPassword.length > 0
              ? srv.adminPassword
              : prev.adminPassword,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleUnload = () => {
      if (view !== 'admin' && cartRef.current.length > 0) {
        trackCartAbandoned(cartRef.current, true);
      }
    };
    const handleVis = () => {
      if (document.visibilityState === 'hidden') handleUnload();
    };
    window.addEventListener('beforeunload', handleUnload);
    document.addEventListener('visibilitychange', handleVis);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      document.removeEventListener('visibilitychange', handleVis);
    };
  }, [view]);

  useEffect(() => {
    if (!toastText) return undefined;
    const t = setTimeout(() => setToastText(''), 2400);
    return () => clearTimeout(t);
  }, [toastText]);

  const isAr = lang === 'ar';
  const cartCount = cart.reduce((sum, entry) => sum + entry.qty, 0);
  const cartTotal = cart.reduce((sum, entry) => sum + entry.unitPrice * entry.qty, 0);

  const hasSavedCustomerPhone = () => {
    try {
      const saved = JSON.parse(localStorage.getItem('meem_customer_profile_v1') || '{}');
      const digits = String(saved?.phone || '')
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
        .replace(/[^\d]/g, '');
      return /^05\d{8}$/.test(digits) || /^5\d{8}$/.test(digits) || /^9665\d{8}$/.test(digits);
    } catch {
      return false;
    }
  };

  const commitAddToCart = (entry) => {
    setCart((prev) => {
      const cartKey = `${entry.id}__${entry.variantLabelAr}__${entry.option}__${entry.notes}`;
      const existing = prev.find((p) => p.cartKey === cartKey);
      const nextCart = existing
        ? prev.map((p) => (p.cartKey === cartKey ? { ...p, qty: p.qty + entry.qty } : p))
        : [...prev, { ...entry, cartKey }];
      trackAddToCart(entry, nextCart);
      return nextCart;
    });
    setToastText(
      isAr ? `تمت إضافة "${entry.nameAr}" إلى السلة` : `Added "${entry.nameEn}" to cart`
    );
  };

  const handleAddToCart = (entry) => {
    // Safety net: ensure phone is saved before adding to cart
    if (!hasSavedCustomerPhone()) {
      pendingCartEntryRef.current = entry;
      setSelectedItem(null);
      setIsQuickRegOpen(true);
      return;
    }
    commitAddToCart(entry);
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
    trackMenuOpen();
    setActiveCategory(categoryId);
    setView('menu');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSelectItem = (item) => {
    if (!item) {
      setSelectedItem(null);
      return;
    }
    trackProductView(item);
    if (!hasSavedCustomerPhone()) {
      pendingItemRef.current = item;
      setIsQuickRegOpen(true);
      return;
    }
    setSelectedItem(item);
  };

  const handleOpenCart = () => {
    trackCartOpen();
    setIsCartOpen(true);
  };

  const handleBackHome = () => {
    setView('home');
    if (window.location.pathname !== '/' || window.location.hash || window.location.search) {
      window.history.pushState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const updateAndSyncConfig = (updater) => {
    setStoreConfig((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      syncSettingsToSiteData(next);
      return next;
    });
  };

  const handleSaveItems = async (items) => {
    const prev = storeConfigRef.current;
    const next = { ...prev, items };
    storeConfigRef.current = next;
    setStoreConfig(next);
    await syncItemsDiffToSiteData(prev.items, items, next);
  };

  const handleResetStoreConfig = () => {
    localStorage.removeItem(STORE_CONFIG_KEY);
    const fresh = getInitialStoreConfig();
    setStoreConfig(fresh);
    resetSiteConfig();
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
          appearance={storeConfig.appearance}
          deliverySettings={storeConfig.deliverySettings}
          whatsapp={storeConfig.whatsapp}
          adminPassword={storeConfig.adminPassword}
          onSaveItems={handleSaveItems}
          onSaveBranches={(branches) => updateAndSyncConfig((prev) => ({ ...prev, branches }))}
          onSaveTheme={(theme) => updateAndSyncConfig((prev) => ({ ...prev, theme }))}
          onSaveAppearance={(appearance) =>
            updateAndSyncConfig((prev) => ({ ...prev, appearance }))
          }
          onSaveDeliverySettings={(deliverySettings) =>
            updateAndSyncConfig((prev) => ({ ...prev, deliverySettings }))
          }
          onSaveWhatsApp={(whatsapp) => updateAndSyncConfig((prev) => ({ ...prev, whatsapp }))}
          onSavePassword={(adminPassword) =>
            updateAndSyncConfig((prev) => ({ ...prev, adminPassword }))
          }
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
          appearance={storeConfig.appearance}
          onToggleLang={() => setLang(isAr ? 'en' : 'ar')}
          onOpenOrderMenu={handleOpenOrderMenu}
          onSelectItem={handleSelectItem}
          onOpenBranchSelector={() => setIsBranchModalOpen(true)}
          onOpenMobileNav={() => setIsMobileNavOpen(true)}
          cartCount={cartCount}
          onOpenCart={handleOpenCart}
          onOpenAccount={(tab = 'profile') => setAccountModal({ open: true, tab })}
        />
      ) : (
        <OrderMenuView
          isAr={isAr}
          isLightPrimary={isLightPrimary}
          items={storeConfig.items}
          branches={storeConfig.branches}
          appearance={storeConfig.appearance}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          selectedBranchId={selectedBranchId}
          orderMode={orderMode}
          deliveryLocation={deliveryLocation}
          onOpenBranchSelector={() => setIsBranchModalOpen(true)}
          onSelectItem={handleSelectItem}
          onBackHome={handleBackHome}
          cartCount={cartCount}
          onOpenCart={handleOpenCart}
          onOpenAccount={(tab = 'profile') => setAccountModal({ open: true, tab })}
        />
      )}

      {/* ================= Floating Cart Bar ================= */}
      {view !== 'admin' && cartCount > 0 && !isCartOpen && !selectedItem && (
        <div className="fixed bottom-4 left-4 right-4 z-40 max-w-md mx-auto pointer-events-none">
          <button
            type="button"
            onClick={handleOpenCart}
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
        deliverySettings={storeConfig.deliverySettings}
        whatsapp={storeConfig.whatsapp}
        onUpdateDeliveryLocation={setDeliveryLocation}
        onSelectBranch={setSelectedBranchId}
        onSelectOrderMode={setOrderMode}
        onClose={() => {
          try {
            sessionStorage.setItem(LOCATION_PROMPTED_SESSION_KEY, '1');
          } catch {
            // ignore
          }
          setIsBranchModalOpen(false);
          if (pendingCartEntryRef.current && hasSavedCustomerPhone()) {
            const pending = pendingCartEntryRef.current;
            pendingCartEntryRef.current = null;
            commitAddToCart(pending);
          }
        }}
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
        deliverySettings={storeConfig.deliverySettings}
        whatsapp={storeConfig.whatsapp}
        onUpdateDeliveryLocation={setDeliveryLocation}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onOrderCompleted={(payload) => {
          // One cart = one order. Clear it so a second click cannot record it again.
          orderSentAtRef.current = Date.now();
          trackOrderCompleted(payload);
          appendMyOrder(payload);
          saveCustomerProfile({
            name: payload?.customerName || '',
            phone: payload?.customerPhone || '',
            neighborhood: payload?.deliveryLocation?.neighborhood || '',
            address: payload?.deliveryLocation?.address || '',
            lat: payload?.deliveryLocation?.lat ?? null,
            lng: payload?.deliveryLocation?.lng ?? null,
            mapsUrl: payload?.deliveryLocation?.mapsUrl || '',
            orderMode: payload?.orderMode || 'delivery',
            paymentMethod: payload?.paymentMethod || 'card',
          });
          setCart([]);
          setIsCartOpen(false);
        }}
        onOpenBranchSelector={() => {
          setIsCartOpen(false);
          setIsBranchModalOpen(true);
        }}
        onClose={() => {
          // Never count a just-sent order as an abandoned cart.
          const sentRecently = Date.now() - orderSentAtRef.current < 120000;
          if (!sentRecently && cart.length > 0) {
            trackCartAbandoned(cart);
          }
          setIsCartOpen(false);
        }}
      />

      <QuickRegisterDialog
        open={isQuickRegOpen}
        isAr={isAr}
        onClose={() => {
          setIsQuickRegOpen(false);
        }}
        onSuccess={() => {
          setIsQuickRegOpen(false);
          if (pendingItemRef.current) {
            const item = pendingItemRef.current;
            pendingItemRef.current = null;
            setSelectedItem(item);
          } else if (pendingCartEntryRef.current) {
            const pending = pendingCartEntryRef.current;
            pendingCartEntryRef.current = null;
            commitAddToCart(pending);
          }
        }}
      />

      <CustomerAccountDialog
        open={accountModal.open}
        initialTab={accountModal.tab}
        isAr={isAr}
        onClose={() => setAccountModal((prev) => ({ ...prev, open: false }))}
        onOpenLocationPicker={() => setIsBranchModalOpen(true)}
        onProfileUpdated={(updated) => {
          if (updated) {
            setDeliveryLocation((prev) => ({
              ...(prev || {}),
              address: updated.address || prev?.address || '',
              neighborhood: updated.neighborhood || prev?.neighborhood || '',
            }));
          }
        }}
        onReorder={(itemsToAdd) => {
          itemsToAdd.forEach((entry) => commitAddToCart(entry));
          setAccountModal({ open: false, tab: 'orders' });
          setIsCartOpen(true);
        }}
      />
    </div>
  );
}
