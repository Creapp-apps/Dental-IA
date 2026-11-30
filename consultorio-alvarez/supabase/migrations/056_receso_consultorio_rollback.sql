-- =====================================================
-- 056 ROLLBACK — Receso del consultorio
-- Quita las columnas de receso de tenants.
-- NOTA: se pierden los datos de receso cargados; respaldar antes si hace falta.
-- =====================================================

alter table public.tenants
  drop column if exists receso_desde,
  drop column if exists receso_hasta,
  drop column if exists receso_titulo,
  drop column if exists receso_mensaje;
