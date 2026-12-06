/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gold: {
          50: '#FEFCE8',
          100: '#FEF9C3',
          200: '#FEF08A',
          300: '#FDE047',
          400: '#FACC15',
          500: '#EAB308',
          600: '#CA8A04',
          700: '#A16207',
          800: '#854D0E',
          900: '#713F12',
          950: '#422006',
        },
        meem: {
          50: '#F7F7F8',
          100: '#EEEEF0',
          200: '#DCDCE0',
          300: '#BDBDC4',
          400: '#8E8E98',
          500: '#64646E',
          600: '#46464E',
          700: '#2E2E34',
          800: '#1D1D22',
          900: '#121215',
          950: '#0B0B0D',
        },
        brand: {
          surface: 'rgb(var(--brand-primary) / <alpha-value>)',
          'surface-dark': 'rgb(var(--brand-primary-dark) / <alpha-value>)',
          'surface-deep': 'rgb(var(--brand-primary-deep) / <alpha-value>)',
          'surface-mid': 'rgb(var(--brand-primary-mid) / <alpha-value>)',
          'surface-border': 'rgb(var(--brand-primary-border) / <alpha-value>)',
          'on-surface': 'rgb(var(--brand-on-primary) / <alpha-value>)',
          'on-surface-muted': 'rgb(var(--brand-on-primary-muted) / <alpha-value>)',
          accent: 'rgb(var(--brand-accent) / <alpha-value>)',
          'accent-soft': 'rgb(var(--brand-accent-soft) / <alpha-value>)',
          page: 'rgb(var(--brand-page-bg) / <alpha-value>)',
          card: 'rgb(var(--brand-card-bg) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['"Thmanyah Sans"', 'Tajawal', 'Cairo', 'sans-serif'],
        tajawal: ['"Thmanyah Sans"', 'Tajawal', 'Cairo', 'sans-serif'],
        display: ['"Thmanyah Serif Display"', '"Thmanyah Sans"', 'Tajawal', 'sans-serif'],
        cairo: ['"Thmanyah Sans"', 'Cairo', 'sans-serif'],
      },
      boxShadow: {
        gold: '0 10px 30px rgba(250, 204, 21, 0.28)',
        'gold-sm': '0 4px 15px rgba(250, 204, 21, 0.18)',
        dark: '0 12px 32px rgba(11, 11, 13, 0.24)',
      },
    },
  },
  plugins: [],
};
