/**
 * @file LegalDisclaimer.jsx
 * @description Terms & Conditions link disclaimer for Weave 365 auth flows.
 */

export function LegalDisclaimer({ isSupplier = false }) {
  return (
    <p className="signup-legal-disclaimer">
      By continuing, you agree to our{' '}
      <a
        href={isSupplier ? '/supplier-terms-conditions' : '/terms-conditions'}
        target="_blank"
        rel="noopener noreferrer"
      >
        {isSupplier ? 'Supplier Terms & Conditions' : 'Terms & Conditions'}
      </a>
      .
    </p>
  );
}
