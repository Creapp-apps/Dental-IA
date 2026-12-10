// Turnos de un día calendario argentino, ya acotados por rol (profesional = solo los suyos).
import { getTurnosSemana } from '@/lib/supabase/queries'

export async function turnosDelDia(fecha: string, profesionalId?: string) {
    const ini = new Date(`${fecha}T00:00:00-03:00`)
    const fin = new Date(`${fecha}T23:59:59-03:00`)
    return getTurnosSemana(ini, fin, profesionalId)
}
