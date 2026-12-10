-- =====================================================
-- 058 — Muela (asistente de voz) — add-on
-- Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md
--
--  * tenants.addon_muela                  → habilita el asistente (add-on comercial)
--  * tenants.muela_profesionales_agendan  → deja que un profesional agende SUS pacientes
--  * muela_acciones                       → propuestas de escritura pendientes de confirmar
--  * muela_log                            → bitácora de uso (auditoría + costos)
--
-- Todo es tenant-scoped. El audio NO se guarda nunca.
-- =====================================================

alter table public.tenants
  add column if not exists addon_muela                 boolean not null default false,
  add column if not exists muela_profesionales_agendan boolean not null default false;

comment on column public.tenants.addon_muela is 'Habilita el asistente de voz Muela para este tenant.';
comment on column public.tenants.muela_profesionales_agendan is 'Si true, un profesional puede agendar/reprogramar/cancelar turnos de SUS pacientes con Muela.';

-- ── Propuestas pendientes ─────────────────────────────────────────
-- Muela PROPONE una escritura; el usuario la confirma. Se ejecuta lo que está
-- guardado acá (args), no lo que el modelo diga de nuevo.
create table if not exists public.muela_acciones (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null default get_user_tenant_id() references public.tenants(id) on delete cascade,
  usuario_id  uuid not null default auth.uid(),
  tipo        text not null check (tipo in ('agendar_turno', 'reprogramar_turno', 'cancelar_turno')),
  args        jsonb not null,
  resumen     text not null,
  estado      text not null default 'PROPUESTA' check (estado in ('PROPUESTA', 'EJECUTADA', 'CANCELADA', 'EXPIRADA')),
  resultado   jsonb,
  created_at  timestamptz not null default now(),
  expira_at   timestamptz not null default (now() + interval '2 minutes')
);

create index if not exists idx_muela_acciones_usuario_estado on public.muela_acciones(usuario_id, estado, created_at desc);
create index if not exists idx_muela_acciones_tenant_fecha on public.muela_acciones(tenant_id, created_at desc);

alter table public.muela_acciones enable row level security;

-- Cada usuario ve y mueve solo sus propuestas (y del mismo consultorio).
drop policy if exists "muela_acciones_select" on public.muela_acciones;
create policy "muela_acciones_select" on public.muela_acciones
  for select to authenticated
  using (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

drop policy if exists "muela_acciones_insert" on public.muela_acciones;
create policy "muela_acciones_insert" on public.muela_acciones
  for insert to authenticated
  with check (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

drop policy if exists "muela_acciones_update" on public.muela_acciones;
create policy "muela_acciones_update" on public.muela_acciones
  for update to authenticated
  using (tenant_id = get_user_tenant_id() and usuario_id = auth.uid())
  with check (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

-- ── Bitácora de uso ───────────────────────────────────────────────
-- Una fila por comando. transcripcion y tools se purgan a los 90 días
-- (pueden contener nombres de pacientes); las métricas se conservan 13 meses.
create table if not exists public.muela_log (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null default get_user_tenant_id() references public.tenants(id) on delete cascade,
  usuario_id     uuid not null default auth.uid(),
  motor          text,                 -- 'simulado' | 'gemini' | ...
  entrada        text,                 -- 'audio' | 'texto'
  transcripcion  text,
  tools          jsonb,
  resultado      text,                 -- 'ok' | 'propuesta' | 'pregunta' | 'rechazado' | 'error'
  error          text,
  latencia_ms    integer,
  tokens_in      integer,
  tokens_out     integer,
  created_at     timestamptz not null default now()
);

create index if not exists idx_muela_log_tenant_fecha on public.muela_log(tenant_id, created_at desc);

alter table public.muela_log enable row level security;

drop policy if exists "muela_log_select" on public.muela_log;
create policy "muela_log_select" on public.muela_log
  for select to authenticated
  using (tenant_id = get_user_tenant_id() and (es_admin() or usuario_id = auth.uid()));

drop policy if exists "muela_log_insert" on public.muela_log;
create policy "muela_log_insert" on public.muela_log
  for insert to authenticated
  with check (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());
