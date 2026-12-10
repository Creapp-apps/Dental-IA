// Grabación de voz para Muela que funciona también en iPhone.
// El grabador de WhatsApp (opus-recorder) arranca un AudioContext ANTES de pedir el micrófono, y en iOS/Safari eso falla
// con InvalidStateError. Acá: en iOS se usa MediaRecorder directo (Safari graba AAC/mp4); en el resto se mantiene
// opus-recorder (ogg/opus, el formato ya probado) y, si falla por algo que no sea un permiso, se cae a MediaRecorder.
// Gemini entiende audio/mp4, audio/webm y audio/ogg (verificado el 2026-12-10).

import { iniciarGrabacionVoz, type GrabadorVoz } from './grabador-voz'

export type { GrabadorVoz }

/** iPhone/iPod por user agent; iPad moderno se identifica como Mac pero con pantalla táctil. Chrome/Firefox de iOS usan WebKit. */
export function esDispositivoIOS(userAgent: string, plataforma: string, puntosTactiles: number): boolean {
    if (/iPad|iPhone|iPod/.test(userAgent)) return true
    return plataforma === 'MacIntel' && puntosTactiles > 1
}

const MIMES_PREFERIDOS = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']

export function elegirMimeGrabacion(soporta: (mime: string) => boolean): string | undefined {
    return MIMES_PREFERIDOS.find((m) => soporta(m))
}

export function extensionParaMime(mime: string): string {
    const base = mime.split(';')[0].trim().toLowerCase()
    if (base === 'audio/mp4') return 'm4a'
    if (base === 'audio/webm') return 'webm'
    if (base === 'audio/ogg') return 'ogg'
    return 'bin'
}

/** Un permiso denegado no se arregla probando otro grabador: se informa tal cual. */
export function esErrorDePermiso(e: unknown): boolean {
    const nombre = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : ''
    return nombre === 'NotAllowedError' || nombre === 'SecurityError'
}

function cortar(stream: MediaStream) {
    stream.getTracks().forEach((t) => t.stop())
}

export async function iniciarGrabacionMediaRecorder(): Promise<GrabadorVoz> {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Tu navegador no permite grabar notas de voz')
    }
    // getUserMedia va primero y sin awaits antes: en iOS el pedido tiene que salir del toque del usuario.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mimeType = elegirMimeGrabacion((m) => MediaRecorder.isTypeSupported(m))
    let rec: MediaRecorder
    try {
        rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    } catch (e) {
        cortar(stream)
        throw e
    }

    const trozos: BlobPart[] = []
    let cancelado = false
    rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) trozos.push(ev.data)
    }
    rec.start() // sin timeslice: Safari entrega todo junto al detener

    return {
        stop: () =>
            new Promise<File>((resolve, reject) => {
                rec.onerror = () => {
                    cortar(stream)
                    reject(new Error('Falló la grabación'))
                }
                rec.onstop = () => {
                    cortar(stream)
                    if (cancelado) return
                    const tipo = rec.mimeType || mimeType || 'audio/mp4'
                    const blob = new Blob(trozos, { type: tipo })
                    if (blob.size === 0) return reject(new Error('No se grabó audio'))
                    resolve(new File([blob], `nota-de-voz-${Date.now()}.${extensionParaMime(tipo)}`, { type: tipo }))
                }
                if (rec.state === 'inactive') {
                    cortar(stream)
                    reject(new Error('No se grabó audio'))
                } else {
                    rec.stop()
                }
            }),
        cancel: () => {
            cancelado = true
            if (rec.state !== 'inactive') rec.stop()
            cortar(stream)
        },
    }
}

/** Punto de entrada para Muela. Debe llamarse directo desde el toque del usuario. */
export async function iniciarGrabacion(): Promise<GrabadorVoz> {
    if (esDispositivoIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)) return iniciarGrabacionMediaRecorder()
    try {
        return await iniciarGrabacionVoz()
    } catch (e) {
        if (esErrorDePermiso(e)) throw e
        console.warn('[muela] opus-recorder falló, uso MediaRecorder:', e)
        return iniciarGrabacionMediaRecorder()
    }
}
