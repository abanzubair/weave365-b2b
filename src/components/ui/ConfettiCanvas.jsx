'use client';

/**
 * @file ConfettiCanvas.jsx
 * @description Zero-dependency HTML5 canvas celebration confetti component
 * reading Weave 365 brand palette colors dynamically from CSS design tokens.
 */
import '../../styles/glassPrimitives.css';
import { useCallback, useEffect, useImperativeHandle, useRef } from 'react';

const DEFAULT_TOKEN_VARS = [
  '--gold-600',
  '--gold-400',
  '--indigo-600',
  '--emerald-600',
  '--amber-600',
];

function resolveThemeColors() {
  if (typeof window === 'undefined') return [];
  const styles = getComputedStyle(document.documentElement);
  return DEFAULT_TOKEN_VARS.map((token) => styles.getPropertyValue(token).trim()).filter(Boolean);
}

export function ConfettiCanvas({ ref, className = '' }) {
  const canvasRef = useRef(null);
  const particlesRef = useRef([]);
  const rafRef = useRef(null);

  const syncSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }, []);

  useEffect(() => {
    syncSize();
    window.addEventListener('resize', syncSize);
    return () => {
      window.removeEventListener('resize', syncSize);
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [syncSize]);

  const stepAnimation = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      rafRef.current = null;
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      rafRef.current = null;
      return;
    }

    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const nextParticles = [];
    for (const p of particlesRef.current) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.rotation += p.spin;
      p.life -= 1;

      if (p.life <= 0 || p.y > window.innerHeight + 40) continue;

      const alpha = Math.max(0, Math.min(1, p.life / p.fadeFrames));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();

      nextParticles.push(p);
    }

    particlesRef.current = nextParticles;
    if (nextParticles.length > 0) {
      rafRef.current = requestAnimationFrame(stepAnimation);
    } else {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      rafRef.current = null;
    }
  }, []);

  const fire = useCallback(
    ({
      originX = 0.5,
      originY = 0.7,
      angleDeg = 90,
      spreadDeg = 60,
      particleCount = 40,
      velocity = 14,
    } = {}) => {
      if (typeof window === 'undefined') return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

      syncSize();
      const colors = resolveThemeColors();
      if (colors.length === 0) return;

      const startX = window.innerWidth * originX;
      const startY = window.innerHeight * originY;
      const baseAngle = (-angleDeg * Math.PI) / 180;
      const spreadRad = (spreadDeg * Math.PI) / 180;

      for (let i = 0; i < particleCount; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spreadRad;
        const speed = velocity * (0.55 + Math.random() * 0.75);
        particlesRef.current.push({
          x: startX,
          y: startY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: 0.34,
          drag: 0.985,
          w: 6 + Math.random() * 6,
          h: 4 + Math.random() * 4,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.25,
          color: colors[i % colors.length],
          life: 90 + Math.floor(Math.random() * 35),
          fadeFrames: 30,
        });
      }

      if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(stepAnimation);
      }
    },
    [stepAnimation, syncSize]
  );

  const fireSideCannons = useCallback(() => {
    fire({ originX: 0.08, originY: 0.92, angleDeg: 60, spreadDeg: 55, particleCount: 42, velocity: 17 });
    fire({ originX: 0.92, originY: 0.92, angleDeg: 120, spreadDeg: 55, particleCount: 42, velocity: 17 });
  }, [fire]);

  useImperativeHandle(
    ref,
    () => ({
      fire,
      fireSideCannons,
    }),
    [fire, fireSideCannons]
  );

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`w365-confetti-canvas ${className}`.trim()}
    />
  );
}
