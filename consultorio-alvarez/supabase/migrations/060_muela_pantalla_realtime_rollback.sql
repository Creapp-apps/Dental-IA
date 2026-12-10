-- Rollback de la migración 060.
drop policy if exists "muela_pantalla_recibir" on realtime.messages;
drop function if exists public.muela_emitir(text, text, jsonb);
