'use client';

import { useEffect } from 'react';
import { AlertTriangle, RefreshCw, Mail } from '../src/components/icons.jsx';
import { storeConfig } from '../src/config.js';

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    console.error('Page error caught:', error);
  }, [error]);

  const errorMsg = error?.stack || error?.toString() || 'No stack trace available';
  const email = storeConfig?.email || 'weave365@gmail.com';
  const subject = `Weave365 Error Report: ${error?.toString().slice(0, 50) || 'Component Crash'}`;
  const body = `Hello Weave365 Support Team,\n\nI encountered an error while browsing Weave365.\n\nError Details:\n---------------------------------------------\n${errorMsg}\n\nPage URL:\n${typeof window !== 'undefined' ? window.location.href : 'Unknown'}\n\nUser Agent:\n${typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown'}\n---------------------------------------------\n\nPlease look into this issue.`;
  const mailtoUrl = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem',
      textAlign: 'center',
      backgroundColor: 'var(--color-bg-surface)',
      border: '1px solid var(--color-border-subtle)',
      borderRadius: '8px',
      margin: '2rem auto',
      maxWidth: '600px',
      boxShadow: 'var(--shadow-sm)'
    }}>
      <AlertTriangle size={48} color="var(--color-danger)" style={{ marginBottom: '1rem' }} />
      <h2 style={{ marginBottom: '0.5rem', color: 'var(--slate-800)' }}>Something went wrong.</h2>
      <p style={{ color: 'var(--color-text-muted)', marginBottom: '1.5rem' }}>
        We&apos;re sorry, but an unexpected error occurred while rendering this page.
      </p>
      <div style={{
        backgroundColor: 'var(--color-danger-soft)',
        color: 'var(--color-danger-text)',
        padding: '1rem',
        borderRadius: '4px',
        marginBottom: '1.5rem',
        width: '100%',
        overflowX: 'auto',
        textAlign: 'left',
        fontSize: 'var(--small-size)',
        fontWeight: 'var(--fw-small)',
        fontFamily: 'monospace'
      }}>
        <strong>{error?.toString()}</strong>
      </div>
      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          onClick={() => (reset ? reset() : window.location.reload())}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.5rem',
            backgroundColor: 'var(--neutral-950)',
            color: 'var(--neutral-0)',
            border: 'none',
            borderRadius: 'var(--radius-btn)',
            cursor: 'pointer',
            fontSize: 'var(--button-size)',
            fontWeight: 'var(--button-weight)'
          }}
        >
          <RefreshCw size={16} />
          Try Again
        </button>
        <a
          href={mailtoUrl}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.75rem 1.5rem',
            backgroundColor: 'transparent',
            color: 'var(--gold-dark)',
            border: '1px solid var(--gold-dark)',
            borderRadius: 'var(--radius-btn)',
            cursor: 'pointer',
            fontSize: 'var(--button-size)',
            fontWeight: 'var(--button-weight)',
            textDecoration: 'none',
            transition: 'all 0.2s ease'
          }}
        >
          <Mail size={16} />
          Report Error
        </a>
      </div>
    </div>
  );
}
