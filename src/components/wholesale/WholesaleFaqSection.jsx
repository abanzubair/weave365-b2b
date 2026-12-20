'use client';

/**
 * @file WholesaleFaqSection.jsx
 * @description Clean, semantic, accessible visible FAQ accordion using native
 * HTML `<details>`/`<summary>`. Intentionally omits `FAQPage` JSON-LD.
 */

import { ChevronDown } from '../icons.jsx';
import { WHOLESALE_CONTENT } from '../../data/wholesaleContent.js';

export function WholesaleFaqSection({
  id = 'wholesale-faq',
  eyebrow,
  title,
  subtitle,
  items,
  subtle = true,
}) {
  const source = WHOLESALE_CONTENT.faqs;
  const resolvedItems = items || source.items || [];
  const headingId = `${id}-heading`;

  if (resolvedItems.length === 0) return null;

  return (
    <section
      id={id}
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

        <div className="ws-faq-list">
          {resolvedItems.map((faq, idx) => (
            <details
              key={faq.question || idx}
              className="ws-faq-item"
              open={idx === 0}
            >
              <summary className="ws-faq-item__summary">
                <span>{faq.question}</span>
                <ChevronDown
                  size={18}
                  className="ws-faq-item__chevron"
                  aria-hidden="true"
                />
              </summary>
              <p className="ws-faq-item__answer">{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export default WholesaleFaqSection;
