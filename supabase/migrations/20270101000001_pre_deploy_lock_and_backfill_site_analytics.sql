-- =============================================================================
-- Migration: Pre-deploy lock and backfill for public.site_analytics
-- Stage 1 of 2 (ZERO-DOWNTIME)
--
-- IMPORTANT: RUN BEFORE deploying the updated Cloudflare Pages app.
--
-- What this migration does:
--   1. Immediately closes the RLS leak (`using (public.is_admin() or true)`)
--      on public.site_analytics so only authenticated admins can SELECT rows.
--   2. Ensures public.profiles.acquisition jsonb column exists.
--   3. Idempotently backfills public.profiles.acquisition from
--      public.site_analytics for existing profiles whose acquisition is NULL or
--      empty ('{}'::jsonb), matching the closest pre-signup visit within
--      [created_at - 60 minutes, created_at + 2 minutes], preferring matching
--      city and excluding /admin and localhost/local dev rows.
--      Existing non-empty acquisition values are NEVER overwritten.
--
-- Safe & idempotent on both production and fresh databases (no-ops cleanly if
-- public.site_analytics does not exist).
-- =============================================================================

BEGIN;

-- 1. Ensure public.profiles has the acquisition jsonb column.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS acquisition jsonb DEFAULT '{}'::jsonb;

-- 2. Lock down public.site_analytics RLS and backfill profiles.acquisition.
DO $$
DECLARE
  v_backfilled_count integer := 0;
BEGIN
  IF to_regclass('public.site_analytics') IS NULL THEN
    RAISE NOTICE 'public.site_analytics does not exist; skipping RLS lock and backfill.';
    RETURN;
  END IF;

  -- Revoke public/non-admin read exposure immediately.
  EXECUTE 'ALTER TABLE public.site_analytics ENABLE ROW LEVEL SECURITY';
  EXECUTE 'DROP POLICY IF EXISTS "Admin select site analytics" ON public.site_analytics';
  EXECUTE $policy$
    CREATE POLICY "Admin select site analytics"
      ON public.site_analytics FOR SELECT
      TO authenticated
      USING (public.is_admin())
  $policy$;

  -- Idempotently backfill empty buyer acquisition records from site_analytics.
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE $sql$
      UPDATE public.profiles p
      SET acquisition = jsonb_build_object(
        'source_category', matched.source_category,
        'source_name', matched.source_name,
        'referrer', matched.referrer,
        'landing_page', COALESCE(NULLIF(matched.path, ''), '/'),
        'city', matched.city,
        'captured_at', matched.created_at,
        'backfilled_from_site_analytics', true
      )
      FROM (
        SELECT
          pr.id AS profile_id,
          sa.source_category,
          sa.source_name,
          sa.referrer,
          sa.path,
          sa.city,
          sa.created_at
        FROM public.profiles pr
        JOIN LATERAL (
          SELECT
            s.source_category,
            s.source_name,
            s.referrer,
            s.path,
            s.city,
            s.created_at
          FROM public.site_analytics s
          WHERE pr.created_at IS NOT NULL
            AND s.created_at >= (pr.created_at - interval '60 minutes')
            AND s.created_at <= (pr.created_at + interval '2 minutes')
            AND lower(COALESCE(s.path, '')) NOT LIKE '/admin%'
            AND lower(COALESCE(s.path, '')) NOT LIKE '%/admin%'
            AND lower(COALESCE(s.city, '')) NOT LIKE '%local dev%'
            AND lower(COALESCE(s.referrer, '')) NOT LIKE '%localhost%'
            AND lower(COALESCE(s.referrer, '')) NOT LIKE '%127.0.0.1%'
          ORDER BY
            CASE
              WHEN NULLIF(btrim(COALESCE(pr.city, '')), '') IS NOT NULL
                AND lower(COALESCE(s.city, '')) LIKE '%' || lower(btrim(pr.city)) || '%'
              THEN 0
              ELSE 1
            END ASC,
            ABS(EXTRACT(EPOCH FROM (pr.created_at - s.created_at))) ASC,
            s.created_at DESC
          LIMIT 1
        ) sa ON true
        WHERE pr.acquisition IS NULL
           OR pr.acquisition = '{}'::jsonb
           OR pr.acquisition = 'null'::jsonb
      ) matched
      WHERE p.id = matched.profile_id
        AND (
          p.acquisition IS NULL
          OR p.acquisition = '{}'::jsonb
          OR p.acquisition = 'null'::jsonb
        )
    $sql$;

    GET DIAGNOSTICS v_backfilled_count = ROW_COUNT;
    RAISE NOTICE 'Backfilled public.profiles.acquisition for % row(s).', v_backfilled_count;
  END IF;
END
$$;

COMMIT;
