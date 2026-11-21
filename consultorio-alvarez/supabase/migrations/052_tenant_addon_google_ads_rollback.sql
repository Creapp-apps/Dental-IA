-- Rollback de la migración 052.
ALTER TABLE public.tenants
  DROP COLUMN IF EXISTS addon_google_ads,
  DROP COLUMN IF EXISTS gtm_container_id;
