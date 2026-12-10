import { NextRequest, NextResponse } from 'next/server'
import { responderAccion } from '@/lib/muela/orquestador'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// POST /api/muela/accion  { accionId, decision: 'si' | 'no' }  → botones Confirmar / Cancelar
export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => null)
        const accionId = typeof body?.accionId === 'string' ? body.accionId : ''
        const decision = body?.decision
        if (!UUID.test(accionId) || (decision !== 'si' && decision !== 'no')) {
            return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })
        }
        const { status, respuesta } = await responderAccion(accionId, decision)
        return NextResponse.json({ respuesta }, { status })
    } catch (e) {
        console.error('Error en POST /api/muela/accion:', e)
        return NextResponse.json({ error: 'Error interno' }, { status: 500 })
    }
}
