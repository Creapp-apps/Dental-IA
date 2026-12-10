// Selector de motor. MUELA_MOTOR=simulado (default) | gemini (Fase 6, todavía no enchufado).
import type { MotorMuela } from './muela-core'
import { motorSimulado } from './motor-simulado'

export function getMotor(): MotorMuela {
    const quiere = (process.env.MUELA_MOTOR || 'simulado').toLowerCase()
    if (quiere === 'simulado') return motorSimulado
    // Fase 6: acá se devuelve motorGemini cuando exista. Mientras tanto, nunca caemos
    // en silencio al simulado si alguien configuró otro motor: sería engañoso en producción.
    throw new Error(`Motor "${quiere}" no disponible todavía. Usá MUELA_MOTOR=simulado.`)
}
