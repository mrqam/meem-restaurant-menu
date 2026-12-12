import { BRANCHES, MENU_ITEMS } from './menuData';

export const STORE_CONFIG_KEY = 'meem_store_config_v2';
export const DEFAULT_ADMIN_PASSWORD = '12345';

export const DEFAULT_THEME = {
  id: 'meem-black-gold',
  primary: '#0B0B0D', // Matte Onyx Black
  accent: '#FACC15', // Vibrant MEEM Yellow-Gold
  pageBg: '#F6F6F7', // Crisp Neutral Light Gray
  cardBg: '#FFFFFF', // Pure White Cards
};

export const DEFAULT_APPEARANCE = {
  appearanceVersion: 2,
  menuLayout: 'list', // 'list' (horizontal cards) | 'grid' (2-col vertical cards)
  menuSortMode: 'price_asc', // 'price_asc' | 'custom'
  cardRadius: 'rounded', // 'sharp' | 'rounded' | 'pill'
  showPromoCarousel: false, // hidden by default, toggleable in admin
  showCategoriesGrid: true,
  showFeaturedSection: true,
  showBranchSection: true,
  showHeroShowcaseCard: true,
  showSplashScreen: true,
  heroBgStyle: 'grid', // 'solid' | 'grid' | 'dots' | 'gradient'
  pageBgPattern: 'plain', // 'plain' | 'soft-dots' | 'soft-grid'
  homeSectionsOrder: ['promo', 'categories', 'featured', 'branch'],
  heroBadgeAr: 'مفتوح الآن • تحضير طازج يومياً',
  heroTitleAr: 'نكهة ميم، على أصولها كل يوم',
  heroSubAr:
    'بيتزا طازجة بحجمين، شاورما على الصاج، برجر كرسبي، كودو، بروستد وفطائر ساخنة — اطلب وجبتك المفضلة الآن بخطوات بسيطة.',
};

export const DEFAULT_DELIVERY_SETTINGS = {
  minOrderEnabled: false,
  minOrderAmount: 25,
  deliveryFeeEnabled: false,
  deliveryFee: 5,
};

export const THEME_PRESETS = [
  {
    id: 'meem-black-gold',
    nameAr: 'أسود وأصفر (الهوية الرسمية)',
    nameEn: 'Black & Yellow (Official)',
    primary: '#0B0B0D',
    accent: '#FACC15',
    pageBg: '#F6F6F7',
    cardBg: '#FFFFFF',
  },
  {
    id: 'midnight-amber',
    nameAr: 'أسود فحمي وذهبي دافئ',
    nameEn: 'Charcoal & Warm Gold',
    primary: '#18181B',
    accent: '#F59E0B',
    pageBg: '#FAF8F5',
    cardBg: '#FFFFFF',
  },
  {
    id: 'gold-signature',
    nameAr: 'أصفر ذهبي مع أسود',
    nameEn: 'Golden Yellow & Onyx',
    primary: '#FACC15',
    accent: '#111113',
    pageBg: '#FAFAFA',
    cardBg: '#FFFFFF',
  },
  {
    id: 'dark-luxury',
    nameAr: 'ثيم ليلي فاخر',
    nameEn: 'Dark Luxury',
    primary: '#09090B',
    accent: '#FDE047',
    pageBg: '#141418',
    cardBg: '#1E1E24',
  },
  {
    id: 'royal-emerald',
    nameAr: 'أخضر ملكي وذهبي',
    nameEn: 'Royal Emerald & Gold',
    primary: '#0F291E',
    accent: '#FACC15',
    pageBg: '#F4F7F5',
    cardBg: '#FFFFFF',
  },
  {
    id: 'burgundy-gold',
    nameAr: 'عنابي فاخر وذهبي',
    nameEn: 'Luxury Burgundy & Gold',
    primary: '#3B0D16',
    accent: '#FACC15',
    pageBg: '#FAF6F6',
    cardBg: '#FFFFFF',
  },
];

