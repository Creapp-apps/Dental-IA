'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { normalizarTelefonoArgentino, limpiarTituloProfesional } from '@/lib/utils'
import { getWhatsAppCredentialsForTenant } from '@/lib/whatsapp'
import { calcularSenia } from '@/lib/pagos/senia'
import { construirFilaAtribucion } from '@/lib/marketing/fila-atribucion'
import type { Atribucion } from '@/lib/marketing/atribucion'
import { capHorizonte, horizonteMaximo, fechaEnLista, esquemaFechasAHorario, slotColisiona } from '@/lib/disponibilidad/disponibilidad-core'
import { enReceso, hoyEnAR } from '@/lib/receso/receso-core'

async function getTenantBySlug(slug: string) {
    const supabase = createAdminClient()
    const { data } = await supabase
        .from('tenants')
        // select('*') y no la lista de columnas: así este código funciona igual
        // antes y después de la migración 027. Si la columna todavía no existe,
        // reserva_web_elige_profesional queda undefined y vale el default, que
        // es seguir pidiendo profesional.
        .select('*')
        .eq('slug', slug)
        .single()
    return data
}

/**
 * Si la reserva online muestra el paso "¿Con quién querés atenderte?".
 * Cuando está en false el turno entra sin profesional y lo asigna recepción.
 * Diseño: docs/plans/2026-10-08-roles-y-permisos-design.md §10
 */
export async function getReservaEligeProfesional(tenantSlug: string): Promise<boolean> {
    const tenant = await getTenantBySlug(tenantSlug)
    return (tenant as any)?.reserva_web_elige_profesional !== false
}

/**
 * Reescribe las fotos de profesionales a un proxy same-origin (/api/foto/<id>)
 * para no filtrar el UUID del tenant ni el path del Storage de Supabase en el
 * HTML público (finding #7). El id ya es público; la URL del proxy no agrega
 * exposición. Si el profesional no tiene foto, ambos campos quedan null.
 */
function conFotosProxy<T extends { id: string }>(profs: T[]): T[] {
    return profs.map((p) => {
        const row = p as T & { avatar_url?: string | null; foto_url?: string | null }
        const tieneFoto = !!(row.avatar_url || row.foto_url)
        return { ...row, avatar_url: tieneFoto ? `/api/foto/${row.id}` : null, foto_url: null }
    })
}

