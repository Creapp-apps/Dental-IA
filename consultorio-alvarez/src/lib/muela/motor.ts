// Selector de motor. MUELA_MOTOR=simulado (default) | gemini.
import type { MotorMuela } from './muela-core'
import { motorSimulado } from './motor-simulado'
import { motorGeminiDesdeEnv } from './motor-gemini'

export function getMotor(): MotorMuela {
    const quiere = (process.env.MUELA_MOTOR || 'simulado').toLowerCase()
    if (quiere === 'simulado') return motorSimulado
    if (quiere === 'gemini') return motorGeminiDesdeEnv()
    // Nunca caemos en silencio al simulado si alguien configuró otro motor: sería engañoso en producción.
    throw new Error(`Motor "${quiere}" no existe. Usá MUELA_MOTOR=simulado o MUELA_MOTOR=gemini.`)
}
