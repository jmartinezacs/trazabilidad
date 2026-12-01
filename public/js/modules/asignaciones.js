// =====================================================================
// Asignaciones (2.4.0): vista teórica de lo surtido. Por cada plan de
// producción, qué lote (y cono, si aplica) cubre qué batches según la
// receta: teórica contra abastecida. Ya no lleva confirmación del
// supervisor; lo real de los cárnicos se registra en Corte de cárnicos.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, getCatalogos, fetchAll, fmtDate, fmtCant, fmtNum,
  filtrosSesion, debounce, puntoReceta, chipLote, chipEtiqueta, textoBatches, todayISO, estatusPill,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto, seccionarPorFecha, htmlSecciones } from '../ui.js';

let root = null, token = 0, asigs = [], cat = null, fechas = null, abiertos = new Set();
const requerida = (a) => Number((cat.receta(a.plan?.receta_id)?.detalle || []).find((d) => d.materia_prima_id === a.materia_prima_id)?.cantidad_requerida || 0);
const conoTxt = (a) => { const n = a.cono_id ? cat.cono(a.cono_id)?.numero : null; return n ? `<span class="tz-chip blue">${esc(n)}</span>` : '<span class="cell-sub">No aplica</span>'; };

function tablaPlan(plan, lista) {
  const r = cat.receta(plan.receta_id), abierto = abiertos.has(plan.id);
  const filas = lista.slice().sort((a, b) => (cat.materia(a.materia_prima_id)?.nombre || '').localeCompare(cat.materia(b.materia_prima_id)?.nombre || '') || a.batch_inicio - b.batch_inicio);
  const insumos = new Set(lista.map((a) => a.materia_prima_id)).size;
  return `<article class="tz-grupo tz-plegable ${abierto ? 'abierto' : ''}"><header class="tz-grupo-h oscuro" data-toggle="${plan.id}">
      <span class="tz-fecha">${fmtDate(plan.fecha)}</span>
      <b class="tz-grupo-t">${puntoReceta(r?.color)}${esc(r?.nombre_producto || '—')} · ${fmtNum(plan.batches_planeados)} batches</b>
      <span class="tz-chip gray">${insumos} ${insumos === 1 ? 'insumo' : 'insumos'} · ${lista.length} ${lista.length === 1 ? 'lote' : 'lotes'}</span>
      ${estatusPill(plan.estatus_abastecimiento)}<span class="tz-chev">${icon('chevron-down')}</span></header>
    <div class="tz-grupo-b"><div class="table-wrap responsive"><table class="table tz-asig"><thead><tr>
      <th>Materia prima</th><th>Lote interno</th><th>Lote proveedor</th><th>Etiqueta</th><th>Cono</th><th>Batches</th><th>Teórica</th><th>Abastecida</th></tr></thead><tbody>
      ${filas.map((a) => {
        const u = cat.materia(a.materia_prima_id)?.unidad_medida, teorica = (a.batch_fin - a.batch_inicio + 1) * requerida(a), dif = Number(a.cantidad_asignada) - teorica;
        return `<tr><td data-label="Materia prima"><div class="td-in"><b>${esc(cat.materia(a.materia_prima_id)?.nombre || '—')}</b></div></td>
          <td data-label="Lote interno"><div class="td-in">${chipLote(a.lote?.lote_interno)}</div></td>
          <td data-label="Lote proveedor"><div class="td-in">${chipLote(a.lote?.lote_proveedor, 'gray')}</div></td>
          <td data-label="Etiqueta"><div class="td-in">${chipEtiqueta(a.lote?.color_etiqueta)}</div></td>
          <td data-label="Cono"><div class="td-in">${conoTxt(a)}</div></td>
          <td data-label="Batches"><div class="td-in"><span class="tz-chip orange">${textoBatches(a.batch_inicio, a.batch_fin)}</span></div></td>
          <td data-label="Teórica"><div class="td-in">${fmtCant(teorica, u)}</div></td>
          <td data-label="Abastecida"><div class="td-in"><b>${fmtCant(a.cantidad_asignada, u)}</b>${Math.abs(dif) > 0.009 ? ` <small class="tz-dif ${dif > 0 ? 'mas' : 'menos'}">${dif > 0 ? '+' : '−'}${fmtCant(Math.abs(dif), u)}</small>` : ''}</div></td></tr>`;
      }).join('')}</tbody></table></div></div></article>`;
}

