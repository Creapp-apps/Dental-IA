-- =====================================================
-- 062 — Muela: memoria de conversación (pedido a medias)
--
-- Cuando Muela pregunta algo ("¿cuál Juan Pablo?", "¿para qué tratamiento?"), el servidor recuerda el pedido
-- incompleto para completarlo con la respuesta corta del usuario ("el Caserli", "una limpieza").
--
--  * UNA fila por usuario (clave primaria = usuario_id): un pedido a medias a la vez.
--  * Guarda SOLO lo que dijo el propio usuario y los nombres que Muela le ofreció. Vive 3 minutos.
--  * No se usa para ejecutar nada: completar el pedido termina, como siempre, en una propuesta a confirmar.
--  * Cada usuario ve y mueve solo la suya.
--  * Contiene nombres de pacientes tipeados/dictados: se purga a diario (ver retención).
-- =====================================================

create table if not exists public.muela_conversacion (
  usuario_id   uuid primary key default auth.uid(),
  tenant_id    uuid not null default get_user_tenant_id() references public.tenants(id) on delete cascade,
  herramienta  text not null check (herramienta in ('agendar_turno', 'reprogramar_turno', 'cancelar_turno', 'ver_agenda', 'consultar_disponibilidad', 'mostrar_paciente', 'mostrar_agenda')),
  args         jsonb not null default '{}'::jsonb,
  faltante     text not null check (faltante in ('paciente', 'profesional', 'tratamiento', 'fecha', 'hora', 'fecha_hora', 'turno')),
  opciones     jsonb,
  expira_at    timestamptz not null default (now() + interval '3 minutes'),
  updated_at   timestamptz not null default now()
);

create index if not exists idx_muela_conversacion_expira on public.muela_conversacion(expira_at);

alter table public.muela_conversacion enable row level security;

drop policy if exists "muela_conversacion_select" on public.muela_conversacion;
create policy "muela_conversacion_select" on public.muela_conversacion
  for select to authenticated
  using (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

drop policy if exists "muela_conversacion_insert" on public.muela_conversacion;
create policy "muela_conversacion_insert" on public.muela_conversacion
  for insert to authenticated
  with check (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

drop policy if exists "muela_conversacion_update" on public.muela_conversacion;
create policy "muela_conversacion_update" on public.muela_conversacion
  for update to authenticated
  using (tenant_id = get_user_tenant_id() and usuario_id = auth.uid())
  with check (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());

drop policy if exists "muela_conversacion_delete" on public.muela_conversacion;
create policy "muela_conversacion_delete" on public.muela_conversacion
  for delete to authenticated
  using (tenant_id = get_user_tenant_id() and usuario_id = auth.uid());
