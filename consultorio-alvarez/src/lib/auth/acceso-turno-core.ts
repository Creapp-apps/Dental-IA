// ¿Puede este actor operar sobre este turno? (puro)
// Regla común para las server actions que reciben un turnoId y usan service_role (que ignora RLS):
// sin este chequeo, el id solo alcanza para actuar sobre el turno de cualquier consultorio.
//  - Del mismo consultorio, siempre.
//  - El profesional, además, solo sobre turnos de SU agenda (igual que cambiarEstadoTurno).
//  - El superadmin de la plataforma opera cruzando consultorios.
export interface ActorTurno {
    tenantId: string | null
    rol: string
    profesionalId: string | null
    esSuperadmin: boolean
}

export function puedeAccederATurno(actor: ActorTurno, turno: { tenant_id: string | null; profesional_id?: string | null }): boolean {
    if (actor.esSuperadmin) return true
    if (!actor.tenantId || !turno.tenant_id || actor.tenantId !== turno.tenant_id) return false
    if (actor.rol === 'profesional') return !!actor.profesionalId && turno.profesional_id === actor.profesionalId
    return actor.rol === 'admin'
}
