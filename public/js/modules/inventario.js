// =====================================================================
// Inventario por lote (lotes con disponible; Almacén retiene o libera por
// calidad) e Históricos (lotes agotados, que nunca se borran).
// Publica cargarDisponible() para el Panel.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, fetchAll, getCatalogos, getLotes, invalidarLotes, fmtCant, fmtDate,
  chipEtiqueta, chipLote, esAlmacen, emoji, confirmDialog, filtrosSesion, debounce, animarCifras,
} from '../core.js';
import { encabezado, pestanas, coincide, resumenTiles, clicKpi } from '../ui.js';

// Disponible de cada lote (vista disponible_lote_traz)
export const cargarDisponible = () => fetchAll(() => sb.from('disponible_lote_traz').select('lote_id, materia_prima_id, disponible'));

let root = null, token = 0, datos = null;
const tab = () => filtrosSesion.get('inv.tab') || 'lote';

function filas(d) {
  const { cat, lotes, disp } = d;
  return disp.map((r) => {
    const l = lotes.get(r.lote_id);
    return { ...r, disponible: Number(r.disponible), mp: cat.materia(r.materia_prima_id), lote: l, prov: l ? cat.proveedor(l.proveedor_id) : null };
  });
}

function pintar() {
  const body = root?.querySelector('#inv-body');
  if (!body || !datos) return;
  const q = root.querySelector('#inv-q').value;
  const t = tab();
  const todas = filas(datos);
  const activos = todas.filter((f) => f.disponible > 0).sort((a, b) => b.disponible - a.disponible);
  const agotados = todas.filter((f) => f.disponible === 0).sort((a, b) => (b.lote?.fecha_recepcion || '').localeCompare(a.lote?.fecha_recepcion || ''));
  root.querySelector('#inv-tabs').innerHTML = pestanas([{ k: 'lote', l: 'Inventario por lote', ico: 'layers', n: activos.length }, { k: 'historicos', l: 'Históricos', ico: 'archive', n: agotados.length }], t);
  const lista = (t === 'lote' ? activos : agotados).filter((f) => !q || coincide(q, f.mp?.nombre, f.lote?.lote_interno, f.lote?.lote_proveedor, f.prov?.nombre));
  const retenidos = activos.filter((f) => f.lote?.retenido).length;
  root.querySelector('#inv-res').innerHTML = t === 'lote' ? resumenTiles([
    { ilus: 'n_lotes', l: 'Lotes con inventario', v: activos.length, tono: 'green', nota: 'Con disponible mayor a cero', go: '@inv-body' },
    { ilus: 'paquete', l: 'Materias primas', v: new Set(activos.map((f) => f.materia_prima_id)).size, tono: 'teal', nota: 'Representadas en los lotes', go: '#/global' },
    { ilus: 'mp_retenida', l: 'Lotes retenidos', v: retenidos, tono: retenidos ? 'red' : 'slate', nota: 'Fuera del FIFO por calidad', go: '@inv-body' },
  ]) : resumenTiles([{ ilus: 'stock_bajo', l: 'Lotes agotados', v: agotados.length, tono: 'slate', nota: 'Con todo su historial', go: '@inv-body' }]);
  animarCifras(root.querySelector('#inv-res'));
  if (!lista.length) {
    body.innerHTML = emptyState({ ico: 'search-x', title: q ? 'Nada coincide con la búsqueda' : t === 'lote' ? 'Sin lotes con inventario disponible' : 'Todavía no hay lotes agotados' });
    refreshIcons(); return;
  }
  const alm = esAlmacen() && t === 'lote';
  body.innerHTML = `<div class="table-wrap responsive"><table class="table"><thead><tr><th class="izq">Materia prima</th><th>Lote interno</th><th>Lote proveedor</th><th class="izq">Proveedor</th><th>Etiqueta</th><th>Recepción</th><th>Caducidad</th><th class="num">Recibido</th>${t === 'lote' ? '<th class="num">Disponible</th>' : ''}${t === 'lote' ? '<th>Calidad</th>' : ''}</tr></thead><tbody>
    ${lista.slice(0, 600).map((f) => `<tr class="${f.lote?.retenido ? 'tz-retenido' : ''}">
      <td class="izq" data-label="Materia prima"><div class="td-in"><b>${esc(f.mp?.nombre || '—')}</b></div></td>
      <td data-label="Lote interno"><div class="td-in">${chipLote(f.lote?.lote_interno)}</div></td>
      <td data-label="Lote proveedor"><div class="td-in">${chipLote(f.lote?.lote_proveedor, 'gray')}</div></td>
      <td class="izq" data-label="Proveedor"><div class="td-in">${esc(f.prov?.nombre || '—')}</div></td>
      <td data-label="Etiqueta"><div class="td-in">${chipEtiqueta(f.lote?.color_etiqueta)}</div></td>
      <td data-label="Recepción"><div class="td-in">${fmtDate(f.lote?.fecha_recepcion)}</div></td>
      <td data-label="Caducidad"><div class="td-in">${fmtDate(f.lote?.fecha_caducidad)}</div></td>
      <td class="num" data-label="Recibido"><div class="td-in">${fmtCant(f.lote?.cantidad_recibida, f.mp?.unidad_medida)}</div></td>
      ${t === 'lote' ? `<td class="num" data-label="Disponible"><div class="td-in"><b>${fmtCant(f.disponible, f.mp?.unidad_medida)}</b></div></td>` : ''}
      ${t === 'lote' ? `<td data-label="Calidad"><div class="td-in">${f.lote?.retenido ? `<span class="pill bad">${icon('lock')} Retenido</span>` : '<span class="pill ok">Liberado</span>'}
        ${alm ? `<button type="button" class="btn sm ${f.lote?.retenido ? 's-green' : 's-red'}" data-ret="${esc(f.lote_id)}" data-v="${f.lote?.retenido ? '0' : '1'}">${f.lote?.retenido ? 'Liberar' : 'Retener'}</button>` : ''}</div></td>` : ''}
    </tr>`).join('')}</tbody></table></div>
    <p class="hint list-count">${lista.length} ${lista.length === 1 ? 'lote' : 'lotes'}${lista.length > 600 ? ' · se muestran los primeros 600; usa la búsqueda' : ''}</p>`;
  refreshIcons();
}

