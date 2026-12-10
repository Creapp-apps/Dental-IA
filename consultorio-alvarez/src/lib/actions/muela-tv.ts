'use server'

// Administración de las pantallas del modo TV (Configuración → Muela). Cada acción abre con requireAdmin(): solo
// administradores, y siempre sobre el consultorio de SU sesión (nunca uno recibido por parámetro).
// Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
import { ERROR_SIN_TENANT, requireAdmin } from '@/lib/auth/actor'
import { createAdminClient } from '@/lib/supabase/admin'
import { esUuid } from '@/lib/muela/ficha-tv-core'
import { aprobarVinculo } from '@/lib/muela/tv-vinculo'

const SIN_CONSULTORIO = 'Entrá al consultorio para vincular una pantalla.'

/** Un superadmin de plataforma sin consultorio en su sesión recibe un mensaje claro en vez de "Tenant no encontrado". */
async function guardAdmin() {
    const g = await requireAdmin()
    if (g.ok) return g
    return { ok: false as const, error: g.error === ERROR_SIN_TENANT ? SIN_CONSULTORIO : g.error }
}

export interface PantallaTV {
    id: string
    nombre: string
    ultimoVisto: string | null
    creada: string
}

export async function listarPantallasTV(): Promise<{ pantallas: PantallaTV[] } | { error: string }> {
    const g = await guardAdmin()
    if (!g.ok) return { error: g.error }

    const { data, error } = await createAdminClient()
        .from('muela_tv_dispositivos')
        .select('id, nombre, ultimo_visto, created_at')
        .eq('tenant_id', g.actor.tenantId)
        .is('revocado_at', null)
        .order('created_at', { ascending: true })
    if (error) {
        console.error('[muela][tv] no se pudo listar las pantallas:', error.message)
        return { error: 'No pude cargar las pantallas.' }
    }
    return { pantallas: (data ?? []).map((d: any) => ({ id: d.id, nombre: d.nombre, ultimoVisto: d.ultimo_visto ?? null, creada: d.created_at })) }
}

export async function vincularPantallaTV(codigo: string, nombre: string): Promise<{ ok: true; nombre: string } | { error: string }> {
    const g = await guardAdmin()
    if (!g.ok) return { error: g.error }
    if (typeof codigo !== 'string' || typeof nombre !== 'string') return { error: 'Faltan el código y el nombre de la pantalla.' }

    const r = await aprobarVinculo(g.actor, codigo, nombre)
    return r.ok ? { ok: true, nombre: r.nombre } : { error: r.error }
}

export async function desvincularPantallaTV(id: string): Promise<{ ok: true } | { error: string }> {
    const g = await guardAdmin()
    if (!g.ok) return { error: g.error }
    if (typeof id !== 'string' || !esUuid(id)) return { error: 'Pantalla inválida.' }

    // .select() para detectar el falso éxito: con 0 filas afectadas (otro consultorio, ya revocada) no hay error de base.
    const { data, error } = await createAdminClient()
        .from('muela_tv_dispositivos')
        .update({ revocado_at: new Date().toISOString() })
        .eq('id', id).eq('tenant_id', g.actor.tenantId).is('revocado_at', null)
        .select('id')
    if (error) {
        console.error('[muela][tv] no se pudo desvincular:', error.message)
        return { error: 'No pude desvincular la pantalla. Probá de nuevo.' }
    }
    if (!data?.length) return { error: 'No encontré esa pantalla.' }
    return { ok: true }
}