function hexToRgb(hex) {
  const clean = (hex || '#0B0B0D').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [11, 11, 13];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(rgb, targetRgb, ratio) {
  return rgb.map((c, i) => Math.round(c * (1 - ratio) + targetRgb[i] * ratio));
}

function toRgbString(rgb) {
  return `${rgb[0]} ${rgb[1]} ${rgb[2]}`;
}

export function isColorLight(hex) {
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.52;
}

export function applyThemeToDocument(theme) {
  const t = { ...DEFAULT_THEME, ...(theme || {}) };
  const primaryRgb = hexToRgb(t.primary);
  const accentRgb = hexToRgb(t.accent);
  const pageBgRgb = hexToRgb(t.pageBg);
  const cardBgRgb = hexToRgb(t.cardBg);
  const lightPrimary = isColorLight(t.primary);

  const primaryDark = mixRgb(primaryRgb, [0, 0, 0], lightPrimary ? 0.12 : 0.35);
  const primaryDeep = mixRgb(primaryRgb, [0, 0, 0], lightPrimary ? 0.22 : 0.55);
  const primaryMid = mixRgb(primaryRgb, [255, 255, 255], lightPrimary ? 0.18 : 0.09);
  const primaryBorder = mixRgb(primaryRgb, [255, 255, 255], lightPrimary ? 0.12 : 0.14);

  const onPrimary = lightPrimary ? [11, 11, 13] : [255, 255, 255];
  const onPrimaryMuted = lightPrimary ? [55, 55, 62] : [212, 212, 218];
  const accentSoft = mixRgb(accentRgb, [255, 255, 255], 0.3);

  const root = document.documentElement.style;
  root.setProperty('--brand-primary', toRgbString(primaryRgb));
  root.setProperty('--brand-primary-dark', toRgbString(primaryDark));
  root.setProperty('--brand-primary-deep', toRgbString(primaryDeep));
  root.setProperty('--brand-primary-mid', toRgbString(primaryMid));
  root.setProperty('--brand-primary-border', toRgbString(primaryBorder));
  root.setProperty('--brand-on-primary', toRgbString(onPrimary));
  root.setProperty('--brand-on-primary-muted', toRgbString(onPrimaryMuted));
  root.setProperty('--brand-accent', toRgbString(accentRgb));
  root.setProperty('--brand-accent-soft', toRgbString(accentSoft));
  root.setProperty('--brand-page-bg', toRgbString(pageBgRgb));
  root.setProperty('--brand-card-bg', toRgbString(cardBgRgb));

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', t.primary);

  return { isLightPrimary: lightPrimary };
}

export function getInitialStoreConfig() {
  const defaultItems = MENU_ITEMS.map((item) => ({
    ...item,
    available: item.available !== false,
  }));
  const defaultBranches = BRANCHES.map((b) => ({ ...b }));
  const normalizeItem = (item) => ({
    ...item,
    image:
      typeof item.image === 'string' && item.image.startsWith('./images/')
        ? item.image.replace('./images/', '/images/')
        : item.image,
  });

  try {
    const raw = localStorage.getItem(STORE_CONFIG_KEY);
    if (!raw) {
      return {
        items: defaultItems,
        branches: defaultBranches,
        theme: { ...DEFAULT_THEME },
        appearance: { ...DEFAULT_APPEARANCE },
        deliverySettings: { ...DEFAULT_DELIVERY_SETTINGS },
        adminPassword: DEFAULT_ADMIN_PASSWORD,
      };
    }
    const parsed = JSON.parse(raw);
    const savedApp = parsed.appearance || {};
    const validSections = DEFAULT_APPEARANCE.homeSectionsOrder;
    const rawOrder = Array.isArray(savedApp.homeSectionsOrder)
      ? savedApp.homeSectionsOrder.filter((id) => validSections.includes(id))
      : [];
    const normalizedOrder = [
      ...new Set([...rawOrder, ...validSections]),
    ];
    const migratedAppearance =
      (savedApp.appearanceVersion || 1) < 2
        ? {
            ...DEFAULT_APPEARANCE,
            ...savedApp,
            showPromoCarousel: false,
            homeSectionsOrder: normalizedOrder,
            appearanceVersion: 2,
          }
        : {
            ...DEFAULT_APPEARANCE,
            ...savedApp,
            homeSectionsOrder: normalizedOrder,
          };

    return {
      items:
        Array.isArray(parsed.items) && parsed.items.length > 0
          ? parsed.items.map(normalizeItem)
          : defaultItems,
      branches:
        Array.isArray(parsed.branches) && parsed.branches.length > 0
          ? parsed.branches
          : defaultBranches,
      theme: { ...DEFAULT_THEME, ...(parsed.theme || {}) },
      appearance: migratedAppearance,
      deliverySettings: {
        ...DEFAULT_DELIVERY_SETTINGS,
        ...(parsed.deliverySettings || {}),
      },
      adminPassword:
        typeof parsed.adminPassword === 'string' && parsed.adminPassword.length > 0
          ? parsed.adminPassword
          : DEFAULT_ADMIN_PASSWORD,
    };
  } catch {
    return {
      items: defaultItems,
      branches: defaultBranches,
      theme: { ...DEFAULT_THEME },
      appearance: { ...DEFAULT_APPEARANCE },
      deliverySettings: { ...DEFAULT_DELIVERY_SETTINGS },
      adminPassword: DEFAULT_ADMIN_PASSWORD,
    };
  }
}
