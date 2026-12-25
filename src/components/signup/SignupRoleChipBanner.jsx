/**
 * @file SignupRoleChipBanner.jsx
 * @description Compact frosted-glass role indicator chip for Customer, Business, Affiliate, and Vendor flows.
 */
import { ArrowLeft } from '../icons.jsx';

export const SIGNUP_ROLE_CONFIG = {
  customer: {
    pill: 'Personal',
    createTitle: 'Create Personal Account',
    onboardingSubtitle: 'Add your delivery location to complete your profile.',
    submitLabel: 'Create Account',
    onboardingBackLabel: 'Change',
  },
  business: {
    pill: 'Business',
    createTitle: 'Create Wholesale Account',
    onboardingSubtitle: 'Add your business location and social presence to finish your profile.',
    submitLabel: 'Create Wholesale Account',
    onboardingBackLabel: 'Edit Qualification',
  },
  vendor: {
    pill: 'Vendor',
    createTitle: 'Create Vendor Account',
    onboardingSubtitle: 'Set your dispatch state, pincode, and location to finalize your vendor profile.',
    submitLabel: 'Create Vendor Account',
    onboardingBackLabel: 'Edit Onboarding',
  },
  affiliate: {
    pill: 'Affiliate',
    createTitle: 'Create Affiliate Account',
    onboardingSubtitle: 'Confirm your details to continue to your Affiliate Partner Application.',
    submitLabel: 'Create Affiliate Account',
    onboardingBackLabel: 'Change',
  },
};

export function getSignupRoleConfig(userType) {
  const normalized = userType === 'supplier' ? 'vendor' : userType;
  return SIGNUP_ROLE_CONFIG[normalized] || SIGNUP_ROLE_CONFIG.customer;
}

export function SignupRoleChipBanner({
  userType,
  isOnboarding = false,
  onBack,
}) {
  const role = getSignupRoleConfig(userType);
  const backLabel = isOnboarding ? role.onboardingBackLabel : 'Change role';

  return (
    <div className="signup-role-chip-banner">
      <span className="signup-role-chip-badge">{role.pill}</span>
      <span className="signup-role-chip-sep" aria-hidden="true">·</span>
      <button
        type="button"
        onClick={onBack}
        className="signup-role-chip-change-btn"
      >
        <ArrowLeft size={13} aria-hidden="true" />
        <span>{backLabel}</span>
      </button>
    </div>
  );
}
