import React from 'react';

export default function MeemLogo({
  className = 'w-16 h-16',
  variant = 'gold', // 'gold' | 'dark' | 'white'
  showWordmark = true,
  animated = false,
}) {
  const strokeColor =
    variant === 'dark' ? '#0B0B0D' : variant === 'white' ? '#FFFFFF' : '#FACC15';

  if (!showWordmark) {
    return (
      <svg
        viewBox="0 0 220 220"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-label="MEEM Logo"
      >
        <circle cx="110" cy="110" r="88" stroke={strokeColor} strokeWidth="11" />
        <g className={animated ? 'meem-swirl-slow' : ''}>
          <path
            d="M 62 64 A 64 64 0 0 1 168 138"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 154 160 A 64 64 0 0 1 48 90"
            stroke={strokeColor}
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 74 150 A 46 46 0 0 0 152 126"
            stroke={strokeColor}
            strokeWidth="8.5"
            strokeLinecap="round"
          />
        </g>
        <path
          d="M 69 125 V 104 C 69 92 88 92 89 104 V 125 M 89 104 C 90 92 109 92 110 104 V 125 M 110 104 C 111 92 130 92 131 104 V 125"
          stroke={strokeColor}
          strokeWidth="19"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 400 330"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="MEEM Restaurant Logo"
    >
      <circle
        cx="200"
        cy="112"
        r="88"
        stroke={strokeColor}
        strokeWidth="11"
        className={animated ? 'hero-draw-circle' : ''}
      />
      <g className={animated ? 'meem-swirl-slow' : ''}>
        <path
          d="M 152 66 A 64 64 0 0 1 258 140"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          className={animated ? 'hero-draw-arc' : ''}
        />
        <path
          d="M 244 162 A 64 64 0 0 1 138 92"
          stroke={strokeColor}
          strokeWidth="10"
          strokeLinecap="round"
          className={animated ? 'hero-draw-arc' : ''}
        />
        <path
          d="M 164 152 A 46 46 0 0 0 242 128"
          stroke={strokeColor}
          strokeWidth="8.5"
          strokeLinecap="round"
          className={animated ? 'hero-draw-arc' : ''}
        />
      </g>
      <path
        d="M 157 129 V 107 C 157 95 177 95 178 107 V 129 M 178 107 C 179 95 199 95 200 107 V 129 M 200 107 C 201 95 221 95 222 107 V 129"
        stroke={strokeColor}
        strokeWidth="20"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated ? 'hero-draw-m' : ''}
      />
      <g
        stroke={strokeColor}
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={animated ? 'hero-draw-wordmark' : ''}
      >
        <path d="M 62 302 V 236 L 90 278 L 118 236 V 302" />
        <path d="M 186 236 H 146 V 302 H 186 M 146 269 H 178" />
        <path d="M 254 236 H 214 V 302 H 254 M 214 269 H 246" />
        <path d="M 282 302 V 236 L 310 278 L 338 236 V 302" />
      </g>
    </svg>
  );
}
