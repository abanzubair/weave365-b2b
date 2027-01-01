import { defineCloudflareConfig } from "@opennextjs/cloudflare";
// import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

export default defineCloudflareConfig({
  // Incremental cache defaults to "dummy" (no-op) so we do not write to R2 before cutover.
  // To enable persistent ISR caching later, bind `NEXT_INC_CACHE_R2_BUCKET` in wrangler.jsonc
  // and uncomment the `r2IncrementalCache` import and option below.
  // Safe to share `weave365-cache`: OpenNext writes under `incremental-cache/<buildId>/<hash>.<cacheType>`
  // (override with `NEXT_INC_CACHE_R2_PREFIX`), which does not collide with the app's
  // `edge_cache/v1/` or `analytics_cache/v1/` prefixes.
  // See https://opennext.js.org/cloudflare/caching for details.
  // incrementalCache: r2IncrementalCache,
});
