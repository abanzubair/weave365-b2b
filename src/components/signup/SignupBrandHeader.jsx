'use client';

/**
 * @file SignupBrandHeader.jsx
 * @description Floating top navigation & Weave 365 brand identity header for auth pages.
 * Keeps the brand mark centered/anchored with quick access back to the storefront
 * and an instant Sign in / Create account toggle.
 */
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowLeft } from '../icons.jsx';
import { GlassButton } from '../liquid-glass/glass-button';
import { GlassLayer } from '../liquid-glass/glass-layer';

const TAB_TRACK_OPTICS = {
  outlineColor: '#000000',
  outlineAlpha: 0.05,
  outlineWidth: 0.75,
  inner: 0.65,
  reflection: 0.75,
  caustic: 0.55,
  rim: 0.9,
  mirror: 0,
  cursorLight: false,
  refraction: 1.5,
  bendDepth: 1.1,
  dispersion: 0.35,
  shadow: 0.65,
  shadowSoftness: 1.4,
  shadowOffset: 0.8,
};

const TAB_ACTIVE_OPTICS = {
  outlineColor: '#000000',
  outlineAlpha: 0.08,
  outlineWidth: 0.75,
  inner: 0.9,
  reflection: 1.0,
  caustic: 0.8,
  rim: 1.35,
  rimWidth: 1.15,
  mirror: 0,
  cursorLight: true,
  refraction: 1.55,
  bendDepth: 1.05,
  dispersion: 0.4,
  fresnel: 1.15,
  shadow: 0.8,
  shadowSoftness: 1.4,
  shadowOffset: 0.8,
};

const AUTH_MODES = [
  { value: 'login', label: 'Sign in' },
  { value: 'register', label: 'Sign up' },
];

