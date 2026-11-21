-- Flag de add-on Google Ads y contenedor GTM por tenant. El add-on habilita la
-- medición y el reporte de Google Ads; gtm_container_id guarda el ID del
-- contenedor GTM del sitio público (NULL = sin GTM).
ALTER TABLE public.tenants
  ADD COLUMN IF NOT EXISTS addon_google_ads BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS gtm_container_id TEXT;
COMMENT ON COLUMN public.tenants.addon_google_ads IS 'Habilita la medición y el reporte de Google Ads para este tenant.';
COMMENT ON COLUMN public.tenants.gtm_container_id IS 'ID del contenedor GTM del sitio público del tenant (GTM-XXXX). NULL = sin GTM.';