export async function getProfesionalesPublicos(tenantSlug: string, fecha?: string, hora?: string) {
    const supabase = createAdminClient()
    const tenant = await getTenantBySlug(tenantSlug)
    if (!tenant) return []

    const sillonCompartido = (tenant as any).agenda_sillon_compartido === true

    const { data: allProfs } = await supabase
        .from('profesionales')
        .select('id, nombre, apellido, especialidad, matricula, color_agenda, activo, avatar_url, foto_url, aclaracion_web, modo_disponibilidad, fechas_atencion, fechas_horario')
        .eq('tenant_id', tenant.id)
        .eq('activo', true)
        .neq('visible_web', false) // oculto de todos los canales públicos si el admin lo apagó
        .order('nombre')

    if (!allProfs || allProfs.length === 0) return []

    const allSchedules = (tenant.horarios || []) as Array<{
        dia: number;
        profesional_id?: string | null;
        activo: boolean;
        activo_manana?: boolean;
        activo_tarde?: boolean;
        apertura_manana?: string;
        cierre_manana?: string;
        apertura_tarde?: string;
        cierre_tarde?: string;
        apertura?: string;
        cierre?: string;
        web_personalizado?: boolean;
        web_activo_manana?: boolean;
        web_activo_tarde?: boolean;
        web_slots_deshabilitados?: string[];
    }>

    // Check which professionals have at least one active day configured
    const profsWithConfig = new Set(allSchedules.filter(h => !!h.profesional_id).map(h => h.profesional_id!))
    const profsWithActiveDays = new Set(allSchedules.filter(h => !!h.profesional_id && h.activo).map(h => h.profesional_id!))
    const clinicHasActiveGeneral = allSchedules.some(h => !h.profesional_id && h.activo)

    // Filter out professionals who have custom schedules where ALL days are deactivated
    const availableProfs = allProfs.filter(p => {
        // Modo fechas: visible mientras esté activo; la reservabilidad la resuelve getTurnosDisponibles.
        if (p.modo_disponibilidad === 'fechas') return true
        if (profsWithConfig.has(p.id)) {
            return profsWithActiveDays.has(p.id)
        }
        return clinicHasActiveGeneral
    })

    // If no date/time provided, return active professionals with working hours
    if (!fecha || !hora) return conFotosProxy(availableProfs)

    // Parse date for day-of-week check
    const [y, m, d] = fecha.split('-').map(Number)
    const dow = new Date(y, m - 1, d).getDay()

    function checkProfHasSlot(profId: string, slot: string): boolean {
        const prof = allProfs!.find(x => x.id === profId)
        let h: ReturnType<typeof esquemaFechasAHorario> | (typeof allSchedules)[number] | null | undefined
        if (prof?.modo_disponibilidad === 'fechas') {
            // Modo fechas: sin entrada en tenant.horarios; vale la fecha puntual y su esquema único.
            if (!fechaEnLista(prof.fechas_atencion, fecha!)) return false
            h = esquemaFechasAHorario(prof.fechas_horario)
        } else {
            const custom = allSchedules.filter(x => x.profesional_id === profId)
            h = custom.length > 0
                ? custom.find(x => x.dia === dow)
                : allSchedules.find(x => !x.profesional_id && x.dia === dow)
        }
        if (!h || !h.activo) return false
        if (Array.isArray(h.web_slots_deshabilitados) && h.web_slots_deshabilitados.includes(slot)) return false

        const morningActive = h.activo_manana !== false && h.web_activo_manana !== false
        const afternoonActive = h.activo_tarde !== false && h.web_activo_tarde !== false
        const checkRange = (ap?: string, ci?: string) => Boolean(ap && ci && slot >= ap && slot < ci)

        if (h.apertura_manana || h.apertura_tarde) {
            return (morningActive && checkRange(h.apertura_manana, h.cierre_manana)) ||
                   (afternoonActive && checkRange(h.apertura_tarde, h.cierre_tarde))
        }
        return checkRange(h.apertura, h.cierre)
    }

    // Intervalo del slot elegido (Argentina = UTC-3), 20 min por defecto.
    const slotStartMs = new Date(`${fecha}T${hora}:00-03:00`).getTime()
    const slotEndMs = slotStartMs + 20 * 60 * 1000

    // Turnos del día: se comprueba solapamiento real (un turno largo de otro
    // profesional también ocupa este slot cuando el sillón es compartido).
    const dayStartIso = new Date(`${fecha}T00:00:00-03:00`).toISOString()
    const dayEndIso = new Date(`${fecha}T23:59:59-03:00`).toISOString()
    const { data: turnosDelDia } = await supabase
        .from('turnos')
        .select('profesional_id, fecha_inicio, fecha_fin')
        .eq('tenant_id', tenant.id)
        .in('estado', ['CONFIRMADO', 'PENDIENTE', 'EN_SALA'])
        .gte('fecha_fin', dayStartIso)
        .lte('fecha_inicio', dayEndIso)

    const turnosRangos = (turnosDelDia ?? []).map(t => {
        const startMs = new Date(t.fecha_inicio).getTime()
        let endMs = t.fecha_fin ? new Date(t.fecha_fin).getTime() : startMs + 20 * 60 * 1000
        if (endMs <= startMs) endMs = startMs + 20 * 60 * 1000
        return { profesional_id: t.profesional_id, startMs, endMs }
    })

    // Descarta profesionales ocupados en este slot (global si el sillón es
    // compartido) o que no tienen este horario web.
    return conFotosProxy(availableProfs.filter(p =>
        !slotColisiona(turnosRangos, slotStartMs, slotEndMs, p.id, sillonCompartido) &&
        checkProfHasSlot(p.id, hora)
    ))
}

export async function getObrasSocialesPublicas(tenantSlug: string) {
    const supabase = createAdminClient()
    const tenant = await getTenantBySlug(tenantSlug)
    if (!tenant) return []

    const { data: obras } = await supabase
        .from('obras_sociales')
        .select('id, nombre, codigo, planes')
        .eq('tenant_id', tenant.id)
        .eq('activo', true)
        .order('nombre')

    return obras || []
}

