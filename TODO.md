# Weave 365 — SEO, AEO, GEO & 5M-Impression Roadmap TODO

> **Last Updated:** 1 Jan 2027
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
- [x] **1 Jan 2027 — Post-deploy live HTTP checks (verified):**
  - `https://www.weave365.com/wholesale/products?page=2` → now returns `200` (`canonical` = `?page=2`, `index, follow`) because active `Wholesale` catalog grew to `36` sets (2 pages); out-of-range `?page=99` properly returns `308` → `/wholesale/products?page=2`
  - `https://www.weave365.com/wholesale-banarasi-sarees` → **1** `BreadcrumbList` block, **1** `<main>`, `<title>` `55` chars (decoded)
  - `https://www.weave365.com/blog/mashru-silk-vs-katan-silk` → **1** `BreadcrumbList` block, **1** `<main>`, `<title>` = `Mashru Silk vs Katan Silk: Prices & Guide | Weave 365` (`53` chars decoded)
  - `https://www.weave365.com/handloom-vs-powerloom-guide` → **1** `<main>` landmark
  - `https://www.weave365.com/wholesale` → `Set Weight` table header present (`Wholesale Banarasi Sarees from ₹2,680 | Weave 365`)
  - `https://www.weave365.com/sarees`, `/suits`, `/dropshipping` → live titles reflect updated Supabase `page_seo_settings` (`46`, `45`, `47` chars decoded)

### 0.2 Run GSC URL Inspection → Request Indexing
- [x] **1 Jan 2027 — Verified in GSC (`sc-domain:weave365.com`): `11/11` URLs are `URL is on Google` (100% indexed!):**
  - `https://www.weave365.com/wholesale` — Indexed
  - `https://www.weave365.com/wholesale/products` — Indexed
  - `https://www.weave365.com/katan-silk-sarees` — Indexed
  - `https://www.weave365.com/organza-banarasi-sarees` — Indexed
  - `https://www.weave365.com/blog/pure-banarasi-saree-kaise-pehchane` — Indexed
  - `https://www.weave365.com/blog/saree-ka-business-kaise-start-kare` — Indexed
  - `https://www.weave365.com/blog/banarasi-weaves-guide` — Indexed
  - `https://www.weave365.com/blog/types-of-silk-sarees-in-india-guide` — Indexed
  - `https://www.weave365.com/blog/organza-vs-tissue-vs-georgette-banarasi-sarees` — Indexed
  - `https://www.weave365.com/blog/how-to-store-dry-clean-pure-banarasi-silk-saree` — Indexed
  - `https://www.weave365.com/blog/mashru-silk-vs-katan-silk` — Indexed (`Last crawl: 28 Dec 2026`; `User-declared canonical: None` on that crawl even though live SSR HTML includes it) → **Request Indexing submitted successfully (1 Jan 2027)**

### 0.3 GA4 Admin Verification & Reporting Hygiene
Property: `weave365.com` (`379454317` / `G-4K369BHS5L`) — **Verified 1 Jan 2027**

- [x] **1 Jan 2027 — Confirmed live events flowing post-18 Dec (`19–31 Dec 2026`):**
  - `generate_lead`: **`1`** (1 user)
  - `whatsapp_click`: **`40`** (26 users; 28d = `41`)
  - `sign_up`: **`16`** (12 users)
  - `add_to_cart`: **`15`** (9 users) · `begin_checkout`: **`21`** (12 users) · `purchase`: **`1`** (`₹3,213.00`)
  - `form_start`: **`105`** (55 users) → `form_submit`: **`4`** (`3.8%`, up from `1.1%` baseline; 28d = `307` → `5`)
- [ ] **Monitor `/admin` residual views:** Dropped sharply from `354` (28d) → `13` (19–31 Dec) → **`2` (last 7d, 25–31 Dec)**; re-check next week to confirm `0`
- [x] **1 Jan 2027 — Key Events already clean:** `homepage_reseller_click` and `homepage_wholesale_click` are both **OFF**. Active Key Events are strictly: `form_submit`, `generate_lead`, `purchase`, `sign_up`, `whatsapp_click`

---

## 1. Mandatory Checkpoint Gate (`1–3 January 2027` — Checked `1 Jan 2027`)

