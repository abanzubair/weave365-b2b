'use client';

/**
 * @file GradientBackground.jsx
 * @description Full-viewport animated SVG mesh gradient matching the luminous
 * airy-top / deep-slate-left / warm-terracotta-gold-right aesthetic using Weave 365 tokens.
 */
import '../../styles/glassPrimitives.css';
import { useId } from 'react';

export function GradientBackground({ className = '' }) {
  const uid = useId().replace(/:/g, '');
  const gradSlate = `w365-grad-slate-${uid}`;
  const gradWarm = `w365-grad-warm-${uid}`;
  const gradGoldGlow = `w365-grad-glow-${uid}`;
  const blurHeavy = `w365-blur-heavy-${uid}`;
  const blurMedium = `w365-blur-medium-${uid}`;
  const grainFilter = `w365-grain-${uid}`;

  return (
    <div className={`w365-gradient-bg ${className}`.trim()} aria-hidden="true">
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 1440 900"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMid slice"
        className="w365-gradient-svg"
      >
        <defs>
          {/* Deep slate / steel-teal sweep on bottom-left */}
          <linearGradient id={gradSlate} x1="0%" y1="100%" x2="85%" y2="0%">
            <stop offset="0%" style={{ stopColor: 'var(--slate-900)', stopOpacity: 0.92 }} />
            <stop offset="52%" style={{ stopColor: 'var(--slate-700)', stopOpacity: 0.72 }} />
            <stop offset="100%" style={{ stopColor: 'var(--sky-700)', stopOpacity: 0.25 }} />
          </linearGradient>

          {/* Warm terracotta / saffron / amber sweep on right */}
          <linearGradient id={gradWarm} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style={{ stopColor: 'var(--amber-200)', stopOpacity: 0.65 }} />
            <stop offset="50%" style={{ stopColor: 'var(--orange-600)', stopOpacity: 0.56 }} />
            <stop offset="100%" style={{ stopColor: 'var(--gold-600)', stopOpacity: 0.45 }} />
          </linearGradient>

          {/* Soft golden champagne bloom at top-right */}
          <radialGradient id={gradGoldGlow} cx="50%" cy="50%" r="50%">
            <stop offset="0%" style={{ stopColor: 'var(--amber-200)', stopOpacity: 0.78 }} />
            <stop offset="65%" style={{ stopColor: 'var(--gold-300)', stopOpacity: 0.35 }} />
            <stop offset="100%" style={{ stopColor: 'var(--gold-100)', stopOpacity: 0 }} />
          </radialGradient>

          <filter id={blurHeavy} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="85" />
          </filter>
          <filter id={blurMedium} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="65" />
          </filter>
        </defs>

        <g className="w365-gradient-orb-a">
          {/* Deep left-bottom organic shadow wave */}
          <ellipse
            cx="210"
            cy="770"
            rx="470"
            ry="320"
            fill={`url(#${gradSlate})`}
            filter={`url(#${blurHeavy})`}
            transform="rotate(-18 210 770)"
          />
          {/* Top-right soft warm golden highlight */}
          <circle
            cx="1090"
            cy="150"
            r="340"
            fill={`url(#${gradGoldGlow})`}
            filter={`url(#${blurMedium})`}
          />
        </g>

        <g className="w365-gradient-orb-b">
          {/* Right organic coral/terracotta/gold flow */}
          <ellipse
            cx="1210"
            cy="580"
            rx="410"
            ry="330"
            fill={`url(#${gradWarm})`}
            filter={`url(#${blurHeavy})`}
            transform="rotate(24 1210 580)"
          />
          {/* Subtle upper-left airiness & center mist balance */}
          <ellipse
            cx="650"
            cy="880"
            rx="280"
            ry="180"
            fill={`url(#${gradWarm})`}
            filter={`url(#${blurHeavy})`}
            opacity="0.48"
          />
        </g>
      </svg>

      {/* Tactile monochrome film grain layer rasterized once at 1:1 viewport scale */}
      <svg
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
        className="w365-gradient-grain"
      >
        <defs>
          <filter id={grainFilter} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.58"
              numOctaves="3"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="linear" slope="2" intercept="-0.5" />
              <feFuncG type="linear" slope="2" intercept="-0.5" />
              <feFuncB type="linear" slope="2" intercept="-0.5" />
            </feComponentTransfer>
          </filter>
        </defs>
        <rect width="100%" height="100%" filter={`url(#${grainFilter})`} />
      </svg>
    </div>
  );
}
