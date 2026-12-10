'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/actor'
import { createClient } from '@/lib/supabase/server'
import { hoyEnAR } from '@/lib/receso/receso-core'
import { sumarDias } from '@/lib/muela/muela-core'
import { topeDiarioEfectivo } from '@/lib/muela/limites-core'
import { resumirUso, type ResumenUso } from '@/lib/muela/uso-core'

/**
 * Interruptor "los profesionales pueden agendar a SUS pacientes con Muela".
 * Acción angosta a propósito (solo toca esa columna), en vez de pasar por el actualizarTenant genérico.
 * Solo administración, y solo si el consultorio tiene el add-on.
 */
export async function actualizarMuelaProfesionalesAgendan(valor: boolean) {
    const { ok, actor, error: denied } = await requireAdmin()
    if (!ok) return { error: denied }
    if (typeof valor !== 'boolean') return { error: 'Valor inválido' }
    const supabase = await createClient()

    const { data: tenant } = await supabase.from('tenants').select('addon_muela').eq('id', actor.tenantId).maybeSingle()
    if (!tenant?.addon_muela) return { error: 'Muela no está habilitado en este consultorio.' }

    // .select() para detectar el falso éxito: con RLS, un update sin filas afectadas no da error.
    const { data, error } = await supabase
        .from('tenants')
        .update({ muela_profesionales_agendan: valor })
        .eq('id', actor.tenantId)
        .select('muela_profesionales_agendan')
    if (error) return { error: error.message }
    if (!data?.length) return { error: 'No se pudo guardar el cambio.' }

    revalidatePath('/configuracion')
    return { success: true, valor: data[0].muela_profesionales_agendan === true }
}

/**
 * Panel de uso de Muela para el admin del consultorio: comandos de hoy contra el tope, últimos 7/30 días,
 * resultados, latencia y tokens. Lee muela_log con la sesión del admin (la RLS ya lo acota a su consultorio).
 */
export async function getUsoMuela(): Promise<{ resumen: ResumenUso } | { error: string }> {
    const { ok, actor, error: denied } = await requireAdmin()
    if (!ok) return { error: denied }
    const supabase = await createClient()

    const { data: tenant } = await supabase.from('tenants').select('addon_muela, muela_tope_diario').eq('id', actor.tenantId).maybeSingle()
    if (!tenant?.addon_muela) return { error: 'Muela no está habilitado en este consultorio.' }

    const hoy = hoyEnAR()
    const desde = new Date(`${sumarDias(hoy, -29)}T00:00:00-03:00`).toISOString()
    const { data, error } = await supabase
        .from('muela_log')
        .select('created_at, resultado, entrada, latencia_ms, tokens_in, tokens_out')
        .eq('tenant_id', actor.tenantId)
        .gte('created_at', desde)
        .order('created_at', { ascending: false })
        .limit(20000)
    if (error) return { error: 'No se pudo leer el uso de Muela.' }

    return { resumen: resumirUso(data ?? [], hoy, topeDiarioEfectivo(tenant.muela_tope_diario)) }
}
