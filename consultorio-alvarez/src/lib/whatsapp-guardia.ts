import { createAdminClient } from '@/lib/supabase/admin'
import { getTurnosDisponibles } from '@/lib/actions/reservas'
import { construirFilaAtribucion } from '@/lib/marketing/fila-atribucion'
import { parseAtribucion } from '@/lib/marketing/atribucion'

export interface TriageItem {
    id: string
    categoria: string
    titulo_boton: string
    tips_alivio: string
    advertencias: string
    prioridad_agenda: number
}

// Palabras que indican dolor/urgencia odontológica real. Se quitaron términos
// demasiado amplios o ambiguos que generaban falsos positivos: "muela" (pedido
// rutinario de turno), "golpe"/"accidente" (suelen ser logística para no asistir,
// atendidos por el flujo de impedimento) y "bracket"/"alambre" (molestia leve).
const PALABRAS_CLAVE_URGENCIA = [
    'urgencia',
    'urgente',
    'guardia',
    'emergencia',
    'dolor',
    'duele',
    'me duele',
    'sangre',
    'sangrado',
    'fractura',
    'roto',
    'rompio',
    'partio',
    'infeccion',
    'flemón',
    'flemon',
    'hinchado',
    'hinchazon',
    'absceso',
    'pus',
    'calmante',
    'no aguanto',
    'no soporto',
    'punzante'
]

/**
 * Detecta si el texto del paciente sugiere una urgencia o pedido de guardia.
 */
export function esMensajeDeUrgencia(texto: string): boolean {
    if (!texto) return false
    const lower = texto
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')

    return PALABRAS_CLAVE_URGENCIA.some(palabra => lower.includes(palabra))
}

/**
 * Determina si el momento actual está fuera del horario comercial del consultorio.
 */
export function esHorarioFueraDeAtencion(horarios: any[]): boolean {
    if (!Array.isArray(horarios) || horarios.length === 0) return true

    const now = new Date()
    // Hora local Argentina (UTC-3)
    const localStr = now.toLocaleString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
    const [, timePart] = localStr.split(' ')
    const [currH, currM] = timePart.split(':').map(Number)
    const currentMinutes = currH * 60 + currM

    // Día de la semana (0: domingo, 1: lunes, ...)
    const dayOfWeek = new Date(localStr.replace(' ', 'T')).getDay()

    const horarioHoy = horarios.find(h => h.dia === dayOfWeek && !h.profesional_id)
    if (!horarioHoy || !horarioHoy.activo) {
        return true // Hoy la clínica está cerrada
    }

    // Verificar franjas horarias
    if (horarioHoy.apertura_manana && horarioHoy.cierre_manana) {
        const [apManH, apManM] = horarioHoy.apertura_manana.split(':').map(Number)
        const [ciManH, ciManM] = horarioHoy.cierre_manana.split(':').map(Number)
        const enManana = currentMinutes >= apManH * 60 + apManM && currentMinutes < ciManH * 60 + ciManM

        let enTarde = false
        if (horarioHoy.apertura_tarde && horarioHoy.cierre_tarde) {
            const [apTarH, apTarM] = horarioHoy.apertura_tarde.split(':').map(Number)
            const [ciTarH, ciTarM] = horarioHoy.cierre_tarde.split(':').map(Number)
            enTarde = currentMinutes >= apTarH * 60 + apTarM && currentMinutes < ciTarH * 60 + ciTarM
        }

        return !enManana && !enTarde
    } else if (horarioHoy.apertura && horarioHoy.cierre) {
        const [apH, apM] = horarioHoy.apertura.split(':').map(Number)
        const [ciH, ciM] = horarioHoy.cierre.split(':').map(Number)
        return currentMinutes < apH * 60 + apM || currentMinutes >= ciH * 60 + ciM
    }

    return false
}

/**
 * Obtiene las categorías de triage configuradas para el tenant.
 */
export async function getTriageCategorias(tenantId: string): Promise<TriageItem[]> {
    const admin = createAdminClient()
    const { data } = await admin
        .from('triage_guardia_config')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('activo', true)
        .order('prioridad_agenda', { ascending: true })

    return (data as TriageItem[]) || []
}

/**
 * Obtiene el detalle clínico de una categoría específica de triage.
 */
export async function getTriagePorCategoria(tenantId: string, categoria: string): Promise<TriageItem | null> {
    const admin = createAdminClient()
    const { data } = await admin
        .from('triage_guardia_config')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('categoria', categoria)
        .eq('activo', true)
        .maybeSingle()

    return data || null
}

