import { AppLink } from './AppLink.jsx';

const HERO_IMAGE_URL = 'https://assets.weave365.com/assets/banner/hero-green.avif';

const OVERLAP_HERO_CSS = `
.overlap-hero {
  --hero-bg: var(--slate-900);
  --hero-ink: var(--neutral-0);
  --hero-accent: var(--slate-300);
  --hero-desc: var(--neutral-0);
  --hero-rule: rgba(255, 255, 255, 0.34);
  --hero-bar-bg: rgba(8, 18, 17, 0.34);
  --hero-bar-border: rgba(255, 255, 255, 0.14);
  --hero-bar-check: var(--slate-300);
  --hero-trust: var(--neutral-0);
  --hero-trust-link: var(--neutral-0);
  --hero-primary-bg: var(--neutral-0);
  --hero-primary-ink: var(--neutral-880);
  --hero-secondary-bg: rgba(10, 22, 21, 0.42);
  --hero-secondary-border: rgba(255, 255, 255, 0.72);
  --hero-secondary-ink: var(--neutral-0);

  position: relative;
  width: 100%;
  /* Lock height to small viewport (svh) so hiding mobile browser search/URL bars on scroll never causes a jump */
  min-height: 100vh;
  min-height: 100svh;
  background-color: var(--hero-bg);
  overflow: clip;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.overlap-hero-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: clip;
}

.overlap-hero-bg-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center center;
  user-select: none;
  -webkit-user-drag: none;
  transform: scale(1);
  animation: heroBgSettle 1.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.overlap-hero-overlay {
  position: absolute;
  inset: 0;
  background-color: rgba(6, 14, 13, 0.28);
}

.overlap-hero-container {
  position: relative;
  z-index: 1;
  width: 100%;
  flex: 1;
  --hero-padding-x: clamp(18px, 4.5vw, 64px);
  max-width: calc(1600px + (var(--hero-padding-x) * 2));
  margin: 0 auto;
  display: grid;
  grid-template-rows: minmax(auto, 1fr) minmax(auto, 1fr);
  padding: calc(64px + clamp(0.75rem, 2svh, 1.5rem)) var(--hero-padding-x) clamp(1.15rem, 3svh, 2.5rem);
  box-sizing: border-box;
}

/* Upper Editorial Description Zone */
.overlap-hero-upper-row {
  width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding-bottom: clamp(2rem, 4.5svh, 3.25rem);
}

.overlap-hero-description {
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  font-size: clamp(0.875rem, 3.6vw, 1rem);
  font-weight: var(--fw-small);
  color: var(--hero-desc);
  line-height: 1.52;
  margin: 0;
  max-width: min(86%, 325px);
  text-align: left;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.92), 0 2px 14px rgba(0, 0, 0, 0.84), 0 0 24px rgba(0, 0, 0, 0.55);
  animation: heroFadeUp 0.75s cubic-bezier(0.22, 1, 0.36, 1) 0.2s both;
}

.overlap-hero-description strong {
  color: var(--neutral-0);
  font-weight: var(--fw-bold);
}

/* Lower Split Row: Bottom-Left Display Headline + Bottom-Right CTAs */
.overlap-hero-lower-row {
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: flex-start;
  gap: 1rem;
  padding-top: clamp(0.85rem, 2svh, 1.75rem);
}

.overlap-hero-headline-col {
  width: 100%;
}

.overlap-hero-tagline {
  font-family: var(--font-heading, 'Play', sans-serif) !important;
  font-size: clamp(1.5rem, 6.2vw, 2.25rem) !important;
  font-weight: 800 !important;
  color: var(--hero-ink) !important;
  line-height: 1.08 !important;
  letter-spacing: -0.02em !important;
  margin: 0 !important;
  text-align: left;
  text-wrap: balance !important;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.88), 0 3px 20px rgba(0, 0, 0, 0.72);
}

.overlap-hero-tagline .hero-line {
  display: block;
  animation: heroFadeUp 0.78s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.overlap-hero-tagline .hero-line:nth-child(1) {
  animation-delay: 0.08s;
}

.overlap-hero-tagline .hero-line:nth-child(2) {
  animation-delay: 0.16s;
}

.overlap-hero-tagline .hero-line:nth-child(3) {
  animation-delay: 0.24s;
}

.overlap-hero-tagline .hero-accent-word,
.overlap-hero-tagline .hero-accent-italic {
  font-family: var(--font-heading, 'Play', sans-serif) !important;
  font-style: normal !important;
  font-weight: inherit !important;
  color: inherit !important;
}

.overlap-hero-cta-col {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
  animation: heroFadeUp 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.32s both;
}

.overlap-hero-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 100%;
  gap: 8px;
  align-items: center;
}

.overlap-hero-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: clamp(4px, 1.5vw, 8px);
  width: 100%;
  min-width: 0;
  height: 44px;
  min-height: 44px;
  padding: 0 clamp(8px, 2.6vw, 18px);
  border-radius: 11px;
  border: none;
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  font-size: clamp(0.75rem, 3.35vw, 0.875rem);
  font-weight: 600;
  letter-spacing: 0.005em;
  text-decoration: none;
  white-space: nowrap;
  box-sizing: border-box;
  touch-action: manipulation;
  background: radial-gradient(
    var(--spread-x) var(--spread-y) at var(--pos-x) var(--pos-y),
    var(--color-1) var(--stop-1),
    var(--color-2) var(--stop-2),
    var(--color-3) var(--stop-3),
    var(--color-4) var(--stop-4),
    var(--color-5) var(--stop-5)
  );
  transition: transform 150ms ease, box-shadow 150ms ease;
  cursor: pointer;
}

@media (prefers-reduced-motion: no-preference) {
  .overlap-hero-btn {
    transition:
      --pos-x 0.5s,
      --pos-y 0.5s,
      --spread-x 0.5s,
      --spread-y 0.5s,
      --color-1 0.5s,
      --color-2 0.5s,
      --color-3 0.5s,
      --color-4 0.5s,
      --color-5 0.5s,
      --border-angle 0.5s,
      --border-color-1 0.5s,
      --border-color-2 0.5s,
      --stop-1 0.5s,
      --stop-2 0.5s,
      --stop-3 0.5s,
      --stop-4 0.5s,
      --stop-5 0.5s,
      transform 150ms ease,
      box-shadow 150ms ease;
  }
}

.overlap-hero-btn::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(
    var(--border-angle),
    var(--border-color-1),
    var(--border-color-2)
  );
  -webkit-mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(var(--neutral-0) 0 0) content-box, linear-gradient(var(--neutral-0) 0 0);
  mask-composite: exclude;
  pointer-events: none;
}

.overlap-hero-btn.primary-btn {
  --color-1: var(--neutral-0);
  --color-2: var(--blue-100);
  --color-3: var(--indigo-100);
  --color-4: var(--pink-100);
  --color-5: var(--indigo-100);
  --border-angle: 20deg;
  --border-color-1: rgba(255, 255, 255, 0.9);
  --border-color-2: rgba(99, 102, 241, 0.55);
  color: var(--slate-900);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.24);
}

.overlap-hero-btn.primary-btn:hover,
.overlap-hero-btn.primary-btn:active {
  --pos-x: 0%;
  --pos-y: 91.51%;
  --spread-x: 120.24%;
  --spread-y: 103.18%;
  --color-1: var(--pink-100);
  --color-2: var(--indigo-100);
  --color-3: var(--blue-200);
  --color-4: var(--blue-100);
  --color-5: var(--neutral-0);
  --border-angle: 190deg;
  --border-color-1: rgba(99, 102, 241, 0.65);
  --border-color-2: rgba(255, 255, 255, 0.95);
  --stop-1: 0%;
  --stop-2: 8.8%;
  --stop-3: 21.44%;
  --stop-4: 71.34%;
  --stop-5: 85.76%;
  color: var(--slate-900);
}

.overlap-hero-btn.secondary-btn {
  --color-1: rgba(255, 255, 255, 0.14);
  --color-2: rgba(19, 78, 74, 0.78);
  --color-3: rgba(17, 62, 58, 0.85);
  --color-4: rgba(15, 118, 110, 0.48);
  --color-5: rgba(10, 38, 36, 0.88);
  --border-angle: 200deg;
  --border-color-1: rgba(255, 255, 255, 0.55);
  --border-color-2: rgba(94, 234, 212, 0.28);
  color: var(--neutral-0);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
}

.overlap-hero-btn.secondary-btn:hover,
.overlap-hero-btn.secondary-btn:active {
  --pos-x: 0%;
  --pos-y: 95.51%;
  --spread-x: 110.24%;
  --spread-y: 110.2%;
  --color-1: rgba(20, 184, 166, 0.34);
  --color-2: rgba(19, 78, 74, 0.85);
  --color-3: rgba(15, 118, 110, 0.65);
  --color-4: rgba(17, 62, 58, 0.88);
  --color-5: rgba(255, 255, 255, 0.18);
  --stop-1: 0%;
  --stop-2: 10%;
  --stop-3: 35.44%;
  --stop-4: 71.34%;
  --stop-5: 90.76%;
  --border-angle: 210deg;
  --border-color-1: rgba(94, 234, 212, 0.45);
  --border-color-2: rgba(255, 255, 255, 0.75);
  color: var(--neutral-0);
}

.overlap-hero-btn:active {
  transform: scale(0.99);
}

.overlap-hero-btn:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  .overlap-hero-btn {
    transition: none;
    transform: none !important;
  }
}

.overlap-hero-micro-trust {
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  line-height: 1.45;
  color: var(--hero-trust);
  margin: 0;
  text-align: left;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.92), 0 2px 12px rgba(0, 0, 0, 0.84);
}

.overlap-hero-micro-link {
  color: var(--hero-trust-link);
  text-decoration: underline;
  text-underline-offset: 3px;
  font-weight: var(--fw-semibold);
  transition: color 0.2s ease;
}

.overlap-hero-micro-link:hover {
  color: var(--slate-200);
}

.overlap-hero-micro-link:focus-visible {
  outline: 2px solid var(--gold);
  outline-offset: 2px;
  border-radius: 2px;
}

/* ── Full-Width Frosted Features Bar ── */
.overlap-hero-features-bar {
  position: relative;
  z-index: 1;
  width: 100%;
  background-color: var(--hero-bar-bg);
  backdrop-filter: blur(18px) saturate(1.4);
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
  border-top: 1px solid var(--hero-bar-border);
  border-bottom: 1px solid var(--hero-bar-border);
  box-sizing: border-box;
  overflow: clip;
  animation: heroBarReveal 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.4s both;
}

@keyframes heroBgSettle {
  0% {
    transform: scale(1.035);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes heroHairlineDraw {
  0% {
    opacity: 0;
    transform: scaleX(0);
  }
  100% {
    opacity: 1;
    transform: scaleX(1);
  }
}

@keyframes heroFadeUp {
  0% {
    opacity: 0;
    transform: translate3d(0, 12px, 0);
  }
  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes heroBarReveal {
  0% {
    opacity: 0;
    transform: translate3d(0, 6px, 0);
  }
  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .overlap-hero-bg-img,
  .overlap-hero-description,
  .overlap-hero-tagline .hero-line,
  .overlap-hero-cta-col,
  .overlap-hero-features-bar {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
  }
}

.overlap-hero-features-desktop {
  display: none;
  max-width: calc(1600px + (clamp(20px, 4.5vw, 64px) * 2));
  margin: 0 auto;
  justify-content: space-between;
  align-items: center;
  padding: 16px clamp(20px, 4.5vw, 64px);
  width: 100%;
  box-sizing: border-box;
}

.overlap-hero-features-mobile-marquee {
  display: flex;
  width: 100%;
  overflow: hidden;
  position: relative;
  padding: 12px 0;
  box-sizing: border-box;
  -webkit-mask-image: linear-gradient(to right, transparent 0%, black 20px, black calc(100% - 20px), transparent 100%);
  mask-image: linear-gradient(to right, transparent 0%, black 20px, black calc(100% - 20px), transparent 100%);
}

.overlap-hero-features-track {
  display: flex;
  width: max-content;
  gap: 36px;
  animation: heroFeaturesMarquee 22s linear infinite;
  will-change: transform;
}

@keyframes heroFeaturesMarquee {
  0% { transform: translateX(0); }
  100% { transform: translateX(-50%); }
}

@media (hover: hover) {
  .overlap-hero-features-bar:hover .overlap-hero-features-track {
    animation-play-state: paused;
  }
}

.overlap-hero-feature-item {
  display: inline-flex;
  align-items: center;
  color: var(--hero-ink);
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  font-size: var(--text-sm);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.012em;
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .overlap-hero-features-track {
    animation: none;
    width: 100%;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px 20px;
    padding: 0 16px;
    box-sizing: border-box;
  }

  .overlap-hero-features-track > [aria-hidden="true"] {
    display: none;
  }
}

/* Tablet Portrait / Small Landscape (600px - 899px) */
@media (min-width: 600px) and (max-width: 899px) {
  .overlap-hero-upper-row {
    justify-content: flex-end;
  }

  .overlap-hero-description {
    font-size: var(--text-base);
    max-width: 390px;
  }

  .overlap-hero-tagline {
    font-size: clamp(1.75rem, 3.8vw, 2.25rem) !important;
  }

  .overlap-hero-actions {
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    width: auto;
    justify-content: flex-start;
    gap: 10px;
  }

  .overlap-hero-btn {
    flex: 0 0 auto;
    width: auto;
    height: 46px;
    min-height: 46px;
    padding: 0 24px;
    gap: 8px;
    font-size: var(--text-sm);
  }
}

/* Desktop Architectural Horizon Split (>= 900px) */
@media (min-width: 900px) {
  .overlap-hero-container {
    padding-top: calc(75px + clamp(1rem, 2.5svh, 2rem));
    padding-bottom: clamp(2rem, 4.5svh, 3.25rem);
  }

  .overlap-hero-upper-row {
    justify-content: flex-end;
    padding-bottom: clamp(2.25rem, 5svh, 3.75rem);
  }

  .overlap-hero-description {
    font-size: clamp(0.875rem, 1.04vw, 1rem);
    line-height: 1.58;
    max-width: 440px;
    margin-right: clamp(0rem, 4vw, 4.5rem);
  }

  .overlap-hero-lower-row {
    flex-direction: row;
    justify-content: space-between;
    align-items: flex-end;
    gap: clamp(1.5rem, 3vw, 3rem);
    padding-top: clamp(1.25rem, 3svh, 2.25rem);
  }

  .overlap-hero-headline-col {
    flex: 1 1 auto;
    max-width: 780px;
  }

  .overlap-hero-tagline {
    font-size: clamp(1.75rem, 2.95vw, 3rem) !important;
    line-height: 1.06 !important;
    letter-spacing: -0.025em !important;
  }

  .overlap-hero-cta-col {
    width: auto;
    flex: 0 0 auto;
    align-items: flex-end;
  }

  .overlap-hero-actions {
    width: auto;
    justify-content: flex-end;
    gap: 12px;
  }

  .overlap-hero-btn {
    flex: 0 0 auto;
    height: 48px;
    min-height: 48px;
    padding: 0 26px;
    font-size: var(--text-sm);
  }

  .overlap-hero-micro-trust {
    font-size: var(--text-sm);
    text-align: right;
  }

  .overlap-hero-features-desktop {
    display: flex;
  }

  .overlap-hero-features-mobile-marquee {
    display: none;
  }

  .overlap-hero-feature-item {
    gap: 10px;
    font-size: clamp(0.875rem, 1.02vw, 1rem);
  }
}

/* Full-screen svh maintained at >= 1024px */
@media (min-width: 1024px) {
  .overlap-hero {
    min-height: 100vh;
    min-height: 100svh;
  }
}
`;

