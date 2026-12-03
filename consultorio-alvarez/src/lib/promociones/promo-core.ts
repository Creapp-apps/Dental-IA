import { normalizarTelefonoArgentino, esTelefonoWhatsAppValido } from '@/lib/utils'

export interface PromoVigencia {
    activa?: boolean | null
    desde?: string | null
    hasta?: string | null
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * true si la promo está activada Y `hoyAR` (YYYY-MM-DD) cae dentro de [desde, hasta].
 * Rango incompleto = false: una promo sin fin nunca queda abierta por accidente.
 */
export function promoVigente(p: PromoVigencia, hoyAR: string): boolean {
    if (p.activa !== true) return false
    if (!p.desde || !p.hasta) return false
    return hoyAR >= p.desde && hoyAR <= p.hasta
}

/** "Del 01/12 al 31/12". Vacío si falta una fecha o no tiene formato YYYY-MM-DD. */
export function rangoPromoTexto(desde?: string | null, hasta?: string | null): string {
    const a = ISO.exec(desde ?? '')
    const b = ISO.exec(hasta ?? '')
    if (!a || !b) return ''
    return `Del ${a[3]}/${a[2]} al ${b[3]}/${b[2]}`
}

export type ResultadoLeadPromo =
    | { ok: true; nombre: string; telefono: string }
    | { ok: false; error: string }

const MAX_NOMBRE = 80

/** Valida y normaliza nombre + teléfono del formulario de la promo (teléfono a formato Meta: 54 + 10 dígitos). */
export function validarLeadPromo(input: { nombre: string; telefono: string }): ResultadoLeadPromo {
    const nombre = (input.nombre ?? '').trim().slice(0, MAX_NOMBRE)
    if (nombre.length < 2) return { ok: false, error: 'Ingresá tu nombre.' }
    const crudo = (input.telefono ?? '').trim()
    if (!crudo) return { ok: false, error: 'Ingresá tu teléfono.' }
    const telefono = normalizarTelefonoArgentino(crudo)
    if (!esTelefonoWhatsAppValido(telefono)) {
        return { ok: false, error: 'Revisá el teléfono: código de área + número, sin 0 ni 15.' }
    }
    return { ok: true, nombre, telefono }
}

/** Clave de sessionStorage: una promo distinta (otro título o fechas) vuelve a mostrarse. */
export function claveSesionPromo(titulo: string, desde: string, hasta: string): string {
    return `promo_vista:${titulo}|${desde}|${hasta}`
}
