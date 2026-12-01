-- Trazabilidad 3.2.0 · Cambiar solo el cono de un abastecimiento, también ya surtido y de días pasados
-- (pedido del usuario el 1-dic-2026). Almacén o un Administrador. No toca cantidades, lotes ni inventario.
-- Conos: para planes de hoy o ayer (los que siguen en planta) el nuevo cono debe estar libre o ya ser de esa
-- asignación; se marca en uso y el anterior se libera si nadie más lo usa. Para planes anteriores solo se
-- corrige el registro (cualquier cono activo) y no se cambia la disponibilidad de los conos.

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
  if v_reciente and p_cono_id is not null and not exists (select 1 from conos_traz where id = p_cono_id and disponible) then
    raise exception 'Ese cono está en uso en otro abastecimiento de hoy o de ayer.';
  end if;
  update asignaciones_traz set cono_id = p_cono_id where id = p_asignacion_id;
  if v_reciente then
    if p_cono_id is not null then update conos_traz set disponible = false where id = p_cono_id; end if;
    if v_a.cono_id is not null and not exists (
         select 1 from asignaciones_traz a join planes_traz p on p.id = a.plan_id
          where a.cono_id = v_a.cono_id and a.estatus <> 'Cancelado' and p.fecha >= hoy_traz() - 1) then
      update conos_traz set disponible = true where id = v_a.cono_id;
    end if;
  end if;
end $f$;
revoke all on function public.cambiar_cono_traz(uuid, uuid) from public, anon;
grant execute on function public.cambiar_cono_traz(uuid, uuid) to authenticated, service_role;

-- La asignación también audita el cambio de cono (además de la confirmación)
drop trigger if exists trg_asignaciones_traz_auditar on public.asignaciones_traz;
create trigger trg_asignaciones_traz_auditar after update of cantidad_confirmada, cono_id on public.asignaciones_traz
  for each row execute function public.auditar_traz();

-- Corte de cárnicos: solo lo que lleva cono (pedido del usuario el 1-dic-2026)
create or replace function public.registrar_corte_traz(p_asignacion_id uuid, p_batch integer, p_cantidad numeric)
returns void language plpgsql security definer set search_path to public
as $f$
declare v_a record; v_otros numeric; v_u text;
begin
  perform exigir_corte_traz();
  select a.*, p.batches_planeados, m.carnico, m.unidad_medida into v_a
    from asignaciones_traz a join planes_traz p on p.id = a.plan_id join materias_traz m on m.id = a.materia_prima_id
   where a.id = p_asignacion_id for update of a;
  if not found then raise exception 'Asignación no encontrada.'; end if;
  if not v_a.carnico then raise exception 'Solo se registra el corte de materias primas cárnicas.'; end if;
  if v_a.cono_id is null then raise exception 'Ese lote no lleva cono: asígnale uno en Abastecimiento para registrar su corte.'; end if;
  if v_a.estatus in ('Borrador', 'Cancelado') then raise exception 'Ese lote todavía no se surte (o se canceló): primero Almacén confirma el abastecimiento.'; end if;
  if p_batch is null or p_batch < 1 or p_batch > v_a.batches_planeados then
    raise exception 'El batch debe estar entre 1 y % (batches del plan).', v_a.batches_planeados;
  end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad debe ser mayor a cero.'; end if;
  select coalesce(sum(cantidad), 0) into v_otros from cortes_traz where asignacion_id = p_asignacion_id and batch <> p_batch;
  v_u := case when lower(v_a.unidad_medida) = 'kg' then 'Kg' else v_a.unidad_medida end;
  if v_otros + p_cantidad > v_a.cantidad_asignada + 0.0001 then
    raise exception 'No alcanza: el cono/lote trae % %, ya se registraron % % y quedan % %.',
      round(v_a.cantidad_asignada, 2), v_u, round(v_otros, 2), v_u, round(greatest(v_a.cantidad_asignada - v_otros, 0), 2), v_u;
  end if;
  insert into cortes_traz (asignacion_id, batch, cantidad, registrado_por) values (p_asignacion_id, p_batch, p_cantidad, yo_traz())
  on conflict (asignacion_id, batch) do update set cantidad = excluded.cantidad, registrado_por = excluded.registrado_por, created_at = now();
end $f$;
