/**
 * @file PartnerHeroPillars.jsx
 * @description Renders the 4 hero feature pillars as a static 2-column grid.
 */

'use client';

import React, { useMemo } from 'react';
import '../../styles/partnerHeroPillars.css';

export function PartnerHeroPillars({ activeType, pillars }) {
  const cards = useMemo(() => {
    if (!Array.isArray(pillars)) return [];
    return pillars.map((item) => ({
      label: `${item.code} ${item.title}: ${item.line}`,
      content: (
        <div className="pillar-deal-card">
          <div className="pillar-deal-card-inner">
            <div className="pillar-deal-media" aria-hidden="true">
              {item.image && (
                <img
                  src={item.image}
                  alt=""
                  className="pillar-deal-img"
                />
              )}
            </div>

            <div className="pillar-deal-copy">
              <div className="pillar-deal-card-top">
                <span className="pillar-deal-code">{item.code}</span>
              </div>

              <div className="pillar-deal-body">
                <h3 className="pillar-deal-title">{item.title}</h3>
                <p className="pillar-deal-line">{item.line}</p>
              </div>
            </div>
          </div>
        </div>
      ),
    }));
  }, [pillars]);

  if (cards.length === 0) return null;

  return (
    <section className="pillars-static-section">
      <div className="atelier-container">
        <h2 className="pillars-deal-heading pillars-static-heading">
          {activeType === 'white-label'
            ? 'Four Pillars of White Label.'
            : 'Four Pillars of Direct Sourcing.'}
        </h2>
        <div className="pillars-static-grid">
          {cards.map((card, i) => (
            <div key={pillars[i].code} className="pillars-static-card">
              {card.content}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default PartnerHeroPillars;
