// =====================================================================
// Bitácora (solo Administrador): cada alta, cambio y borrado que registra el
// trigger auditar_traz, con quién (y su foto), cuándo y qué cambió.
// Solo lectura: no se puede editar ni borrar. Consulta paginada en el servidor
// con filtros por módulo, acción, fechas y texto.
// =====================================================================
import { sb, esc, icon, refreshIcons, emptyState, errorState, fmtDateTime, debounce, toCSV, descargar, todayISO, addDays, openModal, avatarHTML, getCatalogos, fmtNum, sanitizeSearch, emoji, animarCifras, ICONO_SHEETS } from '../core.js';
import { encabezado, resumenTiles, clicKpi } from '../ui.js';

const TABLAS = { recepciones_traz: ['Recepción', 'recepcion'], lotes_traz: ['Lote', 'n_lotes'], planes_traz: ['Plan de producción', 'receta'], asignaciones_traz: ['Confirmación', 'supervision'],
  mermas_traz: ['Merma', 'merma'], reingresos_traz: ['Reingreso', 'reingreso'], materias_traz: ['Materia prima', 'paquete'], proveedores_traz: ['Proveedor', 'proveedor'],
  recetas_traz: ['Receta', 'receta'], conos_traz: ['Cono', 'k_cono_traz'], usuarios_traz: ['Usuario', 'n_usuarios'], importacion: ['Migración', 'libro'] };
const ACC = { INSERT: ['Alta', 'ok', 'plus'], UPDATE: ['Cambio', 'info', 'pencil'], DELETE: ['Borrado', 'bad', 'trash-2'], IMPORT: ['Migración', 'orange', 'database'] };
const CAMPOS = { nombre: 'nombre', correo: 'correo', puesto: 'puesto', area: 'área', rol: 'rol', activo: 'acceso', oculto: 'visibilidad', foto_url: 'foto', codigo: 'código',
  unidad_medida: 'unidad', nombre_producto: 'receta', color: 'color', numero: 'número', disponible: 'disponible', fecha: 'fecha', proveedor_id: 'proveedor', registrado_por: 'registró',
  recepcion_id: 'recepción', materia_prima_id: 'materia prima', lote_proveedor: 'lote proveedor', lote_interno: 'lote interno', cantidad_recibida: 'cantidad recibida', color_etiqueta: 'etiqueta',
  retenido: 'retención', fecha_caducidad: 'caducidad', receta_id: 'receta', batches_planeados: 'batches planeados', batches_realizados: 'batches realizados', estatus_abastecimiento: 'estatus de abastecimiento',
  creado_por: 'creó', lote_id: 'lote', cantidad: 'cantidad', motivo: 'motivo', asignacion_id: 'asignación', cantidad_confirmada: 'cantidad confirmada', cono_verificado: 'cono verificado',
  estatus: 'estatus', confirmado_por: 'confirmó', fecha_confirmacion: 'fecha de confirmación', plan_id: 'plan', cono_id: 'cono', cantidad_asignada: 'cantidad asignada', batch_inicio: 'batch inicial', batch_fin: 'batch final' };
const OCULTOS = new Set(['id', 'updated_at', 'created_at']);
let root = null, token = 0, pagina = 1, filas = [], total = 0, cat = null;

