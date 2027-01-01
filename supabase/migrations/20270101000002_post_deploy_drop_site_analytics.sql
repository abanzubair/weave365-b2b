-- =============================================================================
-- Migration: Post-deploy drop of legacy public.site_analytics table
-- Stage 2 of 2 (ZERO-DOWNTIME)
--
-- IMPORTANT: RUN ONLY AFTER the updated app is deployed and verified on
-- Cloudflare Pages (i.e. /api/analytics POST is removed, admin UI no longer
-- queries public.site_analytics, and Stage 1 backfill has been verified).
--
-- No blind CASCADE is used so Postgres will safely abort if any unexpected
-- view, foreign key, trigger, or object still depends on public.site_analytics.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Pre-drop verification queries (run manually BEFORE executing the DROP below)
-- -----------------------------------------------------------------------------
-- 1. Check remaining row count and disk usage:
-- SELECT count(*) AS row_count,
--        pg_size_pretty(pg_total_relation_size('public.site_analytics')) AS total_size
-- FROM public.site_analytics;
--
-- 2. Confirm Stage 1 backfill populated profiles.acquisition:
-- SELECT count(*) AS backfilled_profiles
-- FROM public.profiles
-- WHERE (acquisition->>'backfilled_from_site_analytics')::boolean IS TRUE;
--
-- 3. Check for any unexpected views, RPCs, FKs, or triggers depending on it:
-- SELECT
--   dependent_ns.nspname AS dependent_schema,
--   dependent_view.relname AS dependent_object,
--   dependent_view.relkind AS object_kind,
--   d.deptype AS dependency_type
-- FROM pg_depend d
-- JOIN pg_rewrite r ON r.oid = d.objid
-- JOIN pg_class dependent_view ON dependent_view.oid = r.ev_class
-- JOIN pg_namespace dependent_ns ON dependent_ns.oid = dependent_view.relnamespace
-- JOIN pg_class source_table ON source_table.oid = d.refobjid
-- JOIN pg_namespace source_ns ON source_ns.oid = source_table.relnamespace
-- WHERE source_ns.nspname = 'public'
--   AND source_table.relname = 'site_analytics'
--   AND dependent_view.oid <> source_table.oid
-- UNION ALL
-- SELECT
--   con_ns.nspname AS dependent_schema,
--   con.conname AS dependent_object,
--   'constraint'::"char" AS object_kind,
--   'f'::"char" AS dependency_type
-- FROM pg_constraint con
-- JOIN pg_class ref_tbl ON ref_tbl.oid = con.confrelid
-- JOIN pg_namespace ref_ns ON ref_ns.oid = ref_tbl.relnamespace
-- JOIN pg_namespace con_ns ON con_ns.oid = con.connamespace
-- WHERE ref_ns.nspname = 'public'
--   AND ref_tbl.relname = 'site_analytics';

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.site_analytics') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Anyone can insert site analytics" ON public.site_analytics';
    EXECUTE 'DROP POLICY IF EXISTS "Admin select site analytics" ON public.site_analytics';
  END IF;
END
$$;

DROP INDEX IF EXISTS public.site_analytics_created_at_idx;
DROP INDEX IF EXISTS public.site_analytics_source_category_idx;
DROP INDEX IF EXISTS public.site_analytics_source_name_idx;

-- Intentionally NO CASCADE.
DROP TABLE IF EXISTS public.site_analytics;

COMMIT;

-- -----------------------------------------------------------------------------
-- Post-drop health & size verification (run manually AFTER executing the DROP)
-- -----------------------------------------------------------------------------
-- SELECT
--   to_regclass('public.site_analytics') AS site_analytics_exists_should_be_null,
--   pg_size_pretty(pg_database_size(current_database())) AS current_db_size;
