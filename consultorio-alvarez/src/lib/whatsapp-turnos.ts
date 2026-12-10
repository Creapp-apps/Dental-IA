// Notificaciones de turnos por WhatsApp (plantillas Meta). Módulo de SERVIDOR sin 'use server'.
//
// Vivía en src/lib/actions/turnos.ts, que es 'use server': ahí cada export es una server action
// invocable desde el navegador, y esta función no tiene ningún guard (recibe un turnoId, lee con
// service_role y manda el WhatsApp). Sacarla de ese archivo la deja fuera del alcance del cliente: solo
// la llaman otras funciones del servidor (acciones ya autenticadas, el webhook de WhatsApp, confirmar-seña
// y Muela). Si alguien la vuelve a mover a un archivo 'use server', reabre el hueco.
import { createAdminClient } from '@/lib/supabase/admin'
import { getWhatsAppCredentialsForTenant } from '@/lib/whatsapp'
import { normalizarTelefonoArgentino, limpiarTituloProfesional, esTelefonoWhatsAppValido, describirErrorWhatsApp } from '@/lib/utils'

// ==========================================
// FUNCIÓN AUXILIAR PARA NOTIFICACIONES WHATSAPP
// ==========================================
export async function notificarTurnoPorWhatsApp(
    turnoId: string, 
    templateName: 'turno_confirmado' | 'turno_cancelado' | 'turno_reprogramado' | 'aviso_ausencia' | 'solicitud_turnos'
) {
    console.log(`[WA LOG] Iniciando notificarTurnoPorWhatsApp para turnoId: ${turnoId}, plantilla: "${templateName}"`)

    try {
        const admin = createAdminClient()

        const { data: turno, error: fetchErr } = await admin
            .from('turnos')
            .select(`
                tenant_id,
                fecha_inicio,
                paciente:pacientes(nombre, telefono),
                profesional:profesionales(nombre, apellido),
                tipo_tratamiento:tipos_tratamiento(nombre)
            `)
            .eq('id', turnoId)
            .single()

        if (fetchErr || !turno) {
            console.error(`[WA LOG] ❌ Turno ${turnoId} no encontrado para notificar WhatsApp (${templateName}). Error:`, fetchErr?.message)
            return
        }

        // RC10: no enviar recordatorios de turnos cuya fecha ya pasó (evita
        // "te recordamos tu turno del [fecha vencida]"). Solo aplica a recordatorios
        // proactivos; las respuestas a acciones del paciente no se bloquean.
        if (templateName === 'solicitud_turnos' && new Date(turno.fecha_inicio).getTime() < Date.now()) {
            console.log(`[WA LOG] ⏭️ Turno ${turnoId} ya pasó (${turno.fecha_inicio}). No se envía recordatorio.`)
            return
        }

        const waCreds = await getWhatsAppCredentialsForTenant(turno.tenant_id)
        if (!waCreds) {
            console.log(`[WA LOG] ⚠️ No hay credenciales de WhatsApp configuradas o activas para el consultorio ${turno.tenant_id}.`)
            return
        }

        const pct = turno.paciente as any
        const prof = turno.profesional as any

        if (!pct?.telefono) {
            console.log(`[WA LOG] ⚠️ El paciente no tiene teléfono registrado para notificar ${templateName}`)
            return
        }

        // Sanitizar teléfono para Meta API (regla de Argentina) usando helper robusto
        let cleanPhone = normalizarTelefonoArgentino(pct.telefono)

        // Guard: si el teléfono no queda en formato Meta válido ('54' + 10 díg.) no se envía.
        // Evita el error (#131009) de Meta en turnos sin paciente real (FERIADO/bloqueos) o con tel roto.
        if (!esTelefonoWhatsAppValido(cleanPhone)) {
            console.warn(`[WA LOG] ⚠️ Teléfono inválido para ${templateName} (turno ${turnoId}): "${pct.telefono}" → "${cleanPhone}". No se envía.`)
            await admin.from('recordatorios').insert({
                tenant_id: turno.tenant_id,
                turno_id: turnoId,
                canal: 'WHATSAPP',
                estado_envio: 'FALLIDO',
                telefono: cleanPhone,
                mensaje_enviado: `Plantilla: ${templateName} (no enviada)`,
                error_detalle: `Teléfono inválido (no se envió): "${pct.telefono}"`
            })
            return
        }

        const fechaObj = new Date(turno.fecha_inicio)
        const fechaStr = fechaObj.toLocaleDateString('es-AR', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'America/Argentina/Buenos_Aires'
        })
        const fechaStrFormatted = fechaStr.charAt(0).toUpperCase() + fechaStr.slice(1)

        const horaStr = fechaObj.toLocaleTimeString('es-AR', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'America/Argentina/Buenos_Aires'
        })

        const nombreProf = prof ? `${limpiarTituloProfesional(prof.nombre)} ${prof.apellido.trim()}` : 'el especialista'

        let parameters: { type: 'text'; text: string }[] = []
        if (templateName === 'aviso_ausencia') {
            // Cuerpo: Hola {{1}}! Notamos que no pudiste asistir a tu turno de hoy a las {{2}} con el Dr. {{3}}... (3 params)
            parameters = [
                { type: 'text', text: (pct.nombre || '').trim() },
                { type: 'text', text: horaStr },
                { type: 'text', text: nombreProf }
            ]
        } else if (templateName === 'turno_confirmado' || templateName === 'solicitud_turnos') {
            // Cuerpo: Hola {{1}}! Turno confirmado/solicitado para {{2}} el día {{3}} a las {{4}} con el Dr. {{5}}... (5 params)
            let tratamiento = (turno as any).tipo_tratamiento?.nombre || 'Consulta'
            if (templateName === 'solicitud_turnos') {
                tratamiento = tratamiento.toUpperCase()
            }
            parameters = [
                { type: 'text', text: (pct.nombre || '').trim() },
                { type: 'text', text: tratamiento.trim() },
                { type: 'text', text: fechaStrFormatted },
                { type: 'text', text: horaStr },
                { type: 'text', text: nombreProf }
            ]
        } else {
            // templateName: 'turno_cancelado' | 'turno_reprogramado' (4 params)
            // Cuerpo: Hola {{1}}! ... turno para el dia {{2}} a las {{3}} con el Dr. {{4}}...
            parameters = [
                { type: 'text', text: (pct.nombre || '').trim() },
                { type: 'text', text: fechaStrFormatted },
                { type: 'text', text: horaStr },
                { type: 'text', text: nombreProf }
            ]
        }

        console.log(`[WA LOG] Preparando envío Meta a ${cleanPhone} con plantilla "${templateName}". Parámetros:`, JSON.stringify(parameters, null, 2))

        const requestBody = {
            messaging_product: 'whatsapp',
            to: cleanPhone,
            type: 'template',
            template: {
                name: templateName,
                language: { code: 'es_AR' },
                components: [
                    {
                        type: 'body',
                        parameters: parameters
                    }
                ]
            }
        }

        console.log(`[WA LOG] Realizando fetch a Graph Facebook para plantilla "${templateName}"...`)

        const wpResponse = await fetch(`https://graph.facebook.com/v20.0/${waCreds.phoneNumberId}/messages`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${waCreds.accessToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
        })

        const wpResult = await wpResponse.json()
        if (!wpResponse.ok) {
            console.error(`[WA LOG] ❌ Error Meta WhatsApp API "${templateName}" (Status ${wpResponse.status}):`, JSON.stringify(wpResult, null, 2))
            await admin.from('recordatorios').insert({
                tenant_id: turno.tenant_id,
                turno_id: turnoId,
                canal: 'WHATSAPP',
                estado_envio: 'FALLIDO',
                telefono: cleanPhone,
                mensaje_enviado: `Plantilla: ${templateName}. Parámetros: ${JSON.stringify(parameters)}`,
                error_detalle: describirErrorWhatsApp(wpResult?.error)
            })
        } else {
            console.log(`[WA LOG] ✅ WhatsApp "${templateName}" enviado con éxito a ${cleanPhone}. Result:`, JSON.stringify(wpResult, null, 2))
            await admin.from('recordatorios').insert({
                tenant_id: turno.tenant_id,
                turno_id: turnoId,
                canal: 'WHATSAPP',
                estado_envio: 'ENVIADO',
                telefono: cleanPhone,
                mensaje_enviado: `Plantilla: ${templateName}. Parámetros: ${JSON.stringify(parameters)}`,
                fecha_envio: new Date().toISOString()
            })

            // Persistir plantilla en la conversación para trazabilidad en /mensajes
            try {
                let convId: string | null = null
                const { data: conv } = await admin
                    .from('whatsapp_conversaciones')
                    .select('id')
                    .eq('tenant_id', turno.tenant_id)
                    .eq('telefono', cleanPhone)
                    .maybeSingle()

                if (conv) {
                    convId = conv.id
                } else {
                    const { data: newConv } = await admin
                        .from('whatsapp_conversaciones')
                        .insert({
                            tenant_id: turno.tenant_id,
                            paciente_id: (turno as any).paciente_id || null,
                            telefono: cleanPhone,
                            nombre_contacto: pct?.nombre ? `${pct.nombre}` : null,
                            estado: 'BOT',
                            ultimo_mensaje_at: new Date().toISOString(),
                            ultimo_mensaje_texto: `Plantilla: ${templateName}`,
                            no_leidos_operador: 0
                        })
                        .select('id')
                        .maybeSingle()
                    if (newConv) convId = newConv.id
                }

                if (convId) {
                    let textoVisual = `[Plantilla WhatsApp: ${templateName}]`
                    if (templateName === 'turno_confirmado') {
                        textoVisual = `✅ Hola ${pct.nombre}! Tu turno para ${parameters[1]?.text || 'Consulta'} el día ${parameters[2]?.text || ''} a las ${parameters[3]?.text || ''} hs con ${parameters[4]?.text || 'el especialista'} fue confirmado.`
                    } else if (templateName === 'turno_cancelado') {
                        textoVisual = `❌ Hola ${pct.nombre}! Tu turno del día ${parameters[1]?.text || ''} a las ${parameters[2]?.text || ''} hs con ${parameters[3]?.text || 'el especialista'} fue cancelado.`
                    } else if (templateName === 'turno_reprogramado') {
                        textoVisual = `🔄 Hola ${pct.nombre}! Registramos tu solicitud para reprogramar el turno del día ${parameters[1]?.text || ''} a las ${parameters[2]?.text || ''} hs con ${parameters[3]?.text || 'el especialista'}.`
                    } else if (templateName === 'solicitud_turnos') {
                        textoVisual = `📅 Hola ${pct.nombre}! Te recordamos tu turno para ${parameters[1]?.text || 'Consulta'} el día ${parameters[2]?.text || ''} a las ${parameters[3]?.text || ''} hs con ${parameters[4]?.text || 'el especialista'}.\n\n[🔘 Confirmar] [🔘 Reprogramar] [🔘 Cancelar]`
                    } else if (templateName === 'aviso_ausencia') {
                        textoVisual = `⚠️ Hola ${pct.nombre}! Notamos que no pudiste asistir a tu turno de hoy a las ${parameters[1]?.text || ''} hs con ${parameters[2]?.text || 'el especialista'}.`
                    }

                    await admin.from('whatsapp_mensajes').insert({
                        tenant_id: turno.tenant_id,
                        conversacion_id: convId,
                        tipo: 'plantilla',
                        remitente: 'bot',
                        contenido: textoVisual,
                        wa_message_id: wpResult?.messages?.[0]?.id || null,
                        estado_envio: 'enviado',
                        metadata: { plantilla: templateName, parametros: parameters }
                    })

                    await admin.from('whatsapp_conversaciones').update({
                        ultimo_mensaje_at: new Date().toISOString(),
                        ultimo_mensaje_texto: `🤖 ${textoVisual.slice(0, 80)}`,
                    }).eq('id', convId)
                }
            } catch (pErr) {
                console.warn('[WA LOG] Advertencia persistiendo plantilla en chat:', pErr)
            }
        }
    } catch (err) {
        console.error(`[WA LOG] ❌ Error al procesar notificación WhatsApp "${templateName}":`, err)
    }
}
