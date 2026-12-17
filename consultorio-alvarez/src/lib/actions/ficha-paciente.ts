'use server'

import { createClient } from '@/lib/supabase/server'
import { getProfesionales, getTiposTratamiento, getPacienteById, origenPacientes, idsPacientesDelProfesional, alcanceAgenda, tenantComparteClinica } from '@/lib/supabase/queries'
import { puedeVerFichaPaciente } from '@/lib/pacientes/scope'
import { getEscaneosPacienteAction } from '@/lib/actions/escaneos-3d'

/**
 * Datos de la ficha completa de un paciente, para mostrarla en un modal sin
 * salir de la pantalla actual (por ejemplo desde el dashboard). Replica lo que
 * carga la página /pacientes/[id], con el mismo control de alcance: el
 * profesional solo abre fichas de pacientes que tuvo en su agenda.
 */
export async function getFichaPacienteModalAction(id: string) {
    const scope = await idsPacientesDelProfesional()
    if (!puedeVerFichaPaciente({ esProfesional: scope !== null, idsEnScope: scope ?? [], pacienteId: id })) {
        return { error: 'No tenés acceso a la ficha de este paciente.' as const }
    }

    const supabase = await createClient()
    const [paciente, turnosRes, historialRes, odontogramaRes, presupuestosRes, adjuntosRes, escaneosRes, ausenciasRes, ausenciasConfirmadasRes] = await Promise.all([
        getPacienteById(id),
        supabase.from('turnos').select(`
            *, profesional:profesionales(nombre, apellido),
            tipo_tratamiento:tipos_tratamiento(nombre, color)
        `).eq('paciente_id', id).order('fecha_inicio', { ascending: false }).limit(20),
        supabase.from('historial_clinico').select(`
            *, profesional:profesionales(nombre, apellido)
        `).eq('paciente_id', id).order('fecha', { ascending: false }),
        supabase.from('odontograma_piezas').select('*').eq('paciente_id', id),
        supabase.from('presupuestos').select(`
            *, profesional:profesionales(nombre, apellido),
            items:presupuesto_items(*, tipo_tratamiento:tipos_tratamiento(nombre))
        `).eq('paciente_id', id).order('created_at', { ascending: false }),
        supabase.from('paciente_adjuntos').select('*').eq('paciente_id', id).order('created_at', { ascending: false }),
        getEscaneosPacienteAction(id),
        supabase.from('turnos').select('id', { count: 'exact', head: true }).eq('paciente_id', id).eq('estado', 'AUSENTE'),
        supabase.from('turnos').select('id', { count: 'exact', head: true }).eq('paciente_id', id).eq('estado', 'AUSENTE').eq('fue_confirmado', true),
    ])

    if (!paciente) return { error: 'No se encontró el paciente.' as const }

    const { esProfesional } = await origenPacientes()
    const { profesionalId: miProfesionalId } = await alcanceAgenda()
    const comparteClinica = await tenantComparteClinica()
    const [profesionales, tiposTratamiento] = await Promise.all([
        getProfesionales(true),
        getTiposTratamiento(true),
    ])

    return {
        error: null,
        data: {
            paciente,
            turnos: turnosRes.data ?? [],
            historial: historialRes.data ?? [],
            odontograma: odontogramaRes.data ?? [],
            presupuestos: presupuestosRes.data ?? [],
            adjuntos: adjuntosRes.data ?? [],
            escaneos3d: escaneosRes.escaneos ?? [],
            ausencias: ausenciasRes.count ?? 0,
            ausenciasConfirmadas: ausenciasConfirmadasRes.count ?? 0,
            esProfesional,
            miProfesionalId,
            comparteClinica,
            profesionales,
            tiposTratamiento,
        },
    }
}
