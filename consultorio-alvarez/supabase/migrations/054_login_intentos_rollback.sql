-- Rollback de la migración 054: elimina la tabla de intentos de login.
BEGIN;

DROP TABLE IF EXISTS public.login_intentos;

COMMIT;