> **Result:** **Traffic & Core Update resilience PASSED** (`7d: 1,760 imp / 100 clk / 5.7% CTR / pos 7.9`, up `+46%` imp / `+56%` clk vs `12–18 Dec`; `11/11` new URLs indexed). **Technical error validations still in progress** (`5xx`: `51`, `404`: `121`, `Crawled - not indexed`: `64`, overall indexed ratio `51.77%`). Safe for small controlled improvements; wait for `5xx`/`404` cleanup before launching large new URL cohorts.

- [x] **1 Jan 2027 — Audited all `51` GSC `Server error (5xx)` URLs live (`0` active 5xx errors!):** Validation `Started` (`Pending: 51, Failed: 0`; all 51 are stale crawls from Jul–13 Nov 2026). Live probe: **`36` return `200 OK`**, **`12` return `308` redirect**, **`3` return `404` (archived Under-999 SKUs `602001`, `602004`, `602006`)**, **`0` return `5xx`**.
- [x] **1 Jan 2027 — Audited all `121` GSC `Not found (404)` URLs & applied fixes locally (awaiting commit/deploy + GSC re-validation):**
  - Only **`4` URLs** actually failed post-18 Dec re-crawl: `/en/` (`308 → /en` then `410`), `/saree/107001?color=As on Image` & `?color=Orange` (deleted SKU → now `410`), and `/cdn-cgi/l/email-protection` (added `Disallow: /cdn-cgi/l/` in `public/robots.txt`)
  - Expanded `middleware.js` **`410 Gone`** rules (+ removed `|html` exclusion from `config.matcher`) for PrestaShop legacy paths (`/3-shop*`, `/4-sarees*`, `/7-everyday-festive*`, `/art/*`, `/brand/*`, `/content/*`, `/module/*`, `/prices-drop`, `/new-products`, `/best-sellers`, `/blog.html`, `/blog/*.html`, `/sarees/*.html`, `/wp-admin*`, `/$`, `/&`), dead test blogs (`/blog/test2`, `/blog/test4`), and archived/deleted SKUs (`107001`, `100000`, `602001`, `602004`, `602006`)
  - Added **`22` permanent (`308`) redirects** in `next.config.js` for renamed/legacy Weave 365 pages (all targets verified `200 OK`)
- [x] **1 Jan 2027 — Post-deploy GSC `Not found (404)` validation started:** Clicked **Start New Validation** (`Started: 01/01/2027`, `PENDING: 121` / `FAILED: 0`) after live cutover of `410` rules & `22` `308` redirects
- [ ] **GSC `Crawled - currently not indexed` validation:** Dropped `104` → **`64`** pages (Validation: **Failed** — `23` `/saree/`, `11` `?color=`, `10` `/under-999/`, `5` `/suit/`, `5` `/blog/` incl. dead `test2`/`test4` now `410`, plus assets/font/API proxy URLs)
- [ ] **GSC `Discovered - currently not indexed`:** **`10`** pages (Validation: **Passed**)
- [ ] **GSC Indexing ratio:** Climbed `29.2%` (`179/614`) → **`51.77%`** (`496/958`) → target **`>70%`**
- [x] **1 Jan 2027 — New cohort indexing rate:** **`11/11` (`100%`)** of Section `0.2` URLs show `URL is on Google` (far above `60–75%` gate)
- [x] **1 Jan 2027 — CTR / Drop Recovery snapshot (28d baseline check; 7d overall `1,760` imp / `100` clk / `5.7%` CTR / pos `7.9`):**
  - `/blog/how-to-start-a-saree-reselling-business-from-home-in-india`: `7` clk / `779` imp / `0.9%` CTR / pos `10.0` *(watch CTR/title)*
  - `/blog/top-banarasi-saree-fabrics-explained-katan-silk-organza-tissue-mashru-and-more`: `3` clk / `1,040` imp / **`0.3%` CTR** / pos `8.6` → **1 Jan 2027 CTR refresh applied live in Supabase** (`meta_title` `56` chars, `meta_description` `141` chars, price-led opening hook; re-check CTR in 14–21 days)
  - `/handloom-vs-powerloom-guide`: `1` clk / `135` imp / `0.7%` CTR / pos `15.4` → **1 Jan 2027 CTR/ranking refresh applied locally** (`meta_title` `58` chars incl. `Banarasi Saree (5 Tests)`, `meta_description` `148` chars, answer-first `<h1>`/intro hook, live Jan 2027 Tissue & Mashru lot counts; awaiting commit/deploy)
  - `/blog/banarasi-saree-buying-guide-for-kashi-visitors`: `7` clk / `332` imp / `2.1%` CTR / pos **`8.3`** *(climbed from `10.3`!)*
  - `/sarees`: `7` clk / `282` imp / `2.5%` CTR / pos **`6.5`** *(holding)*
  - `/suits`: `5` clk / `116` imp / `4.3%` CTR / pos `7.3`
  - `/wholesale-banarasi-sarees`: `3` clk / `82` imp / `3.7%` CTR / pos `9.8`
  - `/dropshipping`: **`78` clk / `550` imp / `14.2%` CTR / pos `3.4`** *(strong winner)*
