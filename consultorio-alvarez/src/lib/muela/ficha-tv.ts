// Ficha resumida del paciente para la TV del consultorio (servidor). La llama la ruta /api/muela/ficha, NO es una
// server action. Mismos permisos que la ficha del panel: sesión, add-on de Muela del consultorio y alcance del rol
// (un profesional solo abre pacientes de su agenda). Los turnos, la historia y el odontograma salen con la sesión
// del usuario (RLS acota por rol); el paciente sale por getPacienteById (columnas según rol). Todo pasa después
// por armarFichaTV, que copia solo lo mostrable: nunca contacto, DNI, notas ni importes.
import { requireActor } from '@/lib/auth/actor'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { getPacienteById, idsPacientesDelProfesional } from '@/lib/supabase/queries'
import { puedeVerFichaPaciente } from '@/lib/pacientes/scope'
import { armarFichaTV, type FichaTV } from './ficha-tv-core'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface ResultadoFicha {
    status: number
    ficha?: FichaTV
    error?: string
}

export async function obtenerFichaTV(pacienteId: string, ahora: Date = new Date()): Promise<ResultadoFicha> {
    if (!UUID.test(pacienteId)) return { status: 400, error: 'Pedido inválido' }

    const guard = await requireActor()
    if (!guard.ok) return { status: 401, error: guard.error }
    const { actor } = guard

    const { data: tenant } = await createAdminClient().from('tenants').select('addon_muela').eq('id', actor.tenantId).maybeSingle()
    if (!tenant?.addon_muela) return { status: 403, error: 'Muela no está habilitado en este consultorio.' }

    const scope = await idsPacientesDelProfesional()
    if (!puedeVerFichaPaciente({ esProfesional: scope !== null, idsEnScope: scope ?? [], pacienteId })) {
        return { status: 404, error: 'No encontré esa ficha.' }
    }

    const supabase = await createClient()
    const [paciente, turnos, historial, piezas] = await Promise.all([
        getPacienteById(pacienteId),
        supabase.from('turnos')
            .select('fecha_inicio, fecha_fin, estado, profesional:profesionales(nombre, apellido), tipo_tratamiento:tipos_tratamiento(nombre)')
            .eq('paciente_id', pacienteId).order('fecha_inicio', { ascending: false }).limit(40),
        supabase.from('historial_clinico')
            .select('fecha, observaciones, procedimiento_realizado, piezas_tratadas, profesional:profesionales(nombre, apellido)')
            .eq('paciente_id', pacienteId).order('fecha', { ascending: false }).limit(10),
        supabase.from('odontograma_piezas').select('pieza, estado, cara').eq('paciente_id', pacienteId),
    ])
    if (!paciente) return { status: 404, error: 'No encontré esa ficha.' }
    if (turnos.error || historial.error || piezas.error) {
        console.error('[muela] ficha TV: falló una consulta:', turnos.error?.message ?? historial.error?.message ?? piezas.error?.message)
        return { status: 500, error: 'No pude cargar la ficha.' }
    }

    return {
        status: 200,
        ficha: armarFichaTV({ paciente, turnos: (turnos.data ?? []) as never, historial: (historial.data ?? []) as never, piezas: piezas.data ?? [] }, ahora.toISOString()),
    }
}