/**
 * Algoritmo Fast-Slot: Encuentra el primer turno libre disponible en la agenda.
 */
export async function buscarPrimerTurnoLibre(tenantId: string): Promise<{
    fecha: string
    hora: string
    fechaFormateada: string
    nombreDia: string
} | null> {
    const admin = createAdminClient()
    const { data: tenant } = await admin
        .from('tenants')
        .select('slug')
        .eq('id', tenantId)
        .single()

    if (!tenant?.slug) return null

    try {
        const disponibilidad = await getTurnosDisponibles(tenant.slug)
        if (!disponibilidad || disponibilidad.length === 0) return null

        for (const dia of disponibilidad) {
            if (dia.slots && dia.slots.length > 0) {
                const primerSlot = dia.slots[0]
                const [year, month, day] = dia.date.split('-').map(Number)
                const fechaObj = new Date(year, month - 1, day)
                
                const nombreDia = fechaObj.toLocaleDateString('es-AR', { weekday: 'long' })
                const diaCapitalizado = nombreDia.charAt(0).toUpperCase() + nombreDia.slice(1)
                const fechaFormateada = `${diaCapitalizado} ${day}/${month}`

                return {
                    fecha: dia.date,
                    hora: primerSlot,
                    fechaFormateada,
                    nombreDia: diaCapitalizado
                }
            }
        }

        return null
    } catch (err) {
        console.error('[FAST-SLOT] Error al calcular disponibilidad:', err)
        return null
    }
}

/**
 * Agenda automáticamente el turno de guardia que el paciente confirmó por
 * WhatsApp: ubica (o crea) su ficha, elige el primer profesional libre en ese
 * horario y crea el turno como sobreturno prioritario en estado PENDIENTE para
 * que recepción lo valide. Idempotente: si el paciente ya tiene un turno en ese
 * horario, no duplica.
 */
export async function agendarTurnoGuardiaWhatsApp(params: {
    tenantId: string
    tenantSlug: string
    telefono: string
    fecha: string // YYYY-MM-DD
    hora: string  // HH:MM
}): Promise<
    | { ok: true; turnoId: string; profesionalId: string | null; pacienteId: string }
    | { ok: false; motivo: 'sin_profesional' | 'sin_slug' | 'error' }
