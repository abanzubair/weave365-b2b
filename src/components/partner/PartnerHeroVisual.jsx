/**
 * @file PartnerHeroVisual.jsx
 * @description Open 3-layer hero showcase: left dark-slate backdrop with dashed arcs and frosted catalog card,
 * bottom-right gradient accent block, and front mobile Order Tracking delivery timeline viewport.
 */

import React, { useEffect, useRef } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  Layers,
  MapPin,
  PackageCheck,
  Truck,
} from '../icons.jsx';
import '../../styles/partnerHeroVisual.css';

const TRACKING_STEPS = [
  { label: 'Payment Received', icon: CreditCard },
  { label: 'Order Confirmed', icon: CheckCircle2 },
  { label: 'In Process', icon: PackageCheck },
  { label: 'Shipped', icon: Truck },
  { label: 'Delivered', icon: Gift },
];

export function PartnerHeroVisual({ showcase }) {
  const wrapRef = useRef(null);
  const composeRef = useRef(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const inner = composeRef.current;
    if (!wrap || !inner || typeof ResizeObserver === 'undefined') return undefined;

    const DESIGN_WIDTH = 680;
    const syncScale = () => {
      const avail = wrap.clientWidth;
      if (avail > 0 && avail < DESIGN_WIDTH) {
        const s = avail / DESIGN_WIDTH;
        wrap.classList.add('is-scaled');
        inner.style.width = `${DESIGN_WIDTH}px`;
        inner.style.maxInlineSize = 'none';
        inner.style.transform = `scale(${s.toFixed(4)})`;
        inner.style.transformOrigin = 'top left';
        wrap.style.height = `${Math.ceil(inner.offsetHeight * s)}px`;
      } else {
        wrap.classList.remove('is-scaled');
        inner.style.width = '';
        inner.style.maxInlineSize = '';
        inner.style.transform = '';
        inner.style.transformOrigin = '';
        wrap.style.height = '';
      }
    };

    syncScale();
    const ro = new ResizeObserver(syncScale);
    ro.observe(wrap);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [showcase]);

  if (!showcase) return null;

  const activeIdx = Number.isInteger(showcase.activeStepIndex)
    ? showcase.activeStepIndex
    : 2;

  if (showcase.variant === 'white-label-storefront') {
    return (
      <div className="hero-wl-stage" role="img" aria-label={showcase.ariaLabel}>
        {/* Back-Left Soft Accent Card */}
        <div className="hero-wl-backdrop-accent" aria-hidden="true">
          {showcase.backdropAccentImage && (
            <img
              src={showcase.backdropAccentImage}
              alt=""
              className="hero-wl-backdrop-img"
              width={480}
              height={518}
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
          )}
        </div>

        {/* Main Desktop Website Screenshot Card */}
        <div className="hero-wl-main-sheet" aria-hidden="true">
          <img
            src={showcase.desktopScreenshot}
            alt=""
            className="hero-wl-screenshot-img"
            width={1024}
            height={618}
          />
        </div>

        {/* Front Overlapping Mobile Website Screenshot Card */}
        <div className="hero-wl-floating-panel" aria-hidden="true">
          <img
            src={showcase.mobileScreenshot}
            alt=""
            className="hero-wl-screenshot-img"
            width={385}
            height={688}
          />
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="hero-compose-scale-wrap">
      <div
        ref={composeRef}
        className="hero-compose"
        role="img"
        aria-label={showcase.ariaLabel}
      >
      {/* Back-Left Handloom Photo Backdrop + Frosted Catalog Swatch Card */}
      <div className="hero-compose-left-backdrop" aria-hidden="true">
        {showcase.backdropImage && (
          <img
            src={showcase.backdropImage}
            alt=""
            className="hero-compose-bg-photo"
            width={800}
            height={768}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        )}

        <div className="hero-compose-left-card">
          <div className="hero-left-card-head">
            <span className="hero-left-card-badge">
              <Layers size={14} />
            </span>
            <span className="hero-left-card-title">{showcase.leftCardTitle}</span>
          </div>
          <div className="hero-left-card-bars">
            <span />
            <span />
            <span />
          </div>
        </div>
      </div>

      {/* Back-Right Framed Saree Detail Photography */}
      <div className="hero-compose-right-accent" aria-hidden="true">
        {showcase.secondaryImage && (
          <img
            src={showcase.secondaryImage}
            alt=""
            className="hero-compose-bg-photo"
          />
        )}
      </div>

      {/* Front Mobile Order Tracking Screen */}
      <div className="hero-compose-phone" aria-hidden="true">
        <div className="hero-mobile-card">
            {/* Meta Header (matches OrderTracking.jsx .tracking-meta-header) */}
            <div className="hero-track-meta">
              <div className="hero-track-meta-left">
                <div className="hero-track-id-row">
                  <strong className="hero-track-id">{showcase.orderNumber}</strong>
                  <span className="hero-track-copy-pill">
                    <Copy size={11} />
                    <span>Copy</span>
                  </span>
                </div>
              </div>
              <span className="hero-track-date">{showcase.orderDate}</span>
            </div>

            {/* Mobile Vertical Delivery Timeline */}
            <div className="hero-track-timeline">
              {TRACKING_STEPS.map((step, idx) => {
                const isCompleted = idx < activeIdx;
                const isActive = idx === activeIdx;
                const isLast = idx === TRACKING_STEPS.length - 1;
                const StepIcon = step.icon;

                return (
                  <div
                    key={step.label}
                    className={`hero-vstep-row ${isCompleted ? 'is-completed' : ''} ${isActive ? 'is-active' : ''} ${isLast ? 'is-last' : ''}`}
                  >
                    <div className="hero-vstep-rail">
                      <div className="hero-vstep-icon">
                        {isCompleted ? (
                          <Check size={12} strokeWidth={2.5} />
                        ) : (
                          <StepIcon size={12} />
                        )}
                      </div>
                      {!isLast && <div className="hero-vstep-line" />}
                    </div>

                    <div className="hero-vstep-content">
                      <div className="hero-vstep-header">
                        <span className="hero-vstep-title">{step.label}</span>
                      </div>

                      {isActive && (
                        <div className="hero-vstep-active-box">
                          <p className="hero-vstep-message">
                            {showcase.statusMessage}
                          </p>
                          <span className="hero-vstep-time">
                            {showcase.updatedAt}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Shipping Details & Delivery Address Card (matches OrderTracking.jsx .tracking-split-panel) */}
            {showcase.shipping && showcase.address && (
              <div className="hero-track-split-panel">
                <div className="hero-track-split-section">
                  <div className="hero-split-head">
                    <Truck size={12} className="hero-split-icon" />
                    <span className="hero-split-title">Shipping Details</span>
                  </div>
                  <strong className="hero-carrier-name">
                    {showcase.shipping.carrier}
                  </strong>
                  <div className="hero-awb-row">
                    <span>AWB:</span>
                    <strong>{showcase.shipping.awb}</strong>
                    <span className="hero-awb-sep">·</span>
                    <span className="hero-track-link">
                      <span>Track package</span>
                      <ExternalLink size={10} />
                    </span>
                  </div>
                </div>

                <div className="hero-track-split-section">
                  <div className="hero-split-head">
                    <MapPin size={12} className="hero-split-icon" />
                    <span className="hero-split-title">Delivery Address</span>
                  </div>
                  <strong className="hero-recipient-name">
                    {showcase.address.recipient}
                  </strong>
                  <span className="hero-recipient-line">
                    {showcase.address.line}
                  </span>
                  <strong className="hero-recipient-pin">
                    {showcase.address.cityPin}
                  </strong>
                </div>
              </div>
            )}
        </div>
      </div>
      </div>
    </div>
  );
}

export default PartnerHeroVisual;