const etiqueta = (k) => CAMPOS[k] || k.replace(/_/g, ' ');
const txtV = (k, v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (v === true) return 'Sí'; if (v === false) return 'No';
  if (['creado_por', 'registrado_por', 'confirmado_por'].includes(k)) return cat?.usuario(v)?.nombre || String(v);
  if (k === 'proveedor_id') return cat?.proveedor(v)?.nombre || String(v);
  if (k === 'materia_prima_id') return cat?.materia(v)?.nombre || String(v);
  if (k === 'receta_id') return cat?.receta(v)?.nombre_producto || String(v);
  if (k === 'cono_id') return cat?.cono(v)?.numero || String(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
};
const quien = (b) => b.usuario_nombre || 'Sistema';
function actorHTML(b) {
  if (!b.usuario_id && !b.usuario_nombre) return `<div class="user-cell"><span class="avatar sm bit-sistema">${icon('cpu')}</span><span class="user-txt"><b>Sistema</b><small>Proceso automático</small></span></div>`;
  const u = b.usuario_id ? cat?.usuario(b.usuario_id) : null;
  return `<div class="user-cell">${avatarHTML(quien(b), u?.foto, 'sm')}<span class="user-txt"><b>${esc(quien(b))}</b><small>${esc(u?.puesto || '')}</small></span></div>`;
}
function describir(b) {
  const A = `<b>${esc(quien(b))}</b>`;
  const mod = esc(TABLAS[b.tabla]?.[0] || b.tabla);
  const c = b.cambios || {};
  if (b.accion === 'IMPORT') return `${A} importó el historial del sistema anterior: ${esc(Object.entries(c).map(([a, n]) => `${a} ${n}`).join(' · '))}`;
  const obj = b.registro_id && !/^[0-9a-f-]{36}$/.test(b.registro_id) ? b.registro_id : null;
  const reg = obj ? ` <b>${esc(typeof obj === 'string' ? obj : String(obj))}</b>` : '';
  if (b.accion === 'INSERT') return `${A} registró ${mod}${reg}`;
  if (b.accion === 'DELETE') return `${A} eliminó ${mod}${reg}`;
  const l = [...new Set(Object.keys(c).filter((k) => !OCULTOS.has(k)).map(etiqueta))];
  const lista = l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || 'datos';
  if (ACC[b.accion] && b.accion !== 'UPDATE') return `${A} · ${esc(ACC[b.accion][0].toLowerCase())} en ${mod}${reg}${l.length ? ` <span class="bit-campos">(${esc(lista)})</span>` : ''}`;
  return `${A} cambió ${esc(lista)} en ${mod}${reg}`;
}

const inicioDia = (f) => `${f}T00:00:00-06:00`;
const finDia = (f) => `${f}T23:59:59.999-06:00`;
function consulta(v, conteo = true) {
  let q = sb.from('bitacora_traz').select('*', conteo ? { count: 'exact' } : undefined);
  const s = sanitizeSearch(v.q);
  if (s) q = q.or(`usuario_nombre.ilike.*${s}*,registro_id.ilike.*${s}*`);
  if (v.tabla) q = q.eq('tabla', v.tabla);
  if (v.acc) q = q.eq('accion', v.acc);
  if (v.desde) q = q.gte('created_at', inicioDia(v.desde));
  if (v.hasta) q = q.lte('created_at', finDia(v.hasta));
  return q.order('created_at', { ascending: false }).order('id', { ascending: false });
}
const valores = () => ({ q: root.querySelector('#b-q').value, tabla: root.querySelector('#b-tabla').value, acc: root.querySelector('#b-acc').value, desde: root.querySelector('#b-desde').value, hasta: root.querySelector('#b-hasta').value });

function pintar() {
  const body = root.querySelector('#b-body');
  if (!filas.length) { body.innerHTML = `<div class="rp-vacio">${emoji('n_bitacora')}<p>Sin movimientos con estos filtros.</p></div>`; return; }
  const paginas = Math.max(1, Math.ceil(total / POR_PAG));
  const ini = (pagina - 1) * POR_PAG;
  let dia = '';
  const diaDe = (b) => fmtDateTime(b.created_at).split(',')[0];
  const porDia = filas.reduce((m, b) => m.set(diaDe(b), (m.get(diaDe(b)) || 0) + 1), new Map());
  const hoyTxt = fmtDateTime(new Date().toISOString()).split(',')[0], ayerTxt = fmtDateTime(new Date(Date.now() - 864e5).toISOString()).split(',')[0];
  body.innerHTML = `<div class="table-wrap responsive rp-wrap bit-wrap"><table class="table bit-tabla"><thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Módulo</th><th>Acción</th><th class="col-desc">Descripción</th><th></th></tr></thead><tbody>
    ${filas.map((b) => {
      const d = fmtDateTime(b.created_at).split(',')[0];
      const sep = d !== dia ? `<tr class="bit-dia"><td colspan="6"><span class="bit-dia-in">${icon('calendar-days')}<b>${d === hoyTxt ? 'Hoy' : d === ayerTxt ? 'Ayer' : esc(d)}</b>${d === hoyTxt || d === ayerTxt ? `<small>${esc(d)}</small>` : ''}<em>${porDia.get(d)} ${porDia.get(d) === 1 ? 'movimiento' : 'movimientos'}</em></span></td></tr>` : '';
      dia = d;
      const a = ACC[b.accion] || [b.accion, 'gray', 'dot'], t = TABLAS[b.tabla] || [b.tabla, 'n_bitacora'];
      return `${sep}<tr data-ver="${b.id}" class="clickable bit-ev a-${esc(b.accion)}">
      <td data-label="Fecha y hora"><div class="td-in"><span class="bit-hora">${icon('clock-3')}${esc(fmtDateTime(b.created_at).split(',').slice(1).join(',').trim() || fmtDateTime(b.created_at))}</span></div></td>
      <td data-label="Usuario"><div class="td-in">${actorHTML(b)}</div></td>
      <td data-label="Módulo"><div class="td-in"><span class="bit-mod"><span class="bit-mod-ico">${emoji(t[1])}</span>${esc(t[0])}</span></div></td>
      <td data-label="Acción"><div class="td-in"><span class="pill ${a[1]}">${icon(a[2])} ${esc(a[0])}</span></div></td>
      <td data-label="Descripción" class="col-desc"><div class="td-in"><span class="bit-desc">${describir(b)}</span></div></td>
      <td class="actions"><div class="td-in"><button class="icon-btn" data-ver="${b.id}" title="Ver detalle" aria-label="Ver detalle">${icon('eye')}</button></div></td></tr>`;
    }).join('')}</tbody></table></div>
    <div class="pager rp-pager"><span>Mostrando <b>${fmtNum(ini + 1)} a ${fmtNum(ini + filas.length)}</b> de <b>${fmtNum(total)}</b> movimientos</span>
      <div class="pager-ctrl"><button class="btn secondary sm" data-pg="1" ${pagina <= 1 ? 'disabled' : ''} aria-label="Primera página">${icon('chevrons-left')}</button><button class="btn secondary sm" data-pg="${pagina - 1}" ${pagina <= 1 ? 'disabled' : ''}>${icon('chevron-left')} Anterior</button>
        <span>Página ${pagina} de ${paginas}</span><button class="btn secondary sm" data-pg="${pagina + 1}" ${pagina >= paginas ? 'disabled' : ''}>Siguiente ${icon('chevron-right')}</button><button class="btn secondary sm" data-pg="${paginas}" ${pagina >= paginas ? 'disabled' : ''} aria-label="Última página">${icon('chevrons-right')}</button></div></div>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const body = root?.querySelector('#b-body');
  if (!body) return;
  try {
    const ini = (pagina - 1) * POR_PAG;
    const { data, error, count } = await consulta(valores()).range(ini, ini + POR_PAG - 1);
    if (error) throw error;
    if (t !== token || !root) return;
    filas = data || []; total = count || 0;
    pintar();
  } catch (err) { if (t === token && root) { body.innerHTML = errorState(err); refreshIcons(); } }
}

// Resumen de actividad
async function resumen() {
  const hoy = todayISO();
  const n = async (desde) => (await sb.from('bitacora_traz').select('id', { count: 'exact', head: true }).gte('created_at', inicioDia(desde))).count || 0;
  const [tot, d1, d7, d30] = await Promise.all([sb.from('bitacora_traz').select('id', { count: 'exact', head: true }).then((r) => r.count || 0), n(hoy), n(addDays(hoy, -6)), n(addDays(hoy, -29))]);
  if (!root) return;
  root.querySelector('#b-res').innerHTML = resumenTiles([
    { ilus: 'n_bitacora', l: 'Movimientos registrados', v: fmtNum(tot), tono: 'green', nota: 'Desde el inicio', go: 'b-desde:|b-hasta:' },
    { ilus: 'reloj', l: 'Hoy', v: fmtNum(d1), tono: 'blue', nota: 'Movimientos del día', go: `b-desde:${hoy}|b-hasta:` },
    { ilus: 'calendario', l: 'Últimos 7 días', v: fmtNum(d7), tono: 'violet', nota: 'Semana móvil', go: `b-desde:${addDays(hoy, -6)}|b-hasta:` },
    { ilus: 'k_dias', l: 'Últimos 30 días', v: fmtNum(d30), tono: 'gold', nota: 'Mes móvil', go: `b-desde:${addDays(hoy, -29)}|b-hasta:` },
  ]);
  animarCifras(root.querySelector('#b-res'));
}

function detalle(b) {
  const c = b.cambios || {};
  const cambio = !['INSERT', 'DELETE', 'IMPORT'].includes(b.accion);
  const lineas = Object.entries(c).filter(([k]) => !OCULTOS.has(k)).map(([k, v]) => {
    const par = cambio && Array.isArray(v) && v.length === 2;
    return `<tr><td class="izq"><b>${esc(etiqueta(k))}</b></td>${par ? `<td class="izq bit-antes">${esc(txtV(k, v[0]))}</td><td class="izq bit-despues">${esc(txtV(k, v[1]))}</td>` : `<td class="izq" colspan="2">${esc(txtV(k, v))}</td>`}</tr>`;
  }).join('');
  const a = ACC[b.accion] || [b.accion, 'gray', 'dot'], t = TABLAS[b.tabla] || [b.tabla, 'n_bitacora'];
  openModal({
    title: `${a[0]} · ${t[0]}`, subtitle: fmtDateTime(b.created_at), size: 'lg',
    body: `<div class="md ficha"><div class="fh t-${a[1] === 'bad' ? 'danger' : a[1] === 'ok' ? 'ok' : a[1] === 'warn' ? 'warn' : 'blue'}"><span class="fh-ilus">${emoji(t[1])}</span><div class="fh-txt"><span class="fh-folio">${esc(b.registro_id || `Movimiento #${b.id}`)}</span><h3>${esc(t[0])}</h3><p>${describir(b)}</p>
      <div class="fh-pills"><span class="pill ${a[1]}">${icon(a[2])} ${esc(a[0])}</span></div></div></div>
      <div class="fp"><div class="fp-it"><small>Realizado por</small>${actorHTML(b)}</div><div class="fp-it"><small>Fecha y hora</small><b>${esc(fmtDateTime(b.created_at))}</b></div><div class="fp-it"><small>Folio del movimiento</small><b class="mono">#${b.id}</b></div></div>
      ${lineas ? `<div class="table-wrap"><table class="table compact bit-diff"><thead><tr><th class="izq">Campo</th>${cambio ? '<th class="izq">Antes</th><th class="izq">Después</th>' : '<th class="izq" colspan="2">Valor</th>'}</tr></thead><tbody>${lineas}</tbody></table></div>` : '<p class="fs-vacio">Sin detalle de campos.</p>'}
      <p class="hint">${icon('lock')} La bitácora es de solo lectura: nadie puede editarla.</p></div>`,
  });
}

function exportar() {
  consulta(valores(), false).limit(5000).then(({ data, error }) => {
    if (error) throw error;
    descargar(`bitacora-${todayISO()}.csv`, toCSV(data || [], [{ label: 'Fecha', get: (b) => fmtDateTime(b.created_at) }, { label: 'Usuario', get: (b) => quien(b) }, { label: 'Módulo', get: (b) => TABLAS[b.tabla]?.[0] || b.tabla },
      { label: 'Acción', get: (b) => (ACC[b.accion] || [b.accion])[0] }, { label: 'Registro', get: (b) => b.registro_id }, { label: 'Cambios', get: (b) => JSON.stringify(b.cambios) }]));
  });
}

export default {
  async render(el) {
    root = el; pagina = 1;
    el.innerHTML = `${encabezado({ eyebrow: 'Auditoría', titulo: 'Bitácora', texto: 'Cada alta, cambio y acción: quién, qué y cuándo.', acciones: `<button class="btn btn-sheets" data-csv>${ICONO_SHEETS} Exportar</button>` })}
      <div class="pt-kpis" id="b-res">${'<div class="skeleton" style="height:150px"></div>'.repeat(4)}</div>
      <div class="card"><div class="toolbar bit-filtros">
        <div class="search">${icon('search')}<input type="search" id="b-q" placeholder="Buscar por persona o registro" aria-label="Buscar" autocomplete="off"></div>
        <label class="sr-only" for="b-tabla">Módulo</label><select id="b-tabla"><option value="">Todos los módulos</option>${Object.entries(TABLAS).map(([k, [l]]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
        <label class="sr-only" for="b-acc">Acción</label><select id="b-acc"><option value="">Todas las acciones</option>${[...new Map(Object.entries(ACC).map(([k, [l]]) => [k, l])).entries()].map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select>
        <span class="date-range">${icon('calendar')}<input type="date" id="b-desde" aria-label="Desde" max="${todayISO()}"> a <input type="date" id="b-hasta" aria-label="Hasta" max="${todayISO()}"></span>
        <button type="button" class="btn secondary sm" data-limpiar>${icon('rotate-ccw')} Limpiar</button></div>
        <div id="b-body"><div class="skeleton" style="height:320px"></div></div></div>`;
    refreshIcons();
    el.querySelector('#b-q').addEventListener('input', debounce(() => { pagina = 1; cargar(); }, 350));
    el.querySelectorAll('#b-tabla, #b-acc, #b-desde, #b-hasta').forEach((s) => s.addEventListener('change', () => { pagina = 1; cargar(); }));
    el.addEventListener('click', (e) => {
      if (clicKpi(e, el, () => { pagina = 1; cargar(); })) return;
      if (e.target.closest('[data-action="retry"]')) { cargar(); return; }
      if (e.target.closest('[data-csv]')) { exportar(); return; }
      if (e.target.closest('[data-limpiar]')) { el.querySelectorAll('#b-q, #b-tabla, #b-acc, #b-desde, #b-hasta').forEach((i) => { i.value = ''; }); pagina = 1; cargar(); return; }
      const pg = e.target.closest('[data-pg]');
      if (pg && !pg.disabled) { pagina = Number(pg.dataset.pg); cargar(); el.querySelector('#b-body').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const v = e.target.closest('[data-ver]');
      if (v) { const b = filas.find((x) => String(x.id) === v.dataset.ver); if (b) detalle(b); }
    });
    cat = await getCatalogos().catch(() => null);
    resumen().catch(() => {});
    await cargar();
  },
  destroy() { token++; root = null; },
};
