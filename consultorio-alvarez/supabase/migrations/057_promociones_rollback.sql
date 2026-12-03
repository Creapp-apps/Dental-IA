-- Rollback de 057 — Promociones
drop table if exists public.promo_leads;

alter table public.tenants
  drop column if exists promo_activa,
  drop column if exists promo_titulo,
  drop column if exists promo_descripcion,
  drop column if exists promo_condiciones,
  drop column if exists promo_desde,
  drop column if exists promo_hasta,
  drop column if exists promo_imagen_url,
  drop column if exists promo_cta_texto;
