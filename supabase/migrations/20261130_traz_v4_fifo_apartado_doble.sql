-- Trazabilidad 2.3.1 · Corrige el apartado doble del FIFO (falla heredada de la v1).
-- Al reabastecer un plan, el disponible de cada lote no descontaba las propuestas en Borrador del MISMO plan
-- (solo las de otros planes), y el lote podía apartarse dos veces. Ahora descuenta todas las propuestas en Borrador.
-- Lo que el plan ya tiene asignado sigue contando en v_total_asignado, así que no se pide de más.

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
                                       where a.lote_id = v_lote_id and a.estatus = 'Borrador'), 0)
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
