import { NextRequest, NextResponse } from 'next/server'
import { obtenerFichaTV } from '@/lib/muela/ficha-tv'

export const dynamic = 'force-dynamic'

const SIN_CACHE = { 'Cache-Control': 'no-store' }

// GET /api/muela/ficha?id=<uuid del paciente>
// La TV del consultorio pide acá la ficha resumida del paciente cuya ficha se acaba de abrir por voz. Mismos gates que
// la ficha del panel (sesión, add-on de Muela, alcance del rol); devuelve solo campos mostrables (ver ficha-tv-core.ts).
export async function GET(request: NextRequest) {
    try {
        const id = request.nextUrl.searchParams.get('id') ?? ''
        const { status, ficha, error } = await obtenerFichaTV(id)
        if (!ficha) return NextResponse.json({ error }, { status, headers: SIN_CACHE })
        return NextResponse.json({ ficha }, { headers: SIN_CACHE })
    } catch (e) {
        console.error('Error en GET /api/muela/ficha:', e)
        return NextResponse.json({ error: 'Error interno' }, { status: 500, headers: SIN_CACHE })
    }
}
