'use client';

/**
 * @file GradientBackground.jsx
 * @description Full-viewport ambient CSS mesh gradient matching Weave 365 tokens.
 * Uses CSS radial-gradients rather than SVG var() stops so WebGL2 liquid-glass
 * DOM snapshotting reads real resolved backdrop colors and bends them cleanly.
 */
import '../../styles/glassPrimitives.css';

export function GradientBackground({ className = '' }) {
  return (
    <div className={`w365-gradient-bg ${className}`.trim()} aria-hidden="true">
      <div className="w365-gradient-silk" />

      <div className="w365-gradient-orb-a w365-mesh-layer">
        <div className="w365-mesh-orb w365-mesh-orb--sky" />
        <div className="w365-mesh-orb w365-mesh-orb--indigo" />
      </div>

      <div className="w365-gradient-orb-b w365-mesh-layer">
        <div className="w365-mesh-orb w365-mesh-orb--silver" />
        <div className="w365-mesh-orb w365-mesh-orb--mist" />
      </div>

      {/* High-frequency monochrome micro-grain skipped from WebGL2 glass snapshot */}
      <div className="w365-gradient-grain" data-glass-skip="" />
    </div>
  );
}
