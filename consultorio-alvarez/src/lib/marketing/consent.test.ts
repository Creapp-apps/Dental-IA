import { describe, test, expect } from 'vitest'
import { consentPorDefecto, leerConsent } from './consent'

describe('consent', () => {
    test('consentPorDefecto todo denegado', () => {
        expect(consentPorDefecto()).toEqual({ analytics: false, ads: false })
    })
    test('leerConsent ausente -> default', () => {
        expect(leerConsent(null)).toEqual({ analytics: false, ads: false })
    })
    test('leerConsent concedido', () => {
        expect(leerConsent(JSON.stringify({ analytics: true, ads: true }))).toEqual({ analytics: true, ads: true })
    })
    test('leerConsent inválido -> default', () => {
        expect(leerConsent('{no es json')).toEqual({ analytics: false, ads: false })
    })
})