export async function getTurnosDisponibles(tenantSlug: string, profesionalId?: string | null) {
    const supabase = createAdminClient()
    const tenant = await getTenantBySlug(tenantSlug)
    if (!tenant) return []

    // Sillón compartido: un turno de cualquier profesional bloquea el horario
    // para todos (consultorio de un solo box). Default false = agendas paralelas.
    const sillonCompartido = (tenant as any).agenda_sillon_compartido === true

    // Get count of active professionals
    const { data: activeProfs } = await supabase
        .from('profesionales')
        .select('id, modo_disponibilidad, fechas_atencion, fechas_horario')
        .eq('tenant_id', tenant.id)
        .eq('activo', true)

    const totalProfs = activeProfs?.length ?? 1

    // Get current local date and time in Argentina to do filtering
    const localNow = new Date().toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
    const [todayStr, currentLocalTime] = localNow.split(' ')
    const currentHHMM = currentLocalTime.slice(0, 5)

    // Get existing booked slots for the horizon (maxDias, depends on each professional's mode; starting from start of today in Argentina)
    const now = new Date()
    const startOfTodayArgentina = new Date(`${todayStr}T00:00:00-03:00`)
    const maxDias = horizonteMaximo((activeProfs ?? []).map(p => p.modo_disponibilidad))
    const endDate = new Date(now)
    endDate.setDate(endDate.getDate() + maxDias)

    const { data: turnosOcupados } = await supabase
        .from('turnos')
        .select('fecha_inicio, fecha_fin, profesional_id')
        .eq('tenant_id', tenant.id)
        .gte('fecha_fin', startOfTodayArgentina.toISOString())
        .lte('fecha_inicio', endDate.toISOString())
        .in('estado', ['CONFIRMADO', 'PENDIENTE', 'EN_SALA'])

    // Convertir turnos existentes a rangos de milisegundos para comprobación de solapamiento (overlap)
    const turnosRangos = (turnosOcupados ?? []).map(t => {
        const startMs = new Date(t.fecha_inicio).getTime()
        let endMs = t.fecha_fin ? new Date(t.fecha_fin).getTime() : startMs + 20 * 60 * 1000
        if (endMs <= startMs) {
            endMs = startMs + 20 * 60 * 1000
        }
        return {
            profesional_id: t.profesional_id,
            startMs,
            endMs
        }
    })

    function generarSlotsParaDia(horario: any): string[] {
        if (!horario || !horario.activo) return [];
        const slotsSet = new Set<string>();
        
        const addSlots = (apertura: string, cierre: string) => {
            if (!apertura || !cierre) return;
            const [apH, apM] = apertura.split(':').map(Number);
            const [ciH, ciM] = cierre.split(':').map(Number);
            
            let currH = apH;
            let currM = apM;
            
            while (currH < ciH || (currH === ciH && currM < ciM)) {
                const endM = currM + 20;
                const endH = currH + Math.floor(endM / 60);
                const rEndM = endM % 60;
                
                if (endH > ciH || (endH === ciH && rEndM > ciM)) break;
                
                slotsSet.add(`${currH.toString().padStart(2, '0')}:${currM.toString().padStart(2, '0')}`);
                
                currM += 20;
                if (currM >= 60) {
                    currH++;
                    currM -= 60;
                }
            }
        }
        
        const morningActive = horario.activo_manana !== false && horario.web_activo_manana !== false;
        const afternoonActive = horario.activo_tarde !== false && horario.web_activo_tarde !== false;

        if (horario.apertura_manana || horario.apertura_tarde) {
            if (morningActive && horario.apertura_manana && horario.cierre_manana) {
                addSlots(horario.apertura_manana, horario.cierre_manana);
            }
            if (afternoonActive && horario.apertura_tarde && horario.cierre_tarde) {
                addSlots(horario.apertura_tarde, horario.cierre_tarde);
            }
        } else if (horario.apertura && horario.cierre) {
            addSlots(horario.apertura, horario.cierre);
        }
        
        let result = Array.from(slotsSet).sort();

        // Filtrar slots específicamente deshabilitados para la web
        if (Array.isArray(horario.web_slots_deshabilitados) && horario.web_slots_deshabilitados.length > 0) {
            const excludedSet = new Set(horario.web_slots_deshabilitados);
            result = result.filter(slot => !excludedSet.has(slot));
        }

        return result;
    }

    // Helper to get effective schedule for a professional on a given day of week
    function getHorarioProf(schedules: typeof allSchedules, profId: string, dayOfWeek: number) {
        const customSchedules = schedules.filter(h => h.profesional_id === profId)
        if (customSchedules.length > 0) {
            return customSchedules.find(h => h.dia === dayOfWeek) || null
        }
        // Fallback to general clinic schedule only if professional has no custom configuration at all
        return schedules.find(h => !h.profesional_id && h.dia === dayOfWeek) || null
    }

    const allSchedules = (tenant.horarios || []) as Array<{
        dia: number;
        profesional_id?: string | null;
        activo: boolean;
        activo_manana?: boolean;
        activo_tarde?: boolean;
        apertura_manana?: string;
        cierre_manana?: string;
        apertura_tarde?: string;
        cierre_tarde?: string;
        apertura?: string;
        cierre?: string;
        web_personalizado?: boolean;
        web_activo_manana?: boolean;
        web_activo_tarde?: boolean;
        web_slots_deshabilitados?: string[];
    }>

    const isSpecificProf = Boolean(profesionalId && profesionalId !== 'sin-preferencia')
    const targetProfs = isSpecificProf
        ? (activeProfs ?? []).filter(p => p.id === profesionalId)
        : (activeProfs ?? [])

    if (targetProfs.length === 0) return []

    const days: { date: string; dayOfWeek: number; dayNum: number; month: number; slots: string[] }[] = []

    for (let i = 0; i <= maxDias; i++) {
        const d = new Date(now)
        d.setDate(now.getDate() + i)

        const localStr = d.toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
        const [dateStr] = localStr.split(' ')

        const [year, month, dayNum] = dateStr.split('-').map(Number)
        const localD = new Date(year, month - 1, dayNum)
        const dow = localD.getDay()
        const monthIndex = month - 1

        // Collect all slots that have at least one active professional available
        const availableSlotsSet = new Set<string>()

        for (const prof of targetProfs) {
            let h: ReturnType<typeof esquemaFechasAHorario> | ReturnType<typeof getHorarioProf>
            if (prof.modo_disponibilidad === 'fechas') {
                if (!fechaEnLista(prof.fechas_atencion, dateStr)) continue
                h = esquemaFechasAHorario(prof.fechas_horario)
            } else {
                // Recurrente no aporta días más allá de su horizonte (21), aunque el loop llegue a 90.
                if (i > capHorizonte('recurrente')) continue
                h = getHorarioProf(allSchedules, prof.id, dow)
            }
            if (!h || !h.activo) continue

            const profSlots = generarSlotsParaDia(h)
            for (const slot of profSlots) {
                const slotStartMs = new Date(`${dateStr}T${slot}:00-03:00`).getTime()
                const slotEndMs = slotStartMs + 20 * 60 * 1000

                // Un slot colisiona si un turno existente se solapa con el intervalo del slot.
                // Con sillón compartido chocan los turnos de cualquier profesional.
                const estaOcupado = slotColisiona(turnosRangos, slotStartMs, slotEndMs, prof.id, sillonCompartido)

                if (!estaOcupado) {
                    availableSlotsSet.add(slot)
                }
            }
        }

        let availableSlots = Array.from(availableSlotsSet).sort()

        // If today, filter out slots that are in the past
        if (dateStr === todayStr) {
            availableSlots = availableSlots.filter(slot => slot > currentHHMM)
        }

        if (availableSlots.length > 0) {
            days.push({
                date: dateStr,
                dayOfWeek: dow,
                dayNum: dayNum,
                month: monthIndex,
                slots: availableSlots,
            })
        }
    }

    return days
}