> {
    const { tenantId, tenantSlug, telefono, fecha, hora } = params
    if (!tenantSlug) return { ok: false, motivo: 'sin_slug' }

    const admin = createAdminClient()
    try {
        // 1) Primer profesional libre en el slot (respeta sillón compartido).
        const { getProfesionalesPublicos } = await import('@/lib/actions/reservas')
        const libres = await getProfesionalesPublicos(tenantSlug, fecha, hora)
        const profesionalId = (libres as any[])?.[0]?.id ?? null
        if (!profesionalId) return { ok: false, motivo: 'sin_profesional' }

        // 2) Paciente: buscar por los últimos 8 dígitos del teléfono; si no está,
        //    crear una ficha incompleta (la completa recepción). El
        //    nro_historia_clinica lo asigna el trigger de la DB.
        const ultimos8 = telefono.slice(-8)
        const { data: pacExistente } = await admin
            .from('pacientes')
            .select('id')
            .eq('tenant_id', tenantId)
            .ilike('telefono', `%${ultimos8}%`)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle()
        let pacienteId = pacExistente?.id ?? null

        if (!pacienteId) {
            const { data: creado } = await admin
                .from('pacientes')
                .insert({
                    tenant_id: tenantId,
                    nombre: 'Guardia',
                    apellido: 'WhatsApp',
                    telefono,
                    registro_completo: false,
                })
                .select('id')
                .single()
            pacienteId = creado?.id ?? null
        }
        if (!pacienteId) return { ok: false, motivo: 'error' }

        // 3) tipo_tratamiento (la columna es NOT NULL): preferimos uno de
        //    urgencia/guardia/consulta; si no hay, el primer tipo activo.
        const { data: tipos } = await admin
            .from('tipos_tratamiento')
            .select('id, nombre')
            .eq('tenant_id', tenantId)
            .eq('activo', true)
        let tipoTratamientoId: string | null = null
        if (tipos && tipos.length > 0) {
            const pref = (tipos as any[]).find(t => /urgencia|guardia|consulta/i.test(t.nombre || ''))
            tipoTratamientoId = (pref || tipos[0]).id
        }
        if (!tipoTratamientoId) return { ok: false, motivo: 'error' }

        // 4) Horario del turno en Argentina (UTC-3), duración 20 min.
        const fechaInicio = new Date(`${fecha}T${hora}:00-03:00`)
        const fechaFin = new Date(fechaInicio.getTime() + 20 * 60 * 1000)

        // 5) Idempotencia: no duplicar si el paciente ya tiene turno en ese horario.
        const { data: yaExiste } = await admin
            .from('turnos')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('paciente_id', pacienteId)
            .eq('fecha_inicio', fechaInicio.toISOString())
            .neq('estado', 'CANCELADO')
            .limit(1)
            .maybeSingle()
        if (yaExiste?.id) return { ok: true, turnoId: yaExiste.id, profesionalId, pacienteId }

        // 6) Crear el turno como sobreturno prioritario, a validar por recepción.
        //    origen 'ONLINE' (valor permitido); la urgencia se marca con
        //    es_sobreturno + notas para no chocar con el check de `origen`.
        const { data: turno, error } = await admin
            .from('turnos')
            .insert({
                tenant_id: tenantId,
                paciente_id: pacienteId,
                profesional_id: profesionalId,
                tipo_tratamiento_id: tipoTratamientoId,
                fecha_inicio: fechaInicio.toISOString(),
                fecha_fin: fechaFin.toISOString(),
                estado: 'PENDIENTE',
                es_sobreturno: true,
                origen: 'ONLINE',
                notas: '[GUARDIA/URGENCIA] Turno prioritario reservado por el bot de WhatsApp. Confirmar con el paciente.',
            })
            .select('id')
            .single()
        if (error || !turno) {
            console.error('[WA GUARDIA] Error al crear turno de guardia:', error)
            return { ok: false, motivo: 'error' }
        }
        // Atribución (Google Ads): lead de WhatsApp. No fatal; tenant_id explícito (service_role).
        try {
            const fila = construirFilaAtribucion(
                { tenantId, turnoId: turno.id, pacienteId, atribucion: parseAtribucion(''), landingUrl: null },
                'whatsapp'
            )
            const { error: atribError } = await admin.from('atribucion_leads').insert(fila)
            if (atribError) console.error('[WA GUARDIA] atribucion_leads insert falló (turno OK):', atribError.message)
        } catch (atribErr) {
            console.error('[WA GUARDIA] atribucion_leads excepción (turno OK):', atribErr)
        }
        return { ok: true, turnoId: turno.id, profesionalId, pacienteId }
    } catch (err) {
        console.error('[WA GUARDIA] Excepción al agendar turno de guardia:', err)
        return { ok: false, motivo: 'error' }
    }
}

/**
 * Envía el menú principal de WhatsApp con botones de acción directa (Urgencia o Recepción).
 */
export async function enviarMenuPrincipalWhatsApp(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    nombreConsultorio: string = 'tu consultorio odontológico'
): Promise<boolean> {
    const texto = `🦷 *${nombreConsultorio} — Asistente Digital*\n\n` +
        `¡Hola! ¿En qué te podemos ayudar hoy?\n` +
        `Por favor seleccioná una opción para brindarte atención inmediata:`

    try {
        const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: toPhone,
                type: 'interactive',
                interactive: {
                    type: 'button',
                    body: { text: texto },
                    action: {
                        buttons: [
                            {
                                type: 'reply',
                                reply: {
                                    id: 'ACTIVAR_GUARDIA_URGENCIA',
                                    title: '🚨 Guardia 24hs'
                                }
                            },
                            {
                                type: 'reply',
                                reply: {
                                    id: 'HABLAR_RECEPCIONISTA',
                                    title: '💬 Recepción'
                                }
                            }
                        ]
                    }
                }
            })
        })

        const res = await response.json()
        if (!response.ok) {
            console.error('[WA GUARDIA] Error al enviar menú principal interactivo:', res)
            return false
        }
        return true
    } catch (err) {
        console.error('[WA GUARDIA] Excepción al enviar menú principal interactivo:', err)
        return false
    }
}

/**
 * Envía el menú interactivo de triage por WhatsApp Cloud API.
 */
/**
 * Recorta un título de botón al límite de WhatsApp (20) sin romper palabras ni
 * pares sustitutos de emoji. Cuenta por puntos de código (Array.from), así un
 * emoji como 🦷 (2 unidades UTF-16) no se corta a la mitad ni se come el
 * presupuesto como lo hacía `substring`, que dejaba "caí" en vez de "caído".
 */
export function truncarTituloBoton(texto: string, max = 20): string {
    const puntos = Array.from(texto)
    if (puntos.length <= max) return texto
    // Cortar en el último espacio antes del límite para no partir una palabra.
    let corte = max
    for (let i = max; i > 0; i--) {
        if (puntos[i] === ' ') { corte = i; break }
    }
    return puntos.slice(0, corte).join('').trimEnd()
}

