import { NextRequest } from 'next/server'
import { autenticarPase, esperarEventos, marcarVisto } from '@/lib/muela/tv-eventos'
import { leerCuerpo, respuestaRechazoPase, respuestaTV } from '@/lib/muela/tv-http'

export const dynamic = 'force-dynamic'
// El long-poll espera hasta ~20 s (ESPERA_MAX_MS) y la función tiene margen hasta 30 s.
export const maxDuration = 30

// POST /api/tv/eventos { desde } con `Authorization: Bearer <pase>` — eventos del consultorio de la pantalla.
// Sin `desde` (primer arranque) devuelve solo el seq actual. No usa cookies ni sesión: solo el pase.
export async function POST(request: NextRequest) {
    try {
        const auth = await autenticarPase(request.headers.get('authorization'))
        if (!auth.ok) return respuestaRechazoPase(auth)

        const cuerpo = await leerCuerpo(request)
        const crudo = cuerpo?.desde
        const desde = crudo === undefined || crudo === null ? null : crudo
        if (desde !== null && !(typeof desde === 'number' && Number.isInteger(desde) && desde >= 0)) return respuestaTV({ error: 'Pedido inválido' }, 400)

        const { eventos, seq } = await esperarEventos(auth.dispositivo.tenantId, desde)
        await marcarVisto(auth.dispositivo.id, auth.dispositivo.ultimoVisto)
        return respuestaTV({ eventos, seq, v: process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev', ahora: Date.now(), consultorio: auth.consultorio })
    } catch (e) {
        console.error('Error en POST /api/tv/eventos:', e)
        return respuestaTV({ error: 'Error interno' }, 500)
    }
}
