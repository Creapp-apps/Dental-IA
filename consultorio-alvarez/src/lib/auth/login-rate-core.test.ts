import { describe, it, expect } from 'vitest'
import {
    normalizarEmail,
    superaUmbralLogin,
    LOGIN_MAX_FALLOS_EMAIL,
    LOGIN_MAX_FALLOS_IP,
} from './login-rate-core'

describe('normalizarEmail', () => {
    it('baja a minúsculas y recorta espacios', () => {
        expect(normalizarEmail('  User@Example.COM ')).toBe('user@example.com')
    })
    it('tolera vacío/undefined', () => {
        expect(normalizarEmail('')).toBe('')
        expect(normalizarEmail(undefined as unknown as string)).toBe('')
    })
})

describe('superaUmbralLogin', () => {
    it('permite mientras no se alcanza el máximo por email', () => {
        expect(superaUmbralLogin(0, LOGIN_MAX_FALLOS_EMAIL)).toBe(false)
        expect(superaUmbralLogin(LOGIN_MAX_FALLOS_EMAIL - 1, LOGIN_MAX_FALLOS_EMAIL)).toBe(false)
    })
    it('bloquea al alcanzar o superar el máximo por email', () => {
        expect(superaUmbralLogin(LOGIN_MAX_FALLOS_EMAIL, LOGIN_MAX_FALLOS_EMAIL)).toBe(true)
        expect(superaUmbralLogin(LOGIN_MAX_FALLOS_EMAIL + 10, LOGIN_MAX_FALLOS_EMAIL)).toBe(true)
    })
    it('aplica el umbral por IP (más laxo) de forma independiente', () => {
        expect(superaUmbralLogin(LOGIN_MAX_FALLOS_IP - 1, LOGIN_MAX_FALLOS_IP)).toBe(false)
        expect(superaUmbralLogin(LOGIN_MAX_FALLOS_IP, LOGIN_MAX_FALLOS_IP)).toBe(true)
    })
})
