-- =====================================================
-- 056 — Receso del consultorio
-- Permite cerrar el consultorio por un rango de fechas (vacaciones, feriados largos).
-- Columnas por tenant; date llega a la app como 'YYYY-MM-DD'.
-- =====================================================

alter table public.tenants
  add column if not exists receso_desde   date,
  add column if not exists receso_hasta   date,
  add column if not exists receso_titulo  text,
  add column if not exists receso_mensaje text;
