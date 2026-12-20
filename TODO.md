# Weave 365 — SEO, AEO, GEO & 5M-Impression Roadmap TODO

> **Last Updated:** 20 Dec 2026
> **Baseline (GSC `sc-domain:weave365.com`, `21 Nov – 18 Dec 2026`):** `5,918` impressions / 28d · `350` clicks (`5.9%` CTR) · avg position `9.3` · Last 7d (`12–18 Dec 2026`): `1,204` imp · `64` clicks · pos `8.5`
> **Deployed Commits:** `0e0199f` (Phase 1, `18 Dec 2026`) · `7bb74b8` (Wholesale + SEO/AEO/GEO Sprint, `20 Dec 2026`)
> **Target:** `5,000,000+` monthly organic impressions without triggering Google's Scaled Content Abuse, Doorway Abuse, or Helpful Content penalties.
> **Living Tracker Rule:** Refer to this file before starting work, mark tasks `[x]` with the date/commit as soon as they are verified complete, and add any newly discovered tasks directly here.

---

## 0. Immediate — Finish & Ship Phase 1 (Do Now)

### 0.1 Commit, Push & Deploy Local 22-File Fix Batch
These fixes are already applied locally and passed `npm run build` (`exit 0`, `40/40` static pages), **not yet committed/deployed**:

- [x] **20 Dec 2026 — Completed & pushed:** Review, commit, and push the 22 modified files (+ dead `*FaqSchema` cleanup & `TODO.md`) to `origin/main` (triggers Cloudflare Pages production build):
  - `app/wholesale/products/page.jsx` (`?page=2+` out-of-range `noindex, follow`, canonical to base, `308` `permanentRedirect` when `page > totalPages`)
  - `src/views/WholesaleSareesPage.jsx` & `src/views/BlogPost.jsx` (`emitSchema={false}` on `<Breadcrumb />` — removes duplicate `BreadcrumbList` JSON-LD)
  - `src/views/WeaveComparisonGuidePage.jsx`, `src/views/ContactPage.jsx`, `src/views/DeveloperApiDocPage.jsx`, `src/views/ResellerDashboard.jsx`, `src/views/NotFoundPage.jsx`, `src/views/SignupPage.jsx` (nested `<main>` → `<div>`)
  - `src/styles/wholesaleSarees.css` (7 raw-hex violations replaced with design tokens — `0` violations left in this file)
  - `app/wholesale/WholesaleLandingClient.jsx` (`Avg Weight` → `Set Weight`, unique hero/preview `alt` text for SKU `106501`)
  - `app/wholesale-banarasi-sarees/page.jsx` (title trimmed to `55` chars) & `src/data/blogPosts.js` (`mashru-silk-vs-katan-silk` title trimmed to `53` chars; already updated live in Supabase)
  - `src/views/SeoLandingPage.jsx`, `src/views/AboutPage.jsx`, `src/views/CollaborationPage.jsx`, `src/views/CustomWovenPage.jsx`, `app/affiliate-program/page.jsx` (also `favicon.png` → `/weave365-logo.png`), `app/developer-api/page.jsx`, `app/resell-sarees-online/page.jsx`, `app/sell-banarasi-sarees/page.jsx`, `app/hi/sell-banarasi-sarees/page.jsx` (removed discontinued `FAQPage` JSON-LD `<script>` emission; visible FAQ HTML kept intact)
- [ ] **Post-deploy live HTTP checks:**
  - `https://www.weave365.com/wholesale/products?page=2` → expect `308` redirect to `/wholesale/products` (not `200` duplicate)
  - `https://www.weave365.com/wholesale-banarasi-sarees` → confirm **1** `BreadcrumbList` block & `<title>` ≤ `60` chars
  - `https://www.weave365.com/blog/mashru-silk-vs-katan-silk` → confirm **1** `BreadcrumbList` block & `<title>` = `Mashru Silk vs Katan Silk: Prices & Guide | Weave 365`
  - `https://www.weave365.com/handloom-vs-powerloom-guide` → confirm **1** `<main>` landmark
  - `https://www.weave365.com/wholesale` → confirm `Set Weight` table header & unique `alt` across all 8 product images
  - `https://www.weave365.com/sarees`, `/suits`, `/dropshipping` → confirm live titles reflect updated Supabase `page_seo_settings` (`46`, `45`, `47` chars)

