UPDATE public.tenants SET logo_url = '/icon.png' WHERE slug = 'alvarez';

UPDATE public.landing_config AS lc
SET logo_url = '/icon.png',
    logo_config = jsonb_set(lc.logo_config, '{image_url}', '"/logo.png"'),
    updated_at = NOW()
FROM public.tenants AS t
WHERE lc.tenant_id = t.id
  AND t.slug = 'alvarez';
