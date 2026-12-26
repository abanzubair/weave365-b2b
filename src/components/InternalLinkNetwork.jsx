/**
 * @file InternalLinkNetwork.jsx
 * @description A fully customizable B2B Sourcing and Heritage Directory component rendered at the bottom
 * of the page. Maps the internal linking network dynamically based on Admin Panel configuration to establish
 * topical authority and SEO crawlability for search engines like Google.
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Compass,
  Grid,
  BookOpen,
  Briefcase,
  Layers,
  ShoppingBag,
  Tag,
  Globe,
  Link as LinkIcon,
  FileText,
  Star,
  Award,
  HelpCircle,
  Package
} from './icons.jsx';
import {
  getDirectoryConfigLocal,
  fetchDirectoryConfigRemote,
  DIRECTORY_STORAGE_KEY,
  DIRECTORY_UPDATED_EVENT,
  DEFAULT_DIRECTORY_CONFIG
} from '../utils/directoryService.js';
import { getCategorySlug } from '../config.js';

const DIRECTORY_CACHE_TS_KEY = `${DIRECTORY_STORAGE_KEY}_ts`;
const DIRECTORY_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

function isLocalDirectoryCacheFresh() {
  if (typeof window === 'undefined') return false;
  try {
    const rawConfig = localStorage.getItem(DIRECTORY_STORAGE_KEY);
    if (!rawConfig) return false;
    const parsed = JSON.parse(rawConfig);
    if (!parsed || !Array.isArray(parsed.columns)) return false;

    const rawTs = localStorage.getItem(DIRECTORY_CACHE_TS_KEY);
    if (!rawTs) return false;
    const fetchedAt = Number(rawTs);
    return Number.isFinite(fetchedAt) && Date.now() - fetchedAt < DIRECTORY_CACHE_TTL_MS;
  } catch {
    return false;
  }
}

function markLocalDirectoryCacheFresh() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DIRECTORY_CACHE_TS_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

const ICON_MAP = {
  Compass,
  Grid,
  BookOpen,
  Briefcase,
  Layers,
  ShoppingBag,
  Tag,
  Globe,
  Link: LinkIcon,
  FileText,
  Star,
  Award,
  HelpCircle,
  Package
};

export function DynamicIcon({ name, size = 18, className = 'col-icon' }) {
  const IconComp = ICON_MAP[name] || Compass;
  return <IconComp size={size} className={className} />;
}

const CORE_COLLECTION_LINKS = [
  { label: 'Pure Handloom Banarasi Silk Sarees', type: 'route', target: 'pure-handloom-banarasi-silk-sarees', path: '/pure-handloom-banarasi-silk-sarees' },
  { label: 'Katan Silk Sarees', type: 'route', target: 'katan-silk-sarees', path: '/katan-silk-sarees' },
  { label: 'Organza Banarasi Sarees', type: 'route', target: 'organza-banarasi-sarees', path: '/organza-banarasi-sarees' },
];

function ensureCoreCollectionLinks(columns) {
  if (!Array.isArray(columns) || columns.length === 0) return columns;
  const existingPaths = new Set();
  columns.forEach((col) => {
    (col?.links || []).forEach((link) => {
      if (link?.path) existingPaths.add(String(link.path).toLowerCase());
      if (link?.target) existingPaths.add(`/${String(link.target).replace(/^\//, '').toLowerCase()}`);
    });
  });

  const missing = CORE_COLLECTION_LINKS.filter((link) => !existingPaths.has(link.path.toLowerCase()));
  if (missing.length === 0) return columns;

  const targetIdx = columns.findIndex((col) => col?.id === 'col_craft');
  const insertIdx = targetIdx >= 0 ? targetIdx : columns.length - 1;

  return columns.map((col, idx) => {
    if (idx !== insertIdx) return col;
    return {
      ...col,
      links: [...(col.links || []), ...missing],
    };
  });
}

export function InternalLinkNetwork({ navigate, setCategory, initialConfig }) {
  const [config, setConfig] = useState(() => initialConfig || DEFAULT_DIRECTORY_CONFIG);

  useEffect(() => {
    let isMounted = true;
    let timer;
    let idleId;

    // 1. Use SSR initialConfig when provided; otherwise hydrate from local cache
    if (initialConfig) {
      setConfig(initialConfig);
    } else {
      const cached = getDirectoryConfigLocal();
      if (cached) {
        setConfig(cached);
      }

      // 2. Fetch remote config in background only when initialConfig is missing and local cache is stale/absent
      if (!isLocalDirectoryCacheFresh()) {
        timer = setTimeout(() => {
          const runFetch = () => {
            void fetchDirectoryConfigRemote().then((remoteData) => {
              if (!isMounted || !remoteData) return;
              setConfig((prev) => (JSON.stringify(prev) !== JSON.stringify(remoteData) ? remoteData : prev));
              markLocalDirectoryCacheFresh();
            });
          };
          if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            idleId = window.requestIdleCallback(runFetch, { timeout: 15000 });
          } else {
            runFetch();
          }
        }, 1000);
      }
    }

    // 3. Listen for Admin Panel instant updates
    const handleUpdate = (e) => {
      const nextData = e.detail || getDirectoryConfigLocal();
      if (nextData) {
        setConfig(nextData);
        markLocalDirectoryCacheFresh();
      }
    };

    window.addEventListener(DIRECTORY_UPDATED_EVENT, handleUpdate);
    return () => {
      isMounted = false;
      if (timer) clearTimeout(timer);
      if (idleId && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      window.removeEventListener(DIRECTORY_UPDATED_EVENT, handleUpdate);
    };
  }, [initialConfig]);

  const getHref = (link) => {
    if (link.path) {
      const rawPath = String(link.path).trim();
      if (/^https?:\/\//i.test(rawPath) || rawPath.startsWith('#')) return rawPath;
      return `/${rawPath.replace(/^\/+/, '')}`;
    }
    if (link.type === 'category') {
      const slug = getCategorySlug(link.target || '');
      return slug ? `/${slug}` : `/catalogue?category=${encodeURIComponent(link.target || '')}`;
    }
    if (link.type === 'blog-guide') return `/blog/${String(link.target || '').replace(/^\/+/, '')}`;
    if (link.type === 'custom_url') return link.target || link.path || '#';
    return link.target ? `/${String(link.target).replace(/^\/+/, '')}` : '#';
  };

  const handleLinkClick = (e, link, href) => {
    // Allow middle click, Cmd+Click, Ctrl+Click to open in new tab naturally for SEO & UX
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;

    const targetRoute = link.type;
    const param = String(link.target || '').trim().replace(/^\/+/, '');

    if (targetRoute === 'category') {
      if (typeof navigate !== 'function' && !setCategory) return;
      e.preventDefault();
      const slug = getCategorySlug(param);
      if (slug) {
        navigate(slug);
      } else if (setCategory) {
        setCategory(param);
      } else {
        navigate('catalogue');
      }
    } else if (targetRoute === 'blog-guide') {
      if (typeof navigate !== 'function') return;
      e.preventDefault();
      navigate('blog', param);
    } else if (targetRoute === 'custom_url') {
      if (href && /^https?:\/\//i.test(href)) {
        // Let normal browser link navigation handle external URLs
        return;
      }
      e.preventDefault();
      if (href && href !== '#') window.location.href = href;
    } else {
      // Standard route links (e.g. /wholesale/products) navigate cleanly via Next.js <Link>
      if (href && href.startsWith('/') && !href.startsWith('//')) {
        return;
      }
      if (typeof navigate !== 'function') return;
      e.preventDefault();
      navigate(param || String(link.path || '').replace(/^\/+/, '') || 'home');
    }
  };

  return (
    <section className="internal-link-network" aria-label="B2B Sourcing & Heritage Directory">
      <div className="directory-container">
        {config.title && (
          <div className="directory-header">
            {config.kicker && config.kicker.trim().toUpperCase() !== 'HOW WEAVE 365 WORKS FOR YOU' && (
              <span className="directory-kicker">{config.kicker}</span>
            )}
            <h2 className="directory-title">{config.title}</h2>
          </div>
        )}

        <div className="directory-grid">
          {ensureCoreCollectionLinks(config.columns)?.map((col, colIdx) => (
            <div className="directory-col" key={col.id || colIdx}>
              <div className="col-header">
                <DynamicIcon name={col.icon} size={18} />
                <h3>{col.title}</h3>
              </div>
              <nav aria-label={`${col.title} Directory`}>
                <ul>
                  {col.links && col.links.map((item, idx) => {
                    const href = getHref(item);
                    const isInternalRoute = href.startsWith('/') && !href.startsWith('//') && item.type !== 'custom_url';
                    return (
                      <li key={idx}>
                        {isInternalRoute ? (
                          <Link
                            href={href}
                            onClick={(e) => handleLinkClick(e, item, href)}
                            title={item.label}
                          >
                            {item.label}
                          </Link>
                        ) : (
                          <a
                            href={href}
                            onClick={(e) => handleLinkClick(e, item, href)}
                            title={item.label}
                          >
                            {item.label}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
