// Retención de datos de Muela (servidor). Se corre una vez por día desde el cron diario.
//
//  * Transcripciones, herramientas y errores de muela_log: 90 días. Pueden contener nombres de pacientes
//    (dato personal), así que pasado ese plazo se BORRA el contenido pero se conserva la fila con sus
//    métricas (fecha, resultado, latencia, tokens, motor, entrada).
//  * Las filas de muela_log (solo métricas): 13 meses, y después se borran enteras.
//  * Propuestas pendientes que nadie confirmó y ya vencieron: se marcan EXPIRADA (si no, quedarían
//    "pendientes" para siempre).
//  * Borradores de conversación (muela_conversacion): viven 3 minutos; los vencidos se borran todos los días (traen
//    nombres de pacientes dichos por el usuario).
//  * Modo TV: los eventos de la tele (muela_tv_eventos) y los vínculos vencidos (muela_tv_vinculos) se borran a 1 día.
//    Las pantallas vinculadas (muela_tv_dispositivos) NO se purgan: un pase solo se revoca a propósito.
//  * El audio no se guarda nunca, así que no hay nada que purgar.
//  * muela_acciones (la bitácora de lo que se ejecutó, quién y cuándo) NO se purga: es auditoría.
import type { SupabaseClient } from '@supabase/supabase-js'
import { RETENCION_TV_DIAS } from './tv-core'

export const RETENCION_CONTENIDO_DIAS = 90
export const RETENCION_FILAS_DIAS = 395 // ≈ 13 meses

export interface ResultadoRetencion {
    contenidoPurgado: number
    filasBorradas: number
    propuestasExpiradas: number
    borradoresBorrados: number
    tvEventosBorrados: number
    tvVinculosBorrados: number
    errores: string[]
}

const haceDias = (dias: number, ahora: Date) => new Date(ahora.getTime() - dias * 86_400_000).toISOString()

/** Cada paso es independiente: si uno falla, los demás igual corren y el error queda en `errores`. */
export async function ejecutarRetencionMuela(admin: SupabaseClient, ahora: Date = new Date()): Promise<ResultadoRetencion> {
    const r: ResultadoRetencion = { contenidoPurgado: 0, filasBorradas: 0, propuestasExpiradas: 0, borradoresBorrados: 0, tvEventosBorrados: 0, tvVinculosBorrados: 0, errores: [] }

    try {
        const { error, count } = await admin
            .from('muela_log')
            .update({ transcripcion: null, tools: null, error: null }, { count: 'exact' })
            .lt('created_at', haceDias(RETENCION_CONTENIDO_DIAS, ahora))
            .or('transcripcion.not.is.null,tools.not.is.null,error.not.is.null')
        if (error) r.errores.push(`purga de contenido: ${error.message}`)
        else r.contenidoPurgado = count ?? 0
    } catch (e: any) {
        r.errores.push(`purga de contenido: ${e?.message || e}`)
    }

    try {
        const { error, count } = await admin
            .from('muela_log')
            .delete({ count: 'exact' })
            .lt('created_at', haceDias(RETENCION_FILAS_DIAS, ahora))
        if (error) r.errores.push(`borrado de filas: ${error.message}`)
        else r.filasBorradas = count ?? 0
    } catch (e: any) {
        r.errores.push(`borrado de filas: ${e?.message || e}`)
    }

    try {
        const { error, count } = await admin
            .from('muela_acciones')
            .update({ estado: 'EXPIRADA' }, { count: 'exact' })
            .eq('estado', 'PROPUESTA')
            .lt('expira_at', ahora.toISOString())
        if (error) r.errores.push(`propuestas vencidas: ${error.message}`)
        else r.propuestasExpiradas = count ?? 0
    } catch (e: any) {
        r.errores.push(`propuestas vencidas: ${e?.message || e}`)
    }

    try {
        const { error, count } = await admin
            .from('muela_conversacion')
            .delete({ count: 'exact' })
            .lt('expira_at', ahora.toISOString())
        if (error) r.errores.push(`borradores vencidos: ${error.message}`)
        else r.borradoresBorrados = count ?? 0
    } catch (e: any) {
        r.errores.push(`borradores vencidos: ${e?.message || e}`)
    }

    try {
        const { error, count } = await admin
            .from('muela_tv_eventos')
            .delete({ count: 'exact' })
            .lt('created_at', haceDias(RETENCION_TV_DIAS, ahora))
        if (error) r.errores.push(`eventos de la tele: ${error.message}`)
        else r.tvEventosBorrados = count ?? 0
    } catch (e: any) {
        r.errores.push(`eventos de la tele: ${e?.message || e}`)
    }

    try {
        const { error, count } = await admin
            .from('muela_tv_vinculos')
            .delete({ count: 'exact' })
            .lt('expira_at', haceDias(RETENCION_TV_DIAS, ahora))
        if (error) r.errores.push(`vínculos de la tele: ${error.message}`)
        else r.tvVinculosBorrados = count ?? 0
    } catch (e: any) {
        r.errores.push(`vínculos de la tele: ${e?.message || e}`)
    }

    return r
}
