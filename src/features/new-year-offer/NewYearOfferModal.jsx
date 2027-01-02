'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { NewYearTicket } from './NewYearTicket.jsx';
import {
  NEW_YEAR_OFFER,
  isOfferEligibleRoute,
  isOfferExpired,
} from './newYearOffer.config.js';
import './newYearOffer.css';

async function copyTextToClipboard(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

function computeTicketWidth() {
  if (typeof window === 'undefined') return 560;
  return Math.max(296, Math.min(580, window.innerWidth - 36));
}

export function NewYearOfferModal({
  pathname = '/',
  isSuppressed = false,
}) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ticketWidth, setTicketWidth] = useState(560);
  const dialogRef = useRef(null);
  const copyTimerRef = useRef(null);

  const eligible =
    NEW_YEAR_OFFER.enabled &&
    !isOfferExpired() &&
    isOfferEligibleRoute(pathname);

  // Measure responsive ticket width
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const update = () => setTicketWidth(computeTicketWidth());
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // Reset dismissal on route change so every eligible page visit shows the ticket
  useEffect(() => {
    setDismissed(false);
  }, [pathname]);

  // Show popup gently after initial paint on eligible routes
  useEffect(() => {
    if (!eligible || isSuppressed || dismissed) {
      setOpen(false);
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setOpen(true);
    }, NEW_YEAR_OFFER.openDelayMs);

    return () => window.clearTimeout(timer);
  }, [eligible, isSuppressed, dismissed, pathname]);

  const handleClose = useCallback(() => {
    setDismissed(true);
    setOpen(false);
  }, []);

  const handleCopy = useCallback(async () => {
    const ok = await copyTextToClipboard(NEW_YEAR_OFFER.couponCode);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2600);
    }
  }, []);

  // Escape key & scroll lock while open
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      dialogRef.current?.focus();
    }, 60);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, handleClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!open) return null;

  return (
    <div
      className="nyo-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="nyo-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`${NEW_YEAR_OFFER.event}: ${NEW_YEAR_OFFER.headline} with code ${NEW_YEAR_OFFER.couponCode}. ${NEW_YEAR_OFFER.codLine}.`}
      >
        <NewYearTicket
          presenter={NEW_YEAR_OFFER.presenter}
          event={NEW_YEAR_OFFER.event}
          headline={NEW_YEAR_OFFER.headline}
          subline={NEW_YEAR_OFFER.subline}
          codLine={NEW_YEAR_OFFER.codLine}
          couponCode={NEW_YEAR_OFFER.couponCode}
          termsLine={NEW_YEAR_OFFER.termsLine}
          stubText={NEW_YEAR_OFFER.stubText}
          watermark={NEW_YEAR_OFFER.watermark}
          width={ticketWidth}
          copied={copied}
          onCopyCode={handleCopy}
        />
      </div>
    </div>
  );
}

export default NewYearOfferModal;
