import { NextRequest, NextResponse } from 'next/server'
import { emitirEstadoMicrofono } from '@/lib/muela/orquestador'

export const dynamic = 'force-dynamic'

// POST /api/muela/evento  { tipo: 'escuchando' | 'cancelado' }
// El celular avisa que empezó o cortó la grabación para que la pantalla espejo lo refleje al instante.
// Solo estos dos estados: el resto de los eventos los emite el servidor al procesar el comando.
export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => null)
        const tipo = body?.tipo
        if (tipo !== 'escuchando' && tipo !== 'cancelado') return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })
        const { status } = await emitirEstadoMicrofono(tipo)
        return NextResponse.json({ ok: status === 200 }, { status })
    } catch (e) {
        console.error('Error en POST /api/muela/evento:', e)
        return NextResponse.json({ error: 'Error interno' }, { status: 500 })
    }
}
