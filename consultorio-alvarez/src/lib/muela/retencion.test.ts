import { describe, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ejecutarRetencionMuela, RETENCION_CONTENIDO_DIAS, RETENCION_FILAS_DIAS } from './retencion'
import { RETENCION_TV_DIAS } from './tv-core'

type Llamada = { tabla: string; op: string; args: unknown[]; filtros: Array<[string, unknown[]]> }
function fakeAdmin(resultados: Record<string, { count?: number; error?: { message: string } | null } | 'explota'>) {
    const llamadas: Llamada[] = []
    const admin = {
        from: (tabla: string) => {
            const l: Llamada = { tabla, op: '', args: [], filtros: [] }
            llamadas.push(l)
            const b: any = new Proxy({}, {
                get: (_t, prop: string) => {
                    if (prop === 'then') {
                        const r = resultados[`${tabla}.${l.op}`]
                        if (r === 'explota') return (_ok: unknown, ko: (e: Error) => void) => ko(new Error('red caída'))
                        return (ok: (v: unknown) => void) => ok({ error: null, count: 0, ...(r ?? {}) })
                    }
                    return (...args: unknown[]) => {
                        if (prop === 'update' || prop === 'delete') { l.op = prop; l.args = args } else l.filtros.push([prop, args])
                        return b
                    }
                },
            })
            return b
        },
    }
    return { admin: admin as unknown as SupabaseClient, llamadas }
}

const AHORA = new Date('2026-12-09T12:00:00Z')
const dias = (n: number) => new Date(AHORA.getTime() - n * 86_400_000).toISOString()

