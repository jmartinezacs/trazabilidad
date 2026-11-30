-- =====================================================================
-- Trazabilidad de materia prima v2 · base en el proyecto compartido (domumnsezocubigfqwry).
-- Traslado del proyecto propio «Trazabilidad de materia prima» (xtjkvakezgujoqhyibau, 60 migraciones
-- 001–060) al proyecto del ecosistema Pet's Table. SOLO crea objetos con sufijo _traz (y el bucket
-- avatares_traz). No modifica tablas ni funciones de otras apps.
-- Reglas de negocio idénticas a la versión 1 (FIFO por caducidad, borradores, confirmación del
-- supervisor, conos, mermas y reingresos). Cambios de estructura:
--   · usuarios_traz reemplaza a usuarios_trazabilidad + perfiles_trazabilidad + roles_pendientes:
--     rol Administrador | Almacén | Supervisor | Consulta (el acceso se reconoce por el correo).
--   · las escrituras de planes, mermas, reingresos y confirmaciones pasan por funciones (antes
--     eran INSERT/UPDATE directos con RLS); los catálogos siguen por RLS (solo Almacén).
--   · bitácora (bitacora_traz) y el cron de conos corregido (el de la v1 fallaba desde el 17-ago-2026
--     porque consultaba la tabla inexistente plan_produccion).
-- =====================================================================

