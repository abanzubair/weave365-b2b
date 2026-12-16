import React from 'react';
import { ChevronRight } from './icons.jsx';
import { siteUrl } from '../config.js';

/**
 * Premium Unified Breadcrumb navigation component with integrated JSON-LD schema.
 * 
 * @param {Object} props
 * @param {Array} props.items - Array of trail elements e.g. [{ name: 'Home', url: '/', route: 'home' }]
 * @param {Function} [props.navigate] - Optional router callback
 * @param {string} [props.className] - Optional extra class names
 * @param {boolean} [props.contained] - Optional flag to add horizontal container padding
 */
export function Breadcrumb({ items, navigate, className = '', contained = false, emitSchema = true }) {
  if (!items || items.length === 0) return null;

  // Construct structured data schema
  const schemaData = emitSchema ? {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": items.map((item, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": item.name,
      "item": item.url ? (item.url.startsWith('http') ? item.url : `${siteUrl}${item.url.startsWith('/') ? '' : '/'}${item.url}`) : `${siteUrl}/`
    }))
  } : null;

  return (
    <>
      {schemaData && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
        />
      )}
      <nav 
        className={`premium-breadcrumb ${contained ? 'contained' : ''} ${className}`.trim()} 
        aria-label="Breadcrumb"
      >
        <ol className="breadcrumb-list">
          {items.map((item, index) => {
            const isLast = index === items.length - 1;
            
            return (
              <li key={index} className={`breadcrumb-item ${isLast ? 'active' : ''}`}>
                {isLast ? (
                  <span className="breadcrumb-current" aria-current="page">{item.name}</span>
                ) : item.onClick ? (
                  <button onClick={item.onClick} className="breadcrumb-link-btn" type="button">
                    {item.name}
                  </button>
                ) : item.url ? (
                  <a
                    href={item.url}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
                        return;
                      }
                      if (navigate && !item.url.startsWith('http')) {
                        e.preventDefault();
                        if (item.route) {
                          navigate(item.route, item.routeVal, item.routeSlug, item.routeOptions);
                        } else {
                          const routeSlug = item.url.replace(/^\/+/, '') || 'home';
                          navigate(routeSlug);
                        }
                      }
                    }}
                    className="breadcrumb-link"
                  >
                    {item.name}
                  </a>
                ) : (
                  <span className="breadcrumb-text">{item.name}</span>
                )}
                {!isLast && (
                  <span className="breadcrumb-separator" aria-hidden="true">
                    <ChevronRight size={10} className="breadcrumb-chevron" strokeWidth={2.2} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
}

export default Breadcrumb;
