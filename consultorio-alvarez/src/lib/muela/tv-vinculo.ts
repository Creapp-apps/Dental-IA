// Vinculación de pantallas por QR (servidor). Diseño: docs/superpowers/specs/2026-12-10-muela-modo-tv-design.md
//
// Flujo: la tele pide un vínculo (crearVinculo) y lo consulta con su secreto (consultarVinculo); un administrador, desde
// el celular, lo aprueba con el código (aprobarVinculo). Al aprobarse, la próxima consulta de la tele recibe el pase UNA
// sola vez. Todo con service_role y guards explícitos: las tablas no tienen políticas para los roles de la app.
import QRCode from 'qrcode'
import { createAdminClient } from '@/lib/supabase/admin'
import type { ActorConTenant } from '@/lib/auth/actor'
import {
    LIMITE_PENDIENTES, LIMITE_VINCULOS_POR_IP_HORA, VINCULO_TTL_MS,
    formatearCodigo, generarCodigo, generarPase, generarSecreto, hashIp, hashToken, normalizarCodigo, urlVincular,
    type ConsultorioTV,
} from './tv-core'

const MAX_NOMBRE = 40
const INTENTOS_CODIGO = 5
const UNA_HORA_MS = 3_600_000

export interface VinculoCreado {
    codigo: string
    codigoFormateado: string
    secreto: string
    expiraEn: string
    urlVincular: string
    qrSvg: string
}

export async function crearVinculo(origen: string, ip: string, ahora: Date = new Date()): Promise<{ status: 200; vinculo: VinculoCreado } | { status: 429; error: string }> {
    const admin = createAdminClient()
    const iso = ahora.toISOString()

    // Limpieza oportunista. Se conservan hasta 1 hora después de vencer porque cuentan para el límite por IP.
    await admin.from('muela_tv_vinculos').delete().lt('expira_at', new Date(ahora.getTime() - UNA_HORA_MS).toISOString())

    const ipHash = hashIp(ip)
    const [porIp, pendientes] = await Promise.all([
        admin.from('muela_tv_vinculos').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', new Date(ahora.getTime() - UNA_HORA_MS).toISOString()),
        admin.from('muela_tv_vinculos').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente').gt('expira_at', iso),
    ])
    if ((porIp.count ?? 0) >= LIMITE_VINCULOS_POR_IP_HORA) return { status: 429, error: 'Demasiados intentos desde esta red. Probá de nuevo en un rato.' }
    if ((pendientes.count ?? 0) >= LIMITE_PENDIENTES) return { status: 429, error: 'Hay demasiadas vinculaciones en curso. Probá de nuevo en unos minutos.' }

    const secreto = generarSecreto()
    const expira = new Date(ahora.getTime() + VINCULO_TTL_MS)
    for (let i = 0; i < INTENTOS_CODIGO; i++) {
        const codigo = generarCodigo()
        const { error } = await admin.from('muela_tv_vinculos').insert({
            codigo, secreto_hash: hashToken(secreto), ip_hash: ipHash, estado: 'pendiente', created_at: iso, expira_at: expira.toISOString(),
        })
        if (error) {
            if (error.code === '23505') continue // código repetido: se prueba con otro
            throw new Error(`No pude crear el vínculo: ${error.message}`)
        }
        const url = urlVincular(origen, codigo)
        const qrSvg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 4 })
        return { status: 200, vinculo: { codigo, codigoFormateado: formatearCodigo(codigo), secreto, expiraEn: expira.toISOString(), urlVincular: url, qrSvg } }
    }
    throw new Error('No pude generar un código de vinculación libre')
}

export type EstadoVinculo =
    | { estado: 'pendiente' }
    | { estado: 'expirado' }
    | { estado: 'invalido' }
    | { estado: 'aprobado'; pase: string; consultorio: ConsultorioTV }

