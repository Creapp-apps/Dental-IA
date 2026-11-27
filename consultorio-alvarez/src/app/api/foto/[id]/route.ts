import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

// Origen permitido para el fetch upstream: SOLO el Storage de Supabase (anti-SSRF).
// avatar_url lo carga el admin, pero igual restringimos a objetos públicos del
// Storage: nunca se proxea una URL arbitraria.
const supabaseOrigin = (() => {
    try {
        return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').origin
    } catch {
        return ''
    }
})()

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Proxy de foto de profesional (finding #7 de la auditoría 2026-11-25).
 *
 * Sirve el avatar same-origin para no exponer en el HTML público el UUID del
 * tenant ni la estructura del Storage de Supabase (la URL pública trae
 * .../object/public/<bucket>/<tenant_uuid>/...). El id del profesional YA es
 * público (va en getProfesionalesPublicos y en el flujo de reserva), así que
 * esta URL no filtra nada nuevo.
 *
 * Sólo sirve profesionales públicos (activo + visible_web) y sólo bytes de
 * imagen provenientes del Storage de Supabase.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params

    // UUID plausible: evita lookups basura y cualquier intento de inyección en el filtro.
    if (!UUID_RE.test(id)) {
        return new NextResponse(null, { status: 404 })
    }

    const admin = createAdminClient()
    const { data: prof } = await admin
        .from('profesionales')
        .select('avatar_url, foto_url, activo, visible_web')
        .eq('id', id)
        .maybeSingle()

    // Mismo criterio de visibilidad que getProfesionalesPublicos.
    if (!prof || prof.activo !== true || (prof as { visible_web?: boolean }).visible_web === false) {
        return new NextResponse(null, { status: 404 })
    }

    const url = (prof.avatar_url || (prof as { foto_url?: string | null }).foto_url || '') as string

    // Anti-SSRF: sólo un objeto público del Storage de Supabase.
    if (!supabaseOrigin || !url.startsWith(`${supabaseOrigin}/storage/v1/object/public/`)) {
        return new NextResponse(null, { status: 404 })
    }

    let upstream: Response
    try {
        upstream = await fetch(url, { cache: 'no-store' })
    } catch {
        return new NextResponse(null, { status: 502 })
    }
    if (!upstream.ok || !upstream.body) {
        return new NextResponse(null, { status: 404 })
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg'
    // Sólo imágenes: no reenvía otros tipos aunque el objeto exista.
    if (!contentType.startsWith('image/')) {
        return new NextResponse(null, { status: 404 })
    }

    return new NextResponse(upstream.body, {
        status: 200,
        headers: {
            'Content-Type': contentType,
            // La foto cambia poco y el id es estable: cache público + SWR.
            'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
            'X-Content-Type-Options': 'nosniff',
        },
    })
}
