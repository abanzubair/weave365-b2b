import React, { useState } from 'react';
import { ChevronDown, Search } from '../components/icons.jsx';
import { LegalSidebar } from '../components/LegalSidebar.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { RESELLER_FAQS } from '../data/landingFaqs.js';

export function ResellerFaqsPage({ navigate }) {
  const [openFaq, setOpenFaq] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const toggleFaq = (index) => {
    setOpenFaq(openFaq === index ? null : index);
  };

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, []);

  const allFaqs = RESELLER_FAQS;

  const filteredFaqs = searchQuery.trim()
    ? allFaqs.filter(
        (f) =>
          f.q.toLowerCase().includes(searchQuery.toLowerCase()) ||
          f.a.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allFaqs;

  return (
    <div className="legal-page-container reseller-faqs-page" data-page-id="reseller-faqs">
      <Breadcrumb items={[{ name: 'Home', url: '/', route: 'home' }, { name: 'Reseller FAQs' }]} navigate={navigate} />

      <div className="legal-layout">
        {/* Reusable Information Desk Sidebar */}
        <LegalSidebar activeTab="reseller-faqs" navigate={navigate} />

        {/* Content Card */}
        <article className="legal-content-card animate-fade-in">
          <div className="legal-brand-kicker">Weave 365 Partner Knowledge</div>
          <h1 className="legal-h1">Reseller FAQs</h1>
          <span className="legal-updated-date">Last Updated: 3 January 2027</span>

          <div className="legal-text-content">
            <p className="lead">
              Welcome to the Weave 365 Reseller &amp; Dropshipping Help Desk. Find clear answers about onboarding, order placement, white-label packaging, customer pricing, NDR/RTO responsibilities, and fulfillment operations.
            </p>

            <div className="w365-faq w365-faq--compact">
              {/* Quick Search */}
              <div className="w365-faq-search">
                <Search size={16} className="w365-faq-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="w365-faq-search-input"
                  placeholder="Search reseller questions..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* FAQ Accordion List */}
              <div className="w365-faq-list">
                {filteredFaqs.map((faq, index) => {
                  const isOpen = openFaq === index;
                  return (
                    <details
                      key={index}
                      className="w365-faq-item"
                      open={isOpen}
                      onClick={(e) => {
                        e.preventDefault();
                        toggleFaq(index);
                      }}
                    >
                      <summary className="w365-faq-trigger">
                        <span className="w365-faq-q-wrap">
                          <span className="w365-faq-num">{index + 1}.</span>
                          <span className="w365-faq-question">{faq.q}</span>
                        </span>
                        <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
                      </summary>
                      <div className="w365-faq-panel">
                        <div className="w365-faq-answer">
                          <p>{faq.a}</p>
                        </div>
                      </div>
                    </details>
                  );
                })}

                {filteredFaqs.length === 0 && (
                  <p className="w365-faq-empty">
                    No questions match "{searchQuery}". Please check your search term or contact our reseller support desk.
                  </p>
                )}
              </div>
            </div>

            <div className="legal-highlight-box" style={{ marginTop: '40px' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: 'var(--h5-size)', fontWeight: 'var(--fw-bold)', color: 'var(--ink)' }}>Need Dedicated Reseller Assistance?</h3>
              <p style={{ margin: 0, fontSize: 'var(--small-size)', fontWeight: 'var(--small-weight)', lineHeight: 'var(--leading-relaxed)' }}>
                For custom business inquiries, white-label catalogs, bulk sourcing agreements, or WhatsApp broadcast access, reach out through the official contact desk on weave365.com.
              </p>
              <p style={{ margin: '8px 0 0 0', fontSize: 'var(--caption-size)', fontWeight: 'var(--caption-weight)', color: 'var(--muted)' }}>
                Last Updated: 3 January 2027
              </p>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
