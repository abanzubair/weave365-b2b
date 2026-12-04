/**
 * @file SellerLandingPage.jsx
 * @description Dedicated Landing View for Varanasi Saree & Suit Weavers, Manufacturers, and Stockists.
 * Impeccable cardless design: zero nested cards, zero left borders, pure luxury hairline ledgers.
 *
 * @module views/SellerLandingPage
 * @param {Object} props
 * @param {Function} [props.navigate] - Next.js router transition callback
 * @param {Function} [props.openAuth] - Auth/signup modal callback fallback
 */

import React, { useState } from 'react';
import { 
  ArrowRight, 
  ChevronDown, 
  MapPin,
  MessageCircle,
  Phone,
  Share2
} from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { assetSrc } from '../utils/assetSrc.js';
import '../styles/sellerLandingPage.css';

const HERO_IMAGE_URL = 'https://assets.weave365.com/assets/banner/sellersHero.webp';
const WHATSAPP_WEAVER_DESK_URL =
  'https://wa.me/919919101369?text=Hello%20Weave%20365%20team%2C%20main%20Varanasi%20se%20Banarasi%20sarees%2Fsuits%20supply%20karna%20chahta%20hoon.%20Onboarding%20details%20share%20kijiye.';
const VARANASI_HUB_MAP_URL =
  'https://www.google.com/maps/search/?api=1&query=Weave+365+Chhattatale+Govindpura+Chowk+Varanasi+Uttar+Pradesh';
const WHATSAPP_SHARE_URL =
  'https://wa.me/?text=Varanasi%20ke%20bunkars%2C%20master%20weavers%20aur%20Banarasi%20saree%20suppliers%20ke%20liye%20Weave%20365%20%E2%80%94%20Free%20registration%2C%20zero%20marketplace%20returns%2C%202-day%20post-delivery%20payout%3A%20https%3A%2F%2Fwww.weave365.com%2Fsell-banarasi-sarees';

