/**
 * @file CountrySelector.jsx
 * @description Country code selector with dropdown of all existing countries.
 * Placed after search icon on desktop. Includes search filter and store synchronization.
 */

import { useState, useRef, useEffect, useMemo } from 'react';
import { useCountryCurrency } from '../store/useCountryCurrency.js';
import { ChevronDown, Check, Globe, Search, X } from './icons.jsx';
import 'flag-icons/css/flag-icons.min.css';
import '../styles/countrySelector.css';

export function CountrySelector({ variant = 'desktop', onClose = null }) {
  const { currentCountry, countries, setCountry } = useCountryCurrency();

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alignRight, setAlignRight] = useState(false);
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);

  // Focus search input and adjust horizontal alignment when dropdown opens
  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      if (variant !== 'mobile' && dropdownRef.current) {
        const rect = dropdownRef.current.getBoundingClientRect();
        setAlignRight(rect.left + 320 > window.innerWidth - 8);
      }
      setTimeout(() => {
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }, 50);
    }
  }, [isOpen, variant]);

  // Handle outside click & escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    if (variant !== 'mobile') {
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      if (variant !== 'mobile') {
        document.removeEventListener('keydown', handleKeyDown);
      }
    };
  }, [isOpen, variant]);

  const enabledCountries = useMemo(() => {
    return countries.filter((c) => c && c.enabled === true);
  }, [countries]);

  const filteredCountries = useMemo(() => {
    if (!searchQuery.trim()) return enabledCountries;
    const q = searchQuery.toLowerCase().trim();
    return enabledCountries.filter((c) => {
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.currency && c.currency.toLowerCase().includes(q))
      );
    });
  }, [enabledCountries, searchQuery]);

  const formatCurrencyDisplay = (c) => {
    if (!c) return '';
    const code = c.currency || '';
    const symbol = c.currencySymbol || '';
    if (!symbol || symbol === code) {
      return code;
    }
    return `${code} (${symbol})`;
  };

  const handleSelectCountry = (country) => {
    setCountry(country.code, true);
    setIsOpen(false);
    if (variant === 'mobile' && typeof onClose === 'function') {
      onClose();
    }
  };

  // ---------------------------------------------------------
  // 1. MOBILE VARIANT (Compact pill + pop-up picker inside MobileMenu dock)
  // ---------------------------------------------------------
  if (variant === 'mobile') {
    return (
      <div className={`mobile-country-picker ${isOpen ? 'is-open' : ''}`} ref={dropdownRef}>
        <button
          type="button"
          className={`mobile-country-pill-btn ${isOpen ? 'is-open' : ''}`}
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label="Change country or currency"
          suppressHydrationWarning
        >
          <span
            className={`curr-pill-flag fi fi-${String(currentCountry?.code || 'IN').trim().toLowerCase()}`}
            aria-hidden="true"
          />
          <span className="mobile-country-pill-code">{currentCountry?.code || 'IN'}</span>
          <span className="mobile-country-pill-curr">{currentCountry?.currency || 'INR'}</span>
          <ChevronDown
            size={14}
            className={`mobile-country-pill-chevron ${isOpen ? 'rotated' : ''}`}
          />
        </button>

        {isOpen && (
          <div className="mobile-country-popover" role="region" aria-label="Select country and currency">
            <div className="country-search-wrapper mobile-country-search">
              <Search size={14} className="country-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="country-search-input"
                placeholder="Search country or currency..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="country-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <div className="mobile-country-list">
              {filteredCountries.length === 0 ? (
                <div className="country-dropdown-empty">No matching countries found</div>
              ) : (
                filteredCountries.map((country) => {
                  const isSelected = country.code === currentCountry?.code;
                  return (
                    <button
                      key={country.code}
                      type="button"
                      className={`mobile-country-option ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => handleSelectCountry(country)}
                    >
                      <span
                        className={`country-item-flag fi fi-${String(country.code || '').trim().toLowerCase()}`}
                        aria-hidden="true"
                      />
                      <span className="country-item-name">{country.name}</span>
                      <span className="country-subitem-curr">
                        {formatCurrencyDisplay(country)}
                      </span>
                      <span className="mobile-country-check" aria-hidden="true">
                        {isSelected && <Check size={15} strokeWidth={2.2} />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------
  // 2. DESKTOP VARIANT (Placed right after search icon in SiteHeader.jsx)
  // ---------------------------------------------------------
  return (
    <div className="country-selector-wrapper" ref={dropdownRef}>
      <button
        type="button"
        className={`country-selector-trigger ${isOpen ? 'is-open' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        title={`Country: ${currentCountry?.name || 'India'} (${currentCountry?.code || 'IN'}) · Currency: ${currentCountry?.currency || 'INR'}`}
        suppressHydrationWarning
      >
        <span
          className={`country-trigger-flag fi fi-${String(currentCountry?.code || 'IN').trim().toLowerCase()}`}
          aria-hidden="true"
          suppressHydrationWarning
        />
        <span className="country-trigger-code" suppressHydrationWarning>
          {currentCountry?.code || 'IN'}
        </span>
        <ChevronDown
          size={11}
          className={`country-trigger-chevron ${isOpen ? 'rotated' : ''}`}
        />
      </button>

      {isOpen && (
        <div className={`country-dropdown-menu ${alignRight ? 'is-align-right' : ''}`} role="listbox">
          <ul className="country-dropdown-list">
            {enabledCountries.length === 0 ? (
              <li className="country-dropdown-empty">No matching countries found</li>
            ) : (
              enabledCountries.map((country) => {
                const isSelected = country.code === currentCountry?.code;
                return (
                  <li key={country.code} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      className={`country-dropdown-item ${isSelected ? 'is-selected' : ''}`}
                      onClick={() => handleSelectCountry(country)}
                    >
                      <span className="country-item-left">
                        <span
                          className={`country-item-flag fi fi-${String(country.code || '').trim().toLowerCase()}`}
                          aria-hidden="true"
                        />
                        <span className="country-item-code">{country.code}</span>
                        <span className="country-item-name">{country.name}</span>
                        <span className="country-item-currency">
                          {formatCurrencyDisplay(country)}
                        </span>
                      </span>
                      <span className="country-item-check" aria-hidden="true">
                        {isSelected && <Check size={14} strokeWidth={2.2} />}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
