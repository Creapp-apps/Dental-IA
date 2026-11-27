-- Migración 054: contador de intentos de login (arregla finding #5 de la
-- auditoría 2026-11-25). loginAction era un wrapper fino de Supabase Auth sin
-- throttle ni lockout a nivel app, habilitando password spraying online.
-- Esta tabla registra cada login fallido para contar por email e IP en una
-- ventana deslizante. Sólo se accede vía service_role desde la server action.

BEGIN;

CREATE TABLE IF NOT EXISTS public.login_intentos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email_norm TEXT NOT NULL,                -- email normalizado (minúsculas, sin espacios) por la app
    ip TEXT,                                 -- primer IP de x-forwarded-for; null si no se pudo leer
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conteo para el rate-limit por email y por IP dentro de la ventana.
CREATE INDEX IF NOT EXISTS idx_login_intentos_email ON public.login_intentos (email_norm, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_intentos_ip ON public.login_intentos (ip, created_at DESC);

COMMENT ON TABLE public.login_intentos IS
    'Registro de logins fallidos para throttle/lockout del login (migración 054, finding #5). Solo se accede vía service_role desde server actions.';

-- RLS activado SIN policies a propósito: deny-all para anon y authenticated.
-- Estas filas sólo se crean/leen server-side con el cliente admin (service_role,
-- que bypassa RLS). Ningún cliente del browser debe tocarlas.
ALTER TABLE public.login_intentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_intentos FORCE ROW LEVEL SECURITY;

COMMIT;