/** La tele pregunta con su secreto. Si ya fue aprobado, esta llamada le entrega el pase (una sola vez en la vida del vínculo). */
export async function consultarVinculo(secreto: string, ahora: Date = new Date()): Promise<EstadoVinculo> {
    const admin = createAdminClient()
    const { data: v, error: errorConsulta } = await admin.from('muela_tv_vinculos').select('*').eq('secreto_hash', hashToken(String(secreto ?? ''))).maybeSingle()
    // Una falla de la base NO es "inválido" (la tele descartaría el código que se está aprobando): se lanza y la tele reintenta.
    if (errorConsulta) throw new Error(`No se pudo consultar el vínculo: ${errorConsulta.message}`)
    if (!v || v.estado === 'usado') return { estado: 'invalido' }
    if (v.estado === 'pendiente') return new Date(v.expira_at).getTime() <= ahora.getTime() ? { estado: 'expirado' } : { estado: 'pendiente' }

    // Aprobado: se "reclama" el vínculo de forma atómica ANTES de crear el dispositivo, así nunca hay dos pases por vínculo.
    const { data: reclamado, error: errorClaim } = await admin.from('muela_tv_vinculos').update({ estado: 'usado' }).eq('id', v.id).eq('estado', 'aprobado').select('id')
    if (errorClaim) throw new Error(`No se pudo reclamar el vínculo: ${errorClaim.message}`) // no cambió nada: la tele reintenta
    if (!reclamado?.length) return { estado: 'invalido' }

    const pase = generarPase()
    const { error } = await admin.from('muela_tv_dispositivos').insert({
        tenant_id: v.tenant_id, nombre: v.nombre || 'Pantalla', token_hash: hashToken(pase), creado_por: v.aprobado_por, created_at: ahora.toISOString(),
    })
    if (error) {
        console.error('[muela][tv] no se pudo crear el dispositivo:', error.message)
        return { estado: 'invalido' }
    }
    const { data: t } = await admin.from('tenants').select('nombre, logo_url, color_primario').eq('id', v.tenant_id).maybeSingle()
    return { estado: 'aprobado', pase, consultorio: { nombre: t?.nombre ?? 'Consultorio', logoUrl: t?.logo_url ?? null, color: t?.color_primario ?? null } }
}

/**
 * Un administrador aprueba el código que muestra la tele. El consultorio es SIEMPRE el de su sesión (`actor.tenantId`);
 * el llamador (acción de servidor) ya validó el rol con requireAdmin().
 */
export async function aprobarVinculo(actor: ActorConTenant, codigoCrudo: string, nombre: string, ahora: Date = new Date()): Promise<{ ok: true; nombre: string } | { ok: false; error: string }> {
    const codigo = normalizarCodigo(codigoCrudo)
    if (!codigo) return { ok: false, error: 'Ese código no es válido. Tiene 8 letras y números, como el que muestra la tele.' }

    const admin = createAdminClient()
    const { data: tenant } = await admin.from('tenants').select('addon_muela').eq('id', actor.tenantId).maybeSingle()
    if (!tenant?.addon_muela) return { ok: false, error: 'Muela no está habilitado en este consultorio.' }

    const limpio = String(nombre ?? '').trim().slice(0, MAX_NOMBRE) || 'Pantalla'
    // Atómico: solo pasa de pendiente a aprobado si sigue pendiente y vigente. Si dos lo intentan, gana uno.
    const { data, error } = await admin.from('muela_tv_vinculos')
        .update({ estado: 'aprobado', tenant_id: actor.tenantId, nombre: limpio, aprobado_por: actor.userId })
        .eq('codigo', codigo).eq('estado', 'pendiente').gt('expira_at', ahora.toISOString())
        .select('id')
    if (error) {
        console.error('[muela][tv] no se pudo aprobar el vínculo:', error.message)
        return { ok: false, error: 'No pude vincular la pantalla. Probá de nuevo.' }
    }
    if (!data?.length) return { ok: false, error: 'Ese código no existe, ya se usó o venció. Mirá el que muestra la tele ahora.' }
    return { ok: true, nombre: limpio }
}
