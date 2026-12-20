'use client';

/**
 * @file WholesaleTermsStrip.jsx
 * @description Reusable 4-card strip for "How Wholesale Works" (`variant="steps"`)
 * and "Wholesale Terms At a Glance" (`variant="terms"`).
 */

import { WHOLESALE_CONTENT } from '../../data/wholesaleContent.js';

export function WholesaleTermsStrip({
  variant = 'terms',
  id,
  eyebrow,
  title,
  subtitle,
  items,
  subtle = false,
}) {
  const isSteps = variant === 'steps';
  const source = isSteps ? WHOLESALE_CONTENT.howItWorks : WHOLESALE_CONTENT.termsAtAGlance;
  const resolvedItems = items || (isSteps ? source.steps : source.items) || [];
  const headingId = id ? `${id}-heading` : isSteps ? 'how-wholesale-works-heading' : 'wholesale-terms-heading';

  if (resolvedItems.length === 0) return null;

  return (
    <section
      id={id || (isSteps ? 'how-wholesale-works' : 'wholesale-terms')}
      className={`wholesale-section${subtle ? ' wholesale-section--subtle' : ''}`}
      aria-labelledby={headingId}
    >
      <div className="wholesale-container">
        <div className="wholesale-section-header">
          {(eyebrow || source.eyebrow) && (
            <p className="wholesale-eyebrow">{eyebrow || source.eyebrow}</p>
          )}
          <h2 id={headingId} className="wholesale-heading-2">
            {title || source.title}
          </h2>
          {(subtitle || source.subtitle) && (
            <p className="wholesale-lead">{subtitle || source.subtitle}</p>
          )}
        </div>

        <div className="ws-terms-grid">
          {resolvedItems.map((item, idx) => (
            <article key={item.id || item.step || item.title || idx} className="ws-term-card">
              {isSteps && item.step && (
                <p className="ws-term-card__step">STEP {item.step}</p>
              )}
              {!isSteps && item.value && (
                <p className="ws-term-card__value">{item.value}</p>
              )}
              <h3 className="ws-term-card__title">{item.title}</h3>
              <p className="ws-term-card__desc">{item.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default WholesaleTermsStrip;
