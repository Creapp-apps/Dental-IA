import { describe, it, expect } from 'vitest'
import { esDispositivoIOS, elegirMimeGrabacion, extensionParaMime, esErrorDePermiso } from './grabador-universal'

describe('esDispositivoIOS', () => {
    it('iPhone y iPod por user agent (también Chrome/Firefox de iOS, que usan WebKit)', () => {
        expect(esDispositivoIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1', 'iPhone', 5)).toBe(true)
        expect(esDispositivoIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1', 'iPhone', 5)).toBe(true)
        expect(esDispositivoIOS('Mozilla/5.0 (iPod touch; CPU iPhone OS 16_0 like Mac OS X)', 'iPod', 5)).toBe(true)
    })
    it('iPad moderno se hace pasar por Mac: se detecta por pantalla táctil', () => {
        expect(esDispositivoIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 'MacIntel', 5)).toBe(true)
    })
    it('Mac de escritorio, Android y Windows no son iOS', () => {
        expect(esDispositivoIOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 'MacIntel', 0)).toBe(false)
        expect(esDispositivoIOS('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', 'Linux armv8l', 5)).toBe(false)
        expect(esDispositivoIOS('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36', 'Win32', 0)).toBe(false)
    })
})

describe('elegirMimeGrabacion', () => {
    it('prefiere webm/opus (liviano) y si no, mp4 (Safari)', () => {
        expect(elegirMimeGrabacion(() => true)).toBe('audio/webm;codecs=opus')
        expect(elegirMimeGrabacion((m) => m === 'audio/mp4')).toBe('audio/mp4')
    })
    it('si el navegador no declara ninguno, undefined (que elija el navegador)', () => {
        expect(elegirMimeGrabacion(() => false)).toBeUndefined()
    })
})

describe('extensionParaMime', () => {
    it.each([
        ['audio/mp4', 'm4a'],
        ['audio/mp4;codecs=mp4a.40.2', 'm4a'],
        ['audio/webm;codecs=opus', 'webm'],
        ['audio/ogg; codecs=opus', 'ogg'],
        ['audio/rarísimo', 'bin'],
    ])('%s → %s', (mime, ext) => expect(extensionParaMime(mime)).toBe(ext))
})

describe('esErrorDePermiso', () => {
    it('solo los errores de permiso NO se reintentan con otro grabador', () => {
        expect(esErrorDePermiso(Object.assign(new Error(), { name: 'NotAllowedError' }))).toBe(true)
        expect(esErrorDePermiso(Object.assign(new Error(), { name: 'SecurityError' }))).toBe(true)
        expect(esErrorDePermiso(Object.assign(new Error(), { name: 'InvalidStateError' }))).toBe(false)
        expect(esErrorDePermiso(new Error('x'))).toBe(false)
        expect(esErrorDePermiso(undefined)).toBe(false)
    })
})
