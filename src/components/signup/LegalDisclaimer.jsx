/**
 * @file LegalDisclaimer.jsx
 * @description Terms & Conditions link disclaimer for Weave 365 auth flows.
 */

export function LegalDisclaimer({ isVendor, isSupplier = false }) {
  const showVendorTerms = Boolean(isVendor ?? isSupplier);
  return (
    <p className="signup-legal-disclaimer">
      By continuing, you agree to our{' '}
      <a
        href={showVendorTerms ? '/supplier-terms-conditions' : '/terms-conditions'}
        target="_blank"
        rel="noopener noreferrer"
      >
        {showVendorTerms ? 'Vendor Terms & Conditions' : 'Terms & Conditions'}
      </a>
      .
    </p>
  );
}
