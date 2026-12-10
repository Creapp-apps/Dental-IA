import { describe, it, expect } from 'vitest'
import { permisoEscritura, type EntradaPermiso } from './permisos-core'

const base: EntradaPermiso = { rol: 'profesional', esSuperadmin: false, flagProfesionales: true, profesionalId: 'p1', tipo: 'agendar_turno' }

describe('permisoEscritura', () => {
    it('admin y superadmin siempre', () => {
        expect(permisoEscritura({ ...base, rol: 'admin', flagProfesionales: false })).toEqual({ ok: true, modo: 'admin' })
        expect(permisoEscritura({ ...base, rol: 'profesional', esSuperadmin: true })).toEqual({ ok: true, modo: 'admin' })
    })
    it('profesional con el interruptor apagado: no', () => {
        const r = permisoEscritura({ ...base, flagProfesionales: false })
        expect(r.ok).toBe(false)
        if (!r.ok) expect(r.motivo).toMatch(/no habilitó/)
    })
    it('profesional sin vínculo a un profesional: no', () => expect(permisoEscritura({ ...base, profesionalId: null }).ok).toBe(false))
    it('agendar: solo pacientes asignados a él', () => {
        expect(permisoEscritura({ ...base, pacienteProfesionalId: 'p1' })).toEqual({ ok: true, modo: 'profesional' })
        expect(permisoEscritura({ ...base, pacienteProfesionalId: 'p2' }).ok).toBe(false)
        expect(permisoEscritura({ ...base, pacienteProfesionalId: null }).ok).toBe(false) // paciente sin profesional asignado
    })
    it('sin dato de paciente todavía = chequeo básico (no bloquea)', () => expect(permisoEscritura(base).ok).toBe(true))
    it('mover / cancelar: solo turnos de su agenda', () => {
        expect(permisoEscritura({ ...base, tipo: 'cancelar_turno', turnoProfesionalId: 'p1' }).ok).toBe(true)
        expect(permisoEscritura({ ...base, tipo: 'cancelar_turno', turnoProfesionalId: 'p2' }).ok).toBe(false)
        expect(permisoEscritura({ ...base, tipo: 'reprogramar_turno', turnoProfesionalId: null }).ok).toBe(false)
    })
    it('otros roles: no', () => expect(permisoEscritura({ ...base, rol: 'paciente' }).ok).toBe(false))
})