function pintar() {
  const body = root?.querySelector('#as-body');
  if (!body) return;
  const q = root.querySelector('#as-q').value;
  const lista = asigs.filter((a) => !q || coincide(q, cat.receta(a.plan?.receta_id)?.nombre_producto, cat.materia(a.materia_prima_id)?.nombre, a.lote?.lote_interno, a.lote?.lote_proveedor, a.cono_id ? cat.cono(a.cono_id)?.numero : ''));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: asigs.length ? 'Nada coincide con la búsqueda' : 'No hay material surtido en este rango de fechas' }); refreshIcons(); return; }
  const planes = new Map();
  lista.forEach((a) => { if (!planes.has(a.plan.id)) planes.set(a.plan.id, { plan: a.plan, lista: [] }); planes.get(a.plan.id).lista.push(a); });
  const grupos = [...planes.values()].sort((x, y) => y.plan.fecha.localeCompare(x.plan.fecha));
  body.innerHTML = htmlSecciones(seccionarPorFecha(grupos, (g) => g.plan.fecha), (g) => tablaPlan(g.plan, g.lista));
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('as.fechas', [desde, hasta]);
  try {
    cat = await getCatalogos();
    // Solo lo surtido: Almacén ya confirmó la salida (no propuestas en Borrador ni canceladas)
    const data = await fetchAll(() => {
      let q = sb.from('asignaciones_traz').select('id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, estatus, cono_id, lote:lotes_traz(lote_proveedor, lote_interno, color_etiqueta), plan:planes_traz!inner(id, fecha, receta_id, batches_planeados, estatus_abastecimiento)')
        .not('estatus', 'in', '("Borrador","Cancelado")').order('created_at', { ascending: false });
      if (desde) q = q.gte('plan.fecha', desde);
      if (hasta) q = q.lte('plan.fecha', hasta);
      return q;
    }, 5000);
    if (t !== token || !root) return;
    asigs = data.filter((a) => a.estatus !== 'Borrador' && a.estatus !== 'Cancelado');
    pintar();
  } catch (err) { if (root) { root.querySelector('#as-body').innerHTML = errorState(err); refreshIcons(); } }
}

export default {
  async render(el) {
    root = el; abiertos = new Set();
    const rango = filtrosSesion.get('as.fechas') || rangoPorDefecto(7, 2);
    el.innerHTML = `${encabezado({ eyebrow: 'Producción', titulo: 'Asignaciones', texto: 'Con lo surtido y el plan: qué lote y cono alcanza para qué batches.' })}
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="as-q" type="search" placeholder="Buscar receta, materia prima, lote o cono" autocomplete="off"></div>${filtroFechas('as', rango)}</div>
        <p class="hint tz-nota">${icon('info')} Es teórico: reparte lo surtido entre los batches según la receta. Lo real de los cárnicos se registra en <a href="#/corte">Corte de cárnicos</a>.</p></div>
      <div id="as-body"><div class="skeleton" style="height:320px"></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'as', () => cargar());
    el.querySelector('#as-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const tg = e.target.closest('[data-toggle]');
        if (tg) { const id = tg.dataset.toggle; abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); tg.parentElement.classList.toggle('abierto', abiertos.has(id)); }
      } catch (err) { toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
    // Los planes de hoy abiertos por defecto
    asigs.filter((a) => a.plan.fecha === todayISO()).forEach((a) => abiertos.add(a.plan.id));
    pintar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