async function cargar(force = false) {
  const t = ++token;
  try {
    if (force) invalidarLotes();
    const [cat, lotes, disp] = await Promise.all([getCatalogos(), getLotes({ force }), cargarDisponible()]);
    if (t !== token || !root) return;
    datos = { cat, lotes, disp };
    pintar();
  } catch (err) { if (root) { root.querySelector('#inv-body').innerHTML = errorState(err); refreshIcons(); } }
}

export default {
  async render(el) {
    root = el; datos = null;
    el.innerHTML = `${encabezado({ eyebrow: 'Inventario', titulo: 'Inventario por lote', texto: 'Cuánto queda de cada lote; los agotados pasan a Históricos.' })}
      <div class="pt-kpis" id="inv-res"></div>
      <div id="inv-tabs"></div>
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="inv-q" type="search" placeholder="Buscar materia prima, lote o proveedor" autocomplete="off" value="${esc(filtrosSesion.get('inv.q') || '')}"></div></div>
        <div id="inv-body"><div class="skeleton" style="height:320px"></div></div></div>`;
    refreshIcons();
    el.querySelector('#inv-q').addEventListener('input', debounce((e) => { filtrosSesion.set('inv.q', e.target.value); pintar(); }, 200));
    el.addEventListener('click', async (e) => {
      if (clicKpi(e, el)) return;
      const tb = e.target.closest('[data-tab]');
      if (tb) { filtrosSesion.set('inv.tab', tb.dataset.tab); pintar(); return; }
      if (e.target.closest('[data-action="retry"]')) { cargar(true); return; }
      const r = e.target.closest('[data-ret]');
      if (r) {
        const retener = r.dataset.v === '1';
        if (retener && !await confirmDialog({ title: 'Retener lote', message: 'Mientras esté retenido, el lote queda fuera del FIFO: no se considera al generar ni reabastecer ningún plan.', confirmText: 'Retener', danger: true })) return;
        r.disabled = true;
        const { error } = await sb.rpc('retencion_lote_traz', { p_lote_id: r.dataset.ret, p_retenido: retener });
        if (error) { toast(errMsg(error), 'error'); r.disabled = false; return; }
        toast(retener ? 'Lote retenido: queda fuera del FIFO.' : 'Lote liberado: vuelve a estar disponible para asignarse.', 'success');
        await cargar(true);
      }
    });
    await cargar(true);
  },
  actualizar() { return cargar(true); },
  destroy() { token++; root = null; datos = null; },
};
