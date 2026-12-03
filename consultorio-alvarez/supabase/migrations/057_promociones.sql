-- =====================================================
-- 057 — Promociones (modal de bienvenida en la web pública)
-- Una promo por tenant, con fechas desde/hasta. Los leads que deja el
-- formulario del modal van a promo_leads (con atribución de Google Ads).
-- date llega a la app como 'YYYY-MM-DD'.
-- =====================================================

alter table public.tenants
  add column if not exists promo_activa       boolean not null default false,
  add column if not exists promo_titulo       text,
  add column if not exists promo_descripcion  text,
  add column if not exists promo_condiciones  text,
  add column if not exists promo_desde        date,
  add column if not exists promo_hasta        date,
  add column if not exists promo_imagen_url   text,
  add column if not exists promo_cta_texto    text;

create table if not exists public.promo_leads (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null default get_user_tenant_id() references public.tenants(id) on delete cascade,
  nombre        text not null,
  telefono      text not null,
  promo_titulo  text,
  gclid         text,
  gbraid        text,
  wbraid        text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  utm_term      text,
  utm_content   text,
  landing_url   text,
  estado        text not null default 'nuevo' check (estado in ('nuevo', 'contactado', 'descartado')),
  created_at    timestamptz not null default now()
);

create index if not exists idx_promo_leads_tenant_fecha on public.promo_leads(tenant_id, created_at desc);
create index if not exists idx_promo_leads_tenant_tel on public.promo_leads(tenant_id, telefono, created_at desc);

-- RLS: aislamiento multi-tenant. El alta pública entra por service_role (bypassea RLS).
alter table public.promo_leads enable row level security;

drop policy if exists "tenant_isolation_promo_leads" on public.promo_leads;
create policy "tenant_isolation_promo_leads" on public.promo_leads
  for all
  to authenticated
  using (tenant_id = get_user_tenant_id())
  with check (tenant_id = get_user_tenant_id());
