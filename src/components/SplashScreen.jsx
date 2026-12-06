import React, { useEffect, useState } from 'react';

export default function SplashScreen({ isAr, onDone }) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 1750);
    const doneTimer = setTimeout(() => onDone?.(), 2200);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      className={`fixed inset-0 z-[200] bg-[#0B0B0D] text-white flex flex-col items-center justify-center p-6 transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Subtle Golden Ambient Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(250, 204, 21, 0.22), transparent 60%)',
        }}
      />

      <div className="relative flex flex-col items-center">
        {/* Animated SVG MEEM Logo */}
        <svg
          viewBox="0 0 400 330"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-44 h-36 sm:w-52 sm:h-44 splash-logo-glow"
          aria-label="MEEM Logo"
        >
          <defs>
            <linearGradient id="splashGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="50%" stopColor="#FACC15" />
              <stop offset="100%" stopColor="#EAB308" />
            </linearGradient>
          </defs>

          {/* Outer Circle - Draw Animation */}
          <circle
            cx="200"
            cy="112"
            r="88"
            stroke="url(#splashGold)"
            strokeWidth="11"
            className="splash-draw-circle"
          />

          {/* Swirling Inner Arcs - Draw Animation */}
          <path
            d="M 152 66 A 64 64 0 0 1 258 140"
            stroke="url(#splashGold)"
            strokeWidth="10"
            strokeLinecap="round"
            className="splash-draw-arc-1"
          />
          <path
            d="M 244 162 A 64 64 0 0 1 138 92"
            stroke="url(#splashGold)"
            strokeWidth="10"
            strokeLinecap="round"
            className="splash-draw-arc-2"
          />
          <path
            d="M 164 152 A 46 46 0 0 0 242 128"
            stroke="url(#splashGold)"
            strokeWidth="8.5"
            strokeLinecap="round"
            className="splash-draw-arc-3"
          />

          {/* Center Rounded 'm' - Draw Animation */}
          <path
            d="M 157 129 V 107 C 157 95 177 95 178 107 V 129 M 178 107 C 179 95 199 95 200 107 V 129 M 200 107 C 201 95 221 95 222 107 V 129"
            stroke="url(#splashGold)"
            strokeWidth="20"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="splash-draw-m"
          />

          {/* MEEM Wordmark - Draw & Reveal */}
          <g
            stroke="url(#splashGold)"
            strokeWidth="13"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="splash-draw-wordmark"
          >
            <path d="M 62 302 V 236 L 90 278 L 118 236 V 302" />
            <path d="M 186 236 H 146 V 302 H 186 M 146 269 H 178" />
            <path d="M 254 236 H 214 V 302 H 254 M 214 269 H 246" />
            <path d="M 282 302 V 236 L 310 278 L 338 236 V 302" />
          </g>
        </svg>

        <div className="mt-3 text-center splash-fade-up">
          <p className="font-display text-xl sm:text-2xl font-black text-gold-400 tracking-wide">
            {isAr ? 'مطعم ميم' : 'MEEM Restaurant'}
          </p>
          <p className="text-xs font-medium text-meem-300 mt-1">
            {isAr ? 'مكونات طازجة كل يوم • طعم مميز' : 'Fresh Ingredients Daily • Signature Taste'}
          </p>
        </div>

        {/* Loading Bar */}
        <div className="mt-6 w-40 h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full bg-gold-400 rounded-full splash-progress-bar" />
        </div>
      </div>
    </div>
  );
}
