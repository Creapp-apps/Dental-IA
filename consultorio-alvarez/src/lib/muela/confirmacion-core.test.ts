import { describe, it, expect } from 'vitest'
import { interpretarConfirmacion as c } from './confirmacion-core'

describe('interpretarConfirmacion', () => {
    it.each(['sí', 'Sí, dale', 'dale', 'ok', 'confirmo', 'listo, agendalo', 'sí por favor', 'perfecto', 'de una', 'Sí, confirmalo, gracias'])('"%s" → si', (t) => expect(c(t)).toBe('si'))
    it.each(['no', 'No, cancelalo', 'mejor no', 'olvidalo', 'dejalo', 'no gracias', 'cancela'])('"%s" → no', (t) => expect(c(t)).toBe('no'))
    it.each([
        'sí, y además cancelá el turno de Pérez',
        'agendame a Juan el viernes',
        'qué turnos tengo mañana',
        'dale, mostrame la agenda del lunes',
        '',
        'hola muela cómo andás',
    ])('"%s" → null (no confirma nada)', (t) => expect(c(t)).toBeNull())
})
