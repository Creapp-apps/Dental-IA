import { NextRequest } from 'next/server'
import { consultarVinculo } from '@/lib/muela/tv-vinculo'
import { leerCuerpo, respuestaTV } from '@/lib/muela/tv-http'

export const dynamic = 'force-dynamic'

// POST /api/tv/vinculo/estado { secreto } — la tele pregunta si ya la aprobaron. Al aprobarse, esta respuesta le
// entrega el pase una única vez. El secreto va en el cuerpo (no en la URL) para que no quede en logs.
export async function POST(request: NextRequest) {
    try {
        const cuerpo = await leerCuerpo(request)
        const secreto = cuerpo?.secreto
        if (typeof secreto !== 'string' || secreto.length === 0 || secreto.length > 200) return respuestaTV({ error: 'Pedido inválido' }, 400)
        return respuestaTV(await consultarVinculo(secreto))
    } catch (e) {
        console.error('Error en POST /api/tv/vinculo/estado:', e)
        return respuestaTV({ error: 'Error interno' }, 500)
    }
}