### 0.2 Run GSC URL Inspection → Request Indexing
Wait until Cloudflare Pages deploy above shows `success`, then request indexing in GSC (`sc-domain:weave365.com`) for these newly published / un-orphaned URLs:

- [ ] `https://www.weave365.com/wholesale` (currently `URL is unknown to Google`)
- [ ] `https://www.weave365.com/wholesale/products` (re-check after `?page=2` fix)
- [ ] `https://www.weave365.com/katan-silk-sarees` (was orphan — now linked from Header, MobileMenu, Directory, Home, `/sarees`)
- [ ] `https://www.weave365.com/organza-banarasi-sarees` (was `Discovered – currently not indexed`)
- [ ] `https://www.weave365.com/blog/pure-banarasi-saree-kaise-pehchane`
- [ ] `https://www.weave365.com/blog/saree-ka-business-kaise-start-kare`
- [ ] `https://www.weave365.com/blog/banarasi-weaves-guide`
- [ ] `https://www.weave365.com/blog/types-of-silk-sarees-in-india-guide`
- [ ] `https://www.weave365.com/blog/organza-vs-tissue-vs-georgette-banarasi-sarees`
- [ ] `https://www.weave365.com/blog/how-to-store-dry-clean-pure-banarasi-silk-saree`
- [ ] Re-inspect `https://www.weave365.com/blog/mashru-silk-vs-katan-silk` to confirm Google picked up its `<link rel="canonical">` (first crawl on `19 Dec` reported `None` even though SSR HTML contains it)

### 0.3 GA4 Admin Verification & Reporting Hygiene
Property: `weave365.com` (`379454317` / `G-4K369BHS5L`)

- [ ] Confirm live incoming stream events in **GA4 → Reports → Realtime / Events** after traffic hits deployed site:
  - `generate_lead` (Bulk Inquiry & Contact forms)
  - `whatsapp_click` (ProductPage, BulkInquiry, Checkout, OrderTracking, ChatConciergeWidget, Wholesale landing & lightbox)
  - `sign_up` (SignupPage registration)
  - `add_to_cart`, `begin_checkout`, `purchase` (with real INR `value` & `transaction_id`)
- [ ] Confirm `/admin` traffic drops to **`0`** after `18 Dec` exclusion deploy
- [ ] *(Recommended)* Demote **`homepage_reseller_click`** and **`homepage_wholesale_click`** from Key Events in GA4 Admin so key-event conversion rates reflect real leads/signups/orders rather than CTA clicks
- [ ] Note: Monitor `form_start` → `generate_lead` completion rate (previous baseline: `365` organic `form_start` → `4` `form_submit` = `1.1%`)

---

## 1. Mandatory Checkpoint Gate (`1–3 January 2027`)

> Do **not** launch new large URL cohorts until Google's **January 2027 Core Update** (started `16 Dec 2026`) settles and these gates pass (~14 days after `20 Dec` deploy).

- [ ] **GSC `Server error (5xx)` validation** (started `18 Dec`, `69` pages) → target **`0`** active 5xx errors
- [ ] **GSC `Not found (404)` validation** (started `18 Dec`, `164` pages) → confirm PrestaShop legacy URLs (`/en/`, `/home-accessories/*`) drop out and valid redirects resolve cleanly
- [ ] **GSC `Crawled - currently not indexed` validation** (started `18 Dec`, `104` pages) → verify `?color=` variants consolidate under parent URLs (`ProductGroup` canonicals)
- [ ] **GSC Indexing ratio** → verify overall indexed ratio moves well above the `29.2%` baseline (`179 / 614`) toward `>70%`
- [ ] **New cohort indexing rate** → at least **`60–75%`** of the 11 URLs in Section `0.2` show `URL is on Google`
- [ ] **CTR / Drop Recovery check:**
  - Verify `/blog/how-to-start-a-saree-reselling-business-from-home-in-india` recovers from GSC's flagged `51%` drop (28d baseline: `8` clk / `968` imp / `0.8%` CTR / pos `9.1`)
  - Verify `/blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more` improves CTR from `0.5%` (`1,407` imp / `7` clk / pos `7.5`)
  - Verify `/handloom-vs-powerloom-guide` improves CTR/pos from `0.5%` / pos `11.0` (`186` imp / `1` clk)
  - Verify `/blog/banarasi-saree-buying-guide-for-kashi-visitors` moves toward top 5 (baseline: `262` imp / `2.7%` CTR / pos `10.3`)
  - Verify `/sarees` (pos `6.7`), `/suits` (7d pos `5.1`), `/wholesale-banarasi-sarees` (7d pos `4.7`), and `/dropshipping` (7d pos `2.5`) hold or climb
