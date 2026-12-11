// Cobertura de errores de oído: apellidos y nombres reales de Argentina, con las confusiones que produce un
// reconocimiento de voz en español rioplatense (seseo, b/v, ll/y, g/j, h muda, letras dobles, tildes).
// Mide tres cosas: acierta (único y correcto), pregunta (ambiguo: aceptable), y se EQUIVOCA (único pero otra persona: nunca).
import { describe, it, expect } from 'vitest'
import { resolverPorNombre } from './resolucion-core'

const APELLIDOS = ['González', 'Rodríguez', 'Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'García', 'Sánchez', 'Romero', 'Sosa', 'Álvarez', 'Torres', 'Ruiz', 'Ramírez', 'Flores', 'Benítez', 'Acosta', 'Medina', 'Herrera', 'Suárez', 'Aguirre', 'Giménez', 'Gutiérrez', 'Pereyra', 'Rojas', 'Molina', 'Castro', 'Ortiz', 'Silva', 'Núñez', 'Luna', 'Juárez', 'Cabrera', 'Ríos', 'Morales', 'Domínguez', 'Moreno', 'Peralta', 'Vega', 'Carrizo', 'Quiroga', 'Castillo', 'Ledesma', 'Muñoz', 'Ojeda', 'Ponce', 'Vera', 'Villalba', 'Cardozo', 'Navarro', 'Coronel', 'Vázquez', 'Ramos', 'Vargas', 'Cáceres', 'Arias', 'Figueroa', 'Córdoba', 'Correa', 'Maldonado', 'Paz', 'Rivero', 'Miranda', 'Mansilla', 'Farías', 'Roldán', 'Méndez', 'Guzmán', 'Agüero', 'Heredia', 'Bravo', 'Leiva', 'Franco', 'Barrios', 'Funes', 'Soria', 'Duarte', 'Montenegro', 'Maza', 'Caserli', 'Zárate', 'Zapata', 'Ibáñez', 'Bustos', 'Escobar', 'Galván', 'Jiménez', 'Hernández', 'Cejas', 'Cisneros', 'Chávez', 'Yáñez', 'Llanos', 'Valle', 'Bermúdez', 'Weber', 'Olivera', 'Vallejos', 'Godoy', 'Barrera', 'Sandoval', 'Sequeira', 'Gallardo', 'Ayala', 'Britez', 'Zalazar', 'Quinteros', 'Villegas', 'Tapia', 'Arce', 'Cruz', 'Lezcano', 'Sarmiento']
const NOMBRES = ['Juan', 'María', 'José', 'Carlos', 'Ana', 'Luis', 'Laura', 'Jorge', 'Marcela', 'Sebastián', 'Nicolás', 'Joaquín', 'Guillermo', 'Gabriela', 'Lucía', 'Rocío', 'Cecilia', 'Giselle', 'Ximena', 'Hugo', 'Valentín', 'Bárbara', 'Julián', 'Yamila', 'Alexis', 'Brenda', 'Mariano', 'Gonzalo', 'Federico', 'Agustina', 'Belén', 'Jessica', 'Cristian', 'Hernán', 'Ezequiel', 'Vanesa', 'Ramiro', 'Celeste', 'Gimena', 'Lautaro', 'Josefina']

const sinTilde = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')
// Cada regla es una confusión de oído plausible. Se aplican de a una y todas juntas.
const REGLAS: Array<[string, (w: string) => string]> = [
    ['z→s', (w) => w.replace(/z/gi, 's')],
    ['s→z', (w) => w.replace(/s/gi, 'z')],
    ['c(e,i)→s', (w) => w.replace(/c(?=[eiéí])/gi, 's')],
    ['s(e,i)→c', (w) => w.replace(/s(?=[eiéí])/gi, 'c')],
    ['z→c(e,i)', (w) => w.replace(/z(?=[eiéí])/gi, 'c')],
    ['s→ss', (w) => w.replace(/s/i, 'ss')],
    ['z→zz', (w) => w.replace(/z/i, 'zz')],
    ['rr→r', (w) => w.replace(/rr/gi, 'r')],
    ['b→v', (w) => w.replace(/b/gi, 'v')],
    ['v→b', (w) => w.replace(/v/gi, 'b')],
    ['ll→y', (w) => w.replace(/ll/gi, 'y')],
    ['y→ll', (w) => w.replace(/y(?=[aeiouáéíóú])/gi, 'll')],
    ['g(e,i)→j', (w) => w.replace(/g(?=[eiéí])/gi, 'j')],
    ['j(e,i)→g', (w) => w.replace(/j(?=[eiéí])/gi, 'g')],
    ['quita h', (w) => w.replace(/h/gi, '')],
    ['pone h', (w) => (/^[aeiouáéíóú]/i.test(w) ? 'h' + w : w)],
    ['qu→k', (w) => w.replace(/qu/gi, 'k')],
    ['c(a,o,u)→k', (w) => w.replace(/c(?=[aouáóú])/gi, 'k')],
    ['sin tildes', sinTilde],
    ['ñ→n', (w) => w.replace(/ñ/gi, 'n')],
    ['y final→i', (w) => w.replace(/y$/i, 'i')],
    ['x→cs (no inicial)', (w) => w.replace(/(?<=.)x/gi, 'cs')],
    ['X inicial→J', (w) => w.replace(/^x/i, 'J')],
    ['ll→sh', (w) => w.replace(/ll|^y(?=[aeiou])/gi, 'sh')],
]

function variantes(palabra: string): Array<{ regla: string; v: string }> {
    const salida: Array<{ regla: string; v: string }> = []
    for (const [nombre, f] of REGLAS) {
        const v = f(palabra)
        if (v !== palabra && sinTilde(v).toLowerCase() !== sinTilde(palabra).toLowerCase()) salida.push({ regla: nombre, v })
    }
    const todas = REGLAS.filter(([n]) => n !== 'sin tildes').reduce((w, [, f]) => f(w), palabra)
    if (sinTilde(todas).toLowerCase() !== sinTilde(palabra).toLowerCase()) salida.push({ regla: 'todas juntas', v: todas })
    return salida
}

const pacientes = APELLIDOS.map((ap, i) => ({ nombre: NOMBRES[i % NOMBRES.length], apellido: ap }))
const etiqueta = (p: { nombre: string; apellido: string }) => `${p.nombre} ${p.apellido}`

type Resultado = { esperado: string; dicho: string; regla: string; salida: 'acierta' | 'pregunta' | 'ninguno' | 'se equivoca'; obtenido?: string }
function evaluar(): Resultado[] {
    const filas: Resultado[] = []
    for (const p of pacientes) {
        const casos: Array<{ dicho: string; regla: string }> = []
        for (const { regla, v } of variantes(p.apellido)) casos.push({ dicho: `${p.nombre} ${v}`, regla: `apellido: ${regla}` })
        for (const { regla, v } of variantes(p.nombre)) casos.push({ dicho: `${v} ${p.apellido}`, regla: `nombre: ${regla}` })
        for (const c of casos) {
            const r = resolverPorNombre(pacientes, c.dicho, etiqueta)
            const esperado = etiqueta(p)
            if (r.tipo === 'unico') filas.push({ esperado, ...c, salida: etiqueta(r.item) === esperado ? 'acierta' : 'se equivoca', obtenido: etiqueta(r.item) })
            else filas.push({ esperado, ...c, salida: r.tipo === 'ambiguo' ? 'pregunta' : 'ninguno' })
        }
    }
    return filas
}

describe('corpus de errores de oído', () => {
    const filas = evaluar()
    const cuenta = (s: Resultado['salida']) => filas.filter((f) => f.salida === s).length
    it('informe', () => {
        const porRegla = new Map<string, { n: number; mal: number }>()
        for (const f of filas) {
            const k = f.regla.replace(/^(apellido|nombre): /, '')
            const e = porRegla.get(k) ?? { n: 0, mal: 0 }
            e.n++; if (f.salida !== 'acierta') e.mal++
            porRegla.set(k, e)
        }
        console.log(`\nCASOS ${filas.length}: acierta ${cuenta('acierta')}, pregunta ${cuenta('pregunta')}, ninguno ${cuenta('ninguno')}, se equivoca ${cuenta('se equivoca')}`)
        console.log('Por regla (fallan/total):', [...porRegla].map(([k, v]) => `${k} ${v.mal}/${v.n}`).join(' | '))
        console.log('FALLAS:\n' + filas.filter((f) => f.salida !== 'acierta').map((f) => `  [${f.salida}] ${f.regla}: "${f.dicho}" (era ${f.esperado})${f.obtenido ? ' → ' + f.obtenido : ''}`).join('\n'))
        expect(filas.length).toBeGreaterThan(500)
    })
    it('NUNCA abre a otra persona', () => expect(filas.filter((f) => f.salida === 'se equivoca')).toEqual([]))
    it('encuentra (sin preguntar) al menos el 97% de los errores de oído', () => expect(cuenta('acierta') / filas.length).toBeGreaterThanOrEqual(0.97))
})