export async function crearReservaPublica(data: {
    tenantSlug: string
    fecha: string
    hora: string
    profesionalId: string | null
    nombre: string
    apellido: string
    telefono: string
    email?: string
    es_nuevo: string
    notas?: string
    obraSocialId?: string | null
    planSeleccionado?: string | null
    dni?: string | null
    pacienteExistenteId?: string | null
    atribucion?: Atribucion
    landingUrl?: string
    // Solo lo setea el flujo de WhatsApp: fuerza fuente='whatsapp' en atribucion_leads.
    origenWhatsApp?: boolean
}) {
    const supabase = createAdminClient()
    const tenant = await getTenantBySlug(data.tenantSlug)
    if (!tenant) return { error: 'Consultorio no encontrado' }
    if (enReceso({ desde: (tenant as any).receso_desde, hasta: (tenant as any).receso_hasta }, hoyEnAR())) {
        return { error: 'El consultorio está en receso' }
    }

    const sillonCompartido = (tenant as any).agenda_sillon_compartido === true

    // Build the turno datetime (Argentina = UTC-3)
    const fechaInicio = new Date(`${data.fecha}T${data.hora}:00-03:00`)
    const fechaFin = new Date(fechaInicio)
    fechaFin.setMinutes(fechaFin.getMinutes() + 20) // 20 min default

    // Determine day of week
    const [year, month, day] = data.fecha.split('-').map(Number)
    const localDate = new Date(year, month - 1, day)
    const dow = localDate.getDay()

    const allSchedules = (tenant.horarios || []) as Array<{
        dia: number;
        profesional_id?: string | null;
        activo: boolean;
        activo_manana?: boolean;
        activo_tarde?: boolean;
        apertura_manana?: string;
        cierre_manana?: string;
        apertura_tarde?: string;
        cierre_tarde?: string;
        apertura?: string;
        cierre?: string;
        web_personalizado?: boolean;
        web_activo_manana?: boolean;
        web_activo_tarde?: boolean;
        web_slots_deshabilitados?: string[];
    }>

    function getHorarioProf(schedules: typeof allSchedules, profId: string, dayOfWeek: number) {
        const customSchedules = schedules.filter(h => h.profesional_id === profId)
        if (customSchedules.length > 0) {
            return customSchedules.find(h => h.dia === dayOfWeek) || null
        }
        return schedules.find(h => !h.profesional_id && h.dia === dayOfWeek) || null
    }

    function profTieneSlot(horario: any, slot: string, forWeb: boolean = true): boolean {
        if (!horario || !horario.activo) return false
        
        // Exclusión granular de turnos web
        if (forWeb && Array.isArray(horario.web_slots_deshabilitados) && horario.web_slots_deshabilitados.includes(slot)) {
            return false
        }

        const morningActive = horario.activo_manana !== false && (!forWeb || horario.web_activo_manana !== false)
        const afternoonActive = horario.activo_tarde !== false && (!forWeb || horario.web_activo_tarde !== false)

        const checkRange = (apertura?: string, cierre?: string) => {
            if (!apertura || !cierre) return false
            return slot >= apertura && slot < cierre
        }

        if (horario.apertura_manana || horario.apertura_tarde) {
            const inMorning = morningActive && checkRange(horario.apertura_manana, horario.cierre_manana)
            const inAfternoon = afternoonActive && checkRange(horario.apertura_tarde, horario.cierre_tarde)
            return inMorning || inAfternoon
        }
        return checkRange(horario.apertura, horario.cierre)
    }

    // Fetch all active professionals
    const { data: profs } = await supabase
        .from('profesionales')
        .select('id, nombre, apellido, modo_disponibilidad, fechas_atencion, fechas_horario')
        .eq('tenant_id', tenant.id)
        .eq('activo', true)

    if (!profs || profs.length === 0) return { error: 'No hay profesionales disponibles' }

    // Horario efectivo del prof para data.fecha según su modo. En modo fechas,
    // una fecha no marcada (o sin esquema) no es reservable.
    const horarioEfectivo = (p: (typeof profs)[number]) => {
        if (p.modo_disponibilidad === 'fechas') {
            if (!fechaEnLista(p.fechas_atencion, data.fecha)) return null
            return esquemaFechasAHorario(p.fechas_horario)
        }
        return getHorarioProf(allSchedules, p.id, dow)
    }

    // Buscar turnos del día que se solapen con el intervalo [fechaInicio, fechaFin)
    const localStartMs = fechaInicio.getTime()
    const localEndMs = fechaFin.getTime()
    const dayStartIso = new Date(`${data.fecha}T00:00:00-03:00`).toISOString()
    const dayEndIso = new Date(`${data.fecha}T23:59:59-03:00`).toISOString()

    const { data: turnosDelDia } = await supabase
        .from('turnos')
        .select('profesional_id, fecha_inicio, fecha_fin')
        .eq('tenant_id', tenant.id)
        .in('estado', ['CONFIRMADO', 'PENDIENTE', 'EN_SALA'])
        .gte('fecha_fin', dayStartIso)
        .lte('fecha_inicio', dayEndIso)

    const ocupadosSet = new Set<string>()
    // Sillón compartido: cualquier turno que se solape (aunque sea de otro
    // profesional o sin asignar) ocupa el recurso para todos.
    let slotOcupadoGlobal = false
    for (const t of turnosDelDia ?? []) {
        const tStart = new Date(t.fecha_inicio).getTime()
        let tEnd = t.fecha_fin ? new Date(t.fecha_fin).getTime() : tStart + 20 * 60 * 1000
        if (tEnd <= tStart) tEnd = tStart + 20 * 60 * 1000

        // Regla matemática de solapamiento: (tStart < localEndMs && tEnd > localStartMs)
        if (tStart < localEndMs && tEnd > localStartMs) {
            slotOcupadoGlobal = true
            if (t.profesional_id) ocupadosSet.add(t.profesional_id)
        }
    }

    // ¿Este profesional tiene el horario ocupado? Con sillón compartido basta con
    // que el recurso esté tomado por cualquiera.
    const profOcupado = (pid: string) => sillonCompartido ? slotOcupadoGlobal : ocupadosSet.has(pid)

    // Determine profesional
    const eligeProfesional = (tenant as any).reserva_web_elige_profesional !== false

    let profesionalId: string | null = data.profesionalId

    if (!eligeProfesional) {
        // El consultorio no deja elegir: el turno entra sin asignar. Igual se
        // exige que alguien tenga el horario libre, para no sobrevender el slot.
        const hayLugar = profs.some(p => {
            if (profOcupado(p.id)) return false
            const h = horarioEfectivo(p)
            return profTieneSlot(h, data.hora)
        })

        if (!hayLugar) {
            return { error: 'No hay turnos disponibles en el día y horario seleccionado' }
        }

        profesionalId = null
    } else if (!profesionalId || profesionalId === 'sin-preferencia') {
        // Find professional who works on this day, at this specific hour, and is NOT occupied
        const candidateProf = profs.find(p => {
            if (profOcupado(p.id)) return false
            const h = horarioEfectivo(p)
            return profTieneSlot(h, data.hora)
        })

        if (!candidateProf) {
            return { error: 'No hay profesionales disponibles en el día y horario seleccionado' }
        }

        profesionalId = candidateProf.id
    } else {
        // Strict verification for specifically requested professional
        const selectedProf = profs.find(p => p.id === profesionalId)
        if (!selectedProf) {
            return { error: 'El profesional seleccionado no se encuentra activo o no existe' }
        }

        if (profOcupado(profesionalId)) {
            return { error: sillonCompartido
                ? 'Ese horario ya está ocupado en la agenda'
                : 'El profesional seleccionado ya se encuentra ocupado en ese horario' }
        }

        const h = horarioEfectivo(selectedProf)
        if (!profTieneSlot(h, data.hora)) {
            return { error: 'El profesional seleccionado no atiende en el día u horario elegido' }
        }
    }

    if (eligeProfesional && !profesionalId) return { error: 'No hay profesionales disponibles' }

    // Get default treatment type (prioritizing consultation/checkup/routine keywords)
    const { data: todosTratamientos } = await supabase
        .from('tipos_tratamiento')
        .select('id, nombre, activo')
        .eq('tenant_id', tenant.id)

    let tipoTratamientoId: string | null = null

    if (todosTratamientos && todosTratamientos.length > 0) {
        // 1. Try to find active consultation / revision / control / routine / checkup treatment
        const matchTrat = todosTratamientos.find(t =>
            t.activo && /revis|consult|control|chequeo|rutina|general|evalua/i.test(t.nombre)
        ) || todosTratamientos.find(t =>
            /revis|consult|control|chequeo|rutina|general|evalua/i.test(t.nombre)
        )

        if (matchTrat) {
            tipoTratamientoId = matchTrat.id
        } else {
            // 2. Fallback to first active treatment
            const firstActive = todosTratamientos.find(t => t.activo)
            tipoTratamientoId = firstActive ? firstActive.id : todosTratamientos[0].id
        }
    }

    if (!tipoTratamientoId) {
        return { error: 'No hay tipos de tratamiento configurados' }
    }

    // DT-002: pacienteExistenteId lo manda el cliente. Sólo se acepta si pertenece a
    // ESTE tenant; si no, se descarta y se sigue por DNI / paciente nuevo. Evita enganchar
    // el turno a un paciente de otra clínica (fuga cross-tenant por escritura).
    const cleanDni = data.dni ? data.dni.replace(/\D/g, '') : null
    let pacienteId: string | null = null

    if (data.pacienteExistenteId) {
        const { data: duenio } = await supabase
            .from('pacientes')
            .select('id')
            .eq('id', data.pacienteExistenteId)
            .eq('tenant_id', tenant.id)
            .maybeSingle()
        pacienteId = duenio?.id ?? null
    }

    if (!pacienteId && cleanDni) {
        const dotsDni = formatDniWithDots(cleanDni)
        const { data: existing } = await supabase
            .from('pacientes')
            .select('id')
            .eq('tenant_id', tenant.id)
            .or(`dni.eq.${cleanDni},dni.eq.${dotsDni}`)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        pacienteId = existing?.id ?? null
    }

    // Create patient if new. El nro_historia_clinica lo asigna el trigger de la
    // DB (asignar_nro_historia_clinica, migración 042): se inserta sin HC y la
    // DB numera de forma atómica y serializada por tenant.
    if (!pacienteId) {
        const { data: createdPat } = await supabase
            .from('pacientes')
            .insert({
                tenant_id: tenant.id,
                nombre: data.nombre,
                apellido: data.apellido,
                telefono: data.telefono,
                email: data.email || null,
                dni: cleanDni || null,
                obra_social_id: data.obraSocialId || null,
            })
            .select('id')
            .single()

        pacienteId = createdPat?.id ?? null
    }

    // Verificar si el consultorio exige cobro de seña online
    const { data: mpIntegracion } = await supabase
        .from('tenant_integrations')
        .select('credentials, is_active')
        .eq('tenant_id', tenant.id)
        .eq('provider', 'mercadopago')
        .maybeSingle()

    const mpCreds = mpIntegracion?.credentials as any
    const requiereSenia = Boolean(mpIntegracion?.is_active && mpCreds?.cobrar_senia && Number(mpCreds?.monto_senia) > 0)
    const montoSenia = requiereSenia ? Number(mpCreds?.monto_senia) : 0

    // Build notes with plan info
    let finalNotas = data.notas || ''
    if (requiereSenia) {
        finalNotas = `[SEÑA PENDIENTE: $${montoSenia.toLocaleString('es-AR')}]\n` + finalNotas
    }
    if (data.obraSocialId || data.planSeleccionado) {
        let coberturaInfo = '[Cobertura: '
        if (data.obraSocialId) {
            const { data: osData } = await supabase.from('obras_sociales').select('nombre').eq('id', data.obraSocialId).single()
            if (osData) coberturaInfo += osData.nombre
        }
        if (data.planSeleccionado) {
            coberturaInfo += ` - Plan: ${data.planSeleccionado}`
        }
        coberturaInfo += ']\n'
        finalNotas = coberturaInfo + finalNotas
    }

    // Insert turno
    const { data: turnoData, error } = await supabase
        .from('turnos')
        .insert({
            tenant_id: tenant.id,
            paciente_id: pacienteId,
            profesional_id: profesionalId,
            tipo_tratamiento_id: tipoTratamientoId,
            fecha_inicio: fechaInicio.toISOString(),
            fecha_fin: fechaFin.toISOString(),
            estado: 'PENDIENTE',
            notas: finalNotas || null,
            origen: 'ONLINE',
        })
        .select('id')
        .single()

    if (error) return { error: error.message }

    // --- ATRIBUCIÓN (Google Ads): no fatal, la reserva ya está creada ---
    // tenant_id explícito: el default get_user_tenant_id() es NULL con service_role.
    // data.atribucion viene de una cookie del cliente: construirFilaAtribucion la sanitiza.
    try {
        if (turnoData?.id) {
            const fila = construirFilaAtribucion({
                tenantId: tenant.id,
                turnoId: turnoData.id,
                pacienteId,
                atribucion: data.atribucion as Atribucion,
                landingUrl: typeof data.landingUrl === 'string' ? data.landingUrl : null,
            }, data.origenWhatsApp === true ? 'whatsapp' : undefined)
            const { error: atribError } = await supabase.from('atribucion_leads').insert(fila)
            if (atribError) console.error('atribucion_leads insert falló (reserva OK):', atribError.message)
        }
    } catch (atribErr) {
        console.error('atribucion_leads excepción (reserva OK):', atribErr)
    }

    // --- DISPARAR NOTIFICACION REALTIME ---
    const diasSemana = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
    const diaSemana = diasSemana[dow]
    const fechaFormateada = `${day.toString().padStart(2, '0')}/${month.toString().padStart(2, '0')}/${year}`

    const nombrePacienteReserva = data.apellido 
        ? `**${data.apellido.toUpperCase()}** ${data.nombre}`.trim() 
        : `**${data.nombre}**`

    await supabase.from('notificaciones').insert({
        tenant_id: tenant.id,
        titulo: '🌟 Nuevo Turno Web',
        mensaje: `${nombrePacienteReserva} reservó un turno desde la página pública el día ${diaSemana} ${fechaFormateada} a las ${data.hora}.`,
        tipo: 'turno_nuevo',
        referencia_id: turnoData?.id,
        prioridad: 'verde',
        motivo: 'reserva_web',
    })

    // --- DISPARAR NOTIFICACION PUSH A ADMINISTRACIÓN / SECRETARIAS ---
    try {
        const { sendPushToRole } = await import('@/lib/push-notifications/send-push')
        const pushTitle = '🌟 Nueva Solicitud de Turno'
        const pushBody = `${data.nombre} ${data.apellido} solicitó un turno el ${data.fecha} a las ${data.hora}.`
        
        await sendPushToRole('admin', tenant.id, pushTitle, pushBody, '/agenda')
    } catch (pushErr) {
        console.error('Error al enviar push a administradores en crearReservaPublica:', pushErr)
    }

    // --- DISPARAR META WHATSAPP CLOUD API ---
    const waCreds = await getWhatsAppCredentialsForTenant(tenant.id)

    if (waCreds && data.telefono) {
        try {
            // Use robust helper to normalize the Argentine phone number for Meta Cloud API (omits 15 and 9)
            let cleanPhone = normalizarTelefonoArgentino(data.telefono)

            // Obtener nombres para los parámetros de la plantilla
            // Un turno sin asignar todavía no tiene profesional que nombrar.
            let profesionalNombre = 'el especialista'
            if (profesionalId) {
                try {
                    const { data: profData } = await supabase
                        .from('profesionales')
                        .select('nombre, apellido')
                        .eq('id', profesionalId)
                        .single()
                    if (profData) {
                        profesionalNombre = `${limpiarTituloProfesional(profData.nombre)} ${profData.apellido.trim()}`
                    }
                } catch (profErr) {
                    console.error('Error fetching profesional details for WhatsApp template:', profErr)
                }
            }

            let tratamientoNombre = 'Consulta'
            try {
                const { data: tratData } = await supabase
                    .from('tipos_tratamiento')
                    .select('nombre')
                    .eq('id', tipoTratamientoId)
                    .single()
                if (tratData) {
                    tratamientoNombre = tratData.nombre
                }
            } catch (tratErr) {
                console.error('Error fetching tratamiento details for WhatsApp template:', tratErr)
            }

            if (tratamientoNombre) {
                tratamientoNombre = tratamientoNombre.toUpperCase()
            }

            // Formatear fecha amigable local (ej. Miércoles, 24 de junio)
            let fechaStrFormatted = data.fecha
            try {
                const localDateTime = new Date(`${data.fecha}T${data.hora}:00-03:00`)
                const fechaStr = localDateTime.toLocaleDateString('es-AR', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    timeZone: 'America/Argentina/Buenos_Aires'
                })
                fechaStrFormatted = fechaStr.charAt(0).toUpperCase() + fechaStr.slice(1)
            } catch (dateErr) {
                console.error('Error formatting date for WhatsApp template:', dateErr)
            }

            console.log("Intentando fetch hacia Meta a:", cleanPhone)

            const wpResponse = await fetch(`https://graph.facebook.com/v20.0/${waCreds.phoneNumberId}/messages`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${waCreds.accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: cleanPhone,
                    type: 'template',
                    template: {
                        name: 'solicitud_turnos',
                        language: { code: 'es_AR' },
                        components: [
                            {
                                type: 'body',
                                parameters: [
                                    { type: 'text', text: data.nombre },
                                    { type: 'text', text: tratamientoNombre },
                                    { type: 'text', text: fechaStrFormatted },
                                    { type: 'text', text: data.hora },
                                    { type: 'text', text: profesionalNombre }
                                ]
                            }
                        ]
                    }
                })
            })

            const wpResult = await wpResponse.json()
            if (!wpResponse.ok) {
                console.error('❌ Error Meta WhatsApp API:', JSON.stringify(wpResult, null, 2))
            } else {
                console.log('✅ WhatsApp de confirmación de solicitud enviado con éxito a', cleanPhone)
            }
        } catch (e) {
            console.error("❌ Excepción al ejecutar fetch hacia Meta:", e)
        }
    } else {
        console.log(`[WA LOG] No se disparó WhatsApp para el consultorio "${tenant.slug}" (sin credenciales activas o sin teléfono).`)
    }

    revalidatePath('/agenda')
    return { 
        success: true, 
        turnoId: turnoData?.id, 
        requiereSenia, 
        montoSenia, 
        tenantId: tenant.id,
        clinicaNombre: tenant.nombre 
    }
}

