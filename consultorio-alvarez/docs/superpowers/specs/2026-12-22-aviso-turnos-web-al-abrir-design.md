# Aviso de turnos web al abrir el panel

**Intención:** el cliente Dentalva quiere ver, al abrir el dashboard, los turnos sacados por web para revisarlos. Hoy `TurnoWebAlert` solo reacciona a inserts en vivo.

## Diseño
- Al montar, `TurnoWebAlert` carga las notificaciones `turno_nuevo` / `reserva_web` sin leer.
- Solo turnos de hoy en adelante y no cancelados.
- "Ver turno" / "Descartar" marcan leída. "Marcar todas como leídas" también las quita.
- Leído es por consultorio (`notificaciones.leida`). Sin migración.

## Alternativas descartadas
- Abrir el grupo "agenda" del Centro de Alertas: mezcla reservas web con confirmaciones y cancelaciones.
- Sección nueva en el dashboard: duplica el cartel existente.
