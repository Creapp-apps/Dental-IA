import { describe, it, expect, vi, beforeEach } from 'vitest'

type P = { id: string; nombre: string; apellido: string }
let pacientes: P[] = []
const sin = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
// Imita a searchPacientes real: 1 palabra → ilike en nombre/apellido; 2+ palabras → solo las dos primeras (apellido+nombre o nombre+apellido); orden por apellido; tope = limit.
const searchPacientes = vi.fn(async (texto: string, limit = 20) => {
    const t = sin(texto.trim()).split(/\s+/).filter(Boolean)
    const tope = Math.min(Math.max(1, limit), 25)
    const coincide = (p: P) => {
        const n = sin(p.nombre), a = sin(p.apellido)
        if (t.length === 1) return n.includes(t[0]) || a.includes(t[0])
        return (a.includes(t[0]) && n.includes(t[1])) || (n.includes(t[0]) && a.includes(t[1])) || n.includes(sin(texto.trim())) || a.includes(sin(texto.trim()))
    }
    return pacientes.filter(coincide).sort((x, y) => x.apellido.localeCompare(y.apellido)).slice(0, tope)
})
vi.mock('@/lib/supabase/queries', () => ({ searchPacientes: (...a: [string, number?]) => searchPacientes(...a), getProfesionales: vi.fn(), getTiposTratamiento: vi.fn() }))

import { resolverPaciente } from './resolvedores'

beforeEach(() => {
    searchPacientes.mockClear()
    pacientes = [{ id: 'maza', nombre: 'Juan Sebastian', apellido: 'Maza' }]
})

describe('resolverPaciente: nombres de 3 palabras con tilde', () => {
    it('"Juan Sebastián Maza" encuentra a "Maza, Juan Sebastian" aunque haya muchos Sebastián que ganan por orden alfabético', async () => {
        for (let i = 0; i < 30; i++) pacientes.push({ id: `s${i}`, nombre: 'Sebastián', apellido: `Abad${String(i).padStart(2, '0')}` })
        const r = await resolverPaciente('Juan Sebastián Maza')
        expect(r).toMatchObject({ tipo: 'ok', id: 'maza' })
    })
    it('sin competencia también lo encuentra', async () => {
        expect(await resolverPaciente('Juan Sebastián Maza')).toMatchObject({ tipo: 'ok', id: 'maza' })
    })
    it('un nombre que no existe sigue preguntando', async () => {
        expect(await resolverPaciente('Pedro Gómez López')).toMatchObject({ tipo: 'pregunta', faltante: 'paciente' })
    })
    it('dos pacientes parecidos siguen siendo ambiguos (no elige al azar)', async () => {
        pacientes.push({ id: 'maza2', nombre: 'Juan Sebastian', apellido: 'Mazarino' })
        expect((await resolverPaciente('Juan Sebastian Maz')) .tipo).toBe('pregunta')
    })
})

describe('resolverPaciente: errores de oído (fonética rioplatense)', () => {
    it.each([['Juan Sebastián Massa'], ['Juan Sebastian Masa'], ['Juan Cebastian Maza']])('"%s" encuentra a Maza, Juan Sebastian', async (dicho) => {
        for (let i = 0; i < 30; i++) pacientes.push({ id: `s${i}`, nombre: 'Sebastián', apellido: `Abad${String(i).padStart(2, '0')}` })
        expect(await resolverPaciente(dicho)).toMatchObject({ tipo: 'ok', id: 'maza' })
    })
    it('la fonética no inventa: "Massa" solo sigue sin encontrar a "Pérez"', async () => {
        pacientes.push({ id: 'perez', nombre: 'Ana', apellido: 'Pérez' })
        expect(await resolverPaciente('Ana Gómez')).toMatchObject({ tipo: 'pregunta' })
    })
    it('si hay dos que suenan igual (Maza y Masa) pregunta cuál, no elige uno', async () => {
        pacientes.push({ id: 'masa', nombre: 'Juan Sebastian', apellido: 'Masa' })
        expect((await resolverPaciente('Juan Sebastián Massa')).tipo).toBe('pregunta')
    })
})
