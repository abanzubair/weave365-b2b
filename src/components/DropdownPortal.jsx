'use client';

/**
 * DropdownPortal Component
 * Renders dropdown menus via React portal into document.body using fixed positioning
 * anchored to `anchorRef`. Portaling outside `.site-header` escapes the header's
 * backdrop-filter root so Chrome genuinely blurs page content behind the dropdown.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const VIEWPORT_MARGIN = 16;
const TRIGGER_OFFSET_Y = 12;

export function DropdownPortal({
  isOpen,
  children,
  className = 'dropdown-menu',
  anchorRef,
  align = 'right',
  ...props
}) {
  const portalRef = useRef(null);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useLayoutEffect(() => {
    if (!isOpen || !mounted) {
      setCoords(null);
      return;
    }

    const updatePosition = () => {
      const anchor = anchorRef?.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const panelEl = portalRef.current;
      const panelWidth = panelEl?.offsetWidth || 0;
      const vw = window.innerWidth;

      const top = Math.round(rect.bottom + TRIGGER_OFFSET_Y);
      let left;

      if (align === 'left') {
        left = rect.left;
      } else if (align === 'center') {
        left = rect.left + rect.width / 2 - panelWidth / 2;
      } else {
        left = rect.right - panelWidth;
      }

      if (panelWidth > 0) {
        left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - panelWidth - VIEWPORT_MARGIN));
      } else {
        left = Math.max(VIEWPORT_MARGIN, left);
      }

      setCoords({ top, left: Math.round(left) });
    };

    updatePosition();
    // Second pass after layout/fonts settle so measured width is exact
    const rafId = requestAnimationFrame(updatePosition);

    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, { capture: true });
    };
  }, [isOpen, mounted, anchorRef, align]);

  if (!isOpen || !mounted) return null;

  const isSplit = typeof className === 'string' && className.includes('nav-split-dropdown');
  const originX = align === 'left' ? 'left' : align === 'center' ? 'center' : 'right';

  const portalStyle = {
    position: 'fixed',
    top: coords ? `${coords.top}px` : '0px',
    left: coords ? `${coords.left}px` : '0px',
    right: 'auto',
    bottom: 'auto',
    transform: 'none',
    transformOrigin: `top ${originX}`,
    visibility: coords ? 'visible' : 'hidden',
    ...props.style,
  };

  return createPortal(
    <div
      {...props}
      ref={portalRef}
      data-dropdown-portal="true"
      className={`${className}${isSplit ? ' is-portaled' : ''}`}
      style={portalStyle}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body
  );
}
