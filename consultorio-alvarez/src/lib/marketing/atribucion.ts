export interface Atribucion {
    gclid: string | null
    gbraid: string | null
    wbraid: string | null
    utmSource: string | null
    utmMedium: string | null
    utmCampaign: string | null
    utmTerm: string | null
    utmContent: string | null
    keyword: string | null
}

export type FuenteLead = 'web_ads' | 'whatsapp' | 'directo'

// Espejo del enum estado_funnel (mig 053). Mismo orden.
export type EstadoFunnel = 'nuevo' | 'calificado' | 'cita' | 'venta' | 'perdido'

export function parseAtribucion(search: string): Atribucion {
    const p = new URLSearchParams(search)
    const get = (k: string): string | null => p.get(k) || null
    return {
        gclid: get('gclid'),
        gbraid: get('gbraid'),
        wbraid: get('wbraid'),
        utmSource: get('utm_source'),
        utmMedium: get('utm_medium'),
        utmCampaign: get('utm_campaign'),
        utmTerm: get('utm_term'),
        utmContent: get('utm_content'),
        keyword: get('keyword') || get('utm_term'),
    }
}

export function fuenteDeLead(a: Atribucion): FuenteLead {
    if (a.gclid || a.gbraid || a.wbraid || a.utmSource) return 'web_ads'
    return 'directo'
}

// First-touch: si la previa ya trae señal se conserva entera (no se mezclan
// campos de toques distintos); si no, se toma la nueva.
export function mergeAtribucion(previa: Atribucion | null, nueva: Atribucion): Atribucion {
    if (previa && fuenteDeLead(previa) !== 'directo') return previa
    return nueva
}
