# Weave 365 — B2B Banarasi Ethnic Wear Sourcing & Commerce Platform

**Live Platform:** [weave365.com](https://www.weave365.com/)

Weave 365 is a full-stack, AI-assisted B2B commerce and sourcing platform connecting Varanasi's **handloom and powerloom** weavers and manufacturers directly with boutiques, retailers, fashion designers, resellers, and global importers across **Banarasi sarees, suits, dupattas, lehengas, and ethnic fabrics**.

---

## The Problem

The Banarasi ethnic wear wholesale ecosystem—spanning both artisanal handloom pieces and high-volume powerloom collections—remains fragmented and heavily dependent on offline, middleman-driven workflows:

- **Opaque pricing & middleman markups:** Boutiques, resellers, and international buyers struggle to source authentic Banarasi sarees, suits, and ethnic wear at transparent loom-gate wholesale prices—or clearly distinguish between handloom, semi-handloom, and powerloom weaves.
- **High-friction ordering & quoting:** Wholesale purchasing still relies on slow manual WhatsApp back-and-forth for variant availability, MOQs, shipping rates, and invoices.
- **No digital toolkit for resellers:** Independent resellers and home-based sellers lack infrastructure to set custom margins, share white-label catalogs, or fulfill orders via blind dropshipping.
- **Limited direct market access for Varanasi producers:** Weavers, loom units, and local manufacturers rarely have accessible, localized digital channels to onboard, list stock, and reach domestic and global buyers directly.

---

## How Weave 365 Solves It

Weave 365 unifies the entire wholesale-to-reseller lifecycle into a single web platform built with **Next.js 16 (App Router)**, **React 19**, **Zustand**, **Supabase**, and **Cloudflare Edge**:

- **Direct-from-Varanasi Wholesale Storefront:** A role-aware platform for Customers, Business/Wholesale Buyers, Resellers, and Supplier Partners—covering handloom, semi-handloom, and powerloom Banarasi sarees, suits, dupattas, and lehengas with dynamic catalog filtering, variant swatches, tiered wholesale/reseller pricing, MOQ calculators, multi-currency country pricing, and real-time shipping/pincode checks.
- **WhatsApp-Native + Automated Online Checkout:** Bridges traditional Indian B2B buying habits with modern e-commerce—offering one-click formatted WhatsApp order payloads alongside full online checkout via **Cashfree**, **PhonePe**, **PayPal**, and **Bank Transfer** (with payment proof uploads and webhook verification).
- **Progressive, Low-Friction Onboarding:** Uses industry-standard minimal signup followed by progressive profile completion, letting buyers browse immediately while completing role-specific business or supplier details at their own pace.
- **Reseller & White-Label Enablement:** Gives resellers a custom profit-margin builder, instant catalog sharing, blind dropshipping support, and a dedicated Reseller Dashboard.
- **Localized Weaver & Supplier Onboarding:** Provides a structured onboarding flow with **English and Hindi (हिंदी)** localization so Varanasi weavers and powerloom/handloom manufacturers can register and submit inventory directly.
- **Programmatic & Agentic Commerce:** Exposes a versioned **Developer REST API (`/api/v1`)**, API key management, an integrated **AI Chat Concierge**, and automated **Google Shopping** and **XML Sitemap** feeds.
- **End-to-End Admin Operations Suite:** Consolidates Buyer Pipeline, Buyer Activity, Stock Management, Vendor Applications, Seller Upload Moderation, Pro-Forma Invoicing, Courier AWB Tracking (Delhivery, Bluedart, Xpressbees), Coupons, Country Pricing, Shipping Rates, and a CMS/Blog/SEO manager in one internal console.

---

## How Successfully It Solves the Problem

Weave 365 is live in production and already generating strong organic, international, and AI-driven buyer traction—replacing what typically requires four or five disconnected tools with one cohesive platform.

### Verified Traction & Engagement

| Metric | Performance | Source & Window |
| :--- | :--- | :--- |
| **Active Users (28 days)** | **834 active users** (781 new) | Google Analytics (Nov 17 – Dec 14, 2026) |
| **Average Engagement Time** | **4m 12s** (252s per active user) | Google Analytics (Nov 17 – Dec 14, 2026) |
| **Platform Activity** | **18,354 events** · **176 key events** | Google Analytics (Nov 17 – Dec 14, 2026) |
| **Organic Search (90 days)** | **1,071 clicks** · **13,381 impressions** | Google Search Console (Sep 13 – Dec 12, 2026) |
| **Search CTR & Position** | **8.00% avg CTR** · **#8.4 avg position** | Google Search Console (Sep 13 – Dec 12, 2026) |
| **Global Search Footprint** | **133 countries** with search impressions | Google Search Console (Sep 13 – Dec 12, 2026) |

### Key Highlights
- **High-Intent B2B Search Rankings:** Ranks on Page 1 for commercial B2B queries including **#2.4** for *"saree dropshipping suppliers in india"* (31.7% CTR) and **#3.0** for *"saree dropshipping"* (24.6% CTR), with the `/dropshipping` page alone driving **290 clicks** at a **16.3% CTR** and **#3.1** average position.
- **Strong AI-Assistant Discovery:** Over a 28-day window, **179 active users (256 sessions)** arrived directly from **ChatGPT**—making AI assistants one of the platform's top acquisition channels alongside Google Organic (280 users / 498 sessions), with additional referrals from Perplexity and Gemini.
- **Rich Search & Structured Data Performance:** Generated **1,107 impressions and 71 clicks** through Google **Product Snippets** and Merchant Listings across **159 indexed pages** and **463 ranking queries**.
- **Pan-India & International Reach:** Active buyers across major Indian commercial hubs (Bengaluru, Chennai, Hyderabad, Varanasi, Pune, Mumbai, Lucknow, Indore, Delhi, Kolkata, Ahmedabad, Jaipur) as well as international markets including the US, UAE, UK, Singapore, Australia, and Canada.

---

## Scalability

Weave 365 is architected to scale cleanly across traffic, product lines, geographies, and sales channels:

- **Edge-First Global API Runtime:** All backend REST endpoints are consolidated into a single **Cloudflare Pages Edge catch-all router (`app/api/[[...route]]/route.js`)** backed by 20+ modular domain handlers. This keeps the bundle within Cloudflare's 3 MiB Worker limit while delivering low-latency global execution with zero server management.
- **Managed Postgres & Row Level Security (Supabase):** Authentication, role-based access control, and extensible profile schemas (relational tables paired with `JSONB` qualification metadata) scale smoothly without custom database infrastructure overhead.
- **Built for International Expansion:** Native multi-currency country pricing, domestic + international payment rails (Cashfree, PhonePe, PayPal), and configurable shipping rate tables allow entering new markets via configuration rather than code rewrites.
- **Multi-Channel & API-Ready:** Versioned `/api/v1` REST endpoints and automated Google Shopping feeds enable third-party storefronts, B2B partners, and AI shopping agents to integrate directly with the catalog and fulfillment pipeline.
- **Modular Domain Architecture:** Clear separation between UI views, Zustand client state, shared access-control utilities, and isolated API handlers allows new payment gateways, courier partners, or product categories to be added independently.

---

## Concepts Learned While Building This AI-Assisted Platform

Developing Weave 365 with AI assistance translated real-world B2B commerce challenges into practical engineering depth:

- **Edge & Serverless API Architecture:** Designing RESTful APIs for Edge runtimes, consolidating routes into a single catch-all router (`[[...route]]`) to solve Worker bundle-size limits, and structuring modular domain handlers cleanly.
- **Authentication, RBAC & Async State Integrity:** Implementing multi-role access control (Customer, Business/Reseller, Supplier, Admin), OAuth and email verification lifecycles, Supabase Row Level Security (RLS), and resolving subtle race conditions between `supabase.auth.updateUser` and `onAuthStateChange` listeners.
- **Multi-Gateway Payment & Webhook Engineering:** Building secure order creation, payment verification, cancellation flows, and webhook handlers across domestic (Cashfree, PhonePe) and international (PayPal) payment gateways.
- **Modern UX & State Management Patterns:** Designing progressive onboarding to reduce signup drop-off, weighing keystroke auto-save against explicit Save + unsaved-changes bars and leave guards, preventing stale React closures, and keeping state updaters pure.
- **Technical SEO, Structured Data & AI Discoverability (GEO):** Building dynamic XML sitemaps, Google Shopping feeds, Product Schema rich snippets, and high-intent B2B guides that rank both in traditional Google Search and in AI assistants like ChatGPT—while staying compliant with Google Search Spam Policies.
- **AI-Assisted Software Engineering:** Using AI as an engineering force multiplier—breaking complex B2B requirements into clear technical specifications, critically auditing AI-generated code for edge cases (dead branches, hydration races, validation gaps), and maintaining production reliability across a large codebase.
