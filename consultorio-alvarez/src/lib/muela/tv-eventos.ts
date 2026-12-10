// Eventos hacia la tele del modo TV (servidor): validación del pase, escritura de eventos y lectura con espera larga.
// Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
//
// La tele NO usa Realtime: consulta `muela_tv_eventos` por nuestro servidor con un pase propio. Todo con service_role
// y siempre acotado al consultorio del pase.
import { createAdminClient } from '@/lib/supabase/admin'
import type { EventoPantalla } from './pantalla-core'
import { EDAD_MAX_EVENTO_MS, ESPERA_MAX_MS, INTERVALO_CONSULTA_MS, hashToken, type ConsultorioTV } from './tv-core'

export interface DispositivoTV {
    id: string
    tenantId: string
    nombre: string
    ultimoVisto: string | null
}

export type EventoTV = EventoPantalla & { seq: number }

export type ResultadoPase =
    | { ok: true; dispositivo: DispositivoTV; consultorio: ConsultorioTV }
    | { ok: false; status: 401; revocado?: true }
    | { ok: false; status: 403; sinAddon: true }

const MAX_POR_CONSULTA = 100
const TIMEOUT_GUARDADO_MS = 2000

function falla(que: string, detalle: string): Error {
    console.error(`[muela][tv] no se pudo ${que}:`, detalle)
    return new Error(`No se pudo ${que}`)
}
const MARCAR_VISTO_CADA_MS = 60_000

/** Valida `Authorization: Bearer <pase>`: existe, no está revocado y el consultorio tiene el add-on de Muela. */
export async function autenticarPase(authorization: string | null): Promise<ResultadoPase> {
    const m = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? '')
    if (!m) return { ok: false, status: 401 }

    const admin = createAdminClient()
    const { data: d, error: errorPase } = await admin.from('muela_tv_dispositivos').select('id, tenant_id, nombre, ultimo_visto, revocado_at').eq('token_hash', hashToken(m[1])).maybeSingle()
    // Una falla de la base NO es "pase inválido": se lanza (la ruta responde 500 y la tele reintenta sin desvincularse).
    if (errorPase) throw falla('validar el pase', errorPase.message)
    // Un pase que no existe (o revocado) es un rechazo DEFINITIVO: la tele puede borrarlo y volver al QR.
    if (!d || d.revocado_at) return { ok: false, status: 401, revocado: true }

    const { data: t, error: errorTenant } = await admin.from('tenants').select('nombre, logo_url, color_primario, addon_muela').eq('id', d.tenant_id).maybeSingle()
    if (errorTenant) throw falla('leer el consultorio', errorTenant.message)
    if (!t?.addon_muela) return { ok: false, status: 403, sinAddon: true }

    return {
        ok: true,
        dispositivo: { id: d.id, tenantId: d.tenant_id, nombre: d.nombre, ultimoVisto: d.ultimo_visto ?? null },
        consultorio: { nombre: t.nombre ?? 'Consultorio', logoUrl: t.logo_url ?? null, color: t.color_primario ?? null },
    }
}

/** Guarda el evento (ya saneado) para las pantallas del consultorio. Best-effort: nunca lanza y no espera más de 2 s (como Realtime). */
export async function guardarEventoTV(tenantId: string, evento: EventoPantalla): Promise<void> {
    try {
        const envio = Promise.resolve(createAdminClient().from('muela_tv_eventos').insert({ tenant_id: tenantId, payload: evento }))
        const vencido = new Promise<{ error: { message: string } }>((resolve) => setTimeout(() => resolve({ error: { message: 'timeout' } }), TIMEOUT_GUARDADO_MS))
        const { error } = await Promise.race([envio, vencido])
        if (error) console.warn('[muela][tv] no se pudo guardar el evento para la tele:', error.message)
    } catch (e) {
        console.warn('[muela][tv] guardarEventoTV falló:', e)
    }
}

/**
 * Eventos del consultorio con seq mayor a `desde`. Sin `desde` (primer arranque) no reproduce historia: devuelve solo el
 * seq actual. Los eventos de hace más de EDAD_MAX_EVENTO_MS no se devuelven (una tele que vuelve de horas sin internet
 * no debe mostrar un "escuchando" viejo), pero el seq devuelto avanza igual hasta el último visto.
 */
export async function eventosDesde(tenantId: string, desde: number | null, ahora: Date = new Date()): Promise<{ eventos: EventoTV[]; seq: number }> {
    const admin = createAdminClient()
    if (desde === null) {
        const { data, error } = await admin.from('muela_tv_eventos').select('seq').eq('tenant_id', tenantId).order('seq', { ascending: false }).limit(1)
        if (error) throw falla('leer el último evento', error.message)
        return { eventos: [], seq: Number(data?.[0]?.seq ?? 0) }
    }
    const { data, error } = await admin.from('muela_tv_eventos').select('seq, payload, created_at').eq('tenant_id', tenantId).gt('seq', desde).order('seq', { ascending: true }).limit(MAX_POR_CONSULTA)
    if (error) throw falla('leer los eventos', error.message)
    const filas = (data ?? []) as Array<{ seq: number; payload: EventoPantalla; created_at: string }>
    const desdeMs = ahora.getTime() - EDAD_MAX_EVENTO_MS
    return {
        eventos: filas.filter((f) => new Date(f.created_at).getTime() >= desdeMs).map((f) => ({ ...f.payload, seq: Number(f.seq) })),
        seq: filas.length ? Number(filas[filas.length - 1].seq) : desde,
    }
}

export interface OpcionesEspera {
    esperaMaxMs?: number
    intervaloMs?: number
    dormir?: (ms: number) => Promise<void>
    ahoraMs?: () => number
    /** Instante "actual" para medir la edad de los eventos (inyectable en tests). */
    ahora?: () => Date
}

/** Long-poll: responde apenas hay eventos; si no, revisa cada `intervaloMs` hasta `esperaMaxMs` y devuelve la lista vacía. */
export async function esperarEventos(tenantId: string, desde: number | null, opciones: OpcionesEspera = {}): Promise<{ eventos: EventoTV[]; seq: number }> {
    const esperaMax = opciones.esperaMaxMs ?? ESPERA_MAX_MS
    const intervalo = opciones.intervaloMs ?? INTERVALO_CONSULTA_MS
    const dormir = opciones.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
    const ahoraMs = opciones.ahoraMs ?? Date.now
    const inicio = ahoraMs()

    let cursor = desde
    for (;;) {
        const r = await eventosDesde(tenantId, cursor, opciones.ahora ? opciones.ahora() : new Date())
        if (cursor === null || r.eventos.length > 0) return r
        cursor = r.seq
        if (ahoraMs() - inicio >= esperaMax) return r
        await dormir(intervalo)
    }
}

/** Actualiza `ultimo_visto` a lo sumo una vez por minuto. Best-effort. */
export async function marcarVisto(dispositivoId: string, ultimoVisto: string | null, ahora: Date = new Date()): Promise<void> {
    if (ultimoVisto && ahora.getTime() - new Date(ultimoVisto).getTime() < MARCAR_VISTO_CADA_MS) return
    try {
        await createAdminClient().from('muela_tv_dispositivos').update({ ultimo_visto: ahora.toISOString() }).eq('id', dispositivoId)
    } catch (e) {
        console.warn('[muela][tv] marcarVisto falló:', e)
    }
}
