/**
 * De las notificaciones de reserva web sin leer, cuáles vale la pena mostrar al
 * abrir el panel: el turno existe, no está cancelado y no es anterior a `desde`.
 */
export function filtrarTurnosWebPendientes<N extends { referencia_id: string | null }>(
    notificaciones: N[],
    turnos: { id: string; fecha_inicio: string; estado: string }[],
    desde: Date,
): N[] {
    const vigentes = new Set(
        turnos
            .filter((t) => t.estado !== 'CANCELADO' && new Date(t.fecha_inicio) >= desde)
            .map((t) => t.id),
    )
    return notificaciones.filter((n) => n.referencia_id !== null && vigentes.has(n.referencia_id))
}
