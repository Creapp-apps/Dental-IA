-- =====================================================
-- 064 — El logo Dentalva es del tenant 'alvarez', no de la plataforma
-- Los assets de Dentalva pasan a /tenants/alvarez/. Los de raíz (/icon.png,
-- /logo.png, favicon, apple-icon) vuelven a ser los de Dental-IA.
-- =====================================================
UPDATE public.tenants
SET logo_url = '/tenants/alvarez/icon.png'
WHERE slug = 'alvarez';

UPDATE public.landing_config AS lc
SET logo_url = '/tenants/alvarez/icon.png',
    logo_config = jsonb_set(lc.logo_config, '{image_url}', '"/tenants/alvarez/logo.png"'),
    updated_at = NOW()
FROM public.tenants AS t
WHERE lc.tenant_id = t.id
  AND t.slug = 'alvarez';
