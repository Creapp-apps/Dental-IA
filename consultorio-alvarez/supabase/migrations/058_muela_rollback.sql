-- Rollback de la migración 058 (Muela).
drop table if exists public.muela_log;
drop table if exists public.muela_acciones;
alter table public.tenants
  drop column if exists addon_muela,
  drop column if exists muela_profesionales_agendan;