- [ ] **Decision Rule:** If Core Update causes `>15%` organic impression drop, pause new URL publishing and audit weakest cohort first.

---

## 2. Phase 2 — Remaining Work (Target: `100K–250K` Monthly Impressions)

*(Already completed in `7bb74b8`: Hinglish pillars `pure-banarasi-saree-kaise-pehchane` & `saree-ka-business-kaise-start-kare`, `banarasi-weaves-guide`, `types-of-silk-sarees-in-india-guide`, `organza-vs-tissue-vs-georgette-banarasi-sarees`, `how-to-store-dry-clean-pure-banarasi-silk-saree`, `/wholesale` + `/wholesale/products` + Rate & Spec Table.)*

### 2.0 Navigation Menu, Split Dropdowns & Sitewide Directory Overhaul *(Completed locally 21 Dec 2026 — High ROI; live Supabase synced, awaiting commit/deploy)*
Fixes duplicate links, hides zero top-impression hubs, fixes stale Supabase `site_directory_settings` (`26 Sep 2026` override hiding `/katan-silk-sarees`, `/wholesale`, `/developer-api`, and all new guides!), and upgrades desktop dropdowns to a **2-column split panel** with a vertical `1px` hairline divider:

- [x] **21 Dec 2026 — Created single source of truth `src/data/navigationConfig.js`** driving both `SiteHeader.jsx` and `MobileMenu.jsx` (5 top-level menus, **38** internal links + 2 tracked WhatsApp CTAs, **0** duplicate URLs, one canonical home per URL, `GUIDES` promoted to top-level by folding `CUSTOM WEAVING` into `WHOLESALE`):
  - `COLLECTIONS` (`Shop by Category` 6 | `Featured & Craft` 5)
  - `WHOLESALE` (`Bulk & Ready Lots` 5 | `Custom & Private Label` 2 + tracked WhatsApp CTA)
  - `RESELL & API` (`Start Without Stock` 3 | `Automation & Sync` 1 incl. `/developer-api` + tracked WhatsApp CTA)
  - `GUIDES` *(NEW — surfaces #1 & #2 impression pages + Hinglish pillars!)* (`Fabrics & Authenticity` 6 | `Business & Hinglish` 3)
  - `COMPANY` (`Brand & Trust` 3 incl. `/reviews` | `Work With Us` 4 incl. `/hi/sell-banarasi-sarees`)
- [x] **21 Dec 2026 — Implemented `.nav-split-dropdown` CSS in `src/styles/pages.css`** (and `.mobile-subpanel-group` / `.mobile-subpanel-group-heading` + `:focus-visible` in `src/styles/layout.css`; `npm run audit:tokens` clean — `0` new violations, same `30` pre-existing; pure white surface, `--radius-xl`, neutral slate shadow, 2-col CSS Grid with `1px solid var(--slate-200)` center hairline, bold column headers, `text-transform: none`, explicit `.is-align-left/center/right` clamping on `1024px–1440px`, `prefers-reduced-motion` support, zero collision with `Account` dropdown)
- [x] **21 Dec 2026 — Updated `src/components/SiteHeader.jsx` & `src/components/DropdownPortal.jsx`:**
  - Renders split 2-col panels via `DropdownPortal` (updated to forward `id`, `role`, and `aria-label` attributes cleanly)
  - Added `aria-expanded`, `aria-haspopup="true"`, and `aria-controls="nav-panel-..."` on **all 5** dropdown triggers + `Escape` focus return & outside-click dismissal (keeps links in standard `Tab` order + `aria-current="page"` on active route link)
  - Fixed active-tab highlighting (`/sarees` & `/suits` → `COLLECTIONS`, `/developer-api` → `RESELL & API`, `/blog*` & `/handloom-vs-powerloom-guide` → `GUIDES`, `/reviews` → `COMPANY`)
  - Wired `trackWhatsAppClick` (`src/utils/analytics.js`) on dropdown WhatsApp actions (`header_wholesale`, `header_resell`)
  - Replaced raw hex `'#1d7874'` at `SiteHeader.jsx:565` with `'var(--teal-600)'`
- [x] **21 Dec 2026 — Updated `src/components/MobileMenu.jsx`:** Consumes `navigationConfig.js`, renders grouped section headings cleanly inside existing GPU drill-down sub-panels (`collections`, `wholesale`, `resell`, `guides`, `company`), removes duplicate `/dropshipping` link, wires `trackWhatsAppClick` (`mobile_header_wholesale`, `mobile_header_resell`)
- [x] **21 Dec 2026 — Cleaned up `src/components/Footer.jsx`:** Fixed mislabeled anchors (`"Reseller Guides"` → `"Resell Sarees Online"`, `"Fabric & Weave"` → `"Custom Loom Weaving"`, `"Business Growth"` → `"Collaborations"`, `"Sell Catalogue"` → `"All Collections"`), removed duplicate `/developer-api` (`"Agentic Commerce"`), renamed `"My Account"` → `"Shop & Account"`, and added missing core hubs (`/sarees`, `/suits`, `/katan-silk-sarees`, `/organza-banarasi-sarees`, `/dropshipping`, `/handloom-vs-powerloom-guide`, `/reviews` — `35` unique internal links + WhatsApp Community, `0` duplicates)
- [x] **21 Dec 2026 — Synced `src/utils/directoryService.js` (`weave365_directory_config_v3`) + live Supabase `site_directory_settings` (`id = 'main'`, updated `2026-12-20 18:27:49 UTC`):** Replaced stale `26 Sep 2026` DB row with 4 columns / 35 unique links (`kicker: ''`) so `InternalLinkNetwork` emits `/katan-silk-sarees`, `/wholesale`, `/wholesale/products`, `/wholesale-banarasi-sarees`, `/developer-api`, `mashru-silk-vs-katan-silk`, `top-banarasi-saree-fabrics-explained...`, `banarasi-weaves-guide`, `organza-vs-tissue-vs-georgette-banarasi-sarees`, `how-to-store-dry-clean-pure-banarasi-silk-saree`, `pure-banarasi-saree-kaise-pehchane`, `saree-ka-business-kaise-start-kare`, and `banarasi-saree-buying-guide-for-kashi-visitors` (keeping `/wholesale-saree-supplier-india` as `"Pan-India Saree Supplier"`)
- [x] **21 Dec 2026 — Verified desktop (`1440×900`, `1280×800`, `1024×768`) + mobile (`390×844`) in Playwright Chromium** (`57/57` unique internal URLs returned HTTP `200`, `0` console errors, `0` hydration warnings, `0` clipped panels, `0` wrapped links, `5/5` active-tab assertions passed, `Escape` focus return + outside click verified), `npm run audit:tokens` (`0` new violations, `30` pre-existing), & `npm run build` (`exit 0`, `40/40` static pages) — *code changes not yet committed/pushed*

### 2.1 Native `/hi/` Commercial & Guide Mirrors (Strict Human-Edited Hindi/Hinglish)
Mirror top English hubs with reciprocal `hreflang` (`en-IN`, `hi-IN`, `x-default`), matching the existing `/hi/sell-banarasi-sarees` pattern — **never machine-translated dumps**:

- [ ] `/hi/wholesale-banarasi-sarees` ↔ `/wholesale-banarasi-sarees`
- [ ] `/hi/wholesale` (and optionally `/hi/wholesale/products` once catalog expands) ↔ `/wholesale`
- [ ] `/hi/dropshipping` ↔ `/dropshipping`
- [ ] `/hi/handloom-vs-powerloom-guide` ↔ `/handloom-vs-powerloom-guide`

### 2.2 Export Corridor Pages (Max ~10 Real Markets — NO 150-Country Doorway Spam)
Each page must render **live** Supabase `shipping_rate_slabs` + `country_pricing_configs` + real transit days + HSN `5007` / `5208` duty & export documentation guidance + diaspora wedding/festive styling notes:

- [ ] Wave 1 (highest GSC impressions first — US had `1,975` imp at only `2.0%` CTR!):
  - USA (`/export/usa` or `/banarasi-sarees-wholesale-usa`)
  - United Kingdom (`298` imp)
  - United Arab Emirates (`174` imp)
  - Canada (`241` imp)
  - Australia (`189` imp)
- [ ] Wave 2 (cohort +20–30% after Wave 1 indexes):
  - Singapore (`67` imp), Malaysia, Germany, France, New Zealand

### 2.3 Video Assets & `VideoObject` Schema (Major SERP & AI Overview Multiplier)
Live SERPs for `banarasi saree wholesale varanasi`, `mashru silk vs katan silk`, `saree ka business kaise start kare`, and `pure banarasi saree vs fake kaise pehchane` all feature **Video Packs**. Record real 60–90s vertical/YouTube videos (zero fake video URLs) and embed with valid `VideoObject` JSON-LD:

- [ ] **Reverse-weave & 5-point QC walkthrough** → embed on `/handloom-vs-powerloom-guide` and `/wholesale`
- [ ] **Pure vs Fake Banarasi saree test (Hinglish)** → embed on `/blog/pure-banarasi-saree-kaise-pehchane`
- [ ] **Start a Saree Business from Home (₹0 Dropship vs Trial Pack, Hinglish/EN)** → embed on `/blog/how-to-start-a-saree-reselling-business-from-home-in-india` and `/blog/saree-ka-business-kaise-start-kare`
- [ ] **Mashru Silk vs Katan Silk close-up drape comparison** → embed on `/blog/mashru-silk-vs-katan-silk` and `/blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more`

### 2.4 Expand `/wholesale` Catalog Breadth & Trust Proof
Currently `/wholesale` only has **`6` active lots, all `Mashru Silk` (`₹3,000`)**, which limits relevance for broader saree/suit queries:

- [ ] Add real wholesale lots to reach **`15–25+` active SKUs** spanning **Katan Silk, Kora Organza, Khaddi Georgette, Tissue Silk, Soft Silk, and Banarasi Suits**
- [ ] Confirm `specs.dispatchTime` on `106501`–`106506` (`"5-7"` days) matches real set-prep SLA (note: `BUSINESS_FACTS` says `Approx. 3 business days` for single/standard orders — keep wording clearly differentiated per order type)
- [ ] Add real **loom / QC facility photos** and a **named Varanasi Wholesale Desk Lead** mini-card (real person, photo, credentials — authentic Google `Who / How / Why` E-E-A-T, no AI headshots)
- [ ] Keep adding real approved **`service_reviews`** (currently only `3` total in Supabase!) so `/wholesale`, `/wholesale-banarasi-sarees`, and `/dropshipping` show rich buyer proof
- [ ] Add **macro close-up fabric/reverse-weave photos** on top fabric & comparison blogs (boosts Google Images long-tail)

### 2.5 Internal Page Polish & Opportunity Check
- [ ] Consider adding a **Jute Banarasi Saree** wholesale PLP (`/jute-banarasi-sarees-wholesale`) **ONLY** once ≥ `5` active real Jute / Jute-Silk SKUs exist in Supabase (`jute_products = 0` today; GSC already shows `15` imp at pos `12.7`!)
- [ ] Check if `public` wholesale cards need an **interactive Wholesale Margin Calculator** (cost + GST + shipping + target markup → retail price & net profit) on `/wholesale-banarasi-sarees` and `/dropshipping`
- [ ] Rewrite remaining long (>60 char) meta titles on older untouched blog posts in Supabase `blog_posts`:
  - `difference-katan-silk-and-organza-saree` (`64` chars)
  - `how-to-start-saree-reselling-business` (`61` chars)
  - `how-to-start-a-banarasi-saree-and-suit-reselling-business-with-zero-investment` (`90` chars)
  - `why-retailers-prefer-direct-from-weaver-banarasi-saree-manufacturers` (`81` chars)
  - `how-white-label-banarasi-saree-catalog-sharing-helps-resellers-grow-faster` (`86` chars)
  - `the-ultimate-wholesale-banarasi-saree-buying-guide-for-wholesalers-and-resellers` (`92` chars)
  - `how-to-identify-pure-banarasi-sarees-a-practical-guide-for-boutiques-and-resellers` (`95` chars)
  - `why-b2b-buyers-prefer-white-label-banarasi-saree-wholesale-catalogs` (`79` chars)
- [ ] Audit older blog posts that still have **`0` Markdown tables** (`wholesale-saree-buying-guide-boutiques`, `how-to-start-a-banarasi-saree-and-suit-reselling-business-with-zero-investment`, `the-ultimate-wholesale-banarasi-saree-buying-guide-for-wholesalers-and-resellers`, etc.) and add concise comparison/checklist tables + real Supabase prices

---

## 3. Phase 3 — Programmatic Hub-and-Spoke Scaling (Target: `750K–1.5M` Monthly Impressions)

> Scale at max **`+20–30%` net new indexable URLs/month** ONLY while the prior cohort achieves **`>75%` indexing within 21 days**.

### 3.1 Data-Rich Faceted PLPs (Strict Anti-Ban Gate: ≥ `5` Active In-Stock SKUs!)
Every indexable PLP must render an auto-computed Supabase summary block (SKU count, real min/median/max INR price, avg `weight_grams`, distinct fabrics/weaves, color count, last restock date). Below `5` SKUs → `noindex, follow` or merge into parent:

- [ ] **Fabric × Weave PLPs:** e.g., `katan-kadhwa-banarasi-sarees`, `kora-organza-meenakari-sarees`, `khaddi-georgette-banarasi-sarees`, `mashru-silk-banarasi-sarees`, `jute-banarasi-sarees-wholesale` *(when ≥5 SKUs)*
- [ ] **Occasion × Buyer Persona PLPs:** `bridal-banarasi-sarees`, `boutique-curated-banarasi-sets`, `festive-durga-puja-banarasi-sarees`, `south-indian-wedding-banarasi-sarees`
- [ ] **Price-Band PLPs** (mirroring Google's live SERP filter tabs): `under-999` (exists), `1000-to-3000`, `3000-to-6000`, `pure-silk-above-6000`

### 3.2 Full Hub-and-Spoke Linking & Schema Graph
- [ ] Contextual cluster linking across every new PLP: `Pillar Hub ↔ Faceted PLPs ↔ Fabric/Comparison Guides ↔ Matching ProductGroups (same fabric/weave/occasion) ↔ Native /hi/ counterpart`
- [ ] Ensure consistent structured data across the graph: `Organization`, `Person` (real authors where applicable), `ProductGroup`/`hasVariant`, `CollectionPage` + `ItemList` (or `ImageObject`), `Article` + `dateModified`, `VideoObject`, single `BreadcrumbList`
- [ ] Refresh `app/api/[[...route]]/sitemapHandler.js` if new dynamic PLP routes are added — always using real DB `updated_at`/`stockInDate` (never `new Date()`)

---

## 4. Phase 4 — Regional Expansion, Digital PR & 5M Compounding (Target: `3M–5M+` Monthly Impressions)

- [ ] **Scale Editorial Library** (target steady-state `~640–1,160` high-signal indexable URLs — zero bloat):
  - **`80–120` English guides:** saree draping styles, blouse pairing & color theory, bridal trousseau checklists, Silk Mark / GI verification, zari & silk maintenance, B2B pricing/GST/margin playbooks, Shopify/WooCommerce API sync tutorials (`/developer-api`)
  - **`120–180` Native Hindi / Hinglish / Regional guides:** wedding & festive buyer guides (Bengali, Marathi, Punjabi, Tamil/Telugu), reseller WhatsApp/Instagram playbooks, regional fabric comparisons — **human-edited only**
- [ ] **Digital PR & Off-Page Authority (GEO Citation Accelerator):**
  - Publish an annual original dataset: ***"Banarasi Handloom Wholesale & Export Price Index"*** built from anonymized Weave 365 Supabase pricing/weight/freight data
  - Pitch textile, D2C, and export publications + trade directories (IndiaMART, TradeIndia, ExportersIndia) with consistent NAP (`Nexrize Ventures`, `Chhattatale, Govindpura, Chowk, Varanasi 221001`, `+91-9919101369`)
  - Authentic founder/weaver participation on **YouTube, Reddit, Quora, and Facebook** (third-party brand mentions & UGC strongly drive AI Overview / Gemini / Perplexity / ChatGPT citations)
- [ ] **Reseller & Boutique Case Studies:** Real business names, photos, margins, and workflows (no fabricated testimonials)

---

## 5. Codebase Cleanup & Tech-Debt Backlog (Non-Blocking)

- [x] **20 Dec 2026 — Removed:** **Delete 6 unused dead `const *FaqSchema` objects** (plus unused `SUPPLIER_FAQS_EN` / `SUPPLIER_FAQS_HI` imports; zero `"FAQPage"` JSON-LD declarations remain in `app/` or `src/`):
  - `app/resell-sarees-online/page.jsx:24` (`resellFaqSchema`)
  - `app/sell-banarasi-sarees/page.jsx:66` (`sellerFaqSchema`)
  - `app/hi/sell-banarasi-sarees/page.jsx:63` (`sellerFaqSchemaHi`)
  - `src/views/AboutPage.jsx:56` (`faqSchema`)
  - `src/views/CollaborationPage.jsx:56` (`faqSchema`)
  - `src/views/CustomWovenPage.jsx:233` (`faqSchema`)
- [ ] **Resolve remaining `30` pre-existing design token violations** reported by `npm run audit:tokens`:
  - `src/styles/productCard.css` — `20` violations (`9` px font-size, `9` raw hex, `2` invalid rem)
  - `src/components/OverlapHero.jsx` — `5` violations (`1` raw hex, `4` invalid rem)
  - `src/styles/layout.css` — `3` violations (`3` raw hex)
  - `src/styles/partnerHeroVisual.css` — `2` violations (`2` raw hex)
- [ ] **Next.js 16 deprecation:** Migrate `middleware.js` → `proxy.js` when convenient (currently emits a non-blocking build warning)
- [ ] **Blog canonical sanity:** Verify `app/blog/[slug]/page.jsx` always matches visible `Breadcrumb.jsx` labels (`Home > Blog > Title` vs `Home > Insights & Blogs > Category > Title`) — currently only 1 `BreadcrumbList` emits (SSR), which fixes duplicates, so just harmonize display naming if desired
- [ ] **Double-check `/en/` `410` behavior:** Because Next.js strips trailing slashes before middleware, `/en/` currently returns `308 → /en` (then `410` on `/en`). Acceptable, or add a Cloudflare edge rule if you want direct `410` on `/en/` in 1 hop

---

## 6. Ongoing Guardrails & Pruning Protocol

### Hard Anti-Ban Rules (Never Break)
- **Zero** fabricated INR prices, weights, GSM, reviews, video URLs, or fake AI author personas
- **Zero** city doorway clones (`banarasi-saree-wholesale-in-[city]`) or thin `<5`-SKU programmatic PLPs
- **Zero** synonym / query fan-out spam pages (Google Dec 2026 AI Features policy explicitly bans this)
- **Zero** machine-translated Hindi/Hinglish dumps
- **Zero** `FAQPage` JSON-LD rich-result chasing (discontinued May 2026) or retired `SearchAction`
- **Single source of truth:** All NAP, MOQ, QC, SLA, courier, GSTIN/IEC, and currency facts come from `src/data/businessFacts.js`
- **Hard Wholesale isolation:** Keep RLS (`products_select_policy` / `product_variants_select_policy`), Developer API, `/api/catalog`, `POST /api/orders`, Shopping XML, Sitemap PDPs, Partner pages, and AI Chat Concierge blocking `category = 'Wholesale'`

### Cohort Monitoring & Pruning Schedule
| Checkpoint | Pass Criteria (Proceed `+20–30%`) | Action If Failing |
|---|---|---|
| **Day 14** (URL Inspection) | `>60%` crawled & indexed · `0` 5xx · valid canonicals/`ProductGroup` | Freeze new cohorts; fix internal links / template issues |
| **Day 30** (Indexing & Imp) | `>75%` indexed · `>50%` of cohort earning impressions | Rewrite titles/first 150 words; add unique Supabase stats & media |
| **Day 90** (Pruning Gate) | `<100` imp AND `0` clicks AND `0` leads/WhatsApp clicks | Merge & `308` redirect overlaps into parent hub; `noindex, follow` `<5`-SKU PLPs; `410` obsolete zero-backlink pages |
| **Monthly Core/Spam Check** | Indexed ratio `>80%` · `Crawled - not indexed` `<10%` | Pause scaling immediately if update triggers `>15%` drop |
