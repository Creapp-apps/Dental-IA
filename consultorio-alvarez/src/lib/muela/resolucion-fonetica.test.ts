import { describe, it, expect } from 'vitest'
import { claveFonetica, variantesOrtograficas, resolverPorNombre } from './resolucion-core'

describe('claveFonetica (español rioplatense: seseo)', () => {
    it.each([
        ['maza', 'massa'], ['maza', 'masa'], ['sebastian', 'cebastian'], ['vega', 'bega'],
        ['llanos', 'yanos'], ['gimenez', 'jimenez'], ['quiroga', 'kiroga'], ['ibarra', 'ivarra'], ['hernandez', 'ernandez'],
    ])('%s suena igual que %s', (a, b) => expect(claveFonetica(a)).toBe(claveFonetica(b)))
    it.each([['maza', 'mata'], ['perez', 'paez'], ['casa', 'cosa']])('%s NO suena igual que %s', (a, b) => expect(claveFonetica(a)).not.toBe(claveFonetica(b)))
})

describe('variantesOrtograficas', () => {
    it('"massa" incluye "maza" y "masa" (para buscar en la base, que filtra por texto)', () => {
        const v = variantesOrtograficas('massa')
        expect(v).toEqual(expect.arrayContaining(['massa', 'maza', 'masa', 'maca']))
    })
    it('está acotada (palabras con muchas s/z/c no explotan)', () => {
        expect(variantesOrtograficas('cesarcizzassc').length).toBeLessThanOrEqual(24)
    })
})

describe('resolverPorNombre con oído', () => {
    const items = [{ n: 'Juan Sebastian Maza' }, { n: 'Ana Pérez' }]
    const et = (x: { n: string }) => x.n
    it('sin coincidencia exacta cae a la fonética', () => expect(resolverPorNombre(items, 'Juan Sebastián Massa', et)).toMatchObject({ tipo: 'unico', item: items[0] }))
    it('la coincidencia exacta tiene prioridad y no activa la fonética', () => {
        const dos = [{ n: 'Juan Maza' }, { n: 'Juan Masa' }]
        expect(resolverPorNombre(dos, 'Juan Maza', et)).toMatchObject({ tipo: 'unico', item: dos[0] })
    })
    it('lo que no suena parecido sigue siendo ninguno', () => expect(resolverPorNombre(items, 'Pedro Gómez', et)).toEqual({ tipo: 'ninguno' }))
})
