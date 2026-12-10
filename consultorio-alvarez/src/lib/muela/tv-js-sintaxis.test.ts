import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

// GUARDA de compatibilidad: tv.js tiene que poder correr en un navegador de tele con motor equivalente a Chrome 51
// (JavaScript ES2015). Este test falla si alguien le agrega sintaxis o APIs más nuevas sin darse cuenta.
const RAIZ = path.resolve(__dirname, '../../..')
const SYNTAX = ts.SyntaxKind

/** Devuelve la lista de problemas de compatibilidad (vacía = compatible). */
export function problemasDeSintaxis(texto: string): string[] {
    const problemas: string[] = []
    const fuente = ts.createSourceFile('tv.js', texto, ts.ScriptTarget.ES2015, true, ts.ScriptKind.JS)
    const marca = (n: ts.Node, que: string) => problemas.push(`${que} (línea ${fuente.getLineAndCharacterOfPosition(n.getStart()).line + 1})`)

    const visitar = (n: ts.Node) => {
        if (ts.isAwaitExpression(n)) marca(n, 'await')
        if (ts.canHaveModifiers(n) && ts.getModifiers(n)?.some((m) => m.kind === SYNTAX.AsyncKeyword)) marca(n, 'async')
        if (n.kind === SYNTAX.ForOfStatement && (n as ts.ForOfStatement).awaitModifier) marca(n, 'for await')
        if (ts.isBinaryExpression(n)) {
            const k = n.operatorToken.kind
            if (k === SYNTAX.AsteriskAsteriskToken || k === SYNTAX.AsteriskAsteriskEqualsToken) marca(n, 'operador **')
            if (k === SYNTAX.QuestionQuestionToken || k === SYNTAX.QuestionQuestionEqualsToken) marca(n, 'operador ??')
            if (k === SYNTAX.BarBarEqualsToken || k === SYNTAX.AmpersandAmpersandEqualsToken) marca(n, 'asignación lógica')
        }
        if (n.kind === SYNTAX.QuestionDotToken || (n.flags & ts.NodeFlags.OptionalChain) !== 0) marca(n, 'encadenamiento opcional ?.')
        if (ts.isSpreadAssignment(n)) marca(n, 'spread en objetos')
        if (ts.isPropertyDeclaration(n)) marca(n, 'campo de clase')
        if (ts.isCatchClause(n) && !n.variableDeclaration) marca(n, 'catch sin variable')
        if (n.kind === SYNTAX.BigIntLiteral) marca(n, 'BigInt')
        if (ts.isNumericLiteral(n) && n.getText().includes('_')) marca(n, 'separador numérico')
        if (ts.isRegularExpressionLiteral(n) && /\(\?<[=!a-zA-Z]|\\p\{|\\P\{/.test(n.text)) marca(n, 'regex moderna (lookbehind/grupos con nombre/propiedades unicode)')
        if (ts.isRegularExpressionLiteral(n) && /\/[a-z]*[sd][a-z]*$/.test(n.text)) marca(n, 'flag de regex moderno (s/d)')
        ts.forEachChild(n, visitar)
    }
    visitar(fuente)

    // APIs posteriores a Chrome 51 y otras prohibidas por el diseño (sin Intl, sin fetch: la red va con XMLHttpRequest).
    const PROHIBIDAS: Array<[RegExp, string]> = [
        [/Object\.entries\(/, 'Object.entries'], [/Object\.values\(/, 'Object.values'], [/Object\.fromEntries\(/, 'Object.fromEntries'],
        [/\.padStart\(/, 'padStart'], [/\.padEnd\(/, 'padEnd'], [/\bfetch\(/, 'fetch'], [/\.finally\(/, 'Promise.finally'],
        [/\.flat\(/, 'flat'], [/\.flatMap\(/, 'flatMap'], [/\bglobalThis\b/, 'globalThis'], [/structuredClone/, 'structuredClone'],
        [/AbortController/, 'AbortController'], [/URLSearchParams/, 'URLSearchParams'], [/\.at\(/, 'Array.at'], [/\.replaceAll\(/, 'replaceAll'],
        [/Promise\.allSettled/, 'Promise.allSettled'], [/\bIntl\./, 'Intl (la hora de Argentina se calcula a mano)'], [/queueMicrotask/, 'queueMicrotask'],
    ]
    for (const [re, nombre] of PROHIBIDAS) if (re.test(texto)) problemas.push(`API no disponible en la tele: ${nombre}`)
    return problemas
}

describe('guarda de compatibilidad (detector)', () => {
    it.each([
        ['async/await', 'const f = async () => { await x }'],
        ['encadenamiento opcional', 'var a = b?.c'],
        ['??', 'var a = b ?? 1'],
        ['**', 'var a = 2 ** 3'],
        ['spread en objetos', 'var o = { ...a }'],
        ['campo de clase', 'class A { x = 1 }'],
        ['catch sin variable', 'try { x() } catch { y() }'],
        ['separador numérico', 'var n = 1_000'],
        ['regex con lookbehind', 'var r = /(?<=a)b/'],
        ['Object.entries', 'var e = Object.entries(o)'],
        ['padStart', 'var s = "1".padStart(2, "0")'],
        ['fetch', 'fetch("/x")'],
        ['Intl', 'new Intl.DateTimeFormat("es")'],
    ])('detecta %s', (_n, codigo) => expect(problemasDeSintaxis(codigo).length).toBeGreaterThan(0))

    it('acepta ES2015 legítimo: let/const, flechas, clases, plantillas, spread en arreglos, Object.assign, Promise, Symbol', () => {
        const ok = `
            'use strict';
            const a = (x, y) => \`\${x}-\${y}\`;
            class B { constructor(v) { this.v = v } get doble() { return this.v * 2 } }
            let arr = [1, 2, 3]; const copia = [...arr, 4];
            var o = Object.assign({}, { a: 1 }); var p = new Promise(function (r) { r(1) });
            for (const k of arr) { if (k > 1) break }
            try { JSON.parse('{}') } catch (e) { void e }
            var r = /\\d+/g; var s = 'abc'.includes('b');
        `
        expect(problemasDeSintaxis(ok)).toEqual([])
    })
})

describe('tv.js cumple la guarda (ES2015, sin APIs modernas)', () => {
    it('public/tv/tv.js no tiene sintaxis ni APIs posteriores a Chrome 51', () => {
        const texto = fs.readFileSync(path.join(RAIZ, 'public/tv/tv.js'), 'utf8')
        expect(problemasDeSintaxis(texto)).toEqual([])
    })
})
