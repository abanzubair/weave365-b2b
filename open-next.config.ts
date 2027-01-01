import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";

export default defineCloudflareConfig({
  // Persists Next.js ISR/SSG cache entries in R2 (`NEXT_INC_CACHE_R2_BUCKET` -> `weave365-cache`)
  // under `incremental-cache/<buildId>/<hash>.<cacheType>`, isolated from the app's
  // `edge_cache/v1/` and `analytics_cache/v1/` prefixes.
  // See https://opennext.js.org/cloudflare/caching for details.
  incrementalCache: r2IncrementalCache,
});