export function OverlapHero({ navigate }) {
  const highlights = [
    'Direct from Varanasi Looms',
    'MOQ: 1 Piece Only',
    'White-Label Dropshipping',
    'Free India • Low-Cost Worldwide Shipping',
  ];

  return (
    <section className="overlap-hero" aria-label="Wholesale Banarasi Sarees, Suits & Custom Weaving Direct from Varanasi">
      <style dangerouslySetInnerHTML={{ __html: OVERLAP_HERO_CSS }} />

      {/* Full-Screen Hero Background Image + Solid Low-Opacity Dark Overlay */}
      <div className="overlap-hero-bg">
        <img
          src={HERO_IMAGE_URL}
          alt="Emerald green and antique gold zari handloom Banarasi silk saree weave — Weave 365"
          className="overlap-hero-bg-img"
          draggable="false"
          loading="eager"
          fetchPriority="high"
          decoding="sync"
          width={2296}
          height={1530}
        />
        <div className="overlap-hero-overlay" aria-hidden="true" />
      </div>

      <div className="overlap-hero-container">
        {/* Upper-Right Description */}
        <div className="overlap-hero-upper-row">
          <p className="overlap-hero-description">
            <strong>Authentic handloom Banarasi.</strong>{' '}
            Sarees, unstitched suits &amp; bespoke heirlooms from Varanasi looms—for wholesalers, retailers, boutiques, designers, white-label dropshippers &amp; personal shoppers. MOQ 1, exporting to 25+ countries.
          </p>
        </div>

        {/* Lower Split Row: Headline Bottom-Left, Actions Bottom-Right */}
        <div className="overlap-hero-lower-row">
          <div className="overlap-hero-headline-col">
            <h1 className="overlap-hero-tagline">
              <span className="hero-line">Wholesale Banarasi Sarees &amp; Suits</span>
              <span className="hero-line">Direct from Varanasi Weavers</span>
              <span className="hero-line">Custom Weaving: Designers &amp; Individuals</span>
            </h1>
          </div>

          <div className="overlap-hero-cta-col">
            <div className="overlap-hero-actions">
              <AppLink
                to="catalogue"
                href="/catalogue"
                className="overlap-hero-btn primary-btn"
                navigate={navigate}
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
                    window.gtag('event', 'homepage_wholesale_click', {
                      event_category: 'engagement',
                      event_label: 'Explore Wholesale Catalog',
                    });
                  }
                }}
              >
                <span>Wholesale Catalog</span>
              </AppLink>
              <AppLink
                to="bulk-inquiry"
                href="/bulk-inquiry"
                className="overlap-hero-btn secondary-btn"
                navigate={navigate}
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
                    window.gtag('event', 'homepage_bulk_quote_click', {
                      event_category: 'engagement',
                      event_label: 'Request Bulk Quote',
                    });
                  }
                }}
              >
                <span>Request Bulk Quote</span>
              </AppLink>
            </div>

            <p className="overlap-hero-micro-trust">
              <AppLink
                to="resell-sarees-online"
                href="/resell-sarees-online"
                className="overlap-hero-micro-link"
                navigate={navigate}
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
                    window.gtag('event', 'homepage_reseller_click', {
                      event_category: 'engagement',
                      event_label: 'Start Free Dropshipping',
                    });
                  }
                }}
              >
                Start Free Dropshipping
              </AppLink>
              {' | '}
              <AppLink
                to="custom-weaving"
                href="/custom-weaving"
                className="overlap-hero-micro-link"
                navigate={navigate}
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
                    window.gtag('event', 'homepage_custom_weaving_click', {
                      event_category: 'engagement',
                      event_label: 'Custom Weaving',
                    });
                  }
                }}
              >
                Custom Weaving
              </AppLink>
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Features Strip */}
      <div className="overlap-hero-features-bar">
        {/* Desktop View (>= 900px) */}
        <div className="overlap-hero-features-desktop">
          {highlights.map((hl) => (
            <div key={hl} className="overlap-hero-feature-item">
              <span className="feature-text">{hl}</span>
            </div>
          ))}
        </div>

        {/* Mobile / Tablet View (< 900px): Continuous Smooth Marquee Ticker */}
        <div className="overlap-hero-features-mobile-marquee">
          <div className="overlap-hero-features-track">
            {[...highlights, ...highlights].map((hl, i) => (
              <div
                key={`${hl}-${i}`}
                className="overlap-hero-feature-item"
                aria-hidden={i >= highlights.length ? 'true' : undefined}
              >
                <span className="feature-text">{hl}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
