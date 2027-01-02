import React, { useEffect, useRef } from 'react';
import '../styles/legal.css';
import { FileText, Truck, RotateCcw, ShieldCheck, CreditCard, ShieldAlert, HelpCircle } from './icons.jsx';

export function LegalSidebar({ activeTab, navigate }) {
  const menuRef = useRef(null);
  const activeBtnRef = useRef(null);

  useEffect(() => {
    const centerActiveTab = () => {
      const menu = menuRef.current;
      const btn = activeBtnRef.current;
      if (!menu || !btn || menu.scrollWidth <= menu.clientWidth) return;
      const menuRect = menu.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const delta = btnRect.left - menuRect.left - (menuRect.width - btnRect.width) / 2;
      menu.scrollLeft = Math.max(0, menu.scrollLeft + delta);
    };

    const raf = window.requestAnimationFrame(centerActiveTab);
    window.addEventListener('load', centerActiveTab, { once: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('load', centerActiveTab);
    };
  }, [activeTab]);
  const menuItems = [
    { id: 'terms-conditions', label: 'Terms & Conditions', path: 'terms-conditions', icon: FileText },
    { id: 'shipping-delivery', label: 'Shipping & Delivery', path: 'shipping-delivery', icon: Truck },
    { id: 'returns-cancellation', label: 'Returns & Cancellation', path: 'returns-cancellation', icon: RotateCcw },
    { id: 'privacy-security', label: 'Privacy & Security', path: 'privacy-security', icon: ShieldCheck },
    { id: 'payment-policy', label: 'Payment Policies', path: 'payment-policy', icon: CreditCard },
    { id: 'disclaimer', label: 'Disclaimer', path: 'disclaimer', icon: ShieldAlert },
    { id: 'reseller-faqs', label: 'Reseller FAQs', path: 'reseller-faqs', icon: HelpCircle },
  ];

  return (
    <nav className="legal-sidebar" aria-label="Legal documents index">
      <div className="legal-sidebar-header">
        <span className="legal-sidebar-kicker">Information Desk</span>
      </div>
      <div className="legal-sidebar-menu" ref={menuRef}>
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              ref={isActive ? activeBtnRef : undefined}
              className={`legal-menu-btn ${isActive ? 'active' : ''}`}
              onClick={() => navigate(item.path)}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={15} className="legal-menu-icon" />
              <span className="legal-menu-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
