import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import memoryQueue from "@opennextjs/cloudflare/overrides/queue/memory-queue";

export default defineCloudflareConfig({
  // Persists Next.js ISR/SSG cache entries in R2 (`NEXT_INC_CACHE_R2_BUCKET` -> `weave365-cache`)
  // under `incremental-cache/<buildId>/<hash>.<cacheType>`, isolated from the app's
  // `edge_cache/v1/` and `analytics_cache/v1/` prefixes.
  // See https://opennext.js.org/cloudflare/caching for details.
  incrementalCache: r2IncrementalCache,
  // Required for background ISR revalidation when pages go stale (otherwise OpenNext defaults
  // to the "dummy" queue, which throws "Failed to revalidate stale page /").
  // Uses the existing `WORKER_SELF_REFERENCE` service binding (zero extra infra or cost).
  queue: memoryQueue,
});
