import { AppLink } from './AppLink.jsx';

const HERO_IMAGE_URL = 'https://assets.weave365.com/assets/banner/homepage/hero-bright.avif';

const OVERLAP_HERO_CSS = `
.overlap-hero {
  --hero-bg: #15284f;
  --hero-ink: var(--neutral-0);
  --hero-accent: var(--slate-200);
  --hero-desc: var(--neutral-0);
  --hero-rule: rgba(255, 255, 255, 0.34);
  --hero-bar-bg: rgba(15, 23, 42, 0.42);
  --hero-bar-border: rgba(255, 255, 255, 0.14);
  --hero-bar-check: var(--slate-200);
  --hero-trust: var(--neutral-0);
  --hero-trust-link: var(--neutral-0);
  --hero-primary-bg: var(--slate-900);
  --hero-primary-ink: var(--neutral-0);
  --hero-secondary-bg: rgba(255, 255, 255, 0.88);
  --hero-secondary-border: rgba(15, 23, 42, 0.22);
  --hero-secondary-ink: var(--slate-900);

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
  background-color: var(--hero-bg);
  background-image: url("data:image/webp;base64,UklGRooAAABXRUJQVlA4IH4AAABwBQCdASogABIAPt1iqE4opaQiMBgIARAbiWUAuwAJkRfie+u3b5V+V4hDRFkNSwZ1tEigAP674qxWQH5dXfphnRK6ZybT0921lcXi0ibcchRC7GXw3PWHUyg/viKRAW4cfPFiyIeQ7BO0gZtAzfwuw/zw0oMDZFG6XizAAAA=");
  background-size: cover;
  background-position: center center;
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
  background-color: rgba(15, 23, 42, 0.24);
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
  font-size: var(--body-large-size);
  font-weight: var(--fw-regular);
  color: var(--neutral-0);
  line-height: 1.52;
  margin: 0;
  max-width: min(86%, 325px);
  text-align: left;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.72), 0 2px 14px rgba(0, 0, 0, 0.55);
  animation: heroFadeUp 0.75s cubic-bezier(0.22, 1, 0.36, 1) 0.2s both;
}

.overlap-hero-description strong {
  color: var(--neutral-0);
  font-weight: var(--fw-medium);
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
  font-size: clamp(0.95rem, 4.25vw, 1.75rem) !important;
  font-weight: var(--fw-regular, 400) !important;
  color: var(--hero-ink) !important;
  line-height: 1.08 !important;
  letter-spacing: -0.02em !important;
  margin: 0 !important;
  text-align: left;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.72), 0 3px 16px rgba(0, 0, 0, 0.55);
}

.overlap-hero-tagline .hero-line {
  display: block;
  white-space: nowrap;
  animation: heroFadeUp 0.78s cubic-bezier(0.22, 1, 0.36, 1) both;
}

@media (max-width: 599px) {
  .overlap-hero-tagline {
    font-size: var(--text-xl) !important;
    line-height: 1.18 !important;
  }

  .overlap-hero-tagline .hero-line {
    white-space: normal;
  }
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
  border: 1px solid transparent;
  font-family: var(--font-body, 'Manrope', system-ui, sans-serif);
  font-size: clamp(0.75rem, 3.35vw, 0.875rem);
  font-weight: 600;
  letter-spacing: 0.005em;
  text-decoration: none;
  white-space: nowrap;
  box-sizing: border-box;
  touch-action: manipulation;
  transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease, box-shadow 150ms ease;
  animation: heroFadeUp 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.32s backwards;
  cursor: pointer;
}

.overlap-hero-btn.primary-btn {
  background: rgba(30, 64, 175, 0.42);
  border: 1px solid rgba(255, 255, 255, 0.38);
  color: var(--neutral-0);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25);
  backdrop-filter: blur(16px) saturate(180%);
  -webkit-backdrop-filter: blur(16px) saturate(180%);
}

.overlap-hero-btn.primary-btn:hover,
.overlap-hero-btn.primary-btn:active {
  background: rgba(37, 99, 235, 0.5);
  border-color: rgba(219, 234, 254, 0.85);
  color: var(--neutral-0);
  box-shadow: none;
}

.overlap-hero-btn.secondary-btn {
  background: rgba(255, 255, 255, 0.88);
  border-color: rgba(15, 23, 42, 0.22);
  color: var(--slate-900);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  box-shadow: 0 4px 14px rgba(15, 23, 42, 0.08);
}

.overlap-hero-btn.secondary-btn:hover,
.overlap-hero-btn.secondary-btn:active {
  background: var(--neutral-0);
  border-color: var(--slate-900);
  color: var(--slate-900);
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
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.72), 0 2px 12px rgba(0, 0, 0, 0.55);
  animation: heroFadeUp 0.72s cubic-bezier(0.22, 1, 0.36, 1) 0.36s backwards;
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
  .overlap-hero-btn,
  .overlap-hero-micro-trust,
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
    font-size: var(--text-md);
    max-width: 390px;
  }

  .overlap-hero-tagline {
    font-size: clamp(1.35rem, 3.8vw, 2.1rem) !important;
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
    font-size: var(--body-large-size);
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
    min-width: 0;
  }

  .overlap-hero-tagline {
    font-size: clamp(1.2rem, 2.2vw, 2.75rem) !important;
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

@media (min-width: 1200px) {
  .overlap-hero-tagline {
    font-size: clamp(1.75rem, 2.65vw, 2.75rem) !important;
  }
}
`;

export function OverlapHero({ navigate }) {
  return (
    <section className="overlap-hero" aria-label="Wholesale Banarasi Sarees, Suits & Custom Weaving Direct from Varanasi">
      <style dangerouslySetInnerHTML={{ __html: OVERLAP_HERO_CSS }} />

      {/* Full-Screen Hero Background Image + Soft Light Scrim */}
      <div className="overlap-hero-bg">
        <img
          src={HERO_IMAGE_URL}
          alt="Bright daylight heritage Banarasi silk sarees in white, pale ice-blue, and celadon with silver zari draped on ancient Kashi carved stone steps — Weave 365"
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
              <span className="hero-line">Custom Weaving, Designers &amp; Individuals</span>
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
    </section>
  );
}
