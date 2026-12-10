import { NextRequest } from 'next/server'
import { crearVinculo } from '@/lib/muela/tv-vinculo'
import { origenDe } from '@/lib/muela/tv-core'
import { ipDe, respuestaTV } from '@/lib/muela/tv-http'

export const dynamic = 'force-dynamic'

// POST /api/tv/vinculo — la tele pide un código y un QR para vincularse. Sin sesión ni pase: lo protegen el límite por IP
// y el tope de vínculos pendientes (ver tv-vinculo.ts). El QR apunta al MISMO host con el que se abrió /tv.
export async function POST(request: NextRequest) {
    try {
        const r = await crearVinculo(origenDe(request.headers), ipDe(request.headers))
        return r.status === 200 ? respuestaTV(r.vinculo) : respuestaTV({ error: r.error }, r.status)
    } catch (e) {
        console.error('Error en POST /api/tv/vinculo:', e)
        return respuestaTV({ error: 'Error interno' }, 500)
    }
}
