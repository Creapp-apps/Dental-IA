export interface LeadAtencion {
    id: string
    estado_funnel: string
    primera_respuesta_at: string | null
    created_at: string
}

/** Leads nuevos sin respuesta humana cuya antigüedad supera el umbral (minutos). */
export function leadsSinAtender<T extends LeadAtencion>(leads: T[], ahora: Date, umbralMin = 30): T[] {
    const limite = ahora.getTime() - umbralMin * 60_000
    return leads.filter(l =>
        l.estado_funnel === 'nuevo' &&
        l.primera_respuesta_at == null &&
        new Date(l.created_at).getTime() <= limite
    )
}
