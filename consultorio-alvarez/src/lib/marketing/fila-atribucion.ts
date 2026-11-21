import { fuenteDeLead, type Atribucion, type EstadoFunnel, type FuenteLead } from './atribucion'

const MAX_CAMPO = 256
const MAX_URL = 512

export interface AtribucionLeadInsert {
    tenant_id: string
    turno_id: string
    paciente_id: string | null
    gclid: string | null
    gbraid: string | null
    wbraid: string | null
    utm_source: string | null
    utm_medium: string | null
    utm_campaign: string | null
    utm_term: string | null
    utm_content: string | null
    keyword: string | null
    landing_url: string | null
    fuente: FuenteLead
    estado_funnel: EstadoFunnel
    conversion_name: string | null
}

function str(v: unknown, max = MAX_CAMPO): string | null {
    if (typeof v !== 'string') return null
    const t = v.trim().slice(0, max)
    return t || null
}

// El objeto llega de una cookie del cliente: no es confiable. Se reconstruye
// campo por campo (solo claves conocidas, solo strings, con tope de largo).
export function sanitizarAtribucion(raw: unknown): Atribucion {
    const o: Record<string, unknown> =
        raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
    return {
        gclid: str(o.gclid),
        gbraid: str(o.gbraid),
        wbraid: str(o.wbraid),
        utmSource: str(o.utmSource),
        utmMedium: str(o.utmMedium),
        utmCampaign: str(o.utmCampaign),
        utmTerm: str(o.utmTerm),
        utmContent: str(o.utmContent),
        keyword: str(o.keyword),
    }
}

export function construirFilaAtribucion(input: {
    tenantId: string
    turnoId: string
    pacienteId: string | null
    atribucion: Atribucion
    landingUrl: string | null
}, fuenteOverride?: FuenteLead): AtribucionLeadInsert {
    const a = sanitizarAtribucion(input.atribucion)
    return {
        tenant_id: input.tenantId,
        turno_id: input.turnoId,
        paciente_id: input.pacienteId,
        gclid: a.gclid,
        gbraid: a.gbraid,
        wbraid: a.wbraid,
        utm_source: a.utmSource,
        utm_medium: a.utmMedium,
        utm_campaign: a.utmCampaign,
        utm_term: a.utmTerm,
        utm_content: a.utmContent,
        keyword: a.keyword,
        landing_url: str(input.landingUrl, MAX_URL),
        fuente: fuenteOverride ?? fuenteDeLead(a),
        estado_funnel: 'nuevo',
        conversion_name: null,
    }
}
