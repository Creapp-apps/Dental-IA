-- Rollback de 053: tabla primero, luego el tipo.
DROP TABLE IF EXISTS public.atribucion_leads;
DROP TYPE IF EXISTS estado_funnel;