export function SellerLandingPage({ navigate, openAuth }) {
  const [openFaq, setOpenFaq] = useState(null);

  const toggleFaq = (index) => {
    setOpenFaq(prev => (prev === index ? null : index));
  };

  const handleSellerSignup = () => {
    if (navigate) {
      navigate('signup', 'partner');
    } else if (openAuth) {
      openAuth();
    }
  };

  const scrollToFaqs = (e) => {
    if (e) e.preventDefault();
    const el = document.getElementById('faqs');
    if (el) {
      const headerOffset = 85;
      const elementPosition = el.getBoundingClientRect().top;
      const currentScroll = window.scrollY || window.pageYOffset || 0;
      const offsetPosition = elementPosition + currentScroll - headerOffset;
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', '#faqs');
      }
    }
  };

  // Section 1b: Quick Fact Ledger (Unboxed 4-Column Strip)
  const quickFacts = [
    {
      label: 'Registration Fee',
      value: '₹0 · No Monthly Fee'
    },
    {
      label: 'Payout Cycle',
      value: '2 Days Post-Delivery · Direct Bank'
    },
    {
      label: 'Dispatch Window',
      value: '3 Days to Varanasi Hub'
    },
    {
      label: 'Local Varanasi Hub',
      value: 'Chhattatale, Govindpura, Chowk, Varanasi'
    }
  ];

  // Section 2b: Varanasi Weaving Clusters & Artisans (Rank Priority Order)
  const varanasiClusters = [
    'Madanpura',
    'Pilikothi',
    'Bajardiha',
    'Lallapura',
    'Lohta',
    'Alaipura',
    'Jaitpura',
    'Badi Bazar',
    'Nati Imli',
    'Bunkar Colony',
    'Kotwa',
    'Ramnagar',
    'Rasoolpura',
    'Sarai Mohana',
    'Chittanpura',
    'Sariyan (Saraiya)',
    'Cholapur',
    'Chiragaon (Chiraigaon)',
    'Nakhi Ghat',
    'Ashfaque Nagar',
    'Ashapur',
    'Philkhana',
    'Sarai Nandan'
  ];

  const heritageCrafts = [
    'Katan Silk',
    'Kadhwa',
    'Meenakari',
    'Kora Organza',
    'Khaddi Georgette',
    'Tanchoi',
    'Jangla',
    'Shikargah',
    'Fekwa (Cutwork)',
    'Rangkat',
    'Brocade / Kinkhab',
    'Jamawar',
    'Jamdani',
    'Tilfi Jaal',
    'Tissue Silk',
    'Chiniya Silk',
    'Chanderi Silk',
    'Mashru Silk',
    'Muga Silk',
    'Tussar Silk',
    'Dupion Silk',
    'Cotton Silk',
    'Soft Silk',
    'Pure Zari',
    'Tested Zari',
    'Handloom',
    'Semi-Handloom',
    'Powerloom',
    'GI-Tagged (GI No. 99)',
    'Handloom Mark',
    'Silk Mark'
  ];

  // Section 4b: Comparison Ledger
  const comparisonRows = [
    {
      parameter: 'Listing & Ad Fees',
      weave365: '₹0 Free Listing · Zero Paid Promotion Fees',
      brokers: '2% – 10% Brokerage & Margin Cuts',
      marketplaces: '15% – 28% Commission + Mandatory Ad Spend'
    },
    {
      parameter: 'Returns, NDR & RTO',
      weave365: 'Handled by Weave 365 · Zero Change-of-Mind Returns & RTO',
      brokers: 'Unsold Stock & Disputes Returned to Weaver',
      marketplaces: '18% – 35% Reverse Returns, RTO & Penalty Deductions'
    },
    {
      parameter: 'Payment Cycle',
      weave365: '2 Days Post-Delivery Direct Bank Payout',
      brokers: '30 – 90 Days Credit Cycle & Follow-Ups',
      marketplaces: '14 – 30 Days Hold + Settlement Deductions'
    },
    {
      parameter: 'Catalog Support',
      weave365: 'Free Cataloging — Share Photos & Specs via WhatsApp',
      brokers: 'Manual Sample Visits Only',
      marketplaces: 'Complex DIY Portal & Studio Shoot Costs'
    },
    {
      parameter: 'Buyer Reach',
      weave365: 'Pan-India & Worldwide B2B, Boutique & Export Buyers',
      brokers: 'Limited to Local Mandi & Few Regular Dealers',
      marketplaces: 'Price-War Retail Crowd Only (No B2B Sourcing)'
    }
  ];

  // Section 3: Why Supply to & Sell Through Weave 365?
  const pillars = [
    {
      title: 'Direct Loom-Gate Rate — Zero Middleman Brokerage',
      desc: 'Apni Banarasi saree, suit, lehenga aur dupatta collections seedhe verified buyers tak pahunchaiye—local brokers ya middlemen ko bina brokerage diye.'
    },
    {
      title: '2 Din Mein Direct Bank Payout (No 60-Day Udhaar)',
      desc: 'Order successfully deliver hone ke 2 din baad aapka payment seedhe aapke bank account mein clear hota hai—bina 30–90 din ke udhaar ya hidden deductions ke.'
    },
    {
      title: 'India & 25+ Countries Tak Reach — Bina Export Paperwork Ke',
      desc: 'Aapki collection Pan-India boutiques, wholesalers, retailers aur 25+ countries ke international buyers ke saamne place hoti hai—export documentation Weave 365 sambhalta hai.'
    },
    {
      title: 'Zero Change-of-Mind Returns, NDR & RTO Tension',
      desc: 'Customer change-of-mind returns, cancellations, NDR aur RTO Weave 365 handle karta hai—aapko consumer marketplace listing ya portal manage nahi karna padta.'
    },
    {
      title: 'Free Cataloging & Digital Showcase via WhatsApp',
      desc: 'Sirf apne products ki photos, weave specifications aur wholesale price WhatsApp par share kijiye—professional cataloging aur online showcase hum karte hain.'
    },
    {
      title: 'Year-Round Repeat Orders — Apne Existing Business Ke Saath',
      desc: 'Apne local customers aur offline business ko band kiye bina Weave 365 ko ek reliable wholesale aur repeat-order sourcing channel banaiye.'
    }
  ];

  // Section 4: Marketplace Selling se Pareshan Hain? items
  const marketplacePains = [
    {
      title: 'Return requests',
      desc: 'customer ko product pasand nahi aaya ya preference change ho gayi.'
    },
    {
      title: 'Cancellation pressure',
      desc: 'order confirm hone ke baad bhi cancellation aur operational follow-up.'
    },
    {
      title: 'NDR & RTO',
      desc: 'customer available nahi, address issue, refusal — aur order wapas.'
    },
    {
      title: 'After-Sales Management',
      desc: 'customer communication, claims aur delivery-related problems.'
    },
    {
      title: 'Marketplace Rules',
      desc: 'platform policies aur commercial deductions ke saath constantly adapt karna.'
    }
  ];

  // Section 5: Join Karne Ke Baad Kya Hoga?
  const onboardingSteps = [
    {
      title: '1. Register Your Business',
      desc: 'Apna naam, business details, location aur collection information submit kijiye.'
    },
    {
      title: '2. Share Your Collection',
      desc: 'Banarasi sarees, suits, lehengas, dupattas ya other Varanasi textile collections ke photos, specifications aur pricing details share kijiye.'
    },
    {
      title: '3. Collection Verification',
      desc: 'Our team product details, quality information aur sourcing credentials review karta hai.'
    },
    {
      title: '4. Professional Cataloging',
      desc: 'Approved products ko Weave 365 ki website par India aur International buyers ke liye professionally present kiya jata hai.'
    },
    {
      title: '5. Buyer Discovery',
      desc: 'Wholesalers, boutiques, retailers, resellers, exporters aur other business buyers aapki available collection discover kar sakte hain.'
    },
    {
      title: '6. Order & Fulfilment',
      desc: 'Approved commercial terms ke according order process, successfully delivery ke 2 din baad payment kiye jaate hain.'
    }
  ];

  // Section 6: Aap Kya Sell Kar Sakte Hain
  const categories = [
    {
      title: 'Banarasi Sarees',
      desc: 'Katan Silk, Khaddi Georgette, Kora Organza, Tissue, Tanchoi, Jangla, Kadwa, Rangkat, Shikargah aur Meenakari bridal collections.'
    },
    {
      title: 'Banarasi Suits & Dress Materials',
      desc: 'Pure Silk, Kora Organza, Brocade aur festive-wedding unstitched suit sets.'
    },
    {
      title: 'Banarasi Bridal Lehengas',
      desc: 'Handloom Kadwa, Zari-Meenakari, Kalidar aur semi-stitched bridal silk lehengas.'
    },
    {
      title: 'Silk Dupattas & Stoles',
      desc: 'Banarasi zari, Meenakari aur woven silk dupattas for boutiques and ethnic stores.'
    },
    {
      title: 'Banarasi, Mashru & Running Fabrics',
      desc: 'Katan, Cotton-Silk, Linen-Silk, Tussar-Silk aur Kimkhab brocade than fabrics designers ke liye.'
    },
    {
      title: 'Custom Loom & Bulk Weaving',
      desc: 'Buyers ke specific colours, zari motifs, patterns aur bulk production runs.'
    },
    {
      title: 'GI-Tagged & Private Label Supply',
      desc: 'GI-tagged (GI No. 99), Handloom Mark, Silk Mark aur white-label B2B sourcing collections.'
    }
  ];

  // Section 7: Connects with
  const buyerNetworkList = [
    {
      title: 'Bulk Wholesalers & Mandi Dealers',
      desc: 'Delhi (Chandni Chowk), Mumbai, Surat, Kolkata, Jaipur, Hyderabad aur Chennai ke wholesale saree buyers.'
    },
    {
      title: 'Bridal & Designer Boutiques',
      desc: 'Pan-India luxury bridal boutiques aur wedding trousseau stylists.'
    },
    {
      title: 'Saree Showrooms & Retail Stores',
      desc: 'Tier-1 aur Tier-2 shehron ke established ethnic showrooms aur retail stores.'
    },
    {
      title: 'Online Sellers & Resellers',
      desc: 'Verified WhatsApp, Instagram aur digital boutique sellers bina marketplace price war ke.'
    },
    {
      title: 'Export Buyers & NRI Importers',
      desc: 'USA, UK, UAE, Singapore, Canada aur 25+ countries ke international ethnic importers.'
    },
    {
      title: 'Fashion Brands & White-Label Buyers',
      desc: 'Designer labels jo direct Varanasi weavers se private-label aur custom runs source karte hain.'
    },
    {
      title: 'Corporate & Wedding Planners',
      desc: 'Destination weddings aur bulk festive gifting ke liye curated Banarasi orders.'
    }
  ];

  // Section 8: Varanasi Weavers & Suppliers Ke Liye B2B & B2C Model Kyun Behtar Hai?
  const modelBenefits = [
    {
      title: 'Focus on Weaving & Craft — Not Marketplace Rules',
      desc: 'Bina marketplace penalties, forced discounts ya policy deductions ke sirf authentic Banarasi weaving, zari quality aur production par dhyan dein.'
    },
    {
      title: 'Bulk Collections Instead of Single-Piece Chasing',
      desc: 'Ek-ek retail saree bechne ke bajay Pan-India wholesalers, boutiques aur showrooms se multi-piece aur repeat B2B orders paayein.'
    },
    {
      title: 'Built for Varanasi Bunkars, Karkhanedars & Societies',
      desc: 'Handloom kadwa, semi-handloom ya powerloom — multiple pieces, repeat sets aur custom loom production is direct model mein perfect fit hote hain.'
    },
    {
      title: 'Free Digital Catalog Without Portal Setup',
      desc: 'Bas WhatsApp (+91 9919101369) par photos aur rate bhejiye — hum aapke collection ko professional catalog mein ₹0 listing fee ke saath present karte hain.'
    },
    {
      title: 'Zero Brokerage & 2-Day Direct Bank Payout',
      desc: '30–90 din ke gaddi credit ya broker commission se azaadi — order delivery ke sirf 2 din baad seedha aapke bank account mein payment.'
    },
    {
      title: 'Expand Beyond Varanasi to 25+ Export Countries',
      desc: 'Madanpura, Pilikothi ya Chowk ki local mandi se aage badh kar Delhi, Mumbai, Bengaluru, Kolkata aur USA, UK, UAE ke verified buyers se judiye.'
    }
  ];

  // Section 10: Kya Weave 365 Varanasi Ke Weavers aur Suppliers Ke Liye Hai?
  const suitabilityList = [
    {
      title: 'Individual Weavers (Bunkars)',
      desc: 'Apna ready handloom, semi-handloom ya powerloom stock bina middleman ke seedha buyers tak pahunchayein.'
    },
    {
      title: 'Master Weavers (Grihastas / Karkhanedars)',
      desc: 'Multiple looms aur karigars manage karne wale master artisans jo direct Pan-India B2B buyers chahte hain.'
    },
    {
      title: 'Varanasi Weaving Clusters',
      desc: 'Madanpura, Pilikothi, Bajardiha, Lallapura, Lohta, Alaipura, Jaitpura, Kotwa aur Ramnagar ke loom units.'
    },
    {
      title: 'Handloom Co-operatives & Producer Companies',
      desc: 'Cluster societies jo authentic GI-tagged (GI No. 99), Handloom Mark aur Silk Mark weaves supply karti hain.'
    },
    {
      title: 'Banarasi Saree & Suit Manufacturers',
      desc: 'Katan, Kora Organza, Khaddi Georgette, Tissue, Suits aur Lehengas bulk mein produce karne wale factories.'
    },
    {
      title: 'Varanasi Gaddi, Stockists & Wholesalers',
      desc: 'Chowk, Kunj Gali aur Lakhi Chabutra ke suppliers jo apna local mandi network Pan-India expand karna chahte hain.'
    },
    {
      title: 'Custom Loom & Private-Label Producers',
      desc: 'Boutiques aur fashion brands ke bespoke colour, zari motif aur bulk production runs ke liye.'
    },
    {
      title: 'First-Time Online Suppliers',
      desc: 'Jinhe complex seller portals ya studio shoots nahi chahiye — sirf WhatsApp par photo bhejkar sell karein.'
    }
  ];

  // Section 11: Frequently Asked Questions
  const sellerFaqs = [
    {
      num: '01 -',
      q: 'Kya registration free hai?',
      a: 'Haan. Weave 365 par Seller registration bilkul free hai. Koi monthly ya yearly fee nahi hai.'
    },
    {
      num: '02 -',
      q: 'Kya mujhe apni poori collection Weave 365 par list karni hogi?',
      a: 'Nahi. Aapko apni poori collection list karne ki zaroorat nahi hai. Aap apne selected products hi Weave 365 par list kar sakte hain. Aap product ki photo aur details share kar dijiye. Baaki listing ka kaam hum kar lenge. Jitna product available hoga, utna hi aap sell kar sakte hain.'
    },
    {
      num: '03 -',
      q: 'Kya main saree ke saath suit, lehenga and dupatta bhi list kar sakta hoon?',
      a: 'Haan. Aap Banarasi Sarees ke saath Suits, Dupattas aur Lehengas bhi list kar sakte hain. Aap jo products sell karna chahte hain, unki photo aur details share karna hoga.'
    },
    {
      num: '04 -',
      q: 'Kya meri collection online catalog mein show hogi?',
      a: 'Haan. Aapke approved products Weave 365 ke online catalog mein show kiye jayenge. Aapko extra listing ya product promotion fee dene ki zaroorat nahi hai. Marketplace ki tarah apne products ko upar dikhane ke liye alag se paid promotion karna nahi padega. Aap product ki photos aur details share kijiye. Hum unhe catalog mein add karke customers ke liye available karenge. Aapka fayda: Aap apne products ko bina extra promotion fee ke India aur worldwide customers tak pahucha sakte hain. Agar aapke product ki price competitive hogi, to customers ke order aane ke chances bhi zyada honge. Weave 365 website customer demand aur price ke basis par products ko automatically promote karegi — iske liye aapko koi extra promotion fee nahi deni hogi.'
    },
    {
      num: '05 -',
      q: 'Kya mujhe marketplace ki tarah customer returns manage karne padenge?',
      a: 'Nahi. Customer return, cancellation ka kaam Weave 365 handle karega. Aapko sirf product ki quality check karke jo photo diya hai wahi product hamare warehouse tak bhejna hai. Product mein koi quality problem ya galat product ho, to uske liye alag claim process rahega.'
    },
    {
      num: '06 -',
      q: 'NDR aur RTO ka kya hoga?',
      a: 'NDR ke liye aap zimmedaar nahi honge. RTO ke rules order process karne se pehle clear kar diye jayenge. Aapko order lene se pehle saari terms aur zimmedari clearly bata di jayegi.'
    },
    {
      num: '07 -',
      q: 'GST ka kya hoga?',
      a: 'GST ka rule aapke business aur order ke hisaab se rahega. Weave 365 applicable transaction ka GST invoice provide karega. Aapke customer ko sale par GST ki zimmedari aapke business par ho sakti hai, jo aapke GST registration aur business setup par depend karegi.'
    },
    {
      num: '08 -',
      q: 'Kya main apna existing business bhi continue kar sakta hoon?',
      a: 'Haan. Aap apna existing business jaise chal raha hai waise hi continue kar sakte hain. Weave 365 ko aap extra business line ki tarah use kar sakte hain.'
    },
    {
      num: '09 -',
      q: 'Weave 365 par sell karna marketplace se kaise alag hai?',
      a: 'Weave 365 par seller ko sirf product list karke competition mein nahi chhod diya jata. Aapke approved products ko Weave 365 ke catalog mein customers ke liye available kiya jata hai. Aapko monthly fee ya paid promotion ke bina apne products showcase karne ka option milta hai. Aapka kaam product ki quality aur availability maintain karna hai. Baaki sales aur fulfilment ka process Weave 365 handle karta hai.'
    },
    {
      num: '10 -',
      q: 'Mujhe apne products Weave 365 ke through hi kyun sell karne chahiye?',
      a: 'Kyuki aapko apna alag online store banane aur customers lane ka poora burden nahi lena padta. Aap apne Banarasi products Weave 365 par list kijiye aur naye customers tak pahunchiye. Aap product ki quality check karke hamare warehouse tak product bhejiye; sales aur fulfilment Weave 365 handle karega. Isse aap apna existing business bhi continue kar sakte hain aur Weave 365 ko ek additional sales channel ke roop mein use kar sakte hain.'
    },
    {
      num: '11 -',
      q: 'Payment kab aur kaise milega?',
      a: 'Order successfully deliver hone ke 2 din baad aapka payment directly aapke bank account mein clear kar diya jata hai. Koi hidden marketplace deduction ya 60-din ka credit cycle nahi hota.'
    },
    {
      num: '12 -',
      q: 'Varanasi mein Weave 365 ka office ya warehouse kahan hai? Kya main milkar baat kar sakta hoon?',
      a: 'Haan. Weave 365 (Nexrize Ventures) ka registered office aur operations hub Varanasi (Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh) mein hi hai. Aap onboarding ya sample discussion ke liye +91 9919101369 par WhatsApp ya call karke appointment fix kar sakte hain.'
    },
    {
      num: '13 -',
      q: 'Kya chhote bunkar, master weavers ya weaving co-operatives bhi join kar sakte hain?',
      a: 'Bilkul. Chahe aap individual weaver/bunkar hon, master weaver (karkhanedar) hon, Madanpura, Lohta, Jaitpura ya Lallapura ka weaving cluster hon, ya registered handloom co-operative society — aap apni ready collection ya custom weaving capability ke saath free register kar sakte hain.'
    },
    {
      num: '14 -',
      q: 'Kya sirf pure handloom accept hota hai ya semi-handloom aur powerloom Banarasi bhi?',
      a: 'Weave 365 par pure handloom (Katan Silk, Kadhwa, Meenakari, Organza, Khaddi Georgette) ke saath-saath high-quality semi-handloom aur powerloom Banarasi sarees, suits, dupattas aur lehengas bhi accept kiye jaate hain — bas fabric aur weave ki sahi jaankari (accurate disclosure) zaroori hoti hai.'
    },
    {
      num: '15 -',
      q: 'Kya bina GST registration ke chhote weavers ya bunkar join kar sakte hain?',
      a: 'Haan. Agar aapke paas abhi GST registration nahi hai, to bhi aap free register kar sakte hain — signup form mein GST wale sawal par "No" select kijiye. Hamari Varanasi team aapko applicable billing aur onboarding terms par guide kar degi.'
    }
  ];

  return (
    <div className="seller-page-wrapper">
      {/* ==================================================================
          1. HERO BANNER (Standardized 2-Column Site Layout)
          ================================================================== */}
      <section className="seller-hero">
        <Breadcrumb 
          items={[
            { name: 'Home', url: '/', route: 'home' },
            { name: 'Sell Banarasi Sarees' }
          ]} 
          navigate={navigate} 
        />
        
        <div className="seller-hero-inner">
          <div className="seller-hero-content">
            <h1 className="seller-hero-title">
              <span className="seller-hero-line">Sell Banarasi Sarees &amp; Suits from Varanasi</span>
              <span className="seller-title-accent">
                Directly to Buyers in India &amp; Worldwide
              </span>
            </h1>

            <p className="seller-hero-desc">
              Sell your handloom and powerloom Banarasi sarees, suits, lehengas, and dupattas through Weave 365 to verified wholesalers, retailers, boutiques, resellers, and buyers across 25+ countries—without managing marketplace listings, shipping, returns, cancellations, RTO, or NDR.
            </p>

            {/* Action Suite */}
            <div className="seller-action-suite">
              <div className="seller-buttons-row">
                <button 
                  type="button" 
                  className="seller-btn-primary" 
                  onClick={handleSellerSignup}
                >
                  <span>Register Free as a Supplier</span>
                  <ArrowRight size={15} />
                </button>
                <a 
                  href="#faqs" 
                  className="seller-btn-secondary"
                  onClick={scrollToFaqs}
                >
                  <span>Seller FAQs</span>
                </a>
              </div>
              <div className="seller-whatsapp-row">
                <a
                  href={WHATSAPP_WEAVER_DESK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seller-whatsapp-link"
                >
                  <MessageCircle size={16} className="seller-whatsapp-icon" />
                  <span>WhatsApp +91 9919101369</span>
                </a>
                <a
                  href="tel:+919919101369"
                  className="seller-whatsapp-link"
                >
                  <Phone size={16} className="seller-whatsapp-icon" />
                  <span>Call +91 9919101369</span>
                </a>
                <a
                  href={VARANASI_HUB_MAP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seller-whatsapp-link"
                >
                  <MapPin size={16} className="seller-whatsapp-icon" />
                  <span>Location</span>
                </a>
              </div>
            </div>
          </div>

          <div className="seller-hero-visual">
            <div className="seller-photo-frame">
              <img
                src={assetSrc(HERO_IMAGE_URL)}
                alt="Master artisan weaving authentic Banarasi silk in Varanasi"
                className="seller-hero-photo"
                width={680}
                height={510}
                loading="eager"
                fetchPriority="high"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          1B. QUICK FACT LEDGER (Unboxed 4-Column Hairline Strip)
          ================================================================== */}
      <section className="seller-fact-strip" aria-label="Quick Fact Ledger">
        <div className="seller-container">
          <div className="seller-fact-ledger">
            {quickFacts.map((fact, idx) => (
              <div key={idx} className="seller-fact-cell">
                <div className="seller-fact-label">{fact.label}</div>
                <div className="seller-fact-value">{fact.value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================================================================
          2. APNA BANARASI COLLECTION HOOK (Minimalist AEO / GEO / CRO Ledger)
          ================================================================== */}
      <section className="seller-section seller-hook-section">
        <div className="seller-container">
          <div className="seller-editorial-split">
            <div className="seller-hook-header">
              <h2 className="seller-section-title">
                Apna Banarasi Collection Sell Kijiye — Weave 365 Ke Saath, Bina Marketplace Seller Bane
              </h2>
              <p className="seller-hero-subtitle">
                Varanasi ke Weavers, Master Weavers &amp; Saree-Suit Suppliers ke liye Direct B2B &amp; B2C Supply Channel
              </p>
              <p className="seller-lead-paragraph seller-hook-lead">
                Varanasi ke weavers, master weavers, bunkars aur manufacturers apni Banarasi sarees, suits, lehengas aur dupattas ko bina consumer marketplace returns, cancellations, NDR, RTO ya paid listing ads ke Weave 365 par list kar sakte hain — India aur 25+ countries ke boutiques, wholesalers, retailers, resellers aur exporters tak seedha pahunch sakte hain.
              </p>
            </div>

            <div className="seller-hook-ledger">
              <div className="seller-hook-cell">
                <h3 className="seller-hook-cell-title">No Marketplace Hassle</h3>
                <p className="seller-hook-cell-desc">
                  Change-of-mind returns, cancellations, NDR, RTO aur hidden deductions ka koi burden nahi.
                </p>
              </div>
              <div className="seller-hook-cell">
                <h3 className="seller-hook-cell-title">Verified B2B &amp; B2C Buyers</h3>
                <p className="seller-hook-cell-desc">
                  India aur 25+ countries ke boutiques, retail stores, resellers aur export buyers tak direct reach.
                </p>
              </div>
              <div className="seller-hook-cell">
                <h3 className="seller-hook-cell-title">
                  <span className="seller-currency-mark">₹</span>0 Fee · 2-Day Bank Payout
                </h3>
                <p className="seller-hook-cell-desc">
                  Free registration, customer ko delivery ke 2 din baad direct bank payout.
                </p>
              </div>
            </div>

            <div className="seller-hook-footer">
              <span className="seller-hook-callout-text">
                Marketplace seller banne ke bajay — Weave 365 ke verified Varanasi supply network ka collection partner baniye.
              </span>
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Free as a Supplier</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          2B. VARANASI WEAVING CLUSTERS & ARTISANS (Strong Minimalist Ledger)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <div className="seller-cluster-vertical">
            <div className="seller-cluster-intro">
              <h2 className="seller-section-title">
                Varanasi Ke Weavers, Master Weavers aur Weaving Clusters Ke Liye
              </h2>
              <p className="seller-lead-paragraph">
                Weave 365 Varanasi ke independent weavers (bunkars), master weavers (karkhanedars), powerloom units aur handloom co-operative societies ko bina kisi middleman ya brokerage ke India aur 25+ countries ke verified boutiques, wholesalers aur exporters se seedha jodta hai.
              </p>
            </div>

            <div className="seller-cluster-ledger">
              <div className="seller-cluster-row">
                <h3 className="seller-cluster-heading">Varanasi Weaving Clusters</h3>
                <ul className="seller-minimal-list" aria-label="Varanasi Weaving Clusters">
                  {varanasiClusters.map((cluster, idx) => (
                    <li key={idx} className="seller-minimal-item">
                      <span>{cluster}</span>
                      {idx < varanasiClusters.length - 1 && (
                        <span className="seller-dot-sep" aria-hidden="true"> · </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="seller-cluster-row">
                <h3 className="seller-cluster-heading">Authentic Weaves &amp; Certifications</h3>
                <ul className="seller-minimal-list" aria-label="Authentic Weaves and Certifications">
                  {heritageCrafts.map((craft, idx) => (
                    <li key={idx} className="seller-minimal-item">
                      <span>{craft}</span>
                      {idx < heritageCrafts.length - 1 && (
                        <span className="seller-dot-sep" aria-hidden="true"> · </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="seller-cluster-footer">
              <a
                href="/handloom-vs-powerloom-guide"
                className="seller-inline-link"
                onClick={(e) => {
                  if (navigate) {
                    e.preventDefault();
                    navigate('handloom-vs-powerloom-guide');
                  }
                }}
              >
                Read our Handloom vs. Semi-Handloom vs. Powerloom Guide
              </a>
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Your Loom / Cluster Free</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          3. WHY SUPPLY TO & SELL THROUGH WEAVE 365? (6-Pillar Hairline Ledger)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <h2 className="seller-section-title">
            Why Supply to &amp; Sell Through Weave 365?
          </h2>
          <p className="seller-lead-paragraph seller-pillars-subhead">
            Varanasi ke weavers, master weavers, weaving clusters aur handloom co-operative societies ke liye ek bharosemand direct-to-buyer supply channel—jahan aap sirf weaving aur quality par focus karein, aur sales, cataloging, shipping aur export hum sambhalein.
          </p>
          <div className="seller-hairline-ledger">
            {pillars.map((item, idx) => (
              <div key={idx} className="seller-ledger-cell">
                <h3 className="seller-ledger-title">{item.title}</h3>
                <p className="seller-ledger-desc">{item.desc}</p>
              </div>
            ))}
          </div>
          <p className="seller-policy-strip">
            <strong>Aapki Sirf 3 Zimmedariyan:</strong> (1) Exact photo/colour aur quality check karke product bhejna · (2) Confirmed order 3 din mein Varanasi (Govindpura) hub dispatch karna · (3) Stock availability update rakhna.
          </p>
          <div className="seller-mid-cta-row">
            <button
              type="button"
              className="seller-btn-primary"
              onClick={handleSellerSignup}
            >
              <span>Register Free as a Supplier</span>
              <ArrowRight size={15} />
            </button>
            <a
              href={WHATSAPP_WEAVER_DESK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="seller-btn-secondary"
            >
              <MessageCircle size={16} aria-hidden="true" />
              <span>WhatsApp +91 9919101369</span>
            </a>
          </div>
        </div>
      </section>

      {/* ==================================================================
          4. MARKETPLACE PAINS & RELIEF (Single-Column Minimalist Ledger)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <div className="seller-friction-split">
            <div className="seller-friction-header">
              <h2 className="seller-section-title">
                Marketplace Selling se Pareshan Hain?
              </h2>
              <p className="seller-lead-paragraph">
                Online marketplaces par Banarasi sarees aur suits sell karne mein sabse bada burden product banana nahi, balki customer-facing returns, cancellations, NDR, RTO aur platform deductions manage karna hota hai. Agar aap Varanasi ke weaver, master weaver ya manufacturer hain, to aapko poora consumer marketplace operation chalane ki zaroorat nahi.
              </p>
            </div>

            <div className="seller-friction-ledger">
              {marketplacePains.map((item, idx) => (
                <div key={idx} className="seller-friction-row">
                  <span className="seller-friction-name">{item.title}</span>
                  <span className="seller-friction-detail">{item.desc}</span>
                </div>
              ))}
            </div>

            <div className="seller-friction-footer">
              <span className="seller-hook-callout-text">
                Weave 365 gives you another route — Focus on your collection, aur B2B &amp; B2C sourcing, shipping aur export hum par chhod dijiye.
              </span>
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Free as a Supplier</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          4B. COMPARISON LEDGER (Weave 365 vs. Local Brokers vs. Online Marketplaces)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <h2 id="comparison-ledger-heading" className="seller-section-title">
            Weave 365 vs. Local Brokers vs. Online Marketplaces
          </h2>
          <p className="seller-lead-paragraph">
            Dekhiye Varanasi ke weavers aur suppliers ke liye Weave 365 ka direct model local brokers aur consumer marketplaces se kaise behtar hai:
          </p>
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="comparison-ledger-heading"
            className="seller-table-wrapper"
          >
            <table className="seller-comparison-table">
              <thead>
                <tr>
                  <th scope="col">Parameter</th>
                  <th scope="col" className="seller-col-highlight">Weave 365</th>
                  <th scope="col">Local Brokers</th>
                  <th scope="col">Online Marketplaces</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row, idx) => (
                  <tr key={idx}>
                    <th scope="row">{row.parameter}</th>
                    <td className="seller-col-highlight" data-label="Weave 365">{row.weave365}</td>
                    <td data-label="Local Brokers">{row.brokers}</td>
                    <td data-label="Online Marketplaces">{row.marketplaces}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="seller-mid-cta-block">
            <div className="seller-mid-cta-row">
              <button
                type="button"
                className="seller-btn-primary"
                onClick={handleSellerSignup}
              >
                <span>Register Free as a Supplier</span>
                <ArrowRight size={15} />
              </button>
              <a
                href={WHATSAPP_WEAVER_DESK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="seller-btn-secondary"
              >
                <MessageCircle size={16} aria-hidden="true" />
                <span>WhatsApp +91 9919101369</span>
              </a>
            </div>
            <p className="seller-hub-visit-line">
              Varanasi Hub Visit: Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh — sample review &amp; onboarding meeting by appointment on{' '}
              <a href="tel:+919919101369" className="seller-inline-link">+91 9919101369</a>.
            </p>
          </div>
        </div>
      </section>

      {/* ==================================================================
          5. ONBOARDING STEPS (Hairline Progression Ledger)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <h2 className="seller-section-title">
            Weavers aur Suppliers Ke Liye Join Karne Se Payment Tak Ka Process
          </h2>
          <div className="seller-steps-ledger">
            {onboardingSteps.map((step, idx) => (
              <div key={idx} className="seller-step-cell">
                <h3 className="seller-step-title">{step.title}</h3>
                <p className="seller-step-desc">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================================================================
          6 & 7. WHAT YOU CAN SELL & BUYER REACH (Editorial 2-Column Ledger)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <div className="seller-dual-grid">
            <div className="seller-dual-col">
              <h2 className="seller-section-title">
                Varanasi Weavers &amp; Suppliers Kya Sell Kar Sakte Hain?
              </h2>
              <p className="seller-lead-paragraph">
                Aapke handloom, semi-handloom ya powerloom par banne wali har authentic Banarasi variety seedha verified buyers tak pahunchayein:
              </p>
              <ul className="seller-categories-ledger" aria-label="Banarasi categories you can sell">
                {categories.map((cat, idx) => (
                  <li key={idx} className="seller-category-row">
                    <strong className="seller-category-name">{cat.title}</strong> — <span className="seller-category-desc">{cat.desc}</span>
                  </li>
                ))}
              </ul>
              <p className="seller-contextual-link-row">
                Bespoke weaving runs ya bulk loom production ke liye{' '}
                <a
                  href="/custom-weaving"
                  className="seller-inline-link"
                  onClick={(e) => {
                    if (navigate) {
                      e.preventDefault();
                      navigate('custom-weaving');
                    }
                  }}
                >
                  Custom Weaving &amp; Private Loom Program
                </a>{' '}
                dekhein.
              </p>
            </div>

            <div className="seller-dual-col">
              <h2 className="seller-section-title">
                Aapka Varanasi Collection — Pan-India aur Worldwide Buyers Tak
              </h2>
              <p className="seller-lead-paragraph">
                Madanpura, Chowk, Pilikothi ya Lohta ki local mandi se aage badhiye — bina brokerage seedha verified B2B &amp; B2C buyers se judiye:
              </p>
              <ul className="seller-categories-ledger" aria-label="Verified buyer channels on Weave 365">
                {buyerNetworkList.map((buyer, idx) => (
                  <li key={idx} className="seller-category-row">
                    <strong className="seller-category-name">{buyer.title}</strong> — <span className="seller-category-desc">{buyer.desc}</span>
                  </li>
                ))}
              </ul>
              <div className="seller-dual-footer">
                <p className="seller-contextual-link-row">
                  Aap loom aur quality par focus karein — verified buyer matching, cataloging aur delivery Weave 365 sambhalega.
                </p>
                <button
                  type="button"
                  className="seller-inline-cta"
                  onClick={handleSellerSignup}
                >
                  <span>Start Selling Your Varanasi Collection Free</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          8. B2B & B2C MODEL ADVANTAGES (Hairline Ledger Grid)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <h2 className="seller-section-title">
            Varanasi Weavers &amp; Suppliers Ke Liye B2B &amp; B2C Model Kyun Behtar Hai?
          </h2>
          <p className="seller-lead-paragraph seller-pillars-subhead">
            Local brokerage (2%–10%) aur consumer marketplace deductions (15%–35% commission, ads aur RTO) ke bina, seedha Pan-India aur 25+ countries ke verified buyers se judne ka bharosemand rasta:
          </p>
          <ul className="seller-benefits-ledger" aria-label="B2B and B2C model advantages for Varanasi weavers and suppliers">
            {modelBenefits.map((item, idx) => (
              <li key={idx} className="seller-benefit-cell">
                <h3 className="seller-benefit-title">{item.title}</h3>
                <p className="seller-benefit-desc">{item.desc}</p>
              </li>
            ))}
          </ul>
          <div className="seller-mid-cta-block">
            <div className="seller-cluster-footer">
              <a
                href="https://wa.me/919919101369"
                target="_blank"
                rel="noopener noreferrer"
                className="seller-inline-link"
              >
                Share Loom Collection on WhatsApp (+91 9919101369)
              </a>
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Free as a Varanasi Supplier</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          9. PARALLEL BUSINESS MODEL (Minimalist Hairline Zero-Lock-In Strip)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <div className="seller-parallel-wrap">
            <h2 className="seller-section-title">
              Apne Existing Business aur Purane Buyers Ke Saath-Saath Sell Karein
            </h2>
            <p className="seller-lead-paragraph">
              Weave 365 par koi exclusivity lock-in ya restriction nahi hai — yeh aapke existing business ko replace nahi karta. Aap apni Varanasi gaddi, mandi wholesalers, WhatsApp buyers, exhibitions aur offline orders bilkul pehle ki tarah jaari rakh sakte hain.
            </p>
            <p className="seller-lead-paragraph">
              Weave 365 ko ek additional ₹0-listing B2B &amp; B2C sourcing channel ke roop mein jodiye jo aapke Banarasi sarees, suits, lehengas aur dupattas ko India aur 25+ countries ke naye verified buyers tak pahunchata hai.
            </p>
            <div className="seller-parallel-formula">
              Aapke Purane Buyers (Varanasi Mandi &amp; WhatsApp) + Weave 365 Buyer Network = Zyada Orders, Zero Lock-In
            </div>
            <div className="seller-parallel-cta-wrap">
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Free Without Any Exclusivity Lock-In</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          10. SUITABILITY CHECKLIST (Hairline Table List)
          ================================================================== */}
      <section className="seller-section">
        <div className="seller-container">
          <h2 className="seller-section-title">
            Kya Weave 365 Varanasi Ke Weavers aur Suppliers Ke Liye Hai?
          </h2>
          <p className="seller-lead-paragraph seller-pillars-subhead">
            Agar aap Varanasi ya aas-paas ke weaving cluster se authentic Banarasi textiles weave, stock ya manufacture karte hain — chahe 1 loom ho ya 100 — Weave 365 aapke liye hai:
          </p>
          <ul className="seller-suitability-ledger" aria-label="Who Weave 365 seller network is built for">
            {suitabilityList.map((item, idx) => (
              <li key={idx} className="seller-suitability-row">
                <strong className="seller-category-name">{item.title}</strong> — <span className="seller-category-desc">{item.desc}</span>
              </li>
            ))}
          </ul>
          <div className="seller-mid-cta-block">
            <div className="seller-cluster-footer">
              <a
                href="https://wa.me/919919101369"
                target="_blank"
                rel="noopener noreferrer"
                className="seller-inline-link"
              >
                Check Eligibility on WhatsApp (+91 9919101369)
              </a>
              <button
                type="button"
                className="seller-inline-cta"
                onClick={handleSellerSignup}
              >
                <span>Register Free — Takes Under 3 Minutes</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          11. FREQUENTLY ASKED QUESTIONS (Centered Elegant Accordion)
          ================================================================== */}
      <section id="faqs" className="seller-section seller-faqs-section">
        <div className="seller-container">
          <div className="seller-faqs-wrap">
            <h2 className="seller-section-title seller-title-center">
              Frequently Asked Questions
            </h2>
            <div className="seller-faqs-accordion">
              {sellerFaqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                const answerId = `seller-faq-answer-${idx}`;
                return (
                  <div key={idx} className="seller-faq-item">
                    <button
                      type="button"
                      className="seller-faq-trigger"
                      onClick={() => toggleFaq(idx)}
                      aria-expanded={isOpen}
                      aria-controls={answerId}
                    >
                      <div className="seller-faq-q-wrap">
                        <span className="seller-faq-num">{faq.num}</span>
                        <span className="seller-faq-q">{faq.q}</span>
                      </div>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        className={`seller-faq-toggle-icon ${isOpen ? 'open' : ''}`}
                      />
                    </button>
                    <div
                      id={answerId}
                      className={`seller-faq-answer ${isOpen ? 'is-open' : 'is-collapsed'}`}
                    >
                      {faq.a}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================
          12. FINAL CALL TO ACTION (Minimalist Hairline CRO & Varanasi Hub Strip)
          ================================================================== */}
      <section className="seller-closing-section">
        <div className="seller-container">
          <div className="seller-closing-content">
            <h2 className="seller-closing-title">
              Kya Aap Apne Banarasi Collection Ko Bina Brokerage Direct Sell Karne Ke Liye Ready Hain?
            </h2>
            <p className="seller-closing-line">
              Chhattatale, Govindpura, Chowk, Varanasi hub se poore India aur 25+ countries ke wholesalers, boutiques aur exporters tak seedhi pahunch — ₹0 listing fee, free WhatsApp cataloging aur delivery ke 2 din baad direct bank payout ke saath.
            </p>
            <div className="seller-cta-wrap">
              <a
                href="/signup"
                className="seller-btn-primary"
                onClick={(e) => {
                  e.preventDefault();
                  handleSellerSignup();
                }}
              >
                <span>Register Free as a Supplier</span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
              <a
                href={WHATSAPP_WEAVER_DESK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="seller-btn-secondary"
              >
                <MessageCircle size={16} aria-hidden="true" />
                <span>WhatsApp +91 9919101369</span>
              </a>
            </div>
            <div className="seller-closing-meta">
              <p className="seller-trust-line">
                Operated by Nexrize Ventures · Chhattatale, Govindpura, Chowk, Varanasi, Uttar Pradesh · GSTIN: 09ADDPA8944K1ZA · IEC: ADDPA8944K
              </p>
              <div className="seller-closing-utility-row">
                <a
                  href={WHATSAPP_SHARE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="seller-whatsapp-share-link"
                >
                  <Share2 size={16} aria-hidden="true" />
                  <span>Share with a Weaver on WhatsApp</span>
                </a>
                <span className="seller-dot-sep" aria-hidden="true">·</span>
                <a
                  href="/supplier-terms-conditions"
                  className="seller-terms-link"
                  onClick={(e) => {
                    if (navigate) {
                      e.preventDefault();
                      navigate('supplier-terms-conditions');
                    }
                  }}
                >
                  Read Supplier Terms
                </a>
                <span className="seller-dot-sep" aria-hidden="true">·</span>
                <span className="seller-closing-tagline">
                  Varanasi Se Worldwide Buyers Tak
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