-- 1. Usuarios ------------------------------------------------------------------------
create table public.usuarios_traz (
  id uuid primary key default gen_random_uuid(),
  correo text not null unique check (correo = lower(btrim(correo)) and correo ~ '^[^@\s]+@[^@\s]+$'),
  nombre text not null check (char_length(btrim(nombre)) between 2 and 120),
  puesto text check (puesto is null or char_length(btrim(puesto)) between 2 and 80),
  area text check (area is null or char_length(btrim(area)) between 2 and 60),
  rol text not null default 'Consulta' check (rol in ('Administrador', 'Almacén', 'Supervisor', 'Consulta')),
  activo boolean not null default true,
  oculto boolean not null default false,
  foto_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.usuarios_traz enable row level security;

create or replace function public.correo_sesion_traz()
returns text language sql stable set search_path to ''
as $f$ select lower(coalesce((select auth.jwt()) ->> 'email', '')) $f$;

create or replace function public.yo_traz()
returns uuid language sql stable security definer set search_path to ''
as $f$ select u.id from public.usuarios_traz u where u.correo = public.correo_sesion_traz() and u.activo and not u.oculto $f$;

create or replace function public.rol_traz()
returns text language sql stable security definer set search_path to ''
as $f$ select u.rol from public.usuarios_traz u where u.correo = public.correo_sesion_traz() and u.activo and not u.oculto $f$;

create or replace function public.es_admin_traz()
returns boolean language sql stable security definer set search_path to ''
as $f$ select coalesce(public.rol_traz() = 'Administrador', false) $f$;

create or replace function public.perfil_traz()
returns setof public.usuarios_traz language sql stable security definer set search_path to ''
as $f$ select u.* from public.usuarios_traz u where u.correo = public.correo_sesion_traz() and not u.oculto $f$;

-- Fecha de hoy en la Ciudad de México
create or replace function public.hoy_traz()
returns date language sql stable set search_path to ''
as $f$ select (now() at time zone 'America/Mexico_City')::date $f$;

create policy "usuarios_traz lee" on public.usuarios_traz for select to authenticated using ((select public.yo_traz()) is not null);

-- Siempre debe quedar un Administrador activo; nadie cambia su propio rol ni se desactiva
create or replace function public.validar_usuario_traz()
returns trigger language plpgsql security definer set search_path to ''
as $f$
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') and old.activo and not old.oculto and old.rol = 'Administrador'
     and (tg_op = 'DELETE' or not new.activo or new.oculto or new.rol <> 'Administrador')
     and not exists (select 1 from public.usuarios_traz u where u.id <> old.id and u.activo and not u.oculto and u.rol = 'Administrador') then
    raise exception 'Debe quedar al menos un Administrador activo.';
  end if;
  if tg_op = 'UPDATE' and old.id = public.yo_traz() and (new.rol <> old.rol or not new.activo or new.oculto) then
    raise exception 'No puedes cambiar tu propio rol ni desactivarte.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.correo := lower(btrim(new.correo));
  new.nombre := btrim(new.nombre);
  new.updated_at := now();
  return new;
end $f$;
create trigger trg_usuarios_traz_validar before insert or update or delete on public.usuarios_traz
  for each row execute function public.validar_usuario_traz();

-- 2. Catálogos -----------------------------------------------------------------------
create table public.materias_traz (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null,
  unidad_medida text not null check (unidad_medida in ('kg', 'g', 'l', 'ml', 'pza')),
  created_at timestamptz not null default now()
);

create table public.proveedores_traz (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nombre text not null unique,
  created_at timestamptz not null default now()
);

create table public.recetas_traz (
  id uuid primary key default gen_random_uuid(),
  nombre_producto text not null,
  color text,
  created_at timestamptz not null default now()
);

create table public.receta_detalle_traz (
  id uuid primary key default gen_random_uuid(),
  receta_id uuid not null references public.recetas_traz (id),
  materia_prima_id uuid not null references public.materias_traz (id),
  cantidad_requerida numeric not null check (cantidad_requerida > 0),
  created_at timestamptz not null default now(),
  unique (receta_id, materia_prima_id)
);

create table public.conos_traz (
  id uuid primary key default gen_random_uuid(),
  numero text not null unique,
  disponible boolean not null default true,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

-- 3. Recepciones, lotes y movimientos ------------------------------------------------------
create table public.recepciones_traz (
  id uuid primary key default gen_random_uuid(),
  fecha date not null default public.hoy_traz(),
  proveedor_id uuid references public.proveedores_traz (id),
  registrado_por uuid references public.usuarios_traz (id),
  created_at timestamptz not null default now()
);

create table public.lotes_traz (
  id uuid primary key default gen_random_uuid(),
  recepcion_id uuid not null references public.recepciones_traz (id),
  materia_prima_id uuid not null references public.materias_traz (id),
  lote_proveedor text,
  cantidad_recibida numeric not null check (cantidad_recibida > 0),
  lote_interno text,
  color_etiqueta text check (color_etiqueta is null or color_etiqueta in ('Rojo', 'Azul', 'Verde', 'Amarillo', 'Naranja', 'Morado', 'Negro', 'Café')),
  retenido boolean not null default false,
  fecha_caducidad date,
  created_at timestamptz not null default now()
);
create index lotes_traz_materia_idx on public.lotes_traz (materia_prima_id);
create index lotes_traz_recepcion_idx on public.lotes_traz (recepcion_id);

create table public.movimientos_traz (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('entrada', 'salida', 'merma', 'reingreso')),
  lote_id uuid not null references public.lotes_traz (id),
  cantidad numeric not null check (cantidad > 0),
  referencia text,
  fecha timestamptz not null default now()
);
create index movimientos_traz_lote_idx on public.movimientos_traz (lote_id);
create index movimientos_traz_tipo_idx on public.movimientos_traz (tipo);

create table public.mermas_traz (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes_traz (id),
  cantidad numeric not null check (cantidad > 0),
  motivo text,
  fecha date not null default public.hoy_traz(),
  registrado_por uuid references public.usuarios_traz (id),
  created_at timestamptz not null default now()
);

-- 4. Plan de producción y asignaciones -----------------------------------------------------
create table public.planes_traz (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  receta_id uuid not null references public.recetas_traz (id),
  batches_planeados integer not null check (batches_planeados > 0),
  batches_realizados integer,
  estatus_abastecimiento text not null default 'Sin generar' check (estatus_abastecimiento in ('Sin generar', 'Completo', 'Incompleto')),
  creado_por uuid references public.usuarios_traz (id),
  created_at timestamptz not null default now()
);
create index planes_traz_fecha_idx on public.planes_traz (fecha);
create index planes_traz_estatus_idx on public.planes_traz (estatus_abastecimiento);

create table public.asignaciones_traz (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.planes_traz (id),
  materia_prima_id uuid not null references public.materias_traz (id),
  lote_id uuid not null references public.lotes_traz (id),
  batch_inicio integer not null check (batch_inicio > 0),
  batch_fin integer not null,
  cantidad_asignada numeric not null check (cantidad_asignada > 0),
  cono_id uuid references public.conos_traz (id),
  cantidad_confirmada numeric,
  cono_verificado boolean,
  estatus text not null default 'Pendiente' check (estatus in ('Borrador', 'Pendiente', 'Confirmado', 'Con discrepancia', 'Cancelado', 'No verificada')),
  confirmado_por uuid references public.usuarios_traz (id),
  fecha_confirmacion timestamptz,
  created_at timestamptz not null default now(),
  check (batch_fin >= batch_inicio)
);
create index asignaciones_traz_plan_idx on public.asignaciones_traz (plan_id);
create index asignaciones_traz_lote_idx on public.asignaciones_traz (lote_id);
create index asignaciones_traz_mp_idx on public.asignaciones_traz (materia_prima_id);
create index asignaciones_traz_estatus_idx on public.asignaciones_traz (estatus);
create index asignaciones_traz_cono_idx on public.asignaciones_traz (cono_id);

create table public.reingresos_traz (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.lotes_traz (id),
  asignacion_id uuid references public.asignaciones_traz (id),
  cantidad numeric not null check (cantidad > 0),
  motivo text,
  fecha date not null default public.hoy_traz(),
  registrado_por uuid references public.usuarios_traz (id),
  created_at timestamptz not null default now()
);
create index reingresos_traz_lote_idx on public.reingresos_traz (lote_id);
create index mermas_traz_lote_idx on public.mermas_traz (lote_id);
create index recepciones_traz_fecha_idx on public.recepciones_traz (fecha);
create index receta_detalle_traz_mp_idx on public.receta_detalle_traz (materia_prima_id);

-- 5. Vistas de disponible (security_invoker: respetan el RLS de quien consulta) ----------------
create view public.disponible_lote_traz with (security_invoker = true) as
select l.id as lote_id, l.materia_prima_id,
       l.cantidad_recibida
       + coalesce(sum(case when m.tipo = 'reingreso' then m.cantidad else 0 end), 0)
       - coalesce(sum(case when m.tipo = 'salida' then m.cantidad else 0 end), 0)
       - coalesce(sum(case when m.tipo = 'merma' then m.cantidad else 0 end), 0) as disponible
  from public.lotes_traz l left join public.movimientos_traz m on m.lote_id = l.id
 group by l.id, l.materia_prima_id, l.cantidad_recibida;

-- Disponible menos lo reservado por propuestas en borrador (sin confirmar) de cualquier plan
create view public.disponible_real_lote_traz with (security_invoker = true) as
select d.lote_id, d.materia_prima_id, d.disponible as disponible_bruto,
       coalesce(b.reservado, 0) as reservado_borrador, d.disponible - coalesce(b.reservado, 0) as disponible_real
  from public.disponible_lote_traz d
  left join (select a.lote_id, sum(a.cantidad_asignada) as reservado from public.asignaciones_traz a
              where a.estatus = 'Borrador' group by a.lote_id) b on b.lote_id = d.lote_id;

create view public.abastecimiento_faltante_traz with (security_invoker = true) as
select p.id as plan_id, p.fecha, rd.materia_prima_id, p.batches_planeados,
       coalesce(max(a.batch_fin) filter (where a.estatus <> 'Cancelado'), 0) as batch_cubierto_hasta,
       rd.cantidad_requerida * p.batches_planeados - coalesce(sum(a.cantidad_asignada) filter (where a.estatus <> 'Cancelado'), 0) as cantidad_faltante
  from public.planes_traz p
  join public.receta_detalle_traz rd on rd.receta_id = p.receta_id
  left join public.asignaciones_traz a on a.plan_id = p.id and a.materia_prima_id = rd.materia_prima_id
 where p.estatus_abastecimiento = 'Incompleto'
 group by p.id, p.fecha, rd.materia_prima_id, p.batches_planeados, rd.cantidad_requerida
having coalesce(max(a.batch_fin) filter (where a.estatus <> 'Cancelado'), 0) < p.batches_planeados;

-- 6. Motor de abastecimiento (FIFO por caducidad) --------------------------------------------
-- Reparte cada insumo de la receta entre los lotes sin retener, del que caduca primero al último.
-- Las filas nuevas quedan en Borrador (reservan, no descuentan). p_ignorar_fecha: el botón manual
-- sí genera planes de fecha pasada; los reajustes automáticos no tocan planes vencidos.
create or replace function public.asignar_fifo_traz(p_plan_id uuid, p_ignorar_fecha boolean default false)
returns void language plpgsql security definer set search_path to public
as $f$
declare
  v_plan record; v_rd record; v_lote_id uuid; v_disp numeric;
  v_total_necesario numeric; v_total_asignado numeric; v_restante numeric; v_qty numeric;
  v_batch_inicio int; v_batch_fin int; v_todos_completos boolean := true;
begin
  select * into v_plan from planes_traz where id = p_plan_id for update;
  if not found then return; end if;
  if not p_ignorar_fecha and v_plan.fecha < hoy_traz() then return; end if;

  for v_rd in select * from receta_detalle_traz where receta_id = v_plan.receta_id loop
    select coalesce(sum(case when estatus in ('Confirmado', 'Con discrepancia') then cantidad_confirmada else cantidad_asignada end), 0)
      into v_total_asignado
      from asignaciones_traz
     where plan_id = p_plan_id and materia_prima_id = v_rd.materia_prima_id and estatus <> 'Cancelado';

    v_total_necesario := v_rd.cantidad_requerida * v_plan.batches_planeados;
    v_restante := v_total_necesario - v_total_asignado;
    if v_restante <= 0 then continue; end if;

    for v_lote_id in
      select l.id from lotes_traz l
       where l.materia_prima_id = v_rd.materia_prima_id and l.retenido = false
       order by l.fecha_caducidad asc nulls last, l.created_at asc
       for update of l
    loop
      exit when v_restante <= 0;
      select d.disponible - coalesce((select sum(a.cantidad_asignada) from asignaciones_traz a
                                       where a.lote_id = v_lote_id and a.estatus = 'Borrador' and a.plan_id <> p_plan_id), 0)
        into v_disp
        from disponible_lote_traz d where d.lote_id = v_lote_id;
      if coalesce(v_disp, 0) <= 0 then continue; end if;

      v_qty := least(v_disp, v_restante);
      v_batch_inicio := floor(v_total_asignado / v_rd.cantidad_requerida) + 1;
      v_total_asignado := v_total_asignado + v_qty;
      v_batch_fin := ceil(v_total_asignado / v_rd.cantidad_requerida);

      insert into asignaciones_traz (plan_id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, cono_id, estatus)
      values (p_plan_id, v_rd.materia_prima_id, v_lote_id, v_batch_inicio, v_batch_fin, v_qty, null, 'Borrador');

      v_restante := v_restante - v_qty;
    end loop;
    if v_restante > 0 then v_todos_completos := false; end if;
  end loop;

  update planes_traz set estatus_abastecimiento = case when v_todos_completos then 'Completo' else 'Incompleto' end
   where id = p_plan_id;
end $f$;

create or replace function public.recalcular_estatus_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_incompleto boolean;
begin
  select exists (select 1 from abastecimiento_faltante_traz where plan_id = p_plan_id) into v_incompleto;
  update planes_traz set estatus_abastecimiento = case when v_incompleto then 'Incompleto' else 'Completo' end where id = p_plan_id;
end $f$;

-- 7. Disparadores ---------------------------------------------------------------------------
-- Lote interno: código MP + código proveedor + fecha (DDMMAA) + consecutivo del día. Ej. CRC-BAC-190826-1
create or replace function public.lote_interno_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_codigo_mp text; v_codigo_prov text; v_proveedor_id uuid; v_fecha date; v_secuencia int;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  select codigo into v_codigo_mp from materias_traz where id = new.materia_prima_id;
  select p.codigo, r.proveedor_id, r.fecha into v_codigo_prov, v_proveedor_id, v_fecha
    from recepciones_traz r join proveedores_traz p on p.id = r.proveedor_id where r.id = new.recepcion_id;
  select count(*) + 1 into v_secuencia
    from lotes_traz l join recepciones_traz r on r.id = l.recepcion_id
   where l.materia_prima_id = new.materia_prima_id and r.proveedor_id = v_proveedor_id and r.fecha = v_fecha;
  new.lote_interno := v_codigo_mp || '-' || v_codigo_prov || '-' || to_char(v_fecha, 'DDMMYY') || '-' || v_secuencia;
  return new;
end $f$;
create trigger trg_lotes_traz_interno before insert on public.lotes_traz for each row execute function public.lote_interno_traz();

-- Entrada al inventario y reabasto de planes incompletos que usan esa materia prima
create or replace function public.lotes_despues_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_plan record;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('entrada', new.id, new.cantidad_recibida, new.recepcion_id::text);
  for v_plan in
    select p.id from planes_traz p join receta_detalle_traz rd on rd.receta_id = p.receta_id
     where p.estatus_abastecimiento = 'Incompleto' and p.fecha >= hoy_traz() and rd.materia_prima_id = new.materia_prima_id
     order by p.fecha asc
  loop
    perform asignar_fifo_traz(v_plan.id);
  end loop;
  return new;
end $f$;
create trigger trg_lotes_traz_despues after insert on public.lotes_traz for each row execute function public.lotes_despues_traz();

create or replace function public.mermas_despues_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('merma', new.lote_id, new.cantidad, new.id::text);
  return new;
end $f$;
create trigger trg_mermas_traz_despues after insert on public.mermas_traz for each row execute function public.mermas_despues_traz();

create or replace function public.reingresos_despues_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_mp_id uuid; v_plan record;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', new.lote_id, new.cantidad, new.id::text);
  select materia_prima_id into v_mp_id from lotes_traz where id = new.lote_id;
  for v_plan in
    select p.id from planes_traz p join receta_detalle_traz rd on rd.receta_id = p.receta_id
     where p.estatus_abastecimiento = 'Incompleto' and p.fecha >= hoy_traz() and rd.materia_prima_id = v_mp_id
     order by p.fecha asc
  loop
    perform asignar_fifo_traz(v_plan.id);
  end loop;
  return new;
end $f$;
create trigger trg_reingresos_traz_despues after insert on public.reingresos_traz for each row execute function public.reingresos_despues_traz();

-- Ningún lote queda en negativo
create or replace function public.validar_stock_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_disponible numeric;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  if new.tipo in ('salida', 'merma') then
    select disponible into v_disponible from disponible_lote_traz where lote_id = new.lote_id;
    if coalesce(v_disponible, 0) < new.cantidad then
      raise exception 'Movimiento rechazado: la cantidad (%) excede el disponible (%) del lote.', new.cantidad, coalesce(v_disponible, 0);
    end if;
  end if;
  return new;
end $f$;
create trigger trg_movimientos_traz_validar before insert on public.movimientos_traz for each row execute function public.validar_stock_traz();

-- Confirmación del supervisor: estatus, fecha y quién; la diferencia regresa al lote y se reabastece
create or replace function public.asignacion_antes_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  if old.cantidad_confirmada is null and new.cantidad_confirmada is not null then
    new.estatus := case when new.cono_verificado is false or new.cantidad_confirmada <> new.cantidad_asignada then 'Con discrepancia' else 'Confirmado' end;
    new.fecha_confirmacion := now();
    if new.confirmado_por is null then new.confirmado_por := yo_traz(); end if;
  end if;
  return new;
end $f$;
create trigger trg_asignaciones_traz_antes before update on public.asignaciones_traz for each row execute function public.asignacion_antes_traz();

create or replace function public.asignacion_despues_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_faltante numeric;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return null; end if;
  if old.cantidad_confirmada is null and new.cantidad_confirmada is not null then
    v_faltante := new.cantidad_asignada - new.cantidad_confirmada;
    if v_faltante > 0 then
      insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', new.lote_id, v_faltante, new.id::text);
      perform asignar_fifo_traz(new.plan_id);
    end if;
  end if;
  return null;
end $f$;
create trigger trg_asignaciones_traz_despues after update on public.asignaciones_traz for each row execute function public.asignacion_despues_traz();

-- Cambio de batches: si baja, cancela o recorta lo que sobra (nunca lo confirmado); si sube, reabastece
create or replace function public.plan_batches_traz()
returns trigger language plpgsql security definer set search_path to public
as $f$
declare v_max_confirmado int; v_row record; v_cant_req numeric; v_mantener numeric; v_exceso numeric;
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return new; end if;
  if new.batches_planeados = old.batches_planeados then return new; end if;
  if new.batches_planeados < old.batches_planeados then
    select coalesce(max(batch_fin), 0) into v_max_confirmado from asignaciones_traz where plan_id = new.id and estatus = 'Confirmado';
    if new.batches_planeados < v_max_confirmado then
      raise exception 'No se puede reducir el plan por debajo de lo ya confirmado (% batches).', v_max_confirmado;
    end if;
    for v_row in
      select id, lote_id, cantidad_asignada, batch_inicio, batch_fin, materia_prima_id, estatus from asignaciones_traz
       where plan_id = new.id and estatus in ('Pendiente', 'Borrador') and batch_fin > new.batches_planeados
    loop
      if v_row.batch_inicio > new.batches_planeados then
        if v_row.estatus = 'Pendiente' then
          insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', v_row.lote_id, v_row.cantidad_asignada, v_row.id::text);
        end if;
        update asignaciones_traz set estatus = 'Cancelado' where id = v_row.id;
      else
        select cantidad_requerida into v_cant_req from receta_detalle_traz where receta_id = new.receta_id and materia_prima_id = v_row.materia_prima_id;
        v_mantener := (new.batches_planeados - v_row.batch_inicio + 1) * v_cant_req;
        v_exceso := v_row.cantidad_asignada - v_mantener;
        if v_exceso > 0 then
          if v_row.estatus = 'Pendiente' then
            insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', v_row.lote_id, v_exceso, v_row.id::text);
          end if;
          update asignaciones_traz set cantidad_asignada = v_mantener, batch_fin = new.batches_planeados where id = v_row.id;
        end if;
      end if;
    end loop;
    perform recalcular_estatus_traz(new.id);
  else
    perform asignar_fifo_traz(new.id);
  end if;
  return new;
end $f$;
create trigger trg_planes_traz_batches after update of batches_planeados on public.planes_traz for each row execute function public.plan_batches_traz();

-- 8. Funciones de la app (rol de quien llama) -------------------------------------------------
create or replace function public.exigir_rol_traz(p_rol text, p_que text)
returns void language plpgsql stable security definer set search_path to public
as $f$
begin
  if coalesce(rol_traz(), '') <> p_rol then
    raise exception 'Solo % puede %.', case p_rol when 'Almacén' then 'Almacén' when 'Supervisor' then 'un Supervisor' else p_rol end, p_que using errcode = '42501';
  end if;
end $f$;

-- Recepciones
create or replace function public.crear_recepcion_traz(p_fecha date, p_proveedor_id uuid, p_lotes jsonb)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_recepcion_id uuid; v_lote jsonb;
begin
  perform exigir_rol_traz('Almacén', 'registrar recepciones');
  if jsonb_typeof(p_lotes) <> 'array' or jsonb_array_length(p_lotes) = 0 then raise exception 'La recepción necesita al menos un lote.'; end if;
  insert into recepciones_traz (fecha, proveedor_id, registrado_por) values (p_fecha, p_proveedor_id, yo_traz()) returning id into v_recepcion_id;
  for v_lote in select * from jsonb_array_elements(p_lotes) loop
    insert into lotes_traz (recepcion_id, materia_prima_id, lote_proveedor, cantidad_recibida, color_etiqueta, fecha_caducidad)
    values (v_recepcion_id, (v_lote ->> 'materia_prima_id')::uuid, nullif(btrim(v_lote ->> 'lote_proveedor'), ''), (v_lote ->> 'cantidad_recibida')::numeric,
            nullif(v_lote ->> 'color_etiqueta', ''), nullif(v_lote ->> 'fecha_caducidad', '')::date);
  end loop;
  return v_recepcion_id;
end $f$;

create or replace function public.editar_recepcion_traz(p_recepcion_id uuid, p_fecha date, p_proveedor_id uuid, p_lotes jsonb)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_lote jsonb;
begin
  perform exigir_rol_traz('Almacén', 'editar una recepción');
  if jsonb_typeof(p_lotes) <> 'array' or jsonb_array_length(p_lotes) = 0 then raise exception 'La recepción necesita al menos un lote.'; end if;
  if exists (select 1 from lotes_traz l join movimientos_traz m on m.lote_id = l.id where l.recepcion_id = p_recepcion_id and m.tipo <> 'entrada') then
    raise exception 'No se puede editar: al menos uno de estos lotes ya tiene movimientos.';
  end if;
  if exists (select 1 from asignaciones_traz a join lotes_traz l on l.id = a.lote_id where l.recepcion_id = p_recepcion_id) then
    raise exception 'No se puede editar: al menos uno de estos lotes ya tiene una asignación de abastecimiento (aunque esté sin confirmar).';
  end if;
  delete from movimientos_traz where lote_id in (select id from lotes_traz where recepcion_id = p_recepcion_id);
  delete from lotes_traz where recepcion_id = p_recepcion_id;
  update recepciones_traz set fecha = p_fecha, proveedor_id = p_proveedor_id where id = p_recepcion_id;
  for v_lote in select * from jsonb_array_elements(p_lotes) loop
    insert into lotes_traz (recepcion_id, materia_prima_id, lote_proveedor, cantidad_recibida, color_etiqueta, fecha_caducidad)
    values (p_recepcion_id, (v_lote ->> 'materia_prima_id')::uuid, nullif(btrim(v_lote ->> 'lote_proveedor'), ''), (v_lote ->> 'cantidad_recibida')::numeric,
            nullif(v_lote ->> 'color_etiqueta', ''), nullif(v_lote ->> 'fecha_caducidad', '')::date);
  end loop;
end $f$;

create or replace function public.eliminar_recepcion_traz(p_recepcion_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
begin
  perform exigir_rol_traz('Almacén', 'eliminar una recepción');
  if not exists (select 1 from recepciones_traz where id = p_recepcion_id) then raise exception 'Recepción no encontrada.'; end if;
  if exists (select 1 from lotes_traz l join movimientos_traz m on m.lote_id = l.id where l.recepcion_id = p_recepcion_id and m.tipo <> 'entrada') then
    raise exception 'No se puede eliminar: al menos uno de estos lotes ya tiene movimientos (salida, merma o reingreso).';
  end if;
  if exists (select 1 from asignaciones_traz a join lotes_traz l on l.id = a.lote_id where l.recepcion_id = p_recepcion_id) then
    raise exception 'No se puede eliminar: al menos uno de estos lotes ya tiene una asignación de abastecimiento (aunque esté sin confirmar).';
  end if;
  delete from movimientos_traz where lote_id in (select id from lotes_traz where recepcion_id = p_recepcion_id);
  delete from lotes_traz where recepcion_id = p_recepcion_id;
  delete from recepciones_traz where id = p_recepcion_id;
end $f$;

create or replace function public.retencion_lote_traz(p_lote_id uuid, p_retenido boolean)
returns void language plpgsql security definer set search_path to public
as $f$
begin
  perform exigir_rol_traz('Almacén', 'retener o liberar un lote');
  update lotes_traz set retenido = p_retenido where id = p_lote_id;
end $f$;

-- Mermas y reingresos
create or replace function public.registrar_merma_traz(p_lote_id uuid, p_cantidad numeric, p_motivo text, p_fecha date)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_id uuid;
begin
  perform exigir_rol_traz('Almacén', 'registrar mermas');
  if coalesce(p_cantidad, 0) <= 0 then raise exception 'La cantidad debe ser mayor a cero.'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Especifica el motivo.'; end if;
  insert into mermas_traz (lote_id, cantidad, motivo, fecha, registrado_por)
  values (p_lote_id, p_cantidad, left(btrim(p_motivo), 300), coalesce(p_fecha, hoy_traz()), yo_traz()) returning id into v_id;
  return v_id;
end $f$;

create or replace function public.registrar_reingreso_traz(p_lote_id uuid, p_cantidad numeric, p_motivo text, p_fecha date)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_id uuid;
begin
  perform exigir_rol_traz('Almacén', 'registrar reingresos');
  if coalesce(p_cantidad, 0) <= 0 then raise exception 'La cantidad debe ser mayor a cero.'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Especifica el motivo.'; end if;
  insert into reingresos_traz (lote_id, cantidad, motivo, fecha, registrado_por)
  values (p_lote_id, p_cantidad, left(btrim(p_motivo), 300), coalesce(p_fecha, hoy_traz()), yo_traz()) returning id into v_id;
  return v_id;
end $f$;

-- Recetas (cualquier usuario activo, como en la v1)
create or replace function public.crear_receta_traz(p_nombre text, p_color text, p_detalle jsonb)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_receta_id uuid; v_item jsonb;
begin
  if yo_traz() is null then raise exception 'Sin acceso a Trazabilidad.' using errcode = '42501'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Falta el nombre de la receta.'; end if;
  if jsonb_typeof(p_detalle) <> 'array' or jsonb_array_length(p_detalle) = 0 then raise exception 'La receta necesita al menos un insumo.'; end if;
  insert into recetas_traz (nombre_producto, color) values (btrim(p_nombre), p_color) returning id into v_receta_id;
  for v_item in select * from jsonb_array_elements(p_detalle) loop
    insert into receta_detalle_traz (receta_id, materia_prima_id, cantidad_requerida)
    values (v_receta_id, (v_item ->> 'materia_prima_id')::uuid, (v_item ->> 'cantidad_requerida')::numeric);
  end loop;
  return v_receta_id;
end $f$;

create or replace function public.actualizar_receta_traz(p_receta_id uuid, p_nombre text, p_color text, p_detalle jsonb)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_item jsonb;
begin
  if yo_traz() is null then raise exception 'Sin acceso a Trazabilidad.' using errcode = '42501'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'Falta el nombre de la receta.'; end if;
  if jsonb_typeof(p_detalle) <> 'array' or jsonb_array_length(p_detalle) = 0 then raise exception 'La receta necesita al menos un insumo.'; end if;
  update recetas_traz set nombre_producto = btrim(p_nombre), color = p_color where id = p_receta_id;
  delete from receta_detalle_traz where receta_id = p_receta_id;
  for v_item in select * from jsonb_array_elements(p_detalle) loop
    insert into receta_detalle_traz (receta_id, materia_prima_id, cantidad_requerida)
    values (p_receta_id, (v_item ->> 'materia_prima_id')::uuid, (v_item ->> 'cantidad_requerida')::numeric);
  end loop;
end $f$;

-- Plan de producción (Almacén crea, edita batches y elimina)
create or replace function public.crear_plan_traz(p_fecha date, p_receta_id uuid, p_batches integer)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_id uuid;
begin
  perform exigir_rol_traz('Almacén', 'crear planes de producción');
  if p_fecha is null or p_receta_id is null or coalesce(p_batches, 0) <= 0 then raise exception 'Falta receta, fecha o un número de batches válido.'; end if;
  insert into planes_traz (fecha, receta_id, batches_planeados, creado_por) values (p_fecha, p_receta_id, p_batches, yo_traz()) returning id into v_id;
  return v_id;
end $f$;

create or replace function public.editar_plan_traz(p_plan_id uuid, p_batches integer)
returns void language plpgsql security definer set search_path to public
as $f$
begin
  perform exigir_rol_traz('Almacén', 'modificar los batches planeados');
  if coalesce(p_batches, 0) <= 0 then raise exception 'Ingresa un número de batches válido.'; end if;
  update planes_traz set batches_planeados = p_batches where id = p_plan_id;
  if not found then raise exception 'Plan no encontrado.'; end if;
end $f$;

create or replace function public.eliminar_plan_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_confirmados int; v_row record;
begin
  perform exigir_rol_traz('Almacén', 'eliminar un plan de producción');
  select count(*) into v_confirmados from asignaciones_traz where plan_id = p_plan_id and estatus in ('Confirmado', 'Con discrepancia');
  if v_confirmados > 0 then raise exception 'No se puede eliminar: ya hay % asignación(es) confirmada(s) en este plan.', v_confirmados; end if;
  for v_row in select id, lote_id, cantidad_asignada from asignaciones_traz where plan_id = p_plan_id and estatus = 'Pendiente' loop
    insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', v_row.lote_id, v_row.cantidad_asignada, v_row.id::text);
  end loop;
  update conos_traz set disponible = true where id in (select cono_id from asignaciones_traz where plan_id = p_plan_id and cono_id is not null);
  -- Los reingresos registrados a mano que apunten a estas asignaciones se desligan (se conservan)
  update reingresos_traz set asignacion_id = null where asignacion_id in (select id from asignaciones_traz where plan_id = p_plan_id);
  delete from asignaciones_traz where plan_id = p_plan_id;
  delete from planes_traz where id = p_plan_id;
end $f$;

-- Abastecimiento
create or replace function public.generar_abastecimiento_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
begin
  perform exigir_rol_traz('Almacén', 'generar el abastecimiento');
  perform asignar_fifo_traz(p_plan_id, true);
end $f$;

create or replace function public.agregar_lote_abasto_traz(p_plan_id uuid, p_materia_prima_id uuid, p_lote_id uuid, p_cantidad numeric, p_cono_id uuid default null)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_plan record; v_rd record; v_disp numeric; v_total_asignado numeric; v_batch_inicio int; v_batch_fin int;
begin
  perform exigir_rol_traz('Almacén', 'modificar el abastecimiento');
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad debe ser mayor a cero.'; end if;
  select * into v_plan from planes_traz where id = p_plan_id for update;
  if not found then raise exception 'Plan no encontrado.'; end if;
  select * into v_rd from receta_detalle_traz where receta_id = v_plan.receta_id and materia_prima_id = p_materia_prima_id;
  if not found then raise exception 'Esa materia prima no pertenece a la receta de este plan.'; end if;
  if not exists (select 1 from lotes_traz where id = p_lote_id and materia_prima_id = p_materia_prima_id and retenido = false) then
    raise exception 'Ese lote no es válido para esta materia prima, o está retenido.';
  end if;
  select disponible_real into v_disp from disponible_real_lote_traz where lote_id = p_lote_id;
  if coalesce(v_disp, 0) < p_cantidad then
    raise exception 'El lote elegido no tiene suficiente disponible considerando otros abastecimientos pendientes (disponible real: %).', coalesce(v_disp, 0);
  end if;
  if p_cono_id is not null and not exists (select 1 from conos_traz where id = p_cono_id and disponible and activo) then
    raise exception 'Ese cono no está disponible.';
  end if;
  select coalesce(sum(case when estatus in ('Confirmado', 'Con discrepancia') then cantidad_confirmada else cantidad_asignada end), 0) into v_total_asignado
    from asignaciones_traz where plan_id = p_plan_id and materia_prima_id = p_materia_prima_id and estatus <> 'Cancelado';
  v_batch_inicio := floor(v_total_asignado / v_rd.cantidad_requerida) + 1;
  v_batch_fin := ceil((v_total_asignado + p_cantidad) / v_rd.cantidad_requerida);
  insert into asignaciones_traz (plan_id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, cono_id, estatus)
  values (p_plan_id, p_materia_prima_id, p_lote_id, v_batch_inicio, v_batch_fin, p_cantidad, p_cono_id, 'Borrador');
  if p_cono_id is not null then update conos_traz set disponible = false where id = p_cono_id; end if;
  if not exists (
    select 1 from receta_detalle_traz rd where rd.receta_id = v_plan.receta_id
       and coalesce((select sum(a.cantidad_asignada) from asignaciones_traz a
                      where a.plan_id = p_plan_id and a.materia_prima_id = rd.materia_prima_id and a.estatus <> 'Cancelado'), 0)
           < rd.cantidad_requerida * v_plan.batches_planeados - 0.001) then
    update planes_traz set estatus_abastecimiento = 'Completo' where id = p_plan_id;
  end if;
end $f$;

create or replace function public.editar_asignacion_traz(p_asignacion_id uuid, p_nueva_cantidad numeric default null, p_nuevo_cono_id uuid default null)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_row record; v_disp numeric;
begin
  perform exigir_rol_traz('Almacén', 'editar una asignación');
  select * into v_row from asignaciones_traz where id = p_asignacion_id for update;
  if not found then raise exception 'Asignación no encontrada.'; end if;
  if v_row.estatus <> 'Borrador' then raise exception 'Solo se pueden editar propuestas de abastecimiento todavía sin confirmar.'; end if;
  if p_nueva_cantidad is not null and p_nueva_cantidad <> v_row.cantidad_asignada then
    if p_nueva_cantidad <= 0 then raise exception 'La cantidad debe ser mayor a cero — usa Eliminar si ya no se va a usar este lote.'; end if;
    select d.disponible - coalesce((select sum(a.cantidad_asignada) from asignaciones_traz a
                                     where a.lote_id = v_row.lote_id and a.estatus = 'Borrador' and a.id <> p_asignacion_id), 0)
      into v_disp from disponible_lote_traz d where d.lote_id = v_row.lote_id;
    if coalesce(v_disp, 0) < p_nueva_cantidad then
      raise exception 'Ese lote no alcanza para esa cantidad — como máximo puedes poner % (considerando lo que ya reservan otros abastecimientos pendientes de este mismo lote).', coalesce(v_disp, 0);
    end if;
    update asignaciones_traz set cantidad_asignada = p_nueva_cantidad where id = p_asignacion_id;
  end if;
  if p_nuevo_cono_id is not null and p_nuevo_cono_id is distinct from v_row.cono_id then
    if not exists (select 1 from conos_traz where id = p_nuevo_cono_id and disponible and activo) then raise exception 'Ese cono no está disponible.'; end if;
    if v_row.cono_id is not null then update conos_traz set disponible = true where id = v_row.cono_id; end if;
    update conos_traz set disponible = false where id = p_nuevo_cono_id;
    update asignaciones_traz set cono_id = p_nuevo_cono_id where id = p_asignacion_id;
  end if;
end $f$;

create or replace function public.eliminar_asignacion_traz(p_asignacion_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_row record;
begin
  perform exigir_rol_traz('Almacén', 'eliminar una propuesta de abastecimiento');
  select * into v_row from asignaciones_traz where id = p_asignacion_id for update;
  if not found then raise exception 'Asignación no encontrada.'; end if;
  if v_row.estatus <> 'Borrador' then raise exception 'Solo se pueden eliminar propuestas todavía sin confirmar.'; end if;
  if v_row.cono_id is not null then update conos_traz set disponible = true where id = v_row.cono_id; end if;
  update asignaciones_traz set estatus = 'Cancelado' where id = p_asignacion_id;
end $f$;

-- Confirmar (Almacén): la propuesta en borrador se vuelve salida real y pasa a Pendiente para el supervisor
create or replace function public.confirmar_insumo_traz(p_plan_id uuid, p_materia_prima_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_fila record; v_disp numeric;
begin
  perform exigir_rol_traz('Almacén', 'confirmar el abastecimiento');
  for v_fila in select * from asignaciones_traz where plan_id = p_plan_id and materia_prima_id = p_materia_prima_id and estatus = 'Borrador' for update loop
    select disponible into v_disp from disponible_lote_traz where lote_id = v_fila.lote_id;
    if coalesce(v_disp, 0) < v_fila.cantidad_asignada then
      raise exception 'El lote de una de las filas ya no tiene suficiente disponible (quedó en %). Vuelve a generar el abastecimiento para esta materia prima.', coalesce(v_disp, 0);
    end if;
    insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('salida', v_fila.lote_id, v_fila.cantidad_asignada, v_fila.id::text);
    if v_fila.cono_id is not null then update conos_traz set disponible = false where id = v_fila.cono_id and disponible; end if;
    update asignaciones_traz set estatus = 'Pendiente' where id = v_fila.id;
  end loop;
end $f$;

create or replace function public.confirmar_abasto_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_mp uuid;
begin
  perform exigir_rol_traz('Almacén', 'confirmar el abastecimiento');
  for v_mp in select distinct materia_prima_id from asignaciones_traz where plan_id = p_plan_id and estatus = 'Borrador' loop
    perform confirmar_insumo_traz(p_plan_id, v_mp);
  end loop;
end $f$;

-- Confirmación del supervisor (cantidad real usada y si el cono coincide)
create or replace function public.confirmar_asignacion_traz(p_asignacion_id uuid, p_cantidad numeric, p_cono_verificado boolean)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_row record;
begin
  perform exigir_rol_traz('Supervisor', 'confirmar asignaciones');
  if p_cantidad is null or p_cantidad < 0 then raise exception 'La cantidad no puede ser negativa.'; end if;
  select * into v_row from asignaciones_traz where id = p_asignacion_id for update;
  if not found then raise exception 'Asignación no encontrada.'; end if;
  if v_row.estatus not in ('Pendiente', 'No verificada') or v_row.cantidad_confirmada is not null then
    raise exception 'Esta asignación ya fue confirmada o ya no está pendiente.';
  end if;
  if p_cantidad > v_row.cantidad_asignada + 0.001 then raise exception 'No puedes confirmar más de lo abastecido (%).', v_row.cantidad_asignada; end if;
  update asignaciones_traz set cantidad_confirmada = p_cantidad, cono_verificado = coalesce(p_cono_verificado, true), confirmado_por = yo_traz()
   where id = p_asignacion_id;
end $f$;

-- 9. Bitácora -------------------------------------------------------------------------------
create table public.bitacora_traz (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text,
  accion text not null,
  cambios jsonb,
  usuario_id uuid,
  usuario_nombre text,
  created_at timestamptz not null default now()
);
create index bitacora_traz_fecha_idx on public.bitacora_traz (created_at desc);
alter table public.bitacora_traz enable row level security;
create policy "bitacora_traz admin lee" on public.bitacora_traz for select to authenticated using ((select public.es_admin_traz()));

create or replace function public.auditar_traz()
returns trigger language plpgsql security definer set search_path to ''
as $f$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_cambios jsonb; v_ignorar text[] := array['created_at', 'updated_at']; v_yo uuid := public.yo_traz();
begin
  if coalesce(current_setting('traz.importando', true), '') = '1' then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_array(o.value, n.value)) into v_cambios
      from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
     where n.value is distinct from o.value and n.key <> all (v_ignorar);
    if v_cambios is null then return new; end if;
  else
    v_cambios := v_row - v_ignorar;
  end if;
  insert into public.bitacora_traz (tabla, registro_id, accion, cambios, usuario_id, usuario_nombre)
  values (tg_table_name, coalesce(v_row ->> 'lote_interno', v_row ->> 'nombre_producto', v_row ->> 'nombre', v_row ->> 'numero', v_row ->> 'correo', v_row ->> 'id'),
          tg_op, v_cambios, v_yo, (select u.nombre from public.usuarios_traz u where u.id = v_yo));
  return coalesce(new, old);
end $f$;

do $$
declare t text;
begin
  foreach t in array array['usuarios_traz', 'materias_traz', 'proveedores_traz', 'recetas_traz', 'conos_traz', 'recepciones_traz', 'lotes_traz',
                           'planes_traz', 'mermas_traz', 'reingresos_traz'] loop
    execute format('create trigger trg_%s_auditar after insert or update or delete on public.%I for each row execute function public.auditar_traz()', t, t);
  end loop;
end $$;
-- De las asignaciones solo se registra la confirmación del supervisor (el FIFO genera muchas filas)
create trigger trg_asignaciones_traz_auditar after update of cantidad_confirmada on public.asignaciones_traz
  for each row execute function public.auditar_traz();

-- 10. Administración de usuarios ------------------------------------------------------------
create or replace function public.usuario_guardar_traz(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path to ''
as $f$
declare v_id uuid := p_id; v_correo text := lower(btrim(p ->> 'correo')); v_reactivado boolean := false;
begin
  if not public.es_admin_traz() then raise exception 'Solo un administrador administra usuarios.' using errcode = '42501'; end if;
  if v_correo is null or v_correo !~ '^[^@\s]+@petstable\.mx$' then raise exception 'Usa el correo corporativo @petstable.mx.'; end if;
  if coalesce(btrim(p ->> 'nombre'), '') = '' then raise exception 'Escribe el nombre.'; end if;
  if coalesce(p ->> 'rol', 'Consulta') not in ('Administrador', 'Almacén', 'Supervisor', 'Consulta') then raise exception 'Rol no válido.'; end if;
  if v_id is null then
    select u.id, u.oculto into v_id, v_reactivado from public.usuarios_traz u where u.correo = v_correo;
    if v_id is not null and not v_reactivado then raise exception 'Ya existe un usuario con ese correo.'; end if;
  elsif exists (select 1 from public.usuarios_traz u where u.correo = v_correo and u.id <> v_id) then
    raise exception 'Ya existe un usuario con ese correo.';
  end if;
  if v_id is null then
    insert into public.usuarios_traz (nombre, correo, area, puesto, rol, activo, foto_url)
    values (btrim(p ->> 'nombre'), v_correo, nullif(btrim(p ->> 'area'), ''), nullif(btrim(p ->> 'puesto'), ''), coalesce(p ->> 'rol', 'Consulta'),
            coalesce((p ->> 'activo')::boolean, true), nullif(p ->> 'foto_url', ''))
    returning id into v_id;
  else
    update public.usuarios_traz set nombre = btrim(p ->> 'nombre'), area = nullif(btrim(p ->> 'area'), ''), puesto = nullif(btrim(p ->> 'puesto'), ''),
      rol = coalesce(p ->> 'rol', 'Consulta'), activo = coalesce((p ->> 'activo')::boolean, true), oculto = false,
      foto_url = case when p ? 'foto_url' then nullif(p ->> 'foto_url', '') else foto_url end
    where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'reactivado', coalesce(v_reactivado, false));
end $f$;

create or replace function public.usuario_ocultar_traz(p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $f$
begin
  if not public.es_admin_traz() then raise exception 'Solo un administrador administra usuarios.' using errcode = '42501'; end if;
  update public.usuarios_traz set oculto = true, activo = false where id = p_id;
end $f$;

create or replace function public.fotos_precargadas_traz()
returns table (nombre text) language plpgsql stable security definer set search_path to ''
as $f$
begin
  if not public.es_admin_traz() then raise exception 'Solo un administrador.' using errcode = '42501'; end if;
  return query select o.name::text from storage.objects o where o.bucket_id = 'avatares' and o.name !~ '/' order by o.name;
end $f$;

create or replace function public.estado_cuentas_traz()
returns table (id uuid, tiene_cuenta boolean, ultimo_acceso timestamptz)
language plpgsql stable security definer set search_path to ''
as $f$
begin
  if not public.es_admin_traz() then raise exception 'Solo un administrador.' using errcode = '42501'; end if;
  return query select u.id, au.id is not null, au.last_sign_in_at from public.usuarios_traz u left join auth.users au on lower(au.email) = u.correo;
end $f$;

create or replace function public.actualizar_mi_foto_traz(p_url text)
returns void language plpgsql security definer set search_path to ''
as $f$
begin
  if p_url is not null and p_url !~ '^https://domumnsezocubigfqwry\.supabase\.co/storage/v1/object/public/(avatares_traz|avatares)/' then
    raise exception 'Dirección de foto no permitida.';
  end if;
  update public.usuarios_traz set foto_url = p_url where id = public.yo_traz();
end $f$;

-- 11. RLS -----------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['materias_traz', 'proveedores_traz', 'recetas_traz', 'receta_detalle_traz', 'conos_traz', 'recepciones_traz', 'lotes_traz',
                           'movimientos_traz', 'mermas_traz', 'reingresos_traz', 'planes_traz', 'asignaciones_traz'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "%s lee" on public.%I for select to authenticated using ((select public.yo_traz()) is not null)', t, t);
  end loop;
  -- Catálogos que Almacén da de alta y edita directamente (como en la v1)
  foreach t in array array['materias_traz', 'proveedores_traz', 'conos_traz'] loop
    execute format('create policy "%s almacen alta" on public.%I for insert to authenticated with check ((select public.rol_traz()) = ''Almacén'')', t, t);
    execute format('create policy "%s almacen edita" on public.%I for update to authenticated using ((select public.rol_traz()) = ''Almacén'') with check ((select public.rol_traz()) = ''Almacén'')', t, t);
  end loop;
end $$;

-- 12. Privilegios: nada para anon; GRANT explícito ---------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['usuarios_traz', 'materias_traz', 'proveedores_traz', 'recetas_traz', 'receta_detalle_traz', 'conos_traz', 'recepciones_traz',
                           'lotes_traz', 'movimientos_traz', 'mermas_traz', 'reingresos_traz', 'planes_traz', 'asignaciones_traz', 'bitacora_traz'] loop
    execute format('revoke all on public.%I from anon, public, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
-- La unidad de medida no cambia después de creada; los conos solo cambian de número o de activo
grant insert (codigo, nombre, unidad_medida) on public.materias_traz to authenticated;
grant update (codigo, nombre) on public.materias_traz to authenticated;
grant insert (codigo, nombre), update (codigo, nombre) on public.proveedores_traz to authenticated;
grant insert (numero, disponible), update (numero, activo) on public.conos_traz to authenticated;
revoke all on public.disponible_lote_traz, public.disponible_real_lote_traz, public.abastecimiento_faltante_traz from anon, public;
grant select on public.disponible_lote_traz, public.disponible_real_lote_traz, public.abastecimiento_faltante_traz to authenticated, service_role;

do $$
declare f text;
begin
  foreach f in array array['yo_traz()', 'rol_traz()', 'es_admin_traz()', 'perfil_traz()', 'correo_sesion_traz()', 'hoy_traz()',
    'crear_recepcion_traz(date,uuid,jsonb)', 'editar_recepcion_traz(uuid,date,uuid,jsonb)', 'eliminar_recepcion_traz(uuid)', 'retencion_lote_traz(uuid,boolean)',
    'registrar_merma_traz(uuid,numeric,text,date)', 'registrar_reingreso_traz(uuid,numeric,text,date)',
    'crear_receta_traz(text,text,jsonb)', 'actualizar_receta_traz(uuid,text,text,jsonb)',
    'crear_plan_traz(date,uuid,integer)', 'editar_plan_traz(uuid,integer)', 'eliminar_plan_traz(uuid)',
    'generar_abastecimiento_traz(uuid)', 'agregar_lote_abasto_traz(uuid,uuid,uuid,numeric,uuid)', 'editar_asignacion_traz(uuid,numeric,uuid)',
    'eliminar_asignacion_traz(uuid)', 'confirmar_insumo_traz(uuid,uuid)', 'confirmar_abasto_traz(uuid)', 'confirmar_asignacion_traz(uuid,numeric,boolean)',
    'usuario_guardar_traz(uuid,jsonb)', 'usuario_ocultar_traz(uuid)', 'fotos_precargadas_traz()', 'estado_cuentas_traz()', 'actualizar_mi_foto_traz(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['asignar_fifo_traz(uuid,boolean)', 'recalcular_estatus_traz(uuid)', 'exigir_rol_traz(text,text)', 'validar_usuario_traz()',
    'lote_interno_traz()', 'lotes_despues_traz()', 'mermas_despues_traz()', 'reingresos_despues_traz()', 'validar_stock_traz()',
    'asignacion_antes_traz()', 'asignacion_despues_traz()', 'plan_batches_traz()', 'auditar_traz()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- 13. Tiempo real (Almacén y supervisores ven los cambios del otro sin recargar) -------------------
alter publication supabase_realtime add table public.planes_traz, public.asignaciones_traz, public.movimientos_traz, public.lotes_traz;

-- 14. Tareas programadas -------------------------------------------------------------------------
-- Igual que en la v1: a las 03:00 UTC las asignaciones pendientes de planes ya pasados quedan «No verificada».
select cron.schedule('traz_no_verificadas', '0 3 * * *', $c$
  update public.asignaciones_traz a set estatus = 'No verificada'
    from public.planes_traz p
   where a.plan_id = p.id and a.estatus = 'Pendiente' and p.fecha < current_date;
$c$);
-- Conos: se liberan con dos días de colchón después de su último uso (en la v1 esta tarea fallaba).
select cron.schedule('traz_liberar_conos', '0 23 * * *', $c$
  update public.conos_traz c set disponible = true
   where not c.disponible
     and exists (select 1 from public.asignaciones_traz a join public.planes_traz p on p.id = a.plan_id
                  where a.cono_id = c.id and p.fecha <= current_date - 2)
     and not exists (select 1 from public.asignaciones_traz a join public.planes_traz p on p.id = a.plan_id
                      where a.cono_id = c.id and a.estatus <> 'Cancelado' and p.fecha > current_date - 2);
$c$);

-- 15. Almacenamiento: fotos de perfil --------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares_traz', 'avatares_traz', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy avatares_traz_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatares_traz' and (select public.yo_traz()) is not null and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.es_admin_traz())));
create policy avatares_traz_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatares_traz' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.es_admin_traz())));

-- Los usuarios y los datos de la v1 se cargan aparte (docs/02-traslado.md
-- describe cómo; los correos no se guardan en el repositorio).
