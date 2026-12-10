-- =====================================================
-- 060 — Muela: pantalla espejo (Realtime privado por consultorio)
-- Diseño: docs/superpowers/specs/2026-12-09-muela-asistente-voz-design.md §6
--
-- El canal es PRIVADO y se llama `muela:{tenant_id}`.
--  * Recibir: solo usuarios autenticados del MISMO consultorio (política de SELECT sobre realtime.messages).
--  * Enviar: SOLO el servidor, con service_role, a través de `public.muela_emitir`. No hay política de
--    INSERT para `authenticated`, así que ningún navegador (la TV ni los celulares) puede inventar eventos.
--
-- NO se hace `ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY`: ya está activo y ese comando falla
-- (42501) y aborta la migración.
--
-- ⚠ NO desactivar "Allow public access to channels" (Supabase → Realtime → Settings): el resto del panel
--   (alertas, agenda en vivo, bandeja de mensajes) usa canales PÚBLICOS con postgres_changes y dejaría de
--   funcionar. No hace falta: se probó el 2026-12-09 que un suscriptor público anónimo, escuchando el mismo
--   nombre de canal sin `private: true`, NO recibe los eventos emitidos con `private => true`.
-- =====================================================

-- Emisión desde el servidor. SECURITY DEFINER: escribe en realtime.messages como dueño, sin depender de
-- políticas. Solo `service_role` puede ejecutarla. Solo topics `muela:*`.
create or replace function public.muela_emitir(p_topic text, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public, realtime
as $$
begin
  if p_topic is null or p_topic !~ '^muela:[0-9a-f-]{36}$' then
    raise exception 'topic inválido' using errcode = '22023';
  end if;
  perform realtime.send(payload => p_payload, event => p_event, topic => p_topic, private => true);
end;
$$;

revoke all on function public.muela_emitir(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.muela_emitir(text, text, jsonb) to service_role;

-- Recepción: el usuario autenticado solo escucha el canal de SU consultorio.
drop policy if exists "muela_pantalla_recibir" on realtime.messages;
create policy "muela_pantalla_recibir" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast')
    and (select realtime.topic()) = 'muela:' || (select public.get_user_tenant_id())::text
  );
