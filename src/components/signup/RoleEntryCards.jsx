/**
 * @file RoleEntryCards.jsx
 * @description Entry selection screen floating directly over the ambient gradient canvas:
 * Business, Affiliate, Personal, and Supplier glass option cards.
 */
import { ArrowRight, Factory, Share2, ShoppingBag, Store } from '../icons.jsx';
import { GlassButton } from '../liquid-glass/glass-button';
import { BlurFade } from '../ui/MotionPrimitives.jsx';
import { USER_TYPES } from './signupConstants.js';

function getRoleIcon(id) {
  switch (id) {
    case 'business':
      return <Store size={20} aria-hidden="true" />;
    case 'customer':
      return <ShoppingBag size={20} aria-hidden="true" />;
    case 'supplier':
      return <Factory size={20} aria-hidden="true" />;
    case 'affiliate':
      return <Share2 size={20} aria-hidden="true" />;
    default:
      return <Store size={20} aria-hidden="true" />;
  }
}

export function RoleEntryCards({
  selectedType,
  onSelectType,
  onContinue,
  onSwitchToLogin,
  isOnboarding = false,
  onLogoutGuest,
}) {
  return (
    <div className="signup-canvas-stage is-roles">
      <BlurFade className="signup-canvas-header">
        <h2 className="signup-canvas-title">Get started with Us</h2>
        <p className="signup-canvas-subtitle">
          Which best describes how you&apos;ll use Weave 365?
        </p>
      </BlurFade>

      <div
        className="signup-entry-cards-grid"
        role="radiogroup"
        aria-label="Which best describes you?"
      >
        {USER_TYPES.map((type, idx) => {
          const isSelected = selectedType === type.id;
          return (
            <BlurFade key={type.id} delay={0.03 * idx}>
              <button
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onSelectType(type.id)}
                className={`signup-entry-card ${isSelected ? 'selected' : ''}`}
              >
                <div className="signup-entry-card-icon-wrap">
                  {getRoleIcon(type.id)}
                </div>
                <div className="signup-entry-card-content">
                  <span className="signup-entry-card-title">{type.title}</span>
                  <p className="signup-entry-card-desc">{type.description}</p>
                </div>
                <ArrowRight size={16} className="signup-entry-arrow" aria-hidden="true" />
              </button>
            </BlurFade>
          );
        })}
      </div>

      {selectedType && (
        <BlurFade>
          <GlassButton
            material="tinted"
            size="md"
            icon={<ArrowRight size={15} aria-hidden="true" />}
            iconPosition="end"
            onClick={onContinue}
            className="bg-neutral-900 text-white"
          >
            Continue as {USER_TYPES.find((t) => t.id === selectedType)?.title}
          </GlassButton>
        </BlurFade>
      )}

      <div className="signup-switch-link signup-entry-footer-switch">
        {isOnboarding ? (
          <>
            Prefer to look around first?{' '}
            <button
              type="button"
              onClick={onLogoutGuest || onSwitchToLogin}
              className="signup-guest-inline-btn"
            >
              Log out &amp; browse as guest
            </button>
          </>
        ) : (
          <>
            Already have an account?{' '}
            <button type="button" onClick={onSwitchToLogin}>
              Sign in
            </button>
          </>
        )}
      </div>
    </div>
  );
}