- [x] **1 Jan 2027 — Core Update Decision Rule:** No drop — 7d impressions grew **`+46%`** (`1,204` → `1,760`) and clicks grew **`+56%`** (`64` → `100`). Safe to proceed cautiously once `5xx`/`404` causes are audited.

---

## 2. Phase 2 — Remaining Work (Target: `100K–250K` Monthly Impressions)

*(Already completed in `7bb74b8`: Hinglish pillars `pure-banarasi-saree-kaise-pehchane` & `saree-ka-business-kaise-start-kare`, `banarasi-weaves-guide`, `types-of-silk-sarees-in-india-guide`, `organza-vs-tissue-vs-georgette-banarasi-sarees`, `how-to-store-dry-clean-pure-banarasi-silk-saree`, `/wholesale` + `/wholesale/products` + Rate & Spec Table.)*

### 2.0 Navigation Menu, Split Dropdowns & Sitewide Directory Overhaul *(Completed & committed on `main`; live Supabase synced)*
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
- [x] **21 Dec 2026 — Verified desktop (`1440×900`, `1280×800`, `1024×768`) + mobile (`390×844`) in Playwright Chromium** (`57/57` unique internal URLs returned HTTP `200`, `0` console errors, `0` hydration warnings, `0` clipped panels, `0` wrapped links, `5/5` active-tab assertions passed, `Escape` focus return + outside click verified), `npm run audit:tokens` (`0` new violations, `30` pre-existing), & `npm run build` (`exit 0`, `40/40` static pages) — *verified committed on `main` (`1 Jan 2027`)*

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
*(Updated 1 Jan 2027: live Supabase `Wholesale` category now has **`36` active lots** — `30` Mashru Silk `₹3,000–₹3,900/pc` + `6` Tissue `₹2,680–₹2,740/pc`! Remaining gap: add Katan Silk, Kora Organza, Khaddi Georgette, Soft Silk & Suit wholesale sets.)*

- [ ] Expand beyond Mashru Silk & Tissue to include **Katan Silk, Kora Organza, Khaddi Georgette, Soft Silk, and Banarasi Suits** wholesale sets
- [ ] Confirm `specs.dispatchTime` on `106501`–`106506` (`"5-7"` days) matches real set-prep SLA (note: `BUSINESS_FACTS` says `Approx. 3 business days` for single/standard orders — keep wording clearly differentiated per order type)
- [ ] Add real **loom / QC facility photos** and a **named Varanasi Wholesale Desk Lead** mini-card (real person, photo, credentials — authentic Google `Who / How / Why` E-E-A-T, no AI headshots)
- [ ] Keep adding real approved **`service_reviews`** (currently only `3` total in Supabase!) so `/wholesale`, `/wholesale-banarasi-sarees`, and `/dropshipping` show rich buyer proof
- [ ] Add **macro close-up fabric/reverse-weave photos** on top fabric & comparison blogs (boosts Google Images long-tail)

