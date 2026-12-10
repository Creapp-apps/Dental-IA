-- =====================================================
-- 063 — Muela: modo TV (pantalla vinculada por QR)
--
-- La tele de la sala (navegador viejo, sin sesión de la app) se vincula escaneando un QR con el celular de un
-- administrador y desde entonces consulta los eventos de Muela con un "pase" propio.
--
--  * muela_tv_vinculos:     intentos de vinculación (código de 8 caracteres que vence a los 10 min, un solo uso).
--  * muela_tv_dispositivos: pantallas vinculadas. Guarda solo el HASH del pase; se puede revocar.
--  * muela_tv_eventos:      los mismos eventos saneados que viajan a /pantalla, para que la tele los consulte.
--
-- SEGURIDAD: las tres tablas tienen RLS activada y NINGUNA política, y se les quita todo permiso a anon y
-- authenticated. Solo las toca el servidor con service_role, que valida pase/sesión y consultorio antes de leer o
-- escribir. La tele nunca recibe una sesión de Supabase.
-- Retención: eventos y vínculos se borran a 1 día dentro del cron `diario` (ver retencion.ts).
-- =====================================================

create table if not exists public.muela_tv_vinculos (
  id            uuid primary key default gen_random_uuid(),
  -- Alfabeto sin ambiguos: sin 0, O, 1, I ni L (31 símbolos).
  codigo        text not null unique check (codigo ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$'),
  secreto_hash  text not null,
  ip_hash       text not null,
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'usado')),
  tenant_id     uuid references public.tenants(id) on delete cascade,
  nombre        text,
  aprobado_por  uuid,
  created_at    timestamptz not null default now(),
  expira_at     timestamptz not null
);

create index if not exists idx_muela_tv_vinculos_expira on public.muela_tv_vinculos(expira_at);
create index if not exists idx_muela_tv_vinculos_ip on public.muela_tv_vinculos(ip_hash, created_at);

create table if not exists public.muela_tv_dispositivos (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  nombre        text not null,
  token_hash    text not null unique,
  creado_por    uuid,
  created_at    timestamptz not null default now(),
  ultimo_visto  timestamptz,
  revocado_at   timestamptz
);

create index if not exists idx_muela_tv_dispositivos_tenant on public.muela_tv_dispositivos(tenant_id);

create table if not exists public.muela_tv_eventos (
  seq         bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants(id) on delete cascade,
  payload     jsonb not null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_muela_tv_eventos_tenant_seq on public.muela_tv_eventos(tenant_id, seq);
create index if not exists idx_muela_tv_eventos_creado on public.muela_tv_eventos(created_at);

alter table public.muela_tv_vinculos enable row level security;
alter table public.muela_tv_dispositivos enable row level security;
alter table public.muela_tv_eventos enable row level security;

-- Sin políticas a propósito. Además se retira todo permiso de tabla a los roles de la app.
revoke all on public.muela_tv_vinculos, public.muela_tv_dispositivos, public.muela_tv_eventos from anon, authenticated;
grant all on public.muela_tv_vinculos, public.muela_tv_dispositivos, public.muela_tv_eventos to service_role;
