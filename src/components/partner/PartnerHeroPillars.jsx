/**
 * @file PartnerHeroPillars.jsx
 * @description Restores the 4 hero feature pillars using the 3D scroll-driven CardDeal
 * animation styled in the hero section's light Indigo color scheme.
 */

'use client';

import React, { useMemo } from 'react';
import { CardDeal } from '../ui/CardDeal.jsx';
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

  if (activeType === 'sourcing-partners') {
    return (
      <section className="pillars-static-section">
        <div className="atelier-container">
          <h2 className="pillars-deal-heading pillars-static-heading">
            Four Pillars of Direct Sourcing.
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

  return (
    <div className="pillars-deal-wrap">
      <CardDeal
        key={activeType}
        cards={cards}
        columns={2}
        aspect={0.54}
        radius={20}
        length={2.6}
        headroom={0.11}
        footroom={0.07}
        tint="var(--partner-accent, var(--indigo-600))"
        shade="var(--slate-900)"
        curl={95}
      >
        <div className="pillars-deal-backdrop" aria-hidden="true" />
        <div
          className="pillars-deal-bloom-wrap"
          aria-hidden="true"
          style={{
            opacity: 'calc(0.16 + var(--form) * 0.84)',
            translate: '0 calc((1 - var(--form)) * 14svh)',
          }}
        >
          <div className="pillars-deal-bloom" />
        </div>
        <div className="pillars-deal-edge-fade" aria-hidden="true" />

        <div className="pillars-deal-intro">
          <h2
            className="pillars-deal-heading"
            style={{
              opacity: 'clamp(0, 1 - (var(--p) - 0.01) * 11, 1)',
              translate: '0 calc(clamp(0, var(--p) - 0.01, 0.1) * -45svh)',
              filter: 'blur(calc(clamp(0, var(--p) - 0.01, 0.1) * 32px))',
            }}
          >
            <span>
              {activeType === 'white-label'
                ? 'Four Pillars of White Label.'
                : 'Four Pillars of Direct Sourcing.'}
            </span>
            <span className="pillars-deal-heading-sub">Scroll to Deal Them.</span>
          </h2>
        </div>
      </CardDeal>
    </div>
  );
}

export default PartnerHeroPillars;
