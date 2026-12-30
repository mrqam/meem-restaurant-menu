import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  Menu as MenuIcon,
  MapPin,
  Phone,
  MessageCircle,
  ExternalLink,
  Plus,
  ShoppingBag,
  User,
  Sparkles,
  Pizza,
  Flame,
  Sandwich,
  Drumstick,
  Croissant,
  UtensilsCrossed,
  Droplets,
  CupSoda,
  ShieldCheck,
  Clock,
  Award,
} from 'lucide-react';
import { BRANCHES, CATEGORIES, MENU_ITEMS, SOCIAL_LINKS } from '../data/menuData';
import { DEFAULT_APPEARANCE } from '../data/storeConfig';
import MeemLogo from './MeemLogo';

const CATEGORY_ICONS = {
  featured: Sparkles,
  pizza: Pizza,
  shawarma: Flame,
  burgers: Sandwich,
  kudu: UtensilsCrossed,
  broasted: Drumstick,
  fatayer: Croissant,
  fries: UtensilsCrossed,
  sauces: Droplets,
  drinks: CupSoda,
};

const PROMO_SLIDES = [
  {
    id: 'broasted-promo',
    badgeAr: 'طازج يومياً',
    badgeEn: 'Fresh Daily',
    titleAr: 'بروستد ميم المقرمش',
    titleEn: 'MEEM Crispy Broasted',
    subAr: 'عادي 17 ﷼ أو حار 18 ﷼ — مع البطاطس والثومية',
    subEn: 'Regular 17 SAR or Spicy 18 SAR — With fries & garlic dip',
    price: '17',
    image: '/images/products/broasted-chicken.jpg',
    itemId: 'broasted-chicken',
  },
  {
    id: 'shawarma-promo',
    badgeAr: 'الأكثر طلباً',
    badgeEn: 'Best Seller',
    titleAr: 'شاورما عربي على الصاج',
    titleEn: 'Arabic Saj Shawarma',
    subAr: 'مع البطاطس والثومية — وإضافة الجبن بريال فقط',
    subEn: 'With fries & garlic sauce — Add cheese for +1 SAR',
    price: '15',
    image: '/images/products/shawarma-arabi.jpg',
    itemId: 'shawarma-arabi',
  },
  {
    id: 'pizza-promo',
    badgeAr: 'حجم كبير وصغير',
    badgeEn: 'Small & Large',
    titleAr: 'بيتزا ببروني الطازجة',
    titleEn: 'Fresh Pepperoni Pizza',
    subAr: 'عجينة مخبوزة طازجة وجبن موزاريلا ذائب',
    subEn: 'Freshly baked dough with bubbling mozzarella',
    price: '15',
    image: '/images/products/pizza-pepperoni.jpg',
    itemId: 'pizza-pepperoni',
  },
  {
    id: 'burger-promo',
    badgeAr: 'قرمشة ذهبية',
    badgeEn: 'Crispy Hit',
    titleAr: 'برجر كرسبي المميز',
    titleEn: 'Signature Crispy Burger',
    subAr: 'متوفر ساندوتش عادي (9 ﷼) أو وجبة كاملة (15 ﷼)',
    subEn: 'Available Single (9 SAR) or Full Meal (15 SAR)',
    price: '9',
    image: '/images/products/burger-crispy.jpg',
    itemId: 'burger-crispy',
  },
];

function SnapchatIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12.2 2.5c-2.9 0-4.9 1.9-4.9 4.9v1.9c-.4.2-.9.2-1.3.1-.3-.1-.6.1-.7.4-.1.3.1.6.4.7.6.2 1.2.2 1.7 0 .1.9-.3 2-1.1 2.9-.7.8-1.7 1.3-2.7 1.5-.3.1-.5.4-.4.7.1.3.3.5.6.5.8.1 1.6.4 2.1 1 .2.2.2.5.1.8-.1.3.1.7.4.8.6.2 1.3.3 2 .4.5.1.8.4 1.1.8.5.7 1.3 1.1 2.4 1.1s1.9-.4 2.4-1.1c.3-.4.6-.7 1.1-.8.7-.1 1.4-.2 2-.4.3-.1.5-.5.4-.8-.1-.3-.1-.6.1-.8.5-.6 1.3-.9 2.1-1 .3 0 .5-.2.6-.5.1-.3-.1-.6-.4-.7-1-.2-2-.7-2.7-1.5-.8-.9-1.2-2-1.1-2.9.5.2 1.1.2 1.7 0 .3-.1.5-.4.4-.7-.1-.3-.4-.5-.7-.4-.4.1-.9.1-1.3-.1V7.4c0-3-2-4.9-4.9-4.9z" />
    </svg>
  );
}

function TikTokIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z" />
    </svg>
  );
}

