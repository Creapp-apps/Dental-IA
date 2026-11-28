-- =====================================================
-- 055 — Rebrand Dentalva (tenant 'alvarez')
-- Recalibra el navy de la web al navy real del logo y apunta el nuevo logo.
--   primario  #113569  (match exacto al isotipo dentalva)
--   hover/sec #0C2A54
--   deep/bg   #01122E
--   acento    #BBCCEA  (celeste de marca)
-- Solo afecta al tenant 'alvarez' (dentalva.ar). El fallback global #2563eb
-- y el resto de los tenants quedan intactos.
-- =====================================================

-- Tenant: color primario propaga a toda la UI vía src/lib/theme.ts (hue del hex).
UPDATE public.tenants
SET color_primario   = '#113569',
    color_secundario = '#0C2A54',
    logo_url         = '/icon.png'   -- tile navy + isotipo blanco: sirve login (dark) y favicon (tab claro)
WHERE slug = 'alvarez';

-- Landing config: paleta + logo de header (imagen).
UPDATE public.landing_config AS lc
SET color_primary       = '#113569',
    color_primary_hover = '#0C2A54',
    color_accent        = '#BBCCEA',
    color_bg_hero       = '#EEF3FA',  -- tinte navy claro (reemplaza el tinte teal)
    color_bg_dark       = '#01122E',
    logo_url            = '/icon.png',
    logo_config         = jsonb_build_object(
        'type',        'image',
        'image_url',   '/logo.png',   -- lockup navy horizontal (se invierte a blanco en dark mode vía CSS)
        'image_scale', 85,
        'text',        'dentalva',
        'font',        'font-sans',
        'icon',        'none',
        'color_style', 'solid'
    ),
    updated_at = NOW()
FROM public.tenants AS t
WHERE lc.tenant_id = t.id
  AND t.slug = 'alvarez';
