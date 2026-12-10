import { describe, it, expect } from 'vitest'
import { puedeAccederATurno, type ActorTurno } from './acceso-turno-core'

const admin: ActorTurno = { tenantId: 't1', rol: 'admin', profesionalId: null, esSuperadmin: false }
const prof: ActorTurno = { tenantId: 't1', rol: 'profesional', profesionalId: 'p1', esSuperadmin: false }

describe('puedeAccederATurno', () => {
    it('admin: turnos de su consultorio', () => expect(puedeAccederATurno(admin, { tenant_id: 't1', profesional_id: 'p9' })).toBe(true))
    it('admin: NO turnos de otro consultorio', () => expect(puedeAccederATurno(admin, { tenant_id: 't2', profesional_id: 'p1' })).toBe(false))
    it('profesional: solo los de su agenda', () => {
        expect(puedeAccederATurno(prof, { tenant_id: 't1', profesional_id: 'p1' })).toBe(true)
        expect(puedeAccederATurno(prof, { tenant_id: 't1', profesional_id: 'p2' })).toBe(false)
        expect(puedeAccederATurno(prof, { tenant_id: 't1', profesional_id: null })).toBe(false)
    })
    it('profesional sin vínculo no accede a nada', () => expect(puedeAccederATurno({ ...prof, profesionalId: null }, { tenant_id: 't1', profesional_id: null })).toBe(false))
    it('profesional de otro consultorio con el mismo profesional_id: no', () => expect(puedeAccederATurno(prof, { tenant_id: 't2', profesional_id: 'p1' })).toBe(false))
    it('superadmin opera cruzando consultorios', () => expect(puedeAccederATurno({ tenantId: null, rol: 'superadmin', profesionalId: null, esSuperadmin: true }, { tenant_id: 't9' })).toBe(true))
    it('sin tenant o rol desconocido: no', () => {
        expect(puedeAccederATurno({ ...admin, tenantId: null }, { tenant_id: 't1' })).toBe(false)
        expect(puedeAccederATurno({ ...admin, rol: 'paciente' }, { tenant_id: 't1' })).toBe(false)
        expect(puedeAccederATurno(admin, { tenant_id: null })).toBe(false)
    })
})
