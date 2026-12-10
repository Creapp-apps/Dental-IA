-- =====================================================
-- 059 — Proteger las columnas de `tenants` que un admin NO debe editar
--
-- Problema: la política `tenants_update` (migración 021) deja a un ADMIN actualizar su fila de
-- `tenants` ENTERA con su propio token, directo contra la API REST, sin pasar por la app. Podía mandar
-- { addon_muela: true } o { addon_google_ads: true } y activarse add-ons pagos, o tocar plan, `activo`,
-- custom_domain, slug, etc. Filtrar en la server action no alcanza: hay que cerrarlo en la base.
--
-- Solución: trigger BEFORE UPDATE. Cuando el que escribe es un usuario de la app (rol `authenticated` o
-- `anon`), solo pueden cambiar las columnas de la lista. `service_role` (panel de superadmin, webhooks,
-- crons), el dueño de la base y las funciones SECURITY DEFINER no pasan por el chequeo.
--
-- La lista es la misma que CAMPOS_TENANT_EDITABLES (src/lib/config/tenant-campos-core.ts) más lo que
-- escribe el panel por otros caminos legítimos (colores/logo desde Mi Web, interruptor de Muela).
-- Si una pantalla nueva necesita editar otra columna, hay que agregarla en AMBOS lugares.
-- =====================================================

create or replace function public.tenants_proteger_columnas()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  editables constant text[] := array[
    -- datos del consultorio
    'nombre', 'descripcion', 'telefono', 'email_contacto', 'direccion', 'ciudad', 'provincia', 'cuit',
    'datos_pago', 'horarios',
    -- reservas online / agenda
    'reserva_web_elige_profesional', 'agenda_sillon_compartido',
    -- promoción
    'promo_activa', 'promo_titulo', 'promo_descripcion', 'promo_condiciones', 'promo_desde', 'promo_hasta', 'promo_imagen_url', 'promo_cta_texto',
    -- receso
    'receso_desde', 'receso_hasta', 'receso_titulo', 'receso_mensaje',
    -- marca (Mi Web sincroniza colores y logo)
    'color_primario', 'color_secundario', 'logo_url',
    -- Muela: solo el interruptor de profesionales, NO el add-on
    'muela_profesionales_agendan',
    -- mantenimiento
    'updated_at'
  ];
  k text;
begin
  -- Solo se restringe a usuarios de la app. service_role, postgres y SECURITY DEFINER pasan.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  for k in select key from jsonb_each(to_jsonb(new)) loop
    if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) and not (k = any (editables)) then
      raise exception 'No tenés permiso para modificar la columna "%" del consultorio.', k
        using errcode = '42501';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists tenants_proteger_columnas on public.tenants;
create trigger tenants_proteger_columnas
  before update on public.tenants
  for each row execute function public.tenants_proteger_columnas();