export async function enviarMenuTriageWhatsApp(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    categorias: TriageItem[],
    mensajeBienvenida?: string
): Promise<{ ok: boolean; waMessageId: string | null; texto: string }> {
    const defaultTexto = mensajeBienvenida || 
        `🚨 *Protocolo de Guardia Odontológica Activado*\n\n` +
        `Entendemos tu urgencia y estamos para asistirte de inmediato.\n` +
        `Podés describirnos por este chat qué te está sucediendo (o enviarnos una foto o audio de la zona afectada).\n\n` +
        `Para brindarte consejos médicos de alivio inmediato y asignarte el turno prioritario más cercano, también podés seleccionar tu situación:`

    // Meta permite hasta 3 botones en mensajes interactivos tipo 'button'
    const topCategorias = categorias.slice(0, 3)

    if (topCategorias.length === 0) return { ok: false, waMessageId: null, texto: '' }

    const buttons = topCategorias.map((cat) => ({
        type: 'reply',
        reply: {
            id: `TRIAGE_CAT_${cat.categoria}`,
            // Meta limita el título del botón a 20 caracteres (puntos de código).
            title: truncarTituloBoton(cat.titulo_boton)
        }
    }))

    try {
        const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: toPhone,
                type: 'interactive',
                interactive: {
                    type: 'button',
                    body: { text: defaultTexto },
                    action: { buttons }
                }
            })
        })

        const res = await response.json()
        if (!response.ok) {
            console.error('[WA GUARDIA] Error al enviar menú interactivo:', res)
            return { ok: false, waMessageId: null, texto: defaultTexto }
        }
        return { ok: true, waMessageId: res?.messages?.[0]?.id || null, texto: defaultTexto }
    } catch (err) {
        console.error('[WA GUARDIA] Excepción al despachar menú interactivo:', err)
        return { ok: false, waMessageId: null, texto: defaultTexto }
    }
}

/**
 * Envía mensaje de texto con los tips de alivio y propuesta de turno más cercano.
 */
export async function enviarTipsYPropuestaTurno(
    phoneNumberId: string,
    accessToken: string,
    toPhone: string,
    triageItem: TriageItem,
    primerTurno: { fechaFormateada: string; hora: string; fecha: string } | null
): Promise<{ ok: boolean; waMessageId: string | null; texto: string }> {
    let cuerpoTexto = `🩺 *CONSEJOS DE ALIVIO INMEDIATO:*\n\n`
    cuerpoTexto += `${triageItem.tips_alivio}\n\n`
    cuerpoTexto += `${triageItem.advertencias}\n\n`
    cuerpoTexto += `─────────────────────\n`

    if (primerTurno) {
        cuerpoTexto += `🗓️ *PRIMER TURNO DISPONIBLE:*\n`
        cuerpoTexto += `Te podemos atender el *${primerTurno.fechaFormateada} a las ${primerTurno.hora} hs*.\n\n`
        cuerpoTexto += `¿Deseás confirmar este turno o preferís que una recepcionista te contacte en cuanto inicie la atención?`
    } else {
        cuerpoTexto += `Tu consulta de urgencia quedó registrada. Una recepcionista se comunicará con vos ni bien inicie el horario de atención para asignarte un sobreturno prioritario.`
    }

    const buttons = [
        ...(primerTurno ? [{
            type: 'reply',
            reply: {
                id: `CONFIRMAR_GUARDIA_${primerTurno.fecha}_${primerTurno.hora}`,
                title: truncarTituloBoton('✅ Confirmar turno')
            }
        }] : []),
        {
            type: 'reply',
            reply: {
                id: 'HABLAR_RECEPCIONISTA',
                title: truncarTituloBoton('💬 Recepción')
            }
        }
    ]

    try {
        const response = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: toPhone,
                type: 'interactive',
                interactive: {
                    type: 'button',
                    body: { text: cuerpoTexto },
                    action: { buttons }
                }
            })
        })

        const res = await response.json()
        if (!response.ok) {
            console.error('[WA GUARDIA] Error al enviar tips y propuesta:', res)
            return { ok: false, waMessageId: null, texto: cuerpoTexto }
        }
        return { ok: true, waMessageId: res?.messages?.[0]?.id || null, texto: cuerpoTexto }
    } catch (err) {
        console.error('[WA GUARDIA] Excepción al enviar tips y propuesta:', err)
        return { ok: false, waMessageId: null, texto: cuerpoTexto }
    }
}
