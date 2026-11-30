-- =====================================================================
-- Trazabilidad v2 · traslado de datos desde el proyecto propio de la v1 (xtjkvakezgujoqhyibau).
-- cargar_traslado_traz(d) recibe el JSON exportado de la v1 (una llave por tabla, ver docs/02-traslado.md),
-- VACÍA las tablas de trabajo _traz (no usuarios_traz) y las recarga conservando los mismos id.
-- Es repetible: se corre de nuevo justo en el corte para tomar lo último que capturó la v1.
-- Los usuarios se ligan por correo (usuarios_trazabilidad.id → usuarios_traz.id).
-- Solo service_role / postgres (no se expone a la app).
-- =====================================================================
create or replace function public.cargar_traslado_traz(d jsonb)
returns jsonb language plpgsql security definer set search_path to public
as $f$
declare v_map jsonb; r jsonb;
begin
  perform set_config('traz.importando', '1', true);
  -- id de usuario de la v1 → id en usuarios_traz (por correo)
  select coalesce(jsonb_object_agg(u ->> 'id', t.id), '{}') into v_map
    from jsonb_array_elements(coalesce(d -> 'usuarios', '[]')) u join usuarios_traz t on t.correo = lower(btrim(u ->> 'email'));

  delete from reingresos_traz; delete from mermas_traz; delete from asignaciones_traz; delete from planes_traz; delete from movimientos_traz;
  delete from lotes_traz; delete from recepciones_traz; delete from receta_detalle_traz; delete from recetas_traz; delete from conos_traz;
  delete from proveedores_traz; delete from materias_traz;

  insert into materias_traz (id, codigo, nombre, unidad_medida, created_at)
  select (x ->> 'id')::uuid, x ->> 'codigo', x ->> 'nombre', x ->> 'unidad_medida', (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'materias') x;
  insert into proveedores_traz (id, codigo, nombre, created_at)
  select (x ->> 'id')::uuid, x ->> 'codigo', x ->> 'nombre', (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'proveedores') x;
  insert into recetas_traz (id, nombre_producto, color, created_at)
  select (x ->> 'id')::uuid, x ->> 'nombre_producto', x ->> 'color', (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'recetas') x;
  insert into receta_detalle_traz (id, receta_id, materia_prima_id, cantidad_requerida, created_at)
  select (x ->> 'id')::uuid, (x ->> 'receta_id')::uuid, (x ->> 'materia_prima_id')::uuid, (x ->> 'cantidad_requerida')::numeric, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'receta_detalle') x;
  insert into conos_traz (id, numero, disponible, activo, created_at)
  select (x ->> 'id')::uuid, x ->> 'numero', (x ->> 'disponible')::boolean, (x ->> 'activo')::boolean, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'conos') x;
  insert into recepciones_traz (id, fecha, proveedor_id, registrado_por, created_at)
  select (x ->> 'id')::uuid, (x ->> 'fecha')::date, (x ->> 'proveedor_id')::uuid, (v_map ->> (x ->> 'registrado_por'))::uuid, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'recepciones') x;
  insert into lotes_traz (id, recepcion_id, materia_prima_id, lote_proveedor, cantidad_recibida, lote_interno, color_etiqueta, retenido, fecha_caducidad, created_at)
  select (x ->> 'id')::uuid, (x ->> 'recepcion_id')::uuid, (x ->> 'materia_prima_id')::uuid, x ->> 'lote_proveedor', (x ->> 'cantidad_recibida')::numeric, x ->> 'lote_interno',
         x ->> 'color_etiqueta', (x ->> 'retenido')::boolean, (x ->> 'fecha_caducidad')::date, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'lotes') x;
  insert into movimientos_traz (id, tipo, lote_id, cantidad, referencia, fecha)
  select (x ->> 'id')::uuid, x ->> 'tipo', (x ->> 'lote_id')::uuid, (x ->> 'cantidad')::numeric, x ->> 'referencia', (x ->> 'fecha')::timestamptz from jsonb_array_elements(d -> 'movimientos') x;
  insert into planes_traz (id, fecha, receta_id, batches_planeados, batches_realizados, estatus_abastecimiento, creado_por, created_at)
  select (x ->> 'id')::uuid, (x ->> 'fecha')::date, (x ->> 'receta_id')::uuid, (x ->> 'batches_planeados')::int, (x ->> 'batches_realizados')::int, x ->> 'estatus_abastecimiento',
         (v_map ->> (x ->> 'creado_por'))::uuid, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'planes') x;
  insert into asignaciones_traz (id, plan_id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, cono_id, cantidad_confirmada, cono_verificado, estatus, confirmado_por, fecha_confirmacion, created_at)
  select (x ->> 'id')::uuid, (x ->> 'plan_id')::uuid, (x ->> 'materia_prima_id')::uuid, (x ->> 'lote_id')::uuid, (x ->> 'batch_inicio')::int, (x ->> 'batch_fin')::int, (x ->> 'cantidad_asignada')::numeric,
         (x ->> 'cono_id')::uuid, (x ->> 'cantidad_confirmada')::numeric, (x ->> 'cono_verificado')::boolean, x ->> 'estatus', (v_map ->> (x ->> 'confirmado_por'))::uuid,
         (x ->> 'fecha_confirmacion')::timestamptz, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'asignaciones') x;
  insert into mermas_traz (id, lote_id, cantidad, motivo, fecha, registrado_por, created_at)
  select (x ->> 'id')::uuid, (x ->> 'lote_id')::uuid, (x ->> 'cantidad')::numeric, x ->> 'motivo', (x ->> 'fecha')::date, (v_map ->> (x ->> 'registrado_por'))::uuid, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'mermas') x;
  insert into reingresos_traz (id, lote_id, asignacion_id, cantidad, motivo, fecha, registrado_por, created_at)
  select (x ->> 'id')::uuid, (x ->> 'lote_id')::uuid, (x ->> 'asignacion_id')::uuid, (x ->> 'cantidad')::numeric, x ->> 'motivo', (x ->> 'fecha')::date, (v_map ->> (x ->> 'registrado_por'))::uuid, (x ->> 'created_at')::timestamptz from jsonb_array_elements(d -> 'reingresos') x;

  r := jsonb_build_object('materias', (select count(*) from materias_traz), 'proveedores', (select count(*) from proveedores_traz), 'recetas', (select count(*) from recetas_traz),
    'receta_detalle', (select count(*) from receta_detalle_traz), 'conos', (select count(*) from conos_traz), 'recepciones', (select count(*) from recepciones_traz),
    'lotes', (select count(*) from lotes_traz), 'movimientos', (select count(*) from movimientos_traz), 'planes', (select count(*) from planes_traz),
    'asignaciones', (select count(*) from asignaciones_traz), 'mermas', (select count(*) from mermas_traz), 'reingresos', (select count(*) from reingresos_traz),
    'usuarios_ligados', (select count(*) from jsonb_object_keys(v_map)));
  insert into bitacora_traz (tabla, registro_id, accion, cambios, usuario_nombre) values ('importacion', 'Trazabilidad v1', 'IMPORT', r, 'Traslado desde la v1');
  return r;
end $f$;
revoke all on function public.cargar_traslado_traz(jsonb) from public, anon, authenticated;