export default function ShowcaseHome({
  isAr,
  items = MENU_ITEMS,
  branches = BRANCHES,
  appearance,
  onToggleLang,
  onOpenOrderMenu,
  onSelectItem,
  onOpenBranchSelector,
  onOpenMobileNav,
  cartCount = 0,
  onOpenCart,
  onOpenAccount,
}) {
  const ui = { ...DEFAULT_APPEARANCE, ...(appearance || {}) };
  const cardRadiusClass =
    ui.cardRadius === 'sharp'
      ? 'rounded-lg'
      : ui.cardRadius === 'pill'
      ? 'rounded-3xl'
      : 'rounded-2xl';
  const [promoIndex, setPromoIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setPromoIndex((prev) => (prev + 1) % PROMO_SLIDES.length);
    }, 4500);
    return () => clearInterval(timer);
  }, []);

  const featuredItems = items.filter((item) => item.featured && item.available !== false);
  const categoryCards = CATEGORIES.filter((c) => c.id !== 'all' && c.id !== 'featured');
  const mainBranch = branches.find((b) => b.status === 'open') || branches[0];
  const currentPromo = PROMO_SLIDES[promoIndex];

  const formatPrice = (item) => {
    if (!item.variants || item.variants.length <= 1) return `${item.price}`;
    const prices = item.variants.map((v) => v.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min}` : `${min} - ${max}`;
  };

  const pagePatternStyle =
    ui.pageBgPattern === 'soft-dots'
      ? {
          backgroundImage: 'radial-gradient(rgba(11, 11, 13, 0.08) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }
      : ui.pageBgPattern === 'soft-grid'
      ? {
          backgroundImage:
            'linear-gradient(to right, rgba(11, 11, 13, 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgba(11, 11, 13, 0.045) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }
      : undefined;

  const heroOverlayStyle =
    ui.heroBgStyle === 'grid'
      ? {
          backgroundImage:
            'linear-gradient(to right, rgba(250, 204, 21, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(250, 204, 21, 0.06) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }
      : ui.heroBgStyle === 'dots'
      ? {
          backgroundImage: 'radial-gradient(rgba(250, 204, 21, 0.14) 1.2px, transparent 1.2px)',
          backgroundSize: '24px 24px',
        }
      : ui.heroBgStyle === 'gradient'
      ? {
          backgroundImage:
            'linear-gradient(135deg, rgba(250, 204, 21, 0.14) 0%, transparent 55%, rgba(0, 0, 0, 0.45) 100%)',
        }
      : null;

  const sectionOrder = Array.isArray(ui.homeSectionsOrder) && ui.homeSectionsOrder.length > 0
    ? ui.homeSectionsOrder
    : DEFAULT_APPEARANCE.homeSectionsOrder;

  return (
    <div style={pagePatternStyle} className="min-h-screen flex flex-col bg-brand-page text-meem-950">
      {/* ================= Top Header ================= */}
      <header className="sticky top-0 z-40 bg-brand-surface text-brand-on-surface border-b border-brand-surface-border shadow-md">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenMobileNav}
              aria-label={isAr ? 'القائمة' : 'Menu'}
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <MeemLogo className="w-9 h-9" showWordmark={false} variant="gold" />
              <div className="leading-tight">
                <span className="block font-black text-base tracking-wide text-brand-accent">
                  MEEM
                </span>
                <span className="block text-[10px] font-bold text-brand-on-surface-muted">
                  {isAr ? 'مطعم ميم للوجبات السريعة' : 'MEEM Fast Casual'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-3 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-extrabold transition-colors"
            >
              {isAr ? 'EN' : 'عربي'}
            </button>

            <button
              type="button"
              onClick={() => onOpenAccount?.('profile')}
              aria-label={isAr ? 'حسابي وطلباتي' : 'My Account & Orders'}
              className="w-10 h-10 rounded-xl bg-white/10 text-white border border-white/15 flex items-center justify-center hover:bg-white/20 transition-all"
            >
              <User className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={isAr ? 'سلة الطلبات' : 'Cart'}
              className="relative w-10 h-10 rounded-xl bg-brand-accent text-meem-950 flex items-center justify-center font-black shadow-gold-sm hover:brightness-105 transition-all"
            >
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-white text-meem-950 font-black text-[10px] flex items-center justify-center shadow border border-meem-950/10">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ================= Editorial Split Hero (Black & Yellow, Zero Glow) ================= */}
      <section className="relative overflow-hidden bg-brand-surface text-brand-on-surface border-b border-white/10">
        {heroOverlayStyle && (
          <div className="absolute inset-0 pointer-events-none" style={heroOverlayStyle} />
        )}

        <div className="relative max-w-4xl mx-auto px-4 py-8 sm:py-12">
          <div className="grid md:grid-cols-12 gap-6 sm:gap-8 items-center">
            {/* Right Column (Text & Actions) */}
            <div
              className={`${
                ui.showHeroShowcaseCard !== false ? 'md:col-span-7' : 'md:col-span-12 max-w-2xl'
              } flex flex-col items-start text-start space-y-5`}
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/15 text-xs sm:text-sm font-bold text-brand-on-surface-muted">
                <span className="w-2 h-2 rounded-full bg-brand-accent" />
                <span>{isAr ? ui.heroBadgeAr : 'Open Now • Prepared Fresh Daily'}</span>
              </div>

              <h1 className="text-[2.35rem] leading-[1.18] sm:text-5xl sm:leading-[1.15] font-black tracking-tight">
                {isAr ? (
                  ui.heroTitleAr === DEFAULT_APPEARANCE.heroTitleAr ? (
                    <>
                      نكهة <span className="text-brand-accent">ميم</span>،
                      <br />
                      على أصولها كل يوم
                    </>
                  ) : (
                    ui.heroTitleAr
                  )
                ) : (
                  <>
                    <span className="text-brand-accent">MEEM</span> Flavor,
                    <br />
                    Crafted Fresh Daily
                  </>
                )}
              </h1>

              <p className="text-[15px] sm:text-base text-brand-on-surface-muted max-w-lg leading-relaxed">
                {isAr
                  ? ui.heroSubAr
                  : 'Freshly baked pizzas, sizzling saj shawarma, crispy burgers, kudu subs, broasted chicken & hot fatayer — order in seconds.'}
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto pt-1">
                <button
                  type="button"
                  onClick={() => onOpenOrderMenu('all')}
                  className="w-full sm:w-auto px-7 py-4 sm:py-3.5 rounded-2xl bg-brand-accent text-meem-950 font-black text-base hover:brightness-105 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
                >
                  <span>{isAr ? 'تصفح المنيو واطلب' : 'Explore Menu & Order'}</span>
                  <ChevronLeft className={`w-5 h-5 ${!isAr ? 'rotate-180' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={onOpenBranchSelector}
                  className="w-full sm:w-auto px-5 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-brand-on-surface font-bold text-sm sm:text-base transition-colors flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4 text-brand-accent" />
                  <span>{isAr ? 'موقع التوصيل' : 'Delivery Location'}</span>
                </button>
              </div>

              {/* Clean Minimal Specialties Strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2.5 text-[13px] sm:text-sm font-bold text-meem-300 border-t border-white/10 w-full">
                <span className="flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-brand-accent" />
                  {isAr ? 'جودة عالية' : 'Top Quality'}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-brand-accent" />
                  {isAr ? 'توصيل سريع' : 'Fast Delivery'}
                </span>
                <span className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-brand-accent" />
                  <span dir="ltr">0539 550 554</span>
                </span>
              </div>
            </div>

            {/* Left Column (Architectural Logo + Signature Dish Card) */}
            {ui.showHeroShowcaseCard !== false && (
            <div className="md:col-span-5">
              <div className="relative rounded-3xl bg-meem-900 border border-white/10 p-5 sm:p-6 overflow-hidden">
                <div className="flex items-center justify-between gap-4 mb-5">
                  <MeemLogo
                    className="w-24 h-20 sm:w-28 sm:h-24"
                    showWordmark
                    variant="gold"
                    animated
                  />
                  <div className="text-end space-y-1">
                    <span className="inline-block px-2.5 py-1 rounded-lg bg-brand-accent text-meem-950 font-black text-[11px]">
                      {isAr ? 'الأكثر مبيعاً' : 'Top Pick'}
                    </span>
                    <p className="text-xs font-bold text-meem-300">
                      {isAr ? 'بروستد • شاورما • بيتزا' : 'Broasted • Shawarma • Pizza'}
                    </p>
                  </div>
                </div>

                {/* Mini Visual Grid of Real Dishes */}
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { img: '/images/products/pizza-pepperoni.jpg', label: isAr ? 'بيتزا' : 'Pizza', cat: 'pizza' },
                    { img: '/images/products/shawarma-arabi.jpg', label: isAr ? 'شاورما' : 'Shawarma', cat: 'shawarma' },
                    { img: '/images/products/burger-crispy.jpg', label: isAr ? 'برجر' : 'Burgers', cat: 'burgers' },
                  ].map((tile) => (
                    <button
                      key={tile.cat}
                      type="button"
                      onClick={() => onOpenOrderMenu(tile.cat)}
                      className="group relative h-24 rounded-2xl overflow-hidden border border-white/10 bg-meem-950"
                    >
                      <img
                        src={tile.img}
                        alt={tile.label}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute inset-x-0 bottom-0 py-1 bg-black/75 text-[11px] font-black text-gold-400 text-center">
                        {tile.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
      </section>

      <main className="max-w-4xl w-full mx-auto px-4 py-6 space-y-8 flex-1">
        {sectionOrder.map((sectionId) => {
          if (sectionId === 'promo') {
            if (ui.showPromoCarousel !== true) return null;
            return (
              <section key="promo">
                <div className="relative rounded-3xl overflow-hidden bg-meem-950 text-white shadow-dark border border-meem-800">
                  <div className="grid sm:grid-cols-2 items-center">
                    <div className="p-6 sm:p-8 flex flex-col justify-between space-y-4 order-2 sm:order-1">
                      <div>
                        <span className="inline-block px-3 py-1 rounded-full bg-gold-400 text-meem-950 font-black text-[11px] mb-3">
                          {isAr ? currentPromo.badgeAr : currentPromo.badgeEn}
                        </span>
                        <h2 className="text-xl sm:text-2xl font-black text-white mb-1.5">
                          {isAr ? currentPromo.titleAr : currentPromo.titleEn}
                        </h2>
                        <p className="text-xs sm:text-sm text-meem-300 leading-relaxed">
                          {isAr ? currentPromo.subAr : currentPromo.subEn}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <div>
                          <span className="text-[11px] text-meem-400 block">
                            {isAr ? 'يبدأ من' : 'Starting at'}
                          </span>
                          <span className="text-2xl font-black text-gold-400">
                            {currentPromo.price} {isAr ? '﷼' : 'SAR'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            const target = items.find((i) => i.id === currentPromo.itemId);
                            if (target) onSelectItem(target);
                            else onOpenOrderMenu('all');
                          }}
                          className="px-5 py-2.5 rounded-xl bg-gold-400 hover:bg-gold-300 text-meem-950 font-black text-xs sm:text-sm transition-colors"
                        >
                          {isAr ? 'اطلب الآن' : 'Order Now'}
                        </button>
                      </div>
                    </div>

                    <div className="relative h-52 sm:h-64 bg-meem-900 order-1 sm:order-2">
                      <img
                        src={currentPromo.image}
                        alt={isAr ? currentPromo.titleAr : currentPromo.titleEn}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-meem-950 via-transparent to-transparent sm:bg-gradient-to-r" />
                    </div>
                  </div>

                  {/* Carousel Dots */}
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
                    {PROMO_SLIDES.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={() => setPromoIndex(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-2 rounded-full transition-all ${
                          idx === promoIndex ? 'w-6 bg-gold-400' : 'w-2 bg-white/35'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          if (sectionId === 'categories') {
            if (ui.showCategoriesGrid === false) return null;
            return (
              <section key="categories">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg sm:text-xl font-black text-meem-950">
                    {isAr ? 'أقسام المنيو' : 'Menu Categories'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenOrderMenu('all')}
                    className="text-xs font-extrabold text-meem-700 hover:text-meem-950 flex items-center gap-1"
                  >
                    <span>{isAr ? 'عرض الكل' : 'View All'}</span>
                    <ChevronLeft className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 sm:gap-3">
                  {categoryCards.map((cat) => {
                    const Icon = CATEGORY_ICONS[cat.id] || UtensilsCrossed;
                    const count = items.filter((i) => i.category === cat.id && i.available !== false).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => onOpenOrderMenu(cat.id)}
                        className={`group bg-brand-card border border-meem-200 hover:border-gold-400 ${cardRadiusClass} p-3.5 flex flex-col items-center text-center gap-2 shadow-sm hover:shadow-md transition-all`}
                      >
                        <div className="w-11 h-11 rounded-xl bg-meem-950 text-gold-400 group-hover:bg-gold-400 group-hover:text-meem-950 flex items-center justify-center transition-colors">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="block text-xs sm:text-sm font-black text-meem-950">
                            {isAr ? cat.shortAr : cat.nameEn}
                          </span>
                          <span className="block text-[10px] font-bold text-meem-500">
                            {count} {isAr ? 'أصناف' : 'items'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          }

          if (sectionId === 'featured') {
            if (ui.showFeaturedSection === false) return null;
            return (
              <section key="featured">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg sm:text-xl font-black text-meem-950 flex items-center gap-2">
                    <span className="w-2 h-6 rounded-full bg-gold-400 inline-block" />
                    {isAr ? 'الأكثر طلباً في ميم' : 'MEEM Best Sellers'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => onOpenOrderMenu('featured')}
                    className="text-xs font-extrabold text-meem-700 hover:text-meem-950 flex items-center gap-1"
                  >
                    <span>{isAr ? 'المزيد' : 'More'}</span>
                    <ChevronLeft className={`w-4 h-4 ${!isAr ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                  {featuredItems.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      onClick={() => onSelectItem(item)}
                      className={`group cursor-pointer bg-brand-card ${cardRadiusClass} border border-meem-200 hover:border-gold-400 overflow-hidden shadow-sm hover:shadow-lg transition-all flex flex-col`}
                    >
                      <div className="relative h-36 sm:h-44 bg-meem-950 overflow-hidden">
                        <img
                          src={item.image}
                          alt={isAr ? item.nameAr : item.nameEn}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />
                        {item.badgeAr && (
                          <span className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-gold-400 text-meem-950 font-black text-[10px] shadow">
                            {isAr ? item.badgeAr : item.badgeEn}
                          </span>
                        )}
                      </div>

                      <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <h3 className="font-black text-sm text-meem-950 line-clamp-1">
                            {isAr ? item.nameAr : item.nameEn}
                          </h3>
                          <p className="text-[11px] text-meem-500 line-clamp-2 mt-0.5">
                            {isAr ? item.descAr : item.descEn}
                          </p>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <span className="font-black text-sm text-meem-950">
                            {formatPrice(item)}{' '}
                            <span className="text-xs font-bold text-meem-600">
                              {isAr ? '﷼' : 'SAR'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectItem(item);
                            }}
                            aria-label={isAr ? 'إضافة' : 'Add'}
                            className="w-8 h-8 rounded-xl bg-meem-950 text-gold-400 hover:bg-gold-400 hover:text-meem-950 flex items-center justify-center transition-colors"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          if (sectionId === 'branch') {
            if (ui.showBranchSection === false) return null;
            return (
              <section key="branch" className="bg-meem-950 text-white rounded-3xl p-5 sm:p-7 border border-meem-800 shadow-dark">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-xs font-extrabold text-gold-400">
                        {isAr ? 'مفتوح للطلبات الآن' : 'Open for Orders'}
                      </span>
                    </div>
                    <h3 className="text-lg sm:text-xl font-black">
                      {isAr ? mainBranch?.nameAr : mainBranch?.nameEn}
                    </h3>
                    <p className="text-xs sm:text-sm text-meem-300">
                      {isAr ? mainBranch?.hours : mainBranch?.hoursEn}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2.5">
                    <a
                      href={mainBranch?.mapsUrl || SOCIAL_LINKS.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-extrabold flex items-center gap-2 transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-gold-400" />
                      <span>{isAr ? 'الموقع على الخريطة' : 'Google Maps'}</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-60" />
                    </a>

                    <a
                      href={`tel:${mainBranch?.phone || '0539550554'}`}
                      className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-extrabold flex items-center gap-2 transition-colors"
                    >
                      <Phone className="w-4 h-4 text-gold-400" />
                      <span dir="ltr">{mainBranch?.phoneDisplay || '0539 550 554'}</span>
                    </a>

                    <a
                      href={`https://wa.me/${mainBranch?.whatsapp || '966539550554'}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 rounded-xl bg-gold-400 hover:bg-gold-300 text-meem-950 text-xs font-black flex items-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>{isAr ? 'طلب عبر الواتساب' : 'WhatsApp Order'}</span>
                    </a>
                  </div>
                </div>

                {/* Social Row */}
                <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <a
                      href={SOCIAL_LINKS.snapchat}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-[#FFFC00] text-meem-950 font-black text-xs flex items-center gap-1.5 hover:brightness-95 transition-all"
                    >
                      <SnapchatIcon className="w-4 h-4" />
                      <span>Snapchat</span>
                    </a>

                    <a
                      href={SOCIAL_LINKS.tiktok}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-extrabold text-xs flex items-center gap-1.5 transition-colors"
                    >
                      <TikTokIcon className="w-4 h-4 text-gold-400" />
                      <span>TikTok {SOCIAL_LINKS.tiktokHandle}</span>
                    </a>
                  </div>
                </div>
              </section>
            );
          }

          return null;
        })}
      </main>

      <footer className="py-5 text-center text-xs text-meem-500 border-t border-meem-200 bg-white">
        <p className="font-bold">
          © {new Date().getFullYear()} {isAr ? 'مطعم ميم (MEEM) — جميع الحقوق محفوظة' : 'MEEM Restaurant — All Rights Reserved'}
        </p>
      </footer>
    </div>
  );
}