### 2.5 Internal Page Polish & Opportunity Check
- [ ] Consider adding a **Jute Banarasi Saree** wholesale PLP (`/jute-banarasi-sarees-wholesale`) **ONLY** once ≥ `5` active real Jute / Jute-Silk SKUs exist in Supabase (`jute_products = 0` today; GSC already shows `15` imp at pos `12.7`!)
- [x] **1 Jan 2027 — Added then removed Interactive Wholesale Margin Calculator** (`WholesaleMarginCalculator.jsx` + `wholesaleMarginCalculator.css` removed from `/wholesale-banarasi-sarees` and `/dropshipping` per user preference)
- [x] **1 Jan 2027 — Rewrote all 8 long (>60 char) meta titles in Supabase `blog_posts`** (now `22/22` posts `≤ 58` chars; also trimmed leading space on `why-retailers-prefer-direct-from-weaver-banarasi-saree-manufacturers`):
  - `difference-katan-silk-and-organza-saree` (`64` → `49` chars)
  - `how-to-start-saree-reselling-business` (`61` → `54` chars)
  - `how-to-start-a-banarasi-saree-and-suit-reselling-business-with-zero-investment` (`90` → `53` chars)
  - `why-retailers-prefer-direct-from-weaver-banarasi-saree-manufacturers` (`81` → `54` chars)
  - `how-white-label-banarasi-saree-catalog-sharing-helps-resellers-grow-faster` (`86` → `54` chars)
  - `the-ultimate-wholesale-banarasi-saree-buying-guide-for-wholesalers-and-resellers` (`92` → `56` chars)
  - `how-to-identify-pure-banarasi-sarees-a-practical-guide-for-boutiques-and-resellers` (`95` → `56` chars)
  - `why-b2b-buyers-prefer-white-label-banarasi-saree-wholesale-catalogs` (`79` → `55` chars)
- [x] **1 Jan 2027 — Audited all 22 Supabase `blog_posts` and added concise Markdown comparison/checklist tables** to all **9** previously table-less posts using live Supabase Jan 2027 catalog benchmarks & `BUSINESS_FACTS` (`0/22` missing tables now)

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
  - Pitch textile, D2C, and export publications + trade directories (IndiaMART, TradeIndia, ExportersIndia) with consistent NAP (`Nexrize Ventures`, `Chhattatale, Govindpura, Chowk, Varanasi 221001`, `+91-8948489484`)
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
- [x] **1 Jan 2027 — Resolved all `301` design token violations (`npm run audit:tokens` now `0` violations across `70` CSS & `319` UI files):**
  - Created `src/styles/tokens/themes.css` (imported in `src/styles/tokens/index.css`) to house intentional vertical palettes (`--wholesale-teal`, `--hero-navy`, `--wl-*`, `--sp-*`, `--ds-*`, `--api-*`) and admin analytics aura tokens (`--wa-raw-*`)
  - Cleaned `src/styles/admin.css` (`216` → `0`), `src/styles/layout.css` (`27` → `0`), `src/styles/developerApiLanding.css` (`21` → `0`), `src/styles/productCard.css` (`14` → `0`), `src/styles/partnerProgram.css` (`10` → `0`), `src/styles/dropshipping.css` (`6` → `0`), `src/components/OverlapHero.jsx` (`5` → `0`), `src/styles/partnerHeroVisual.css` (`1` → `0`), and `src/features/new-year-offer/NewYearTicket.jsx` (`1` → `0`)