export function Weave365LogoMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 539.39 100"
      role="img"
      aria-label="Weave 365"
      className="signup-brand-svg"
      width={216}
      height={40}
    >
      <g fill="currentColor">
        <path d="M159.15,23.87v1.69c-1.35.11-2.31.44-2.87.97-.56.54-.83,1.3-.8,2.28.03.99.3,2.27.8,3.84l13.09,39.1-2.2,2.45,11.49-35.73,1.27,2.11-13.77,43.41h-2.87l-18.24-53.04c-.73-2.14-1.63-3.56-2.7-4.27-1.07-.7-2.06-1.08-2.96-1.14v-1.69c1.35.06,2.96.11,4.81.17,1.86.06,3.66.08,5.41.08,2.03,0,3.87-.03,5.53-.08,1.66-.06,3-.11,4.01-.17ZM218.61,23.87v1.69c-1.13.28-2.34,1.03-3.63,2.24-1.3,1.21-2.39,3.22-3.29,6.04l-15.54,50.17h-2.87l-17.91-53.29c-.68-2.08-1.45-3.45-2.32-4.1-.87-.65-1.7-1-2.49-1.06v-1.69c1.18.06,2.65.11,4.39.17,1.74.06,3.43.08,5.07.08,2.31,0,4.46-.03,6.46-.08,2-.06,3.59-.11,4.77-.17v1.69c-1.69.06-3.03.24-4.01.55-.99.31-1.55.94-1.69,1.9-.14.96.13,2.51.8,4.65l12.42,38.18-1.44,1.86,10.64-33.53c1.13-3.49,1.65-6.21,1.56-8.15-.08-1.94-.73-3.32-1.94-4.14-1.21-.82-2.97-1.25-5.28-1.31v-1.69c1.69.06,3.38.11,5.07.17,1.69.06,3.32.08,4.9.08,1.41,0,2.6-.03,3.59-.08.98-.06,1.9-.11,2.74-.17Z" />
        <path d="M239.98,38.06c4.95,0,8.84,1.49,11.65,4.48,2.82,2.99,4.22,7.71,4.22,14.19h-29.14l-.17-1.6h20.35c.06-2.76-.17-5.31-.68-7.64-.51-2.34-1.3-4.21-2.36-5.62-1.07-1.41-2.48-2.11-4.22-2.11-2.42,0-4.52,1.28-6.29,3.84-1.77,2.56-2.86,6.66-3.25,12.29l.25.42c-.06.79-.11,1.65-.17,2.58-.06.93-.08,1.84-.08,2.74,0,3.89.59,7.15,1.77,9.8,1.18,2.65,2.73,4.63,4.65,5.95,1.91,1.32,3.86,1.98,5.83,1.98,1.52,0,3-.24,4.43-.72,1.44-.48,2.8-1.29,4.1-2.45,1.29-1.15,2.45-2.74,3.46-4.77l1.69.68c-.68,1.92-1.72,3.8-3.13,5.66-1.41,1.86-3.21,3.36-5.41,4.52s-4.76,1.73-7.69,1.73c-3.94,0-7.38-.89-10.3-2.66-2.93-1.77-5.18-4.32-6.76-7.64-1.58-3.32-2.36-7.26-2.36-11.82,0-5.01.82-9.29,2.45-12.84,1.63-3.55,3.93-6.26,6.88-8.15,2.96-1.89,6.38-2.83,10.26-2.83Z" />
        <path d="M277.82,84.01c-2.36,0-4.39-.45-6.08-1.35-1.69-.9-2.96-2.14-3.8-3.72-.84-1.58-1.27-3.38-1.27-5.41,0-2.48.56-4.49,1.69-6.04,1.13-1.55,2.58-2.8,4.35-3.76,1.77-.96,3.66-1.76,5.66-2.41,2-.65,3.88-1.27,5.66-1.86,1.77-.59,3.24-1.28,4.39-2.07,1.15-.79,1.73-1.83,1.73-3.12v-5.74c0-2.03-.32-3.65-.97-4.86-.65-1.21-1.52-2.07-2.62-2.58s-2.41-.76-3.93-.76c-1.3,0-2.68.18-4.14.55-1.46.37-2.62,1.08-3.46,2.15,1.24.34,2.27,1,3.08,1.98.82.99,1.22,2.21,1.22,3.67,0,1.58-.52,2.82-1.56,3.72-1.04.9-2.35,1.35-3.93,1.35-1.75,0-3.04-.55-3.89-1.65-.84-1.1-1.27-2.38-1.27-3.84s.38-2.76,1.14-3.72c.76-.96,1.76-1.86,3-2.7,1.35-.9,3.08-1.66,5.19-2.28,2.11-.62,4.46-.93,7.05-.93,2.42,0,4.52.27,6.29.8,1.77.54,3.25,1.39,4.43,2.58,1.41,1.3,2.34,2.91,2.79,4.86.45,1.94.68,4.29.68,7.05v23.31c0,1.41.18,2.41.55,3,.37.59.97.89,1.82.89.56,0,1.11-.14,1.65-.42.53-.28,1.17-.7,1.9-1.27l.84,1.44c-1.18.96-2.38,1.72-3.59,2.28-1.21.56-2.74.84-4.6.84s-3.27-.28-4.39-.84c-1.13-.56-1.96-1.38-2.49-2.45-.54-1.07-.8-2.39-.8-3.97-1.47,2.36-3.21,4.17-5.24,5.41-2.03,1.24-4.39,1.86-7.09,1.86ZM281.87,79.95c1.58,0,3.05-.45,4.43-1.35,1.38-.9,2.66-2.25,3.84-4.05v-16.81c-.62.9-1.52,1.68-2.7,2.32-1.18.65-2.45,1.31-3.8,1.98s-2.63,1.45-3.84,2.32c-1.21.87-2.21,1.98-3,3.34-.79,1.35-1.18,3.07-1.18,5.15,0,2.2.56,3.93,1.69,5.19s2.65,1.9,4.56,1.9Z" />
        <path d="M351.55,40.09v1.69c-1.07.17-2.07.72-3,1.65-.93.93-1.79,2.52-2.58,4.77l-13.34,35.81h-2.79l-15.37-37.42c-.9-2.2-1.79-3.53-2.66-4.01-.87-.48-1.62-.72-2.24-.72v-1.77c1.35.11,2.74.21,4.18.3s3.03.13,4.77.13,3.59-.04,5.53-.13c1.94-.08,3.76-.18,5.45-.3v1.77c-1.35,0-2.55.08-3.59.25-1.04.17-1.72.66-2.03,1.48-.31.82-.13,2.21.55,4.18l10.39,26.18-.68.68,8.7-23.06c.84-2.25,1.18-4.07,1.01-5.45-.17-1.38-.76-2.42-1.77-3.13-1.01-.7-2.48-1.11-4.39-1.22v-1.69c.96.06,1.84.1,2.66.13.82.03,1.6.06,2.36.08.76.03,1.56.04,2.41.04,1.24,0,2.41-.03,3.51-.08,1.1-.06,2.07-.11,2.91-.17Z" />
        <path d="M378.24,38.06c4.95,0,8.84,1.49,11.66,4.48,2.81,2.99,4.22,7.71,4.22,14.19h-29.14l-.17-1.6h20.36c.05-2.76-.17-5.31-.68-7.64-.51-2.34-1.3-4.21-2.36-5.62-1.07-1.41-2.48-2.11-4.22-2.11-2.42,0-4.52,1.28-6.29,3.84-1.77,2.56-2.86,6.66-3.25,12.29l.25.42c-.06.79-.11,1.65-.17,2.58-.06.93-.08,1.84-.08,2.74,0,3.89.59,7.15,1.77,9.8,1.18,2.65,2.73,4.63,4.65,5.95,1.91,1.32,3.86,1.98,5.83,1.98,1.52,0,3-.24,4.43-.72,1.44-.48,2.8-1.29,4.1-2.45,1.29-1.15,2.45-2.74,3.46-4.77l1.69.68c-.68,1.92-1.72,3.8-3.12,5.66-1.41,1.86-3.21,3.36-5.41,4.52s-4.76,1.73-7.69,1.73c-3.94,0-7.38-.89-10.3-2.66-2.93-1.77-5.18-4.32-6.76-7.64-1.58-3.32-2.36-7.26-2.36-11.82,0-5.01.82-9.29,2.45-12.84,1.63-3.55,3.93-6.26,6.88-8.15,2.96-1.89,6.38-2.83,10.26-2.83Z" />
        <path d="M437.7,26.49c2.53,0,4.77.38,6.72,1.14,1.94.76,3.46,1.86,4.56,3.29s1.65,3.2,1.65,5.28-.63,4.14-1.9,6c-1.27,1.86-2.96,3.45-5.07,4.77-2.11,1.32-4.49,2.38-7.14,3.17,3.04-.06,5.86.39,8.45,1.35,2.59.96,4.69,2.38,6.29,4.27,1.6,1.89,2.41,4.29,2.41,7.22,0,2.59-.63,4.97-1.9,7.14-1.27,2.17-3,4.11-5.2,5.83-2.2,1.72-4.72,3.18-7.56,4.39-2.84,1.21-5.81,2.12-8.91,2.74-3.1.62-6.17.93-9.21.93v-1.6c2.82-.06,5.6-.52,8.36-1.39,2.76-.87,5.25-2.11,7.47-3.72,2.22-1.6,4.01-3.62,5.36-6.04s2.03-5.18,2.03-8.28c0-3.32-.79-6.07-2.36-8.23-1.58-2.17-3.74-3.36-6.5-3.59-.84.39-1.6.72-2.28.97-.68.25-1.3.38-1.86.38-.45,0-.8-.1-1.06-.3-.25-.2-.38-.49-.38-.89,0-.56.25-.98.76-1.27.51-.28,1.04-.42,1.6-.42.45,0,.91.04,1.39.13.48.08,1,.16,1.56.21,2.36-1.69,4.04-3.56,5.03-5.62.98-2.05,1.48-4.12,1.48-6.21,0-2.65-.66-4.57-1.98-5.79-1.32-1.21-3.11-1.82-5.36-1.82s-4.42.61-6.33,1.82c-1.91,1.21-3.52,3.03-4.81,5.45l-1.52-.76c.9-1.86,2.05-3.59,3.46-5.19,1.41-1.6,3.15-2.9,5.24-3.89,2.08-.98,4.59-1.48,7.52-1.48Z" />
        <path d="M495.6,21.76l.34,1.69c-1.92.62-3.86,1.41-5.83,2.36-1.97.96-3.86,2.28-5.66,3.97-1.8,1.69-3.41,3.84-4.81,6.46-1.41,2.62-2.53,5.87-3.38,9.76-.84,3.88-1.27,8.56-1.27,14.02,0,5.8.48,10.32,1.44,13.56.96,3.24,2.15,5.5,3.59,6.8,1.44,1.3,2.86,1.94,4.26,1.94,1.52,0,2.96-.58,4.31-1.73,1.35-1.15,2.43-3.03,3.25-5.62.82-2.59,1.22-6,1.22-10.22s-.38-7.29-1.14-9.71c-.76-2.42-1.77-4.17-3.04-5.24-1.27-1.07-2.69-1.6-4.27-1.6-1.13,0-2.38.28-3.76.84-1.38.56-2.65,1.49-3.8,2.79-1.15,1.3-2.01,3.12-2.58,5.49l-.76.25c.34-2.98,1.25-5.33,2.74-7.05,1.49-1.72,3.22-2.94,5.19-3.67,1.97-.73,3.8-1.1,5.49-1.1,2.76,0,5.32.73,7.69,2.2,2.36,1.46,4.28,3.55,5.74,6.25,1.46,2.7,2.2,6.03,2.2,9.97,0,4.22-.87,7.83-2.62,10.81-1.75,2.99-4.1,5.24-7.05,6.76-2.96,1.52-6.18,2.28-9.67,2.28-5.63,0-10.07-2.1-13.3-6.29-3.24-4.19-4.86-10.09-4.86-17.69,0-5.12.66-9.66,1.98-13.6,1.32-3.94,3.07-7.36,5.24-10.26,2.17-2.9,4.59-5.33,7.26-7.31,2.67-1.97,5.39-3.53,8.15-4.69,2.76-1.15,5.32-1.96,7.69-2.41Z" />
        <path d="M535.93,24.04c0,3.38.03,6.01.08,7.9.06,1.89.14,3.59.25,5.11-.45-.11-1.31-.2-2.58-.25-1.27-.06-2.72-.1-4.35-.13-1.63-.03-3.24-.04-4.81-.04h-10.3l-1.1,15.62c1.24-.73,2.72-1.38,4.43-1.94,1.72-.56,3.84-.84,6.38-.84,3.55,0,6.46.58,8.74,1.73,2.28,1.15,3.97,2.72,5.07,4.69,1.1,1.97,1.65,4.2,1.65,6.67,0,3.27-.87,6.22-2.62,8.87-1.75,2.65-4.07,4.9-6.97,6.76-2.9,1.86-6.1,3.29-9.59,4.31-3.49,1.01-7.01,1.52-10.56,1.52v-1.52c2.53,0,5-.41,7.39-1.22,2.39-.82,4.55-2.04,6.46-3.67,1.91-1.63,3.45-3.63,4.6-6,1.15-2.36,1.73-5.12,1.73-8.28,0-3.55-.89-6.31-2.66-8.28-1.77-1.97-4.32-2.96-7.64-2.96-1.52,0-2.8.16-3.84.46-1.04.31-2.15.75-3.34,1.31l-.93-.59,1.94-25.59c.62.11,1.34.2,2.15.25.82.06,1.62.08,2.41.08h10.98c2.08,0,3.45-.3,4.1-.89.65-.59,1.06-1.62,1.22-3.08h1.69Z" />
      </g>
      <g>
        <circle fill="#0765ed" cx="45.54" cy="42.67" r="42.67" transform="translate(-6.13 7.67) rotate(-9.02)" />
        <circle fill="#ffaf00" cx="82.29" cy="66.25" r="29.98" />
        <circle fill="#f32120" cx="19.6" cy="80.4" r="19.6" transform="translate(-49.6 35.02) rotate(-43.04)" />
      </g>
    </svg>
  );
}

