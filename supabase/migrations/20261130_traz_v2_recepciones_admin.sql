-- Trazabilidad 2.1.0 · El Administrador también registra, edita y elimina recepciones
-- (botón flotante «Nueva recepción»). Las demás escrituras de operación siguen siendo solo de Almacén.

create or replace function public.exigir_recepcion_traz(p_que text)
returns void language plpgsql stable security definer set search_path to public
as $f$
begin
  if coalesce(rol_traz(), '') not in ('Almacén', 'Administrador') then
    raise exception 'Solo Almacén o un Administrador puede %.', p_que using errcode = '42501';
  end if;
end $f$;
revoke all on function public.exigir_recepcion_traz(text) from public, anon, authenticated;

create or replace function public.crear_recepcion_traz(p_fecha date, p_proveedor_id uuid, p_lotes jsonb)
returns uuid language plpgsql security definer set search_path to public
as $f$
declare v_recepcion_id uuid; v_lote jsonb;
begin
  perform exigir_recepcion_traz('registrar recepciones');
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
  perform exigir_recepcion_traz('editar una recepción');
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
  perform exigir_recepcion_traz('eliminar una recepción');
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
