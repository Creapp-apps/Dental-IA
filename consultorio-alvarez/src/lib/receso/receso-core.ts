export interface RecesoRango {
  desde?: string | null
  hasta?: string | null
}

/** true si `hoyAR` (YYYY-MM-DD) cae dentro de [desde, hasta]. Rango incompleto = false. */
export function enReceso(receso: RecesoRango, hoyAR: string): boolean {
  if (!receso.desde || !receso.hasta) return false
  return hoyAR >= receso.desde && hoyAR <= receso.hasta
}

/** Fecha de hoy en Argentina como YYYY-MM-DD (en-CA formatea así). */
export function hoyEnAR(now?: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(now ?? new Date())
}

/**
 * Día de reapertura (hasta + 1) en es-AR, ej. "lunes 4 de enero".
 * null si `hasta` falta o es inválida. Nunca lanza.
 */
export function fechaReaperturaAR(hasta: string | null | undefined): string | null {
  try {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hasta ?? '')
    if (!m) return null
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const base = new Date(Date.UTC(y, mo - 1, d, 12))
    if (base.getUTCFullYear() !== y || base.getUTCMonth() !== mo - 1 || base.getUTCDate() !== d) return null
    const sig = new Date(Date.UTC(y, mo - 1, d + 1, 12))
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
    }).format(sig).replace(',', '')
  } catch {
    return null
  }
}