export function SignupBrandHeader({
  navigate,
  mode,
  showModeTabs = false,
  onSelectMode,
}) {
  const activeMode =
    mode === 'register' || mode === 'complete-profile' ? 'register' : 'login';

  const switchRef = useRef(null);
  const pillRef = useRef(null);
  const tabRefs = useRef({});
  const activeModeRef = useRef(activeMode);
  activeModeRef.current = activeMode;
  const springRef = useRef({
    initialized: false,
    x: 0,
    vx: 0,
    w: 65,
    vw: 0,
  });
  const rafRef = useRef(0);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const dragCleanupRef = useRef(null);

  useEffect(() => () => dragCleanupRef.current?.(), []);

  const stopSpring = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const animateToMode = useCallback(
    (targetMode, instant = false) => {
      const pill = pillRef.current;
      const target = tabRefs.current[targetMode];
      if (!pill || !target) return;

      stopSpring();

      const goalX = target.offsetLeft;
      const goalW = target.offsetWidth;
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!springRef.current.initialized || instant || reduced) {
        springRef.current = { initialized: true, x: goalX, vx: 0, w: goalW, vw: 0 };
        pill.style.left = `${goalX}px`;
        pill.style.width = `${goalW}px`;
        pill.dispatchEvent(new Event('glass-measure'));
        return;
      }

      let last = performance.now();
      const omega = 18;
      const zeta = 0.78;

      const stepSpringAxis = (val, vel, goal, dt) => {
        const f = omega * omega * (goal - val) - 2 * zeta * omega * vel;
        const nextV = vel + f * dt;
        const nextX = val + nextV * dt;
        return [nextX, nextV];
      };

      const tick = (now) => {
        const dt = Math.min((now - last) / 1000, 1 / 30);
        last = now;
        const s = springRef.current;
        const [nx, nvx] = stepSpringAxis(s.x, s.vx, goalX, dt);
        const [nw, nvw] = stepSpringAxis(s.w, s.vw, goalW, dt);
        s.x = nx;
        s.vx = nvx;
        s.w = nw;
        s.vw = nvw;

        const settled =
          Math.abs(goalX - nx) < 0.15 &&
          Math.abs(nvx) < 0.5 &&
          Math.abs(goalW - nw) < 0.15 &&
          Math.abs(nvw) < 0.5;

        if (settled) {
          s.x = goalX;
          s.vx = 0;
          s.w = goalW;
          s.vw = 0;
          pill.style.left = `${goalX}px`;
          pill.style.width = `${goalW}px`;
          pill.dispatchEvent(new Event('glass-measure'));
          rafRef.current = 0;
          return;
        }

        pill.style.left = `${nx.toFixed(2)}px`;
        pill.style.width = `${nw.toFixed(2)}px`;
        pill.dispatchEvent(new Event('glass-measure'));
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [stopSpring]
  );

  useLayoutEffect(() => {
    if (!showModeTabs) {
      stopSpring();
      springRef.current.initialized = false;
      return;
    }
    if (!draggingRef.current) {
      animateToMode(activeMode);
    }
    return stopSpring;
  }, [activeMode, showModeTabs, animateToMode, stopSpring]);

  useEffect(() => {
    if (!showModeTabs || typeof ResizeObserver === 'undefined') return undefined;
    const sw = switchRef.current;
    if (!sw) return undefined;
    let lastWidth = sw.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (sw.offsetWidth === lastWidth || draggingRef.current) return;
      lastWidth = sw.offsetWidth;
      animateToMode(activeModeRef.current, true);
    });
    ro.observe(sw);
    return () => ro.disconnect();
  }, [showModeTabs, animateToMode]);

  const handleSwitchPointerDown = (e) => {
    if (e.button !== 0) return;
    const sw = switchRef.current;
    const pill = pillRef.current;
    const leftBtn = tabRefs.current.login;
    const rightBtn = tabRefs.current.register;
    if (!sw || !pill || !leftBtn || !rightBtn) return;

    const minX = leftBtn.offsetLeft;
    const maxX = rightBtn.offsetLeft;
    const minW = leftBtn.offsetWidth;
    const maxW = rightBtn.offsetWidth;
    const swRect = sw.getBoundingClientRect();
    const downX = e.clientX;
    const curX = springRef.current.x;
    const curW = springRef.current.w;
    const localDown = downX - swRect.left;
    const insidePill = localDown >= curX && localDown <= curX + curW;
    const grabOffset = insidePill ? localDown - curX : curW / 2;

    let moved = false;

    const onMove = (ev) => {
      const dx = ev.clientX - downX;
      if (!moved) {
        if (Math.abs(dx) < 4) return;
        moved = true;
        draggingRef.current = true;
        stopSpring();
        sw.setAttribute('data-dragging', '');
        try {
          sw.setPointerCapture(ev.pointerId);
        } catch {
          // Ignore synthetic pointer events without active capture id
        }
      }

      const rawX = ev.clientX - swRect.left - grabOffset;
      const clampedX = Math.min(maxX, Math.max(minX, rawX));
      const t = maxX > minX ? (clampedX - minX) / (maxX - minX) : 0;
      const nextW = minW + (maxW - minW) * t;

      springRef.current = {
        initialized: true,
        x: clampedX,
        vx: 0,
        w: nextW,
        vw: 0,
      };
      pill.style.left = `${clampedX.toFixed(2)}px`;
      pill.style.width = `${nextW.toFixed(2)}px`;
      pill.dispatchEvent(new Event('glass-measure'));
    };

    const onUp = (ev) => finishDrag(ev, false);
    const onCancel = (ev) => finishDrag(ev, false);

    function finishDrag(ev, aborted) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragCleanupRef.current = null;
      draggingRef.current = false;
      sw.removeAttribute('data-dragging');

      if (ev) {
        try {
          if (sw.hasPointerCapture?.(ev.pointerId)) {
            sw.releasePointerCapture(ev.pointerId);
          }
        } catch {
          // Ignore if not captured
        }
      }

      if (aborted || !moved) return;

      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);

      const center = springRef.current.x + springRef.current.w / 2;
      const leftCenter = leftBtn.offsetLeft + leftBtn.offsetWidth / 2;
      const rightCenter = rightBtn.offsetLeft + rightBtn.offsetWidth / 2;
      const nextMode =
        Math.abs(center - rightCenter) < Math.abs(center - leftCenter)
          ? 'register'
          : 'login';

      if (nextMode !== activeModeRef.current) {
        onSelectMode(nextMode);
      } else {
        animateToMode(nextMode);
      }
    }

    dragCleanupRef.current = () => finishDrag(null, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  return (
    <header className="signup-topbar">
      <GlassButton
        asChild
        material="clear"
        tint={0.12}
        size="sm"
        pull={false}
        icon={<ArrowLeft size={14} aria-hidden="true" />}
        iconPosition="start"
        className="justify-self-start"
      >
        <a
          href="/"
          onClick={(e) => {
            if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0 && navigate) {
              e.preventDefault();
              navigate('home');
            }
          }}
        >
          <span className="signup-topbar-back-text">Store</span>
        </a>
      </GlassButton>

      <a
        href="/"
        onClick={(e) => {
          if (!e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0 && navigate) {
            e.preventDefault();
            navigate('home');
          }
        }}
        className="signup-topbar-brand"
        aria-label="Weave 365 Home"
      >
        <Weave365LogoMark />
      </a>

      <div className="signup-topbar-actions">
        {showModeTabs ? (
          <div
            ref={switchRef}
            onPointerDown={handleSwitchPointerDown}
            className="signup-glass-mode-switch relative isolate inline-flex items-center gap-0.5 rounded-full"
            role="tablist"
            aria-label="Authentication mode"
          >
            <div
              aria-hidden="true"
              data-glass-host=""
              className="signup-glass-mode-track pointer-events-none absolute rounded-full border border-black/10 bg-white/35 backdrop-blur-md"
            >
              <GlassLayer
                material="clear"
                tint={0.08}
                blur={0.25}
                swell={false}
                pull={false}
                except=".signup-glass-mode-switch"
                optics={TAB_TRACK_OPTICS}
              />
            </div>

            <div
              ref={pillRef}
              aria-hidden="true"
              data-glass-host=""
              className="signup-glass-mode-pill"
            >
              <GlassLayer
                material="clear"
                tint={0.14}
                blur={0.32}
                pull={false}
                except=".signup-glass-mode-track"
                optics={TAB_ACTIVE_OPTICS}
              />
            </div>

            {AUTH_MODES.map((tab) => {
              const selected = activeMode === tab.value;
              return (
                <button
                  key={tab.value}
                  ref={(el) => {
                    tabRefs.current[tab.value] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    onSelectMode(tab.value);
                  }}
                  className={`signup-glass-mode-tab ${selected ? 'is-selected' : ''}`}
                >
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <span className="signup-topbar-spacer" aria-hidden="true" />
        )}
      </div>
    </header>
  );
}