- [x] **1 Jan 2027 — Migrated off `@cloudflare/next-on-pages` to `@opennextjs/cloudflare@1.21.2` + `next@16.5.3` + `wrangler@4.177.0` + `proxy.js` (verified via `npm run cf:build`, `wrangler deploy --dry-run` `2.37 MiB` gzip, `workerd` smoke tests, and `audit:tokens` `0` violations):**
  - Replaced `getRequestContext` → `getCloudflareContext` across all 5 files (+ `countryPricingHandler.js` & `edgeDataCache.js` comment), removed `export const runtime = 'edge'` from all `44` files (`49/49` static pages now prerender!), and wrapped `<BlogList />` in `<Suspense>` in `app/blog/BlogClient.jsx`
  - Converted `middleware.js` → `proxy.js` (preserving all `301`/`308`/`410`/geo rules) and synced `CSP_DIRECTIVES` with `next.config.js` (fixed dropped `apis.google.com`, `www.gstatic.com`, `www.google.com`)
  - Added `open-next.config.ts`, switched `wrangler.jsonc` to Workers + Static Assets (`ASSETS`, `WORKER_SELF_REFERENCE`, `observability.traces.enabled: true`), and updated `package.json` scripts (`cf:build`, `cf:preview`, `cf:deploy`)
  - **Live production cutover COMPLETE (`1 Jan 2027`):**
    - Compacted `public/_headers` CSP line (`2,186` → `1,915` chars, fixes code `100324`), enabled `NEXT_PUBLIC_PAYPAL_ENABLED=true` & `NEXT_PUBLIC_PAYPAL_ENVIRONMENT=PRODUCTION` in `wrangler.jsonc` & `.env.local`, rebuilt (`49/49` static pages), and deployed `weave365` Worker (`Version: 88154c97-09c3-4665-84e5-5d919aa56a8c`, startup `15 ms`)
    - Uploaded all **`28/28` secrets** (`24` from `.env.local` + `4` Live PayPal: `APP-8JY41959W7112170L`, webhook `50Y17093NR520020A`) + `20` plain-text vars (`48/48` parity with Pages!)
    - Moved both `weave365.com` and `www.weave365.com` from legacy Pages project `weave365` to Worker `weave365` Custom Domains (and uncommented `routes` in `wrangler.jsonc`); `weave365.pages.dev` remains intact as instant rollback fallback
    - **Verified `17/17` live production checks** (`https://weave365.com` `301` → `www`, `/` `200` + full synced CSP, margin calculators, new Handloom title, `BreadcrumbList=1`, `/api/country-pricing`, `/sitemap.xml`, `410` rules, `308` redirects, `/checkout` `200`)
    - **Bumped `compatibility_date` → `2026-12-17`** (`Version: a5767b86-c349-4390-8d87-999d1982120a`), disabled Git auto-builds on legacy Pages project `weave365` (`weave365.pages.dev` kept as rollback), and verified `Not found (404)` GSC validation **Started (`01/01/2027`)**
    - **Enabled `r2IncrementalCache` + Cloudflare Workers Builds (`1 Jan 2027`):** Bound `NEXT_INC_CACHE_R2_BUCKET` → `weave365-cache`, seeded R2, connected `abanzubair/weave365-b2b` (`main`, `npm run cf:build`, `npx opennextjs-cloudflare deploy`, Build cache On, `23/23` `NEXT_PUBLIC_*` build vars), fixed live **PRODUCTION** PhonePe secrets from `.env.cloudflare`, and verified **first auto-deploy succeeded** (`4e45274` → `Version: fa266911-b652-41cf-a904-7cd861683888`, `52` fresh entries under `incremental-cache/dzd6mMUNqnzKSXIdVbWya/`)
    - **Post-cutover ISR fix & cleanup (`559d07a`, `1 Jan 2027`):** Added `queue: memoryQueue` to `open-next.config.ts` (fixes `Failed to revalidate stale page /` using `WORKER_SELF_REFERENCE`), added 14-day R2 lifecycle rule on `incremental-cache/` + purged `57` old `sMH2lHnNsRt3fLrEBMWrm` files, deleted `scripts/apply-routes.js` & `scripts/custom_routes.json`, removed unused `vercel` devDep, unified `src/utils/cspConfig.js` across `next.config.js` & `proxy.js`, dropped unused `x-detected-country` header, and renamed local analytics token in `.env.local` → `CF_ANALYTICS_API_TOKEN` (`cloudflareProvider.js` supports both)
    - **Remaining manual follow-ups:** (1) Rotate PayPal live secret in PayPal Dashboard (pasted in chat during setup) and update Worker via `wrangler secret put PAYPAL_CLIENT_SECRET`; (2) run a real low-value live PayPal checkout test when convenient; (3) optionally retire legacy Pages project `weave365` after 1–2 weeks of clean Workers traffic
- [x] **1 Jan 2027 — Harmonized blog breadcrumb labels:** Aligned `app/blog/[slug]/page.jsx` (SSR `BreadcrumbList` JSON-LD), `src/views/BlogPost.jsx`, and `src/views/BlogList.jsx` so every blog trail consistently uses `Home > Blog > [Category] > Title`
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
