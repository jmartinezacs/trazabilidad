-- Trazabilidad 2.3.0 · Planes «Completo con excepción»
-- En planta a veces se usa más de una materia prima y menos de otra: el plan se produjo completo aunque el
-- abastecimiento por receta quedó «Incompleto». Almacén o un Administrador lo cierra como «Completo con excepción»:
-- el estatus ya no se recalcula, no aparece en alertas ni indicadores y el FIFO no lo vuelve a abastecer
-- (asignar_fifo_traz y los reabastos automáticos solo buscan planes «Incompleto»).

alter table public.planes_traz drop constraint planes_traz_estatus_abastecimiento_check;
alter table public.planes_traz add constraint planes_traz_estatus_abastecimiento_check
  check (estatus_abastecimiento = any (array['Sin generar', 'Completo', 'Incompleto', 'Completo con excepción']));

-- El cierre con excepción es definitivo: el recálculo no lo regresa a Incompleto
create or replace function public.recalcular_estatus_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_incompleto boolean;
begin
  if exists (select 1 from planes_traz where id = p_plan_id and estatus_abastecimiento = 'Completo con excepción') then return; end if;
  select exists (select 1 from abastecimiento_faltante_traz where plan_id = p_plan_id) into v_incompleto;
  update planes_traz set estatus_abastecimiento = case when v_incompleto then 'Incompleto' else 'Completo' end where id = p_plan_id;
end $f$;

create or replace function public.cerrar_plan_excepcion_traz(p_plan_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_plan record;
begin
  perform exigir_recepcion_traz('cerrar un plan con excepción');
  select * into v_plan from planes_traz where id = p_plan_id for update;
  if not found then raise exception 'Plan no encontrado.'; end if;
  if v_plan.estatus_abastecimiento <> 'Incompleto' then raise exception 'Solo se cierra con excepción un plan «Incompleto».'; end if;
  if v_plan.fecha > hoy_traz() then raise exception 'Solo se cierran planes de hoy o de días anteriores.'; end if;
  if exists (select 1 from asignaciones_traz where plan_id = p_plan_id and estatus = 'Borrador') then
    raise exception 'El plan tiene propuestas sin confirmar: confírmalas o quítalas antes de cerrarlo.';
  end if;
  update planes_traz set estatus_abastecimiento = 'Completo con excepción' where id = p_plan_id;
end $f$;
revoke all on function public.cerrar_plan_excepcion_traz(uuid) from public, anon;
grant execute on function public.cerrar_plan_excepcion_traz(uuid) to authenticated, service_role;

-- 30-nov-2026: los planes que quedaron «Incompleto» hasta hoy se produjeron completos (con excepción), según el usuario
update public.planes_traz set estatus_abastecimiento = 'Completo con excepción'
 where estatus_abastecimiento = 'Incompleto' and fecha <= date '2026-11-30';

-- El FIFO no vuelve a abastecer un plan cerrado con excepción (p. ej. si el supervisor confirma con faltante)
create or replace function public.asignar_fifo_traz(p_plan_id uuid, p_ignorar_fecha boolean default false)
returns void language plpgsql security definer set search_path to public
as $function$
declare
  v_plan record; v_rd record; v_lote_id uuid; v_disp numeric;
  v_total_necesario numeric; v_total_asignado numeric; v_restante numeric; v_qty numeric;
  v_batch_inicio int; v_batch_fin int; v_todos_completos boolean := true;
begin
  select * into v_plan from planes_traz where id = p_plan_id for update;
  if not found then return; end if;
  if v_plan.estatus_abastecimiento = 'Completo con excepción' then return; end if;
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
end $function$;