export async function getConfiguracionSeniaPublica(tenantSlug: string) {
    try {
        const supabase = createAdminClient()
        const tenant = await getTenantBySlug(tenantSlug)
        // No se devuelve tenantId: es un identificador interno que el cliente no usa
        // y su presencia servía de oráculo (UUID real vs '' para slug inexistente).
        if (!tenant) return { success: false, requiereSenia: false, montoSenia: 0, clinicaNombre: 'Consultorio' }

        const { data: mpIntegracion } = await supabase
            .from('tenant_integrations')
            .select('credentials, is_active')
            .eq('tenant_id', tenant.id)
            .eq('provider', 'mercadopago')
            .maybeSingle()

        const mpCreds = mpIntegracion?.credentials as any
        // Fuente única del monto (DT-004): mismo cálculo que crearPreferenciaPagoSenia.
        const { requiereSenia, monto: montoSenia } = calcularSenia({ isActive: mpIntegracion?.is_active, credentials: mpCreds })

        return {
            success: true,
            requiereSenia,
            montoSenia,
            clinicaNombre: tenant.nombre,
        }
    } catch (err) {
        console.error('Error al obtener configuración de seña pública:', err)
        return { success: false, requiereSenia: false, montoSenia: 0, clinicaNombre: 'Consultorio' }
    }
}

