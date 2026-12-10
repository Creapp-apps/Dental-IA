-- Rollback de la migración 061.
drop index if exists public.idx_muela_log_fecha;
drop index if exists public.idx_muela_log_usuario_fecha;
alter table public.tenants drop column if exists muela_tope_diario;
