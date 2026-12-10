// Síntesis de voz del navegador (cliente). Compartida por el panel (celular) y la pantalla espejo (TV).
import { textoParaVoz } from './cliente-core'

/** Lee `texto` en voz alta, preferentemente con una voz es-AR. Si el navegador no tiene síntesis, no hace nada. */
export function hablar(texto: string) {
    try {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
        window.speechSynthesis.cancel()
        const u = new SpeechSynthesisUtterance(textoParaVoz(texto))
        const voces = window.speechSynthesis.getVoices()
        const voz = voces.find((v) => v.lang === 'es-AR') ?? voces.find((v) => v.lang.toLowerCase().startsWith('es'))
        if (voz) u.voice = voz
        u.lang = voz?.lang ?? 'es-AR'
        window.speechSynthesis.speak(u)
    } catch {
        /* sin síntesis de voz: se ve el texto igual */
    }
}

export function callar() {
    try { window.speechSynthesis?.cancel() } catch { /* nada */ }
}
