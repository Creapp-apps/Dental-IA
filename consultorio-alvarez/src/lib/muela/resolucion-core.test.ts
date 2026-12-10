import { describe, it, expect } from 'vitest'
import { distanciaEdicion, norm, preguntaAmbiguedad, resolverPorNombre, tokensDeNombre } from './resolucion-core'

const P = [
    { id: '1', n: 'Juan Pablo Caserli' },
    { id: '2', n: 'Juan Pablo Casermeiro' },
    { id: '3', n: 'María Fernanda López' },
    { id: '4', n: 'Ana Pérez' },
    { id: '5', n: 'Anita Pérez' },
]
const et = (p: { n: string }) => p.n

describe('norm / tokens', () => {
    it('saca tildes, mayúsculas y títulos', () => {
        expect(norm('  María  LÓPEZ ')).toBe('maria lopez')
        expect(tokensDeNombre('la doctora Pérez')).toEqual(['perez'])
        expect(tokensDeNombre('el señor Gutiérrez')).toEqual(['gutierrez'])
    })
})

describe('distanciaEdicion', () => {
    it('cuenta una letra', () => {
        expect(distanciaEdicion('caserli', 'caserly')).toBe(1)
        expect(distanciaEdicion('caserli', 'caserli')).toBe(0)
        expect(distanciaEdicion('lopez', 'gomez')).toBeGreaterThan(1)
    })
})

describe('resolverPorNombre', () => {
    it('único por apellido', () => {
        expect(resolverPorNombre(P, 'López', et)).toEqual({ tipo: 'unico', item: P[2] })
    })
    it('único por nombre completo en cualquier orden', () => {
        expect(resolverPorNombre(P, 'Caserli Juan Pablo', et)).toEqual({ tipo: 'unico', item: P[0] })
    })
    it('ambiguo: dos Juan Pablo', () => {
        const r = resolverPorNombre(P, 'Juan Pablo', et)
        expect(r.tipo).toBe('ambiguo')
        if (r.tipo === 'ambiguo') expect(r.opciones.map((o) => o.id)).toEqual(['1', '2'])
    })
    it('desempata con match exacto: "Ana Pérez" no es ambigua con "Anita Pérez"', () => {
        expect(resolverPorNombre(P, 'Ana Pérez', et)).toEqual({ tipo: 'unico', item: P[3] })
    })
    it('tolera una letra mal escuchada en apellidos largos', () => {
        expect(resolverPorNombre(P, 'Caserly', et)).toEqual({ tipo: 'unico', item: P[0] })
    })
    it('NO tolera errores en palabras cortas', () => {
        expect(resolverPorNombre(P, 'Anu', et).tipo).toBe('ninguno')
    })
    it('ninguno / vacío', () => {
        expect(resolverPorNombre(P, 'Rodríguez', et).tipo).toBe('ninguno')
        expect(resolverPorNombre(P, '   ', et).tipo).toBe('ninguno')
    })
    it('profesional con título', () => {
        const prof = [{ n: 'Laura Pérez' }, { n: 'Martín Álvarez' }]
        expect(resolverPorNombre(prof, 'la doctora Pérez', et)).toEqual({ tipo: 'unico', item: prof[0] })
    })
})

describe('preguntaAmbiguedad', () => {
    it('arma la pregunta', () => {
        expect(preguntaAmbiguedad('un paciente', ['Juan Pablo Caserli', 'Juan Pablo Casermeiro'])).toBe('Encontré más de un paciente: Juan Pablo Caserli o Juan Pablo Casermeiro. ¿Cuál es?')
    })
})
