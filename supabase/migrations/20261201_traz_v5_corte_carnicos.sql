-- Trazabilidad 2.4.0 · Corte de cárnicos (acondicionamiento) y asignaciones sin confirmación del supervisor
-- 1-dic-2026, pedido del usuario:
--   * Asignaciones queda como vista teórica (qué lote y cono cubre qué batches): el supervisor ya no confirma.
--     La tarea nocturna que pasaba lo «Pendiente» a «No verificada» se apaga.
--   * Corte de cárnicos: con lo realmente surtido de cárnicos, se registra por cono (lote) qué cantidad se usó en
--     qué batch. Candado: lo registrado de un lote/cono nunca pasa de lo surtido (si un cono trae 300 kg y cada
--     batch usa 150 kg, no puede alcanzar para 3 batches).

-- Materias primas cárnicas (editable en Catálogos por Almacén)
alter table public.materias_traz add column if not exists carnico boolean not null default false;
update public.materias_traz set carnico = true
 where codigo in ('FIP', 'REP', 'HCP', 'MOP', 'MOS', 'MOR', 'CRR', 'HIR', 'PUL', 'BZR', 'PIC', 'HIC', 'CRC', 'BZC', 'SAM');
grant insert (carnico), update (carnico) on public.materias_traz to authenticated;

-- Registro del corte: una fila por lote/cono surtido (asignación) y batch
create table public.cortes_traz (
  id uuid primary key default gen_random_uuid(),
  asignacion_id uuid not null references public.asignaciones_traz(id) on delete cascade,
  batch integer not null check (batch > 0),
  cantidad numeric not null check (cantidad > 0),
  registrado_por uuid references public.usuarios_traz(id),
  created_at timestamptz not null default now(),
  unique (asignacion_id, batch)
);
create index cortes_traz_asignacion_idx on public.cortes_traz (asignacion_id);
alter table public.cortes_traz enable row level security;
create policy "cortes_traz lee" on public.cortes_traz for select to authenticated using ((select public.yo_traz()) is not null);
revoke all on public.cortes_traz from anon, public;
grant select on public.cortes_traz to authenticated;
grant select, insert, update, delete on public.cortes_traz to service_role;
create trigger trg_cortes_traz_auditar after insert or update or delete on public.cortes_traz for each row execute function public.auditar_traz();
alter publication supabase_realtime add table public.cortes_traz;

-- Quién registra el corte: Supervisor, Almacén o Administrador
create or replace function public.exigir_corte_traz()
returns void language plpgsql stable security definer set search_path to public
as $f$
begin
  if coalesce(rol_traz(), '') not in ('Supervisor', 'Almacén', 'Administrador') then
    raise exception 'Solo un Supervisor, Almacén o un Administrador puede registrar el corte de cárnicos.' using errcode = '42501';
  end if;
end $f$;
revoke all on function public.exigir_corte_traz() from public, anon, authenticated;

-- Registra (o corrige) la cantidad de un batch para un lote/cono surtido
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

create or replace function public.eliminar_corte_traz(p_corte_id uuid)
returns void language plpgsql security definer set search_path to public
as $f$
begin
  perform exigir_corte_traz();
  delete from cortes_traz where id = p_corte_id;
  if not found then raise exception 'Registro no encontrado.'; end if;
end $f$;

revoke all on function public.registrar_corte_traz(uuid, integer, numeric), public.eliminar_corte_traz(uuid) from public, anon;
grant execute on function public.registrar_corte_traz(uuid, integer, numeric), public.eliminar_corte_traz(uuid) to authenticated, service_role;

-- El supervisor ya no confirma: se apaga la tarea que marcaba «No verificada»
select cron.unschedule('traz_no_verificadas') where exists (select 1 from cron.job where jobname = 'traz_no_verificadas');
