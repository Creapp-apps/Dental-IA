export type NombreEvento = 'reserva_enviada' | 'click_whatsapp' | 'click_telefono' | 'solicitud_promo'

/** Empuja un evento de conversión al dataLayer de GTM. No-op en SSR; nunca lanza. */
export function pushEvento(nombre: NombreEvento, datos?: Record<string, unknown>): void {
    try {
        if (typeof window === 'undefined') return
        const w = window as unknown as { dataLayer?: unknown[] }
        w.dataLayer = w.dataLayer || []
        w.dataLayer.push({ event: nombre, ...datos })
    } catch {
        // analítica nunca debe romper la UI
    }
}
