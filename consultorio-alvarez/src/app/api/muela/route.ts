import { NextRequest, NextResponse } from 'next/server'
import { procesarComando, type ComandoEntrada } from '@/lib/muela/orquestador'
import { CLIP_MAX_BYTES } from '@/lib/muela/muela-core'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const MIMES_AUDIO = new Set(['audio/ogg', 'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/aac', 'audio/x-m4a'])
const TEXTO_MAX = 500

// POST /api/muela
//  - JSON:       { "texto": "agendame a ..." }          (modo escribir / motor simulado)
//  - multipart:  campo "audio" (ogg/opus, ≤ 1 MB)       (motor real)
export async function POST(request: NextRequest) {
    try {
        const tipo = request.headers.get('content-type') || ''
        let entrada: ComandoEntrada

        if (tipo.includes('multipart/form-data')) {
            const form = await request.formData()
            const archivo = form.get('audio')
            if (!(archivo instanceof File)) return NextResponse.json({ error: 'Falta el audio' }, { status: 400 })
            if (archivo.size === 0 || archivo.size > CLIP_MAX_BYTES) return NextResponse.json({ error: 'El audio es demasiado largo o está vacío' }, { status: 413 })
            const mime = archivo.type.split(';')[0].trim().toLowerCase()
            if (!MIMES_AUDIO.has(mime)) return NextResponse.json({ error: 'Formato de audio no soportado' }, { status: 415 })
            entrada = { audio: { mime, base64: Buffer.from(await archivo.arrayBuffer()).toString('base64') } }
        } else {
            const body = await request.json().catch(() => null)
            const texto = typeof body?.texto === 'string' ? body.texto.trim() : ''
            if (!texto) return NextResponse.json({ error: 'Falta el texto' }, { status: 400 })
            if (texto.length > TEXTO_MAX) return NextResponse.json({ error: 'El texto es demasiado largo' }, { status: 413 })
            entrada = { texto }
        }

        const { status, respuesta, transcripcion } = await procesarComando(entrada)
        return NextResponse.json({ respuesta, transcripcion }, { status })
    } catch (e) {
        console.error('Error en POST /api/muela:', e)
        return NextResponse.json({ error: 'Error interno' }, { status: 500 })
    }
}
