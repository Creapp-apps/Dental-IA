-- =====================================================
-- 061 — Muela: tope de uso por consultorio e índices para el panel de uso y la retención
-- Diseño: docs/superpowers/plans/2026-12-09-muela-asistente-voz.md (Fase 5)
--
--  * tenants.muela_tope_diario → comandos por día que puede usar el consultorio. NULL = el tope por
--    defecto de la app (500). Lo fija SOLO el superadmin (con service_role): la columna NO está en la
--    lista de columnas editables del trigger 059, así que un admin no puede subírselo.
--  * Índices: contar comandos por usuario/minuto y purgar por fecha sin recorrer toda la tabla.
-- =====================================================

alter table public.tenants
  add column if not exists muela_tope_diario integer
  check (muela_tope_diario is null or (muela_tope_diario between 1 and 100000));

comment on column public.tenants.muela_tope_diario is 'Tope de comandos de Muela por día para este consultorio. NULL = tope por defecto de la app. Lo fija el superadmin.';

create index if not exists idx_muela_log_usuario_fecha on public.muela_log(usuario_id, created_at desc);
create index if not exists idx_muela_log_fecha on public.muela_log(created_at);
