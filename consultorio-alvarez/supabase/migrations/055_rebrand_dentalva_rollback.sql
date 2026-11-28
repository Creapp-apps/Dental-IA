-- =====================================================
-- 055 ROLLBACK — Rebrand Dentalva (tenant 'alvarez')
-- Restaura la convención previa (navy web #2563eb) y el logo tipográfico default.
-- NOTA: si el tenant tenía valores propios distintos, restaurar desde backup.
-- =====================================================

UPDATE public.tenants
SET color_primario   = '#2563eb',
    color_secundario = '#1e40af',
    logo_url         = NULL
WHERE slug = 'alvarez';

UPDATE public.landing_config AS lc
SET color_primary       = '#2563eb',
    color_primary_hover = '#1d4ed8',
    color_accent        = '#60a5fa',
    color_bg_hero       = '#eff6ff',
    color_bg_dark       = '#0b1525',
    logo_url            = NULL,
    logo_config         = jsonb_build_object(
        'type',        'text',
        'text',        'Consultorio',
        'font',        'font-sans',
        'icon',        'Stethoscope',
        'color_style', 'gradient'
    ),
    updated_at = NOW()
FROM public.tenants AS t
WHERE lc.tenant_id = t.id
  AND t.slug = 'alvarez';
