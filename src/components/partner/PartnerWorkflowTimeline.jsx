/**
 * @file PartnerWorkflowTimeline.jsx
 * @description Scroll-driven alternating vertical timeline for PartnerProgramPage workflow steps.
 */

import React, { useEffect, useRef, useState } from 'react';
import '../../styles/partnerWorkflowTimeline.css';

export function PartnerWorkflowTimeline({ activeType, title, subtitle, steps }) {
  const timelineRef = useRef(null);
  const stepRefs = useRef([]);
  const [timelineProgress, setTimelineProgress] = useState(0);
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setTimelineProgress(1);
      setActiveStepIndex(steps.length - 1);
      return undefined;
    }

    let rafId = null;

    const updateTimeline = () => {
      rafId = null;
      const el = timelineRef.current;
      if (!el) return;

      const rect = el.getBoundingClientRect();
      const triggerY = window.innerHeight * 0.62;
      const total = Math.max(rect.height, 1);
      const raw = (triggerY - rect.top) / total;
      const clamped = Math.max(0, Math.min(1, raw));
      setTimelineProgress(clamped);

      let highestActive = -1;
      stepRefs.current.forEach((nodeEl, idx) => {
        if (!nodeEl) return;
        const nodeRect = nodeEl.getBoundingClientRect();
        if (nodeRect.top + 28 <= triggerY) {
          highestActive = idx;
        }
      });
      setActiveStepIndex(highestActive);
    };

    const onScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateTimeline);
    };

    updateTimeline();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [activeType, steps.length]);

  return (
    <section className="atelier-capabilities-section">
      <div className="atelier-container">
        <div className="atelier-section-head">
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>

        <div
          className="journey-timeline"
          ref={timelineRef}
          style={{ '--timeline-progress': timelineProgress }}
        >
          <div className="journey-timeline-track" aria-hidden="true">
            <div className="journey-timeline-fill" />
          </div>

          {steps.map((item, idx) => {
            const StepIcon = item.icon;
            const side = idx % 2 === 0 ? 'is-left' : 'is-right';
            const isActive = idx <= activeStepIndex;

            return (
              <div
                key={item.step}
                ref={(el) => {
                  stepRefs.current[idx] = el;
                }}
                className={`journey-step ${side} ${isActive ? 'is-active' : ''}`}
              >
                <div className="journey-step-content">
                  <span className="journey-step-pill">
                    <StepIcon size={13} aria-hidden="true" />
                    <span>Step {item.step}</span>
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.content}</p>
                </div>

                <div className="journey-step-node" aria-hidden="true">
                  <span className="journey-step-dot" />
                </div>

                <div className="journey-step-spacer" aria-hidden="true">
                  {item.image && (
                    <figure className="journey-step-media">
                      <div className="journey-step-media-frame">
                        <img
                          src={item.image}
                          alt=""
                          className="journey-step-img"
                          loading="lazy"
                        />
                      </div>
                    </figure>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default PartnerWorkflowTimeline;
