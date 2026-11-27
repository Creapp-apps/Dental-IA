import { describe, it, expect } from 'vitest'
import { turnstileHabilitado, interpretarSiteverify } from './turnstile-core'

describe('turnstileHabilitado', () => {
    it('false sin secret (fail-open: captcha apagado)', () => {
        expect(turnstileHabilitado(undefined)).toBe(false)
        expect(turnstileHabilitado(null)).toBe(false)
        expect(turnstileHabilitado('')).toBe(false)
        expect(turnstileHabilitado('   ')).toBe(false)
    })
    it('true con secret presente', () => {
        expect(turnstileHabilitado('0x4AAA...secret')).toBe(true)
    })
})

describe('interpretarSiteverify', () => {
    it('true sólo si success === true', () => {
        expect(interpretarSiteverify({ success: true })).toBe(true)
    })
    it('false si success falso, ausente o respuesta nula', () => {
        expect(interpretarSiteverify({ success: false })).toBe(false)
        expect(interpretarSiteverify({})).toBe(false)
        expect(interpretarSiteverify(null)).toBe(false)
        expect(interpretarSiteverify(undefined)).toBe(false)
    })
})
