import { describe, it, expect } from 'vitest'
import {
    ALFABETO_CODIGO, EDAD_MAX_EVENTO_MS, ESPERA_MAX_MS, INTERVALO_CONSULTA_MS, LIMITE_PENDIENTES, LIMITE_VINCULOS_POR_IP_HORA,
    RETENCION_TV_DIAS, VENTANA_FICHA_MS, VINCULO_TTL_MS,
    formatearCodigo, generarCodigo, generarPase, generarSecreto, hashIp, hashToken, normalizarCodigo, origenDe, textoVistoHace, urlVincular,
} from './tv-core'

describe('constantes del diseño', () => {
    it('valores fijados por el spec', () => {
        expect(VINCULO_TTL_MS).toBe(600_000)
        expect(LIMITE_VINCULOS_POR_IP_HORA).toBe(10)
        expect(LIMITE_PENDIENTES).toBe(200)
        expect(VENTANA_FICHA_MS).toBe(300_000)
        expect(ESPERA_MAX_MS).toBe(20_000)
        expect(INTERVALO_CONSULTA_MS).toBe(1_000)
        expect(EDAD_MAX_EVENTO_MS).toBe(120_000)
        expect(RETENCION_TV_DIAS).toBe(1)
    })
    it('alfabeto de 31 símbolos sin 0 O 1 I L', () => {
        expect(ALFABETO_CODIGO).toHaveLength(31)
        expect(new Set(ALFABETO_CODIGO).size).toBe(31)
        for (const prohibido of '0O1IL') expect(ALFABETO_CODIGO).not.toContain(prohibido)
    })
})

describe('generarCodigo', () => {
    it('5000 códigos: siempre 8 caracteres del alfabeto, nunca 0 O 1 I L', () => {
        for (let i = 0; i < 5000; i++) {
            const c = generarCodigo()
            expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/)
            expect(c).not.toMatch(/[0O1IL]/)
        }
    })
    it('usa la fuente de azar recibida (determinista en tests)', () => {
        expect(generarCodigo(() => 0)).toBe('AAAAAAAA')
        expect(generarCodigo((n) => n - 1)).toBe('99999999'.replace(/9/g, ALFABETO_CODIGO[30]))
    })
})

describe('formatearCodigo / normalizarCodigo', () => {
    it('formatea en dos grupos de cuatro', () => expect(formatearCodigo('ABCDEFGH')).toBe('ABCD EFGH'))
    it.each(['abcd-efgh', 'ABCD EFGH', '  abcd   efgh ', 'abcdefgh', 'AbCd-EfGh'])('normaliza %j', (entrada) => {
        expect(normalizarCodigo(entrada)).toBe('ABCDEFGH')
    })
    it.each([
        ['una O en vez de 0 (o un 0 en vez de O)', 'ABCDEFGO'],
        ['un 0', 'ABCDEFG0'],
        ['un 1', 'ABCDEFG1'],
        ['una I', 'ABCDEFGI'],
        ['una L', 'ABCDEFGL'],
        ['corto', 'ABC'],
        ['largo', 'ABCDEFGHJ'],
        ['vacío', ''],
        ['solo separadores', ' - '],
        ['símbolos raros', 'ABCD$EFG'],
    ])('rechaza %s', (_n, entrada) => expect(normalizarCodigo(entrada)).toBeNull())
})

describe('secretos y hashes', () => {
    it('hashToken: SHA-256 hex, determinista y distinto por valor', () => {
        expect(hashToken('x')).toMatch(/^[0-9a-f]{64}$/)
        expect(hashToken('x')).toBe(hashToken('x'))
        expect(hashToken('x')).not.toBe(hashToken('y'))
        expect(hashToken('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    })
    it('generarPase: 32 bytes en base64url (43 caracteres), distinto cada vez', () => {
        const a = generarPase(), b = generarPase()
        expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
        expect(a).not.toBe(b)
    })
    it('generarSecreto: 16 bytes en base64url (22 caracteres), distinto cada vez', () => {
        const a = generarSecreto(), b = generarSecreto()
        expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/)
        expect(a).not.toBe(b)
    })
    it('hashIp: hex determinista que no contiene la IP', () => {
        expect(hashIp('200.1.2.3')).toMatch(/^[0-9a-f]{64}$/)
        expect(hashIp('200.1.2.3')).toBe(hashIp('200.1.2.3'))
        expect(hashIp('200.1.2.3')).not.toBe(hashIp('200.1.2.4'))
        expect(hashIp('200.1.2.3')).not.toContain('200.1.2.3')
    })
})

describe('origenDe / urlVincular', () => {
    const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null })
    it('usa x-forwarded-host con https', () => {
        expect(origenDe(h({ 'x-forwarded-host': 'www.dentalva.ar', host: 'interno' }))).toBe('https://www.dentalva.ar')
    })
    it('sin x-forwarded-host usa host', () => expect(origenDe(h({ host: 'curadent.com.ar' }))).toBe('https://curadent.com.ar'))
    it('localhost usa http y conserva el puerto', () => expect(origenDe(h({ host: 'localhost:3000' }))).toBe('http://localhost:3000'))
    it('x-forwarded-host con varios valores usa el primero', () => {
        expect(origenDe(h({ 'x-forwarded-host': 'a.dentalva.ar, b.interno' }))).toBe('https://a.dentalva.ar')
    })
    it('un host con caracteres raros (inyección) cae a localhost', () => {
        expect(origenDe(h({ host: 'evil.com/x"onerror=1' }))).toBe('http://localhost')
        expect(origenDe(h({}))).toBe('http://localhost')
    })
    it('urlVincular arma la dirección de la página del celular', () => {
        expect(urlVincular('https://www.dentalva.ar', 'ABCDEFGH')).toBe('https://www.dentalva.ar/muela/vincular?c=ABCDEFGH')
    })
})

describe('textoVistoHace', () => {
    const ahora = new Date('2026-12-10T18:00:00Z')
    const hace = (ms: number) => new Date(ahora.getTime() - ms).toISOString()
    it.each([
        [null, 'nunca'],
        [hace(30_000), 'hace un momento'],
        [hace(119_000), 'hace un momento'],
        [hace(5 * 60_000), 'hace 5 min'],
        [hace(59 * 60_000), 'hace 59 min'],
        [hace(3 * 3_600_000), 'hace 3 h'],
        [hace(23 * 3_600_000), 'hace 23 h'],
        [hace(24 * 3_600_000), 'hace 1 día'],
        [hace(2 * 86_400_000), 'hace 2 días'],
    ])('%s → %s', (visto, esperado) => expect(textoVistoHace(visto as string | null, ahora)).toBe(esperado))
    it('una fecha futura o inválida no rompe', () => {
        expect(textoVistoHace(new Date(ahora.getTime() + 60_000).toISOString(), ahora)).toBe('hace un momento')
        expect(textoVistoHace('basura', ahora)).toBe('nunca')
    })
})
