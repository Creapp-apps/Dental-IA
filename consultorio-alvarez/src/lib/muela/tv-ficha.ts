// Ficha resumida para la tele del modo TV (servidor), pedida con el PASE de la pantalla (no con una sesión).
// Diferencia con ficha-tv.ts (la de /pantalla, con sesión): acá no hay usuario, así que el límite es doble:
//  1) solo se entrega la ficha de un paciente que Muela ABRIÓ hace menos de VENTANA_FICHA_MS en el consultorio del pase
//     (un pase robado no sirve para recorrer pacientes: solo ve lo que se abrió por voz hace instantes);
//  2) todas las lecturas se acotan al consultorio del pase y al paciente. Los permisos por rol ya se aplicaron cuando
//     se procesó el comando que abrió la ficha. Todo pasa por armarFichaTV: nunca contacto, notas ni importes.
import { createAdminClient } from '@/lib/supabase/admin'
import { armarFichaTV, esUuid } from './ficha-tv-core'
import type { ResultadoFicha } from './ficha-tv'
import { VENTANA_FICHA_MS } from './tv-core'
import type { DispositivoTV } from './tv-eventos'

const NO_DISPONIBLE = { status: 403, error: 'Esa ficha no está abierta en este momento.' } as const
const NO_ENCONTRADA = { status: 404, error: 'No encontré esa ficha.' } as const
const FALLO = { status: 500, error: 'No pude cargar la ficha.' } as const

export async function fichaParaPase(dispositivo: DispositivoTV, pacienteId: string, ahora: Date = new Date()): Promise<ResultadoFicha> {
    if (!esUuid(pacienteId)) return { status: 400, error: 'Pedido inválido' }
    const admin = createAdminClient()
    const tenantId = dispositivo.tenantId

    const ventana = await admin.from('muela_tv_eventos').select('seq')
        .eq('tenant_id', tenantId).eq('payload->>tipo', 'paciente').eq('payload->>pacienteId', pacienteId)
        .gte('created_at', new Date(ahora.getTime() - VENTANA_FICHA_MS).toISOString()).limit(1)
    if (ventana.error) {
        console.error('[muela][tv] ficha: falló la consulta de la ventana:', ventana.error.message)
        return FALLO
    }
    if (!ventana.data?.length) return NO_DISPONIBLE

    const [paciente, turnos, historial, piezas] = await Promise.all([
        admin.from('pacientes').select('nombre, apellido, fecha_nacimiento, nro_historia_clinica, odontograma_tipo').eq('id', pacienteId).eq('tenant_id', tenantId).maybeSingle(),
        admin.from('turnos')
            .select('fecha_inicio, fecha_fin, estado, profesional:profesionales(nombre, apellido), tipo_tratamiento:tipos_tratamiento(nombre)')
            .eq('tenant_id', tenantId).eq('paciente_id', pacienteId).order('fecha_inicio', { ascending: false }).limit(40),
        admin.from('historial_clinico')
            .select('fecha, observaciones, procedimiento_realizado, piezas_tratadas, profesional:profesionales(nombre, apellido)')
            .eq('tenant_id', tenantId).eq('paciente_id', pacienteId).order('fecha', { ascending: false }).limit(10),
        admin.from('odontograma_piezas').select('pieza, estado, cara').eq('tenant_id', tenantId).eq('paciente_id', pacienteId),
    ])
    if (paciente.error || turnos.error || historial.error || piezas.error) {
        console.error('[muela][tv] ficha: falló una consulta:', paciente.error?.message ?? turnos.error?.message ?? historial.error?.message ?? piezas.error?.message)
        return FALLO
    }
    if (!paciente.data) return NO_ENCONTRADA

    return {
        status: 200,
        ficha: armarFichaTV({ paciente: paciente.data, turnos: (turnos.data ?? []) as never, historial: (historial.data ?? []) as never, piezas: piezas.data ?? [] }, ahora.toISOString()),
    }
}
