import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Truck,
  ArrowRight,
  X,
  Store,
  ShoppingBag,
  User,
  Plus,
  MapPin,
  MessageCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { BRANCHES, CATEGORIES, MENU_ITEMS, SOCIAL_LINKS } from '../data/menuData';
import { DEFAULT_APPEARANCE } from '../data/storeConfig';

export default function OrderMenuView({
  isAr,
  items = MENU_ITEMS,
  branches = BRANCHES,
  appearance,
  activeCategory,
  onSelectCategory,
  selectedBranchId,
  orderMode,
  deliveryLocation,
  onOpenBranchSelector,
  onSelectItem,
  onBackHome,
  cartCount = 0,
  onOpenCart,
  onOpenAccount,
}) {
  const ui = { ...DEFAULT_APPEARANCE, ...(appearance || {}) };
  const isGridLayout = ui.menuLayout === 'grid';
  const cardRadiusClass =
    ui.cardRadius === 'sharp'
      ? 'rounded-lg'
      : ui.cardRadius === 'pill'
      ? 'rounded-3xl'
      : 'rounded-2xl';
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const catScrollRef = useRef(null);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const openBranches = branches.filter((b) => b.status === 'open');
  const activeBranch =
    openBranches.find((b) => b.id === selectedBranchId) || openBranches[0] || branches[0];

  const visibleCategories = useMemo(() => {
    if (activeCategory === 'all') {
      return CATEGORIES.filter((c) => c.id !== 'all');
    }
    return CATEGORIES.filter((c) => c.id === activeCategory);
  }, [activeCategory]);

  const getItemMinPrice = (item) => {
    if (Array.isArray(item.variants) && item.variants.length > 0) {
      return Math.min(...item.variants.map((v) => Number(v.price) || 0));
    }
    return Number(item.price) || 0;
  };

  const getItemsForCategory = (catId) => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      const inCat = catId === 'featured' ? item.featured : item.category === catId;
      const matchesQ =
        !q ||
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        (item.descAr && item.descAr.toLowerCase().includes(q));
      return inCat && matchesQ;
    });
    if (ui.menuSortMode !== 'custom') {
      return [...list].sort((a, b) => getItemMinPrice(a) - getItemMinPrice(b));
    }
    return list;
  };

  const formatPriceBadge = (item) => {
    if (!item.variants || item.variants.length <= 1) return `${item.price} ﷼`;
    const prices = item.variants.map((v) => v.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} ﷼` : `${min} - ${max} ﷼`;
  };

  const handleCategoryWheel = (e) => {
    const el = catScrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const handlePointerDown = (e) => {
    const el = catScrollRef.current;
    if (!el) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    const el = catScrollRef.current;
    if (!el || !dragState.current.active) return;
    const dx = e.clientX - dragState.current.startX;
    if (Math.abs(dx) > 4) dragState.current.moved = true;
    el.scrollLeft = dragState.current.scrollLeft - dx;
  };

  const handlePointerUp = () => {
    dragState.current.active = false;
  };

  const scrollCategoriesBy = (delta) => {
    const el = catScrollRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const hasDeliveryLocation = Boolean(deliveryLocation?.mapsUrl || deliveryLocation?.address?.trim());

  return (
    <div className="min-h-screen flex flex-col bg-brand-page text-meem-950 pb-24">
      {/* ================= Sticky Top Delivery/Pickup Bar ================= */}
      <header className="sticky top-0 z-40 bg-brand-surface text-brand-on-surface shadow-md">
        <div className="max-w-3xl mx-auto px-3 py-2.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
            aria-label={isAr ? 'العودة للرئيسية' : 'Back to home'}
            className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 text-brand-on-surface flex items-center justify-center flex-shrink-0 transition-colors"
          >
            <ArrowRight className={`w-5 h-5 ${!isAr ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onOpenBranchSelector}
            className="flex-1 min-w-0 h-11 px-4 rounded-xl bg-white text-meem-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm truncate"
          >
            {orderMode === 'delivery' ? (
              <Truck className="w-4 h-4 text-meem-950 flex-shrink-0" />
            ) : (
              <Store className="w-4 h-4 text-meem-950 flex-shrink-0" />
            )}
            <span className="truncate">
              {orderMode === 'delivery'
                ? hasDeliveryLocation
                  ? isAr
                    ? `التوصيل إلى: ${deliveryLocation.address || 'موقعي الحالي (GPS)'}`
                    : `Deliver to: ${deliveryLocation.address || 'Current Location (GPS)'}`
                  : isAr
                  ? 'توصيل الطلب — اضغط لتحديد موقعك'
                  : 'Delivery — Tap to set your location'
                : isAr
                ? `استلام من: ${activeBranch?.nameAr}`
                : `Pickup: ${activeBranch?.nameEn}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAccount?.('profile')}
            aria-label={isAr ? 'حسابي وطلباتي' : 'My Account & Orders'}
            className="w-11 h-11 rounded-xl bg-white/10 text-white border border-white/15 flex items-center justify-center flex-shrink-0 hover:bg-white/20 transition-all"
          >
            <User className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={isAr ? 'سلة الطلبات' : 'Order Cart'}
            className="relative w-11 h-11 rounded-xl bg-brand-accent text-meem-950 flex items-center justify-center flex-shrink-0 shadow-gold-sm"
          >
            <ShoppingBag className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-white text-meem-950 font-black text-[10px] flex items-center justify-center shadow">
                {cartCount}
              </span>
            )}
          </button>
        </div>

        {/* Sticky Horizontal Category Pills + Search (Fixed Scroll + Drag + Arrows) */}
        <div className="bg-white border-b border-meem-200 text-meem-950">
          <div className="max-w-3xl mx-auto px-3 py-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(!searchOpen)}
              aria-label={isAr ? 'بحث' : 'Search'}
              className="w-10 h-10 rounded-full bg-meem-100 hover:bg-meem-200 text-meem-900 flex items-center justify-center flex-shrink-0 transition-colors"
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => scrollCategoriesBy(isAr ? 180 : -180)}
              aria-label={isAr ? 'تمرير لليمين' : 'Scroll left'}
              className="hidden sm:flex w-8 h-8 rounded-full bg-meem-100 hover:bg-meem-200 text-meem-800 items-center justify-center flex-shrink-0"
            >
              <ChevronRight className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
            </button>

            <div
              ref={catScrollRef}
              onWheel={handleCategoryWheel}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar cursor-grab active:cursor-grabbing select-none touch-pan-x"
            >
              {CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      if (dragState.current.moved) return;
                      onSelectCategory(cat.id);
                    }}
                    className={`px-3.5 py-2 rounded-full text-xs font-extrabold whitespace-nowrap flex-shrink-0 transition-all ${
                      isActive
                        ? 'bg-meem-950 text-gold-400 shadow-sm'
                        : 'bg-meem-100 text-meem-700 hover:bg-meem-200'
                    }`}
                  >
                    {isAr ? cat.shortAr : cat.nameEn}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => scrollCategoriesBy(isAr ? -180 : 180)}
              aria-label={isAr ? 'تمرير لليسار' : 'Scroll right'}
              className="hidden sm:flex w-8 h-8 rounded-full bg-meem-100 hover:bg-meem-200 text-meem-800 items-center justify-center flex-shrink-0"
            >
              <ChevronLeft className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {searchOpen && (
            <div className="max-w-3xl mx-auto px-3 pb-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'ابحث عن بيتزا، شاورما، برجر...' : 'Search menu items...'}
                autoFocus
                className="w-full px-4 py-2.5 rounded-xl bg-meem-100 border border-meem-200 text-sm font-bold text-meem-950 focus:outline-none focus:border-gold-500"
              />
            </div>
          )}
        </div>
      </header>

      {/* ================= Menu Sections ================= */}
      <main className="max-w-3xl w-full mx-auto px-3 py-5 space-y-8 flex-1">
        {visibleCategories.map((cat) => {
          const catItems = getItemsForCategory(cat.id);
          if (catItems.length === 0) return null;

          return (
            <section key={cat.id} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-black text-meem-950 flex items-center gap-2">
                  <span className="w-1.5 h-5 rounded-full bg-gold-400 inline-block" />
                  <span>{isAr ? cat.nameAr : cat.nameEn}</span>
                </h2>
                <span className="text-xs font-bold text-meem-500">
                  {catItems.length} {isAr ? 'أصناف' : 'items'}
                </span>
              </div>

              <div
                className={
                  isGridLayout
                    ? 'grid grid-cols-2 sm:grid-cols-3 gap-3'
                    : 'grid grid-cols-1 sm:grid-cols-2 gap-3'
                }
              >
                {catItems.map((item) => {
                  const isAvailable = item.available !== false;
                  return (
                    <div
                      key={item.id}
                      onClick={() => onSelectItem(item)}
                      className={`bg-brand-card ${cardRadiusClass} border border-meem-200 hover:border-gold-400 ${
                        isGridLayout ? 'p-2.5 flex flex-col gap-2.5' : 'p-3 flex gap-3'
                      } shadow-sm hover:shadow-md transition-all cursor-pointer ${
                        !isAvailable ? 'opacity-60' : ''
                      }`}
                    >
                      <div
                        className={`relative rounded-xl overflow-hidden bg-meem-950 flex-shrink-0 ${
                          isGridLayout ? 'w-full h-32 sm:h-40' : 'w-24 h-24 sm:w-28 sm:h-28'
                        }`}
                      >
                        <img
                          src={item.image}
                          alt={isAr ? item.nameAr : item.nameEn}
                          className="w-full h-full object-cover"
                          loading="lazy"
                        />
                        {!isAvailable && (
                          <span className="absolute inset-0 bg-black/65 text-white text-[10px] font-black flex items-center justify-center">
                            {isAr ? 'نفذت الكمية' : 'Sold Out'}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-1.5">
                            <h3 className="font-black text-[15px] sm:text-base text-meem-950 leading-snug">
                              {isAr ? item.nameAr : item.nameEn}
                            </h3>
                            {item.badgeAr && (
                              <span className="px-2 py-0.5 rounded-full bg-gold-400/20 text-meem-950 border border-gold-400/50 text-[10px] font-extrabold whitespace-nowrap">
                                {isAr ? item.badgeAr : item.badgeEn}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-meem-500 line-clamp-2 mt-1 leading-relaxed">
                            {isAr ? item.descAr : item.descEn}
                          </p>
                          {item.variants && item.variants.length > 1 && (
                            <div className="flex flex-wrap gap-1 mt-1.5">
                              {item.variants.map((v) => (
                                <span
                                  key={v.labelAr}
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-meem-100 text-meem-700"
                                >
                                  {isAr ? v.labelAr : v.labelEn}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2">
                          <span className="font-black text-[15px] sm:text-base text-meem-950">
                            {formatPriceBadge(item)}
                          </span>
                          <button
                            type="button"
                            disabled={!isAvailable}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectItem(item);
                            }}
                            className="px-3.5 py-2 rounded-xl bg-meem-950 text-gold-400 hover:bg-gold-400 hover:text-meem-950 text-xs font-black flex items-center gap-1 transition-colors disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{isAr ? 'أضف' : 'Add'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* Quick Links Footer */}
        <div className="pt-4 border-t border-meem-200 flex flex-wrap items-center justify-between gap-3 text-xs text-meem-600">
          <a
            href={activeBranch?.mapsUrl || SOCIAL_LINKS.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 font-bold hover:text-meem-950"
          >
            <MapPin className="w-4 h-4 text-gold-600" />
            <span>{isAr ? 'موقع المطعم' : 'Location'}</span>
          </a>
          <a
            href={`https://wa.me/${activeBranch?.whatsapp || '966539550554'}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 font-bold hover:text-meem-950"
          >
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            <span>{isAr ? 'تواصل واتساب' : 'WhatsApp'}</span>
          </a>
        </div>
      </main>
    </div>
  );
}
