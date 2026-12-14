'use client';

/**
 * @file GradientBackground.jsx
 * @description Lightweight static CSS ambient backdrop for Weave 365 auth pages.
 */
import '../../styles/authPrimitives.css';

export function GradientBackground({ className = '' }) {
  return <div className={`w365-gradient-bg ${className}`.trim()} aria-hidden="true" />;
}
