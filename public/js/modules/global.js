// =====================================================================
// Inventario global: el disponible de cada materia prima sumando todos
// sus lotes (como la pestaña «Inventario global» de la v1), con lo
// reservado en propuestas sin confirmar, lo retenido y la caducidad más
// próxima de lo que queda.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, errorState, emptyState, fetchAll, getCatalogos, getLotes, invalidarLotes, fmtCant, fmtNum, fmtDate,
  filtrosSesion, debounce, animarCifras, todayISO, addDays,
} from '../core.js';
import { encabezado, coincide, resumenTiles, chipsEstado, clicKpi } from '../ui.js';

const ESTADOS = ['Con inventario', 'Por agotarse', 'Sin inventario'];
let root = null, token = 0, datos = null;
const est = () => filtrosSesion.get('gl.est') || '';

function estado(f) { return f.total <= 0 ? 'Sin inventario' : f.libre <= 0 ? 'Por agotarse' : 'Con inventario'; }

function pintar() {
  const body = root?.querySelector('#gl-body');
  if (!body || !datos) return;
  const q = root.querySelector('#gl-q').value;
  const todas = datos.filas;
  const conteo = Object.fromEntries(ESTADOS.map((e) => [e, todas.filter((f) => estado(f) === e).length]));
  root.querySelector('#gl-res').innerHTML = resumenTiles([
    { ilus: 'paquete', l: 'Con inventario', v: conteo['Con inventario'], tono: 'teal', nota: 'Materias primas listas para usarse', go: 'chip:Con inventario' },
    { ilus: 'k_atencion', l: 'Por agotarse', v: conteo['Por agotarse'], tono: 'gold', nota: 'Todo lo que queda está reservado o retenido', go: 'chip:Por agotarse' },
    { ilus: 'stock_bajo', l: 'Sin inventario', v: conteo['Sin inventario'], tono: 'red', nota: 'Materias primas en cero', go: 'chip:Sin inventario' },
  ]);
  animarCifras(root.querySelector('#gl-res'));
  root.querySelector('#gl-chips').innerHTML = chipsEstado(ESTADOS, conteo, est());
  const lista = todas.filter((f) => (!est() || estado(f) === est()) && (!q || coincide(q, f.mp.nombre, f.mp.codigo)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'search-x', title: 'Nada coincide con los filtros' }); refreshIcons(); return; }
  const hoy = todayISO(), pronto = addDays(hoy, 15);
  const pill = { 'Con inventario': 'ok', 'Por agotarse': 'warn', 'Sin inventario': 'bad' };
  body.innerHTML = `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Materia prima</th><th>Código</th><th>Lotes</th><th>Disponible total</th><th>Reservado</th><th>Retenido</th><th>Libre para el FIFO</th><th>Próxima caducidad</th><th>Estado</th></tr></thead><tbody>
    ${lista.map((f) => { const u = f.mp.unidad_medida; const e = estado(f); return `<tr class="${f.total <= 0 ? 'tz-sin' : ''}">
      <td data-label="Materia prima"><div class="td-in"><b>${esc(f.mp.nombre)}</b></div></td>
      <td data-label="Código"><div class="td-in"><span class="tz-chip gray">${esc(f.mp.codigo)}</span></div></td>
      <td data-label="Lotes"><div class="td-in">${fmtNum(f.lotes)}</div></td>
      <td data-label="Disponible total"><div class="td-in"><b>${fmtCant(f.total, u)}</b></div></td>
      <td data-label="Reservado"><div class="td-in">${f.reservado > 0 ? fmtCant(f.reservado, u) : '<span class="cell-sub">—</span>'}</div></td>
      <td data-label="Retenido"><div class="td-in">${f.retenido > 0 ? `<span class="tz-chip red">${fmtCant(f.retenido, u)}</span>` : '<span class="cell-sub">—</span>'}</div></td>
      <td data-label="Libre para el FIFO"><div class="td-in"><b class="tz-libre">${fmtCant(Math.max(0, f.libre), u)}</b></div></td>
      <td data-label="Próxima caducidad"><div class="td-in">${f.caduca ? `<span class="${f.caduca < hoy ? 'tz-chip red' : f.caduca <= pronto ? 'tz-chip orange' : ''}">${fmtDate(f.caduca)}</span>` : '<span class="cell-sub">—</span>'}</div></td>
      <td data-label="Estado"><div class="td-in"><span class="pill ${pill[e]}">${e}</span></div></td></tr>`; }).join('')}</tbody></table></div>
    <p class="hint list-count">${lista.length} ${lista.length === 1 ? 'materia prima' : 'materias primas'} · «Libre para el FIFO» = disponible menos lo reservado y lo retenido.</p>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  try {
    invalidarLotes();
    const [cat, lotes, disp] = await Promise.all([
      getCatalogos(), getLotes(),
      fetchAll(() => sb.from('disponible_real_lote_traz').select('lote_id, materia_prima_id, disponible_bruto, reservado_borrador, disponible_real')),
    ]);
    if (t !== token || !root) return;
    const agg = new Map();
    disp.forEach((r) => {
      const bruto = Number(r.disponible_bruto), l = lotes.get(r.lote_id);
      if (bruto <= 0) return;
      const a = agg.get(r.materia_prima_id) || { total: 0, reservado: 0, retenido: 0, lotes: 0, caduca: null };
      a.total += bruto; a.lotes += 1; a.reservado += Number(r.reservado_borrador || 0);
      if (l?.retenido) a.retenido += bruto;
      if (l?.fecha_caducidad && (!a.caduca || l.fecha_caducidad < a.caduca)) a.caduca = l.fecha_caducidad;
      agg.set(r.materia_prima_id, a);
    });
    datos = {
      filas: cat.materias.map((mp) => { const a = agg.get(mp.id) || { total: 0, reservado: 0, retenido: 0, lotes: 0, caduca: null }; return { mp, ...a, libre: a.total - a.reservado - a.retenido }; })
        .sort((x, y) => y.total - x.total || x.mp.nombre.localeCompare(y.mp.nombre)),
    };
    pintar();
  } catch (err) { if (root) { root.querySelector('#gl-body').innerHTML = errorState(err); refreshIcons(); } }
}

export default {
  async render(el) {
    root = el; datos = null;
    el.innerHTML = `${encabezado({ eyebrow: 'Inventario', titulo: 'Inventario global', texto: 'Cuánto hay de cada materia prima, sumando todos sus lotes.' })}
      <div class="pt-kpis" id="gl-res"></div>
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="gl-q" type="search" placeholder="Buscar materia prima o código" autocomplete="off" value="${esc(filtrosSesion.get('gl.q') || '')}"></div></div>
        <div id="gl-chips"></div>
        <div id="gl-body"><div class="skeleton" style="height:320px"></div></div></div>`;
    refreshIcons();
    el.querySelector('#gl-q').addEventListener('input', debounce((e) => { filtrosSesion.set('gl.q', e.target.value); pintar(); }, 200));
    el.addEventListener('click', (e) => {
      if (clicKpi(e, el)) return;
      const ch = e.target.closest('[data-est]');
      if (ch) { filtrosSesion.set('gl.est', ch.dataset.est); pintar(); return; }
      if (e.target.closest('[data-action="retry"]')) cargar();
    });
    await cargar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; datos = null; },
};
