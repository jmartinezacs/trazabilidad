-- Trazabilidad 3.3.0 · Un mismo cono puede llevar varios lotes del mismo plan (2-dic-2026, pedido de Almacén:
-- «si en un cono van dos lotes solo me deja asignárselo a uno»).
-- Regla: un cono está libre para un plan si está activo y ningún OTRO plan de ayer en adelante lo usa
-- (asignación no cancelada). Al quitarlo de un lote solo se libera si ya nadie lo usa.

create or replace function public.cono_libre_traz(p_cono_id uuid, p_plan_id uuid)
returns boolean language sql stable security definer set search_path to public
as $f$
  select exists (select 1 from conos_traz where id = p_cono_id and activo)
     and not exists (select 1 from asignaciones_traz a join planes_traz p on p.id = a.plan_id
                      where a.cono_id = p_cono_id and a.estatus <> 'Cancelado' and a.plan_id <> p_plan_id and p.fecha >= hoy_traz() - 1);
$f$;

create or replace function public.liberar_cono_traz(p_cono_id uuid)
returns void language sql security definer set search_path to public
as $f$
  update conos_traz set disponible = true
   where id = p_cono_id
     and not exists (select 1 from asignaciones_traz a join planes_traz p on p.id = a.plan_id
                      where a.cono_id = p_cono_id and a.estatus <> 'Cancelado' and p.fecha >= hoy_traz() - 1);
$f$;
revoke all on function public.cono_libre_traz(uuid, uuid), public.liberar_cono_traz(uuid) from public, anon, authenticated;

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
    if not cono_libre_traz(p_nuevo_cono_id, v_row.plan_id) then raise exception 'Ese cono está en uso en otro plan de hoy o de ayer.'; end if;
    update asignaciones_traz set cono_id = p_nuevo_cono_id where id = p_asignacion_id;
    update conos_traz set disponible = false where id = p_nuevo_cono_id;
    if v_row.cono_id is not null then perform liberar_cono_traz(v_row.cono_id); end if;
  end if;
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
  if p_cono_id is not null and not cono_libre_traz(p_cono_id, p_plan_id) then raise exception 'Ese cono está en uso en otro plan de hoy o de ayer.'; end if;
  select coalesce(sum(case when estatus in ('Confirmado', 'Con discrepancia') then cantidad_confirmada else cantidad_asignada end), 0)
    into v_total_asignado from asignaciones_traz where plan_id = p_plan_id and materia_prima_id = p_materia_prima_id and estatus <> 'Cancelado';
  v_batch_inicio := floor(v_total_asignado / v_rd.cantidad_requerida) + 1;
  v_batch_fin := ceil((v_total_asignado + p_cantidad) / v_rd.cantidad_requerida);
  insert into asignaciones_traz (plan_id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, cono_id, estatus)
  values (p_plan_id, p_materia_prima_id, p_lote_id, v_batch_inicio, v_batch_fin, p_cantidad, p_cono_id, 'Borrador');
  if p_cono_id is not null then update conos_traz set disponible = false where id = p_cono_id; end if;
  if not exists (
    select 1 from receta_detalle_traz rd where rd.receta_id = v_plan.receta_id
       and coalesce((select sum(a.cantidad_asignada) from asignaciones_traz a where a.plan_id = p_plan_id and a.materia_prima_id = rd.materia_prima_id and a.estatus <> 'Cancelado'), 0)
           < rd.cantidad_requerida * v_plan.batches_planeados - 0.001) then
    update planes_traz set estatus_abastecimiento = 'Completo' where id = p_plan_id;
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
  update asignaciones_traz set estatus = 'Cancelado' where id = p_asignacion_id;
  if v_row.cono_id is not null then perform liberar_cono_traz(v_row.cono_id); end if;
end $f$;

create or replace function public.eliminar_plan_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_confirmados int; v_row record; v_conos uuid[];
begin
  perform exigir_rol_traz('Almacén', 'eliminar un plan de producción');
  select count(*) into v_confirmados from asignaciones_traz where plan_id = p_plan_id and estatus in ('Confirmado', 'Con discrepancia');
  if v_confirmados > 0 then raise exception 'No se puede eliminar: ya hay % asignación(es) confirmada(s) en este plan.', v_confirmados; end if;
  for v_row in select id, lote_id, cantidad_asignada from asignaciones_traz where plan_id = p_plan_id and estatus = 'Pendiente' loop
    insert into movimientos_traz (tipo, lote_id, cantidad, referencia) values ('reingreso', v_row.lote_id, v_row.cantidad_asignada, v_row.id::text);
  end loop;
  select array_agg(distinct cono_id) into v_conos from asignaciones_traz where plan_id = p_plan_id and cono_id is not null;
  update reingresos_traz set asignacion_id = null where asignacion_id in (select id from asignaciones_traz where plan_id = p_plan_id);
  delete from asignaciones_traz where plan_id = p_plan_id;
  delete from planes_traz where id = p_plan_id;
  perform liberar_cono_traz(c) from unnest(coalesce(v_conos, '{}')) c;
end $f$;

create or replace function public.cambiar_cono_traz(p_asignacion_id uuid, p_cono_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_a record; v_reciente boolean;
begin
  perform exigir_recepcion_traz('cambiar el cono de un abastecimiento');
  select a.*, p.fecha into v_a from asignaciones_traz a join planes_traz p on p.id = a.plan_id where a.id = p_asignacion_id for update of a;
  if not found then raise exception 'Asignación no encontrada.'; end if;
  if v_a.estatus = 'Cancelado' then raise exception 'Esa asignación está cancelada.'; end if;
  if p_cono_id is not distinct from v_a.cono_id then return; end if;
  if p_cono_id is not null and not exists (select 1 from conos_traz where id = p_cono_id and activo) then raise exception 'Ese cono no existe o está dado de baja.'; end if;
  v_reciente := v_a.fecha >= hoy_traz() - 1;
  if v_reciente and p_cono_id is not null and not cono_libre_traz(p_cono_id, v_a.plan_id) then
    raise exception 'Ese cono está en uso en otro plan de hoy o de ayer.';
  end if;
  update asignaciones_traz set cono_id = p_cono_id where id = p_asignacion_id;
  if v_reciente then
    if p_cono_id is not null then update conos_traz set disponible = false where id = p_cono_id; end if;
    if v_a.cono_id is not null then perform liberar_cono_traz(v_a.cono_id); end if;
  end if;
end $f$;