// getPacientePorDni se eliminó (DT-001): devolvía PII a cualquier anónimo con sólo
// DNI + slug, cross-tenant. El autocompletado de "paciente existente" ahora pasa por
// el flujo OTP: src/lib/actions/otp-reserva.ts (solicitar + verificar). El lookup
// interno vive en src/lib/pacientes-lookup.ts (no 'use server', no invocable por cliente).
// formatDniWithDots queda porque crearReservaPublica lo usa para matchear la ficha.
function formatDniWithDots(dni: string): string {
    const clean = dni.replace(/\D/g, '')
    if (clean.length === 7) {
        return `${clean.slice(0, 1)}.${clean.slice(1, 4)}.${clean.slice(4)}`
    } else if (clean.length === 8) {
        return `${clean.slice(0, 2)}.${clean.slice(2, 5)}.${clean.slice(5)}`
    }
    return clean
}

export async function notificarDemoraTurno(turnoId: string, demora: number, mensaje: string, metodo: 'MANUAL' | 'OFICIAL') {
    const supabase = createAdminClient()
    
    // Obtener información del turno y paciente
    const { data: turno, error: turnoError } = await supabase
        .from('turnos')
        .select(`
            id,
            tenant_id,
            fecha_inicio,
            paciente:pacientes (
                id,
                nombre,
                apellido,
                telefono
            )
        `)
        .eq('id', turnoId)
        .single()

    if (turnoError || !turno) {
        return { success: false, error: 'Turno no encontrado: ' + (turnoError?.message || '') }
    }

    const paciente = turno.paciente as any
    if (!paciente) {
        return { success: false, error: 'Paciente no encontrado para este turno' }
    }

    const nombrePacienteDemora = paciente.apellido 
        ? `**${paciente.apellido.toUpperCase()}** ${paciente.nombre}`.trim() 
        : `**${paciente.nombre}**`

    // Insertar log de notificación en la DB
    await supabase.from('notificaciones').insert({
        tenant_id: turno.tenant_id,
        titulo: '⚠️ Notificación de Demora',
        mensaje: `Se notificó a ${nombrePacienteDemora} de una demora de ${demora} min (${metodo}).`,
        tipo: 'recordatorio',
        referencia_id: turno.id,
        motivo: 'sistema',
    })

    if (metodo === 'OFICIAL') {
        const waCreds = await getWhatsAppCredentialsForTenant(turno.tenant_id)
        if (!waCreds) {
            return { success: false, error: 'La API Oficial de WhatsApp no está configurada o activa para este consultorio' }
        }

        if (!paciente.telefono) {
            return { success: false, error: 'El paciente no tiene un número de teléfono registrado' }
        }

        try {
            let cleanPhone = paciente.telefono.replace(/\D/g, '')
            if (cleanPhone.startsWith('11') || cleanPhone.length === 10) {
                cleanPhone = `54${cleanPhone}`
            } else if (cleanPhone.startsWith('549')) {
                cleanPhone = cleanPhone.replace(/^549/, '54')
            }

            const formatTime = (isoString: string) => {
                const date = new Date(isoString)
                return date.toLocaleTimeString('es-AR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                    timeZone: 'America/Argentina/Buenos_Aires'
                })
            }

            const horaOriginal = formatTime(turno.fecha_inicio)
            const nuevaHora = formatTime(new Date(new Date(turno.fecha_inicio).getTime() + demora * 60000).toISOString())

            const wpResponse = await fetch(`https://graph.facebook.com/v20.0/${waCreds.phoneNumberId}/messages`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${waCreds.accessToken}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    to: cleanPhone,
                    type: 'template',
                    template: {
                        name: 'demora_turno', // Nombre de la plantilla oficial esperada
                        language: { code: 'es_AR' },
                        components: [
                            {
                                type: 'body',
                                parameters: [
                                    { type: 'text', text: paciente.nombre },
                                    { type: 'text', text: String(demora) },
                                    { type: 'text', text: horaOriginal },
                                    { type: 'text', text: nuevaHora }
                                ]
                            }
                        ]
                    }
                })
            })

            const wpResult = await wpResponse.json()
            if (!wpResponse.ok) {
                console.error('❌ Error Meta WhatsApp API Demora:', JSON.stringify(wpResult, null, 2))
                return { success: false, error: wpResult?.error?.message || 'Error al invocar API Oficial' }
            }
            return { success: true }
        } catch (e: any) {
            console.error("❌ Excepción Meta WhatsApp API Demora:", e)
            return { success: false, error: e?.message || 'Excepción al invocar API Oficial' }
        }
    }

    return { success: true }
}