describe('ejecutarRetencionMuela', () => {
    it('purga el contenido a los 90 días y deja la fila con sus métricas', async () => {
        const { admin, llamadas } = fakeAdmin({ 'muela_log.update': { count: 12 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        const purga = llamadas.find((l) => l.tabla === 'muela_log' && l.op === 'update')!
        expect(purga.args[0]).toEqual({ transcripcion: null, tools: null, error: null })
        expect(purga.filtros).toContainEqual(['lt', ['created_at', dias(RETENCION_CONTENIDO_DIAS)]])
        // NO toca las columnas de métricas
        expect(JSON.stringify(purga.args[0])).not.toMatch(/latencia|tokens|resultado|motor|entrada/)
        expect(r.contenidoPurgado).toBe(12)
    })

    it('borra las filas a los ~13 meses', async () => {
        const { admin, llamadas } = fakeAdmin({ 'muela_log.delete': { count: 3 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        const del = llamadas.find((l) => l.tabla === 'muela_log' && l.op === 'delete')!
        expect(del.filtros).toContainEqual(['lt', ['created_at', dias(RETENCION_FILAS_DIAS)]])
        expect(RETENCION_FILAS_DIAS).toBeGreaterThanOrEqual(13 * 30)
        expect(r.filasBorradas).toBe(3)
    })

    it('vence las propuestas pendientes que ya expiraron, y SOLO esas', async () => {
        const { admin, llamadas } = fakeAdmin({ 'muela_acciones.update': { count: 5 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        const exp = llamadas.find((l) => l.tabla === 'muela_acciones')!
        expect(exp.args[0]).toEqual({ estado: 'EXPIRADA' })
        expect(exp.filtros).toContainEqual(['eq', ['estado', 'PROPUESTA']])
        expect(exp.filtros).toContainEqual(['lt', ['expira_at', AHORA.toISOString()]])
        expect(r.propuestasExpiradas).toBe(5)
    })

    it('borra los borradores de conversación vencidos (y solo esos)', async () => {
        const { admin, llamadas } = fakeAdmin({ 'muela_conversacion.delete': { count: 6 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        const l = llamadas.find((x) => x.tabla === 'muela_conversacion')!
        expect(l.op).toBe('delete')
        expect(l.filtros).toContainEqual(['lt', ['expira_at', AHORA.toISOString()]])
        expect(r.borradoresBorrados).toBe(6)
    })

    it('NUNCA borra muela_acciones (es la auditoría de lo ejecutado)', async () => {
        const { admin, llamadas } = fakeAdmin({})
        await ejecutarRetencionMuela(admin, AHORA)
        expect(llamadas.filter((l) => l.tabla === 'muela_acciones' && l.op === 'delete')).toHaveLength(0)
    })

    it('si un paso falla, los otros igual corren y el error queda registrado', async () => {
        const { admin } = fakeAdmin({ 'muela_log.update': { error: { message: 'permiso' } }, 'muela_log.delete': { count: 4 }, 'muela_acciones.update': { count: 2 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        expect(r.errores).toEqual(['purga de contenido: permiso'])
        expect(r.filasBorradas).toBe(4)
        expect(r.propuestasExpiradas).toBe(2)
    })

    it('si un paso explota (excepción), tampoco corta el resto', async () => {
        const { admin } = fakeAdmin({ 'muela_log.delete': 'explota', 'muela_acciones.update': { count: 1 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        expect(r.errores[0]).toMatch(/borrado de filas: red caída/)
        expect(r.propuestasExpiradas).toBe(1)
    })

    it('modo TV: borra los eventos de la tele de más de 1 día y los vínculos vencidos hace más de 1 día', async () => {
        const { admin, llamadas } = fakeAdmin({ 'muela_tv_eventos.delete': { count: 40 }, 'muela_tv_vinculos.delete': { count: 6 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        const ev = llamadas.find((l) => l.tabla === 'muela_tv_eventos' && l.op === 'delete')!
        expect(ev.filtros).toContainEqual(['lt', ['created_at', dias(RETENCION_TV_DIAS)]])
        const vin = llamadas.find((l) => l.tabla === 'muela_tv_vinculos' && l.op === 'delete')!
        expect(vin.filtros).toContainEqual(['lt', ['expira_at', dias(RETENCION_TV_DIAS)]])
        expect(r.tvEventosBorrados).toBe(40)
        expect(r.tvVinculosBorrados).toBe(6)
    })

    it('modo TV: NUNCA toca las pantallas vinculadas (muela_tv_dispositivos): un pase solo se revoca a propósito', async () => {
        const { admin, llamadas } = fakeAdmin({})
        await ejecutarRetencionMuela(admin, AHORA)
        expect(llamadas.filter((l) => l.tabla === 'muela_tv_dispositivos')).toHaveLength(0)
    })

    it('modo TV: si falla el borrado de eventos, el de vínculos y todos los pasos anteriores igual corren y el error queda registrado', async () => {
        const { admin } = fakeAdmin({
            'muela_tv_eventos.delete': { error: { message: 'tabla inexistente' } }, 'muela_tv_vinculos.delete': { count: 2 },
            'muela_log.delete': { count: 4 }, 'muela_conversacion.delete': { count: 1 },
        })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        expect(r.errores).toEqual(['eventos de la tele: tabla inexistente'])
        expect(r.tvVinculosBorrados).toBe(2)
        expect(r.filasBorradas).toBe(4)
        expect(r.borradoresBorrados).toBe(1)
    })

    it('modo TV: si el borrado de vínculos explota (excepción), tampoco corta nada', async () => {
        const { admin } = fakeAdmin({ 'muela_tv_vinculos.delete': 'explota', 'muela_tv_eventos.delete': { count: 9 } })
        const r = await ejecutarRetencionMuela(admin, AHORA)
        expect(r.errores[0]).toMatch(/vínculos de la tele: red caída/)
        expect(r.tvEventosBorrados).toBe(9)
    })

    it('sin nada para limpiar devuelve ceros y sin errores', async () => {
        const { admin } = fakeAdmin({})
        expect(await ejecutarRetencionMuela(admin, AHORA)).toEqual({ contenidoPurgado: 0, filasBorradas: 0, propuestasExpiradas: 0, borradoresBorrados: 0, tvEventosBorrados: 0, tvVinculosBorrados: 0, errores: [] })
        void vi
    })
})
