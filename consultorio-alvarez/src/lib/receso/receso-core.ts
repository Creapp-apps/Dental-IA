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
