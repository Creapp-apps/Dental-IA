-- Rollback de la migración 059.
drop trigger if exists tenants_proteger_columnas on public.tenants;
drop function if exists public.tenants_proteger_columnas();
