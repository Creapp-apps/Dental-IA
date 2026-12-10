import { NextRequest } from 'next/server'
import { autenticarPase } from '@/lib/muela/tv-eventos'
import { fichaParaPase } from '@/lib/muela/tv-ficha'
import { leerCuerpo, respuestaRechazoPase, respuestaTV } from '@/lib/muela/tv-http'

export const dynamic = 'force-dynamic'

// POST /api/tv/ficha { id } con `Authorization: Bearer <pase>` — ficha resumida del paciente que Muela acaba de abrir.
// Solo responde si el paciente se abrió hace menos de 5 min en el consultorio del pase (ver tv-ficha.ts).
export async function POST(request: NextRequest) {
    try {
        const auth = await autenticarPase(request.headers.get('authorization'))
        if (!auth.ok) return respuestaRechazoPase(auth)
        const id = (await leerCuerpo(request))?.id
        if (typeof id !== 'string' || id.length === 0) return respuestaTV({ error: 'Pedido inválido' }, 400)

        const { status, ficha, error } = await fichaParaPase(auth.dispositivo, id)
        return ficha ? respuestaTV({ ficha }) : respuestaTV({ error }, status)
    } catch (e) {
        console.error('Error en POST /api/tv/ficha:', e)
        return respuestaTV({ error: 'Error interno' }, 500)
    }
}
