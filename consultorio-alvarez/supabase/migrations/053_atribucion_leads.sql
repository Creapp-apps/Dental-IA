-- ============================================================
-- MIGRACIÓN 053: ATRIBUCIÓN DE LEADS (Gestión de Google Ads)
-- Guarda la atribución de marketing + estado de embudo de cada lead (turno).
-- Spec: docs/superpowers/specs/2026-11-21-gestion-google-ads.md
-- ============================================================

-- 1. ENUM de estado de embudo (los valores se espejan en un tipo TS).
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'estado_funnel') THEN
        CREATE TYPE estado_funnel AS ENUM ('nuevo', 'calificado', 'cita', 'venta', 'perdido');
    END IF;
END $$;

-- 2. TABLA
-- tenant_id usa get_user_tenant_id() (definida en 001, convención de las migraciones).
CREATE TABLE IF NOT EXISTS public.atribucion_leads (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id             UUID NOT NULL DEFAULT get_user_tenant_id() REFERENCES public.tenants(id) ON DELETE CASCADE,
    turno_id              UUID REFERENCES public.turnos(id) ON DELETE CASCADE,
    paciente_id           UUID REFERENCES public.pacientes(id) ON DELETE SET NULL,
    gclid                 TEXT,
    gbraid                TEXT,
    wbraid                TEXT,
    utm_source            TEXT,
    utm_medium            TEXT,
    utm_campaign          TEXT,
    utm_term              TEXT,
    utm_content           TEXT,
    keyword               TEXT,
    landing_url           TEXT,
    fuente                TEXT NOT NULL DEFAULT 'directo' CHECK (fuente IN ('web_ads', 'whatsapp', 'directo')),
    estado_funnel         estado_funnel NOT NULL DEFAULT 'nuevo',
    primera_respuesta_at  TIMESTAMPTZ,
    conversion_name       TEXT,
    conversion_subida_at  TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. ÍNDICES
CREATE INDEX IF NOT EXISTS idx_atribucion_leads_tenant  ON public.atribucion_leads(tenant_id);
CREATE INDEX IF NOT EXISTS idx_atribucion_leads_turno   ON public.atribucion_leads(turno_id);
CREATE INDEX IF NOT EXISTS idx_atribucion_leads_funnel  ON public.atribucion_leads(estado_funnel);
CREATE INDEX IF NOT EXISTS idx_atribucion_leads_pendiente_subida
    ON public.atribucion_leads(tenant_id) WHERE conversion_subida_at IS NULL;

-- 4. updated_at automático (función de 001).
DROP TRIGGER IF EXISTS trg_atribucion_leads_updated_at ON public.atribucion_leads;
CREATE TRIGGER trg_atribucion_leads_updated_at
    BEFORE UPDATE ON public.atribucion_leads
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at();

-- 5. RLS: aislamiento multi-tenant (mismo patrón que 043). service_role bypassea RLS.
ALTER TABLE public.atribucion_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_atribucion_leads" ON public.atribucion_leads;
CREATE POLICY "tenant_isolation_atribucion_leads" ON public.atribucion_leads
    FOR ALL
    TO authenticated
    USING (tenant_id = get_user_tenant_id())
    WITH CHECK (tenant_id = get_user_tenant_id());
