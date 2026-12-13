/**
 * @file PartnerHeroVisual.jsx
 * @description Open 3-layer hero showcase: left dark-slate backdrop with dashed arcs and frosted catalog card,
 * bottom-right gradient accent block, and front mobile Order Tracking delivery timeline viewport.
 */

import React from 'react';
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
  if (!showcase) return null;

  const activeIdx = Number.isInteger(showcase.activeStepIndex)
    ? showcase.activeStepIndex
    : 2;

  return (
    <div
      className="hero-compose"
      role="img"
      aria-label={showcase.ariaLabel}
    >
      {/* Back-Left Slate Backdrop + Dashed Curves + Frosted Mini Card */}
      <div className="hero-compose-left-backdrop" aria-hidden="true">
        <svg
          className="hero-compose-arcs"
          viewBox="0 0 320 320"
          fill="none"
          preserveAspectRatio="none"
        >
          <path
            d="M 175 -10 Q 125 140 245 275"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="5 6"
            strokeLinecap="round"
          />
          <path
            d="M -10 215 Q 50 250 110 325"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="5 6"
            strokeLinecap="round"
          />
          <line
            x1="0"
            y1="292"
            x2="320"
            y2="292"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="5 6"
          />
        </svg>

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

      {/* Back-Right Gradient Accent Shape */}
      <div className="hero-compose-right-accent" aria-hidden="true" />

      {/* Front Mobile Order Tracking Screen */}
      <div className="hero-compose-phone" aria-hidden="true">
        <div className="hero-mobile-topbar">
          <div className="hero-mobile-dots">
            <span />
            <span />
            <span />
          </div>
          <div className="hero-mobile-url">{showcase.url}</div>
        </div>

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
  );
}

export default PartnerHeroVisual;
