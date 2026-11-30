// =====================================================================
// Panel principal: bienvenida, indicadores del día, alertas de inventario
// (las mismas de la v1) e Inventario global: el disponible total de cada
// materia prima sumando todos sus lotes.
// =====================================================================
import {
  sb, state, esc, icon, refreshIcons, kpiHTML, animarCifras, fmtNum, fmtCant, navigate, emoji, errorState, getCatalogos, getLotes, invalidarLotes,
  todayISO, esAlmacen, filtrosSesion, debounce,
} from '../core.js';
import { coincide } from '../ui.js';
import { cargarDisponible } from './inventario.js';

let root = null, token = 0, datos = null;
const seccion = (titulo, sub) => `<div class="pn-sec"><h2>${esc(titulo)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;

function pintarGlobal() {
  const box = root?.querySelector('#pn-global');
  if (!box || !datos) return;
  const q = root.querySelector('#pn-q').value;
  const lista = datos.global.filter((f) => !q || coincide(q, f.mp.nombre, f.mp.codigo));
  box.innerHTML = lista.length ? `<div class="table-wrap responsive"><table class="table"><thead><tr><th class="izq">Materia prima</th><th>Código</th><th class="num">Lotes activos</th><th class="num">Disponible total</th></tr></thead><tbody>
    ${lista.map((f) => `<tr class="${f.total <= 0 ? 'tz-sin' : ''}"><td class="izq" data-label="Materia prima"><div class="td-in"><b>${esc(f.mp.nombre)}</b></div></td>
      <td data-label="Código"><div class="td-in"><span class="tz-chip gray">${esc(f.mp.codigo)}</span></div></td>
      <td class="num" data-label="Lotes activos"><div class="td-in">${fmtNum(f.lotes)}</div></td>
      <td class="num" data-label="Disponible total"><div class="td-in"><b>${fmtCant(f.total, f.mp.unidad_medida)}</b>${f.total <= 0 ? ' <span class="pill bad xs">Sin inventario</span>' : ''}</div></td></tr>`).join('')}</tbody></table></div>`
    : `<p class="hint">Nada coincide con la búsqueda.</p>`;
}

function pintar() {
  const d = datos, box = root.querySelector('#pn-body');
  const hoy = todayISO();
  const alertas = [];
  if (d.incompletos > 0) alertas.push({ t: `${d.incompletos} plan(es) de producción con abastecimiento incompleto`, nivel: 'Alta', cls: 'bad', ilus: 'n_alerta', go: '#/abastecimiento' });
  if (d.sinStock > 0) alertas.push({ t: `${d.sinStock} materia(s) prima(s) del catálogo sin inventario disponible`, nivel: 'Media', cls: 'warn', ilus: 'k_stock', go: '#/inventario' });
  box.innerHTML = `${seccion('Hoy', `Producción y abastecimiento del ${hoy.split('-').reverse().join('/')}`)}
    <div class="grid grid-4 pn-kpis">
      ${kpiHTML({ tono: 'blue', ilus: 'receta', label: 'Planes de hoy', valor: fmtNum(d.planesHoy), desc: `${fmtNum(d.batchesHoy)} batches planeados`, go: '#/plan' })}
      ${kpiHTML({ tono: d.incompletos ? 'red' : 'green', ilus: 'abastecimiento', label: 'Abastecimiento incompleto', valor: fmtNum(d.incompletos), desc: 'Planes a los que les falta material', go: '#/abastecimiento' })}
      ${kpiHTML({ tono: 'orange', ilus: 'supervision', label: 'Por confirmar', valor: fmtNum(d.porConfirmar), desc: 'Asignaciones pendientes del supervisor', go: '#/asignaciones' })}
      ${kpiHTML({ tono: 'green', ilus: 'n_lotes', label: 'Lotes con inventario', valor: fmtNum(d.lotesActivos), desc: `${fmtNum(d.retenidos)} retenidos por calidad`, go: '#/inventario' })}
    </div>
    ${seccion('Alertas de inventario', '')}
    <div class="card tz-alertas">${alertas.length ? alertas.map((a) => `<button type="button" class="pend-item" data-go="${a.go}"><span class="pend-ico">${emoji(a.ilus)}</span><span class="pend-txt"><b>${esc(a.t)}</b><small>Toca para revisar</small></span><span class="pill ${a.cls}">${a.nivel}</span></button>`).join('')
      : `<div class="pend-vacio">${emoji('activo')}<p>Sin alertas: abastecimiento e inventario al día.</p></div>`}</div>
    ${seccion('Inventario global', 'Total disponible sumando todos los lotes de cada materia prima, sin importar de cuál llegó')}
    <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="pn-q" type="search" placeholder="Buscar materia prima" autocomplete="off" value="${esc(filtrosSesion.get('pn.q') || '')}"></div></div><div id="pn-global"></div></div>`;
  box.querySelector('#pn-q').addEventListener('input', debounce((e) => { filtrosSesion.set('pn.q', e.target.value); pintarGlobal(); }, 200));
  pintarGlobal();
  animarCifras(box);
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  try {
    invalidarLotes();
    const hoy = todayISO();
    const [cat, lotes, disp, planes, incomp, pend] = await Promise.all([
      getCatalogos(), getLotes(), cargarDisponible(),
      sb.from('planes_traz').select('id, batches_planeados').eq('fecha', hoy),
      sb.from('planes_traz').select('id', { count: 'exact', head: true }).eq('estatus_abastecimiento', 'Incompleto'),
      sb.from('asignaciones_traz').select('id', { count: 'exact', head: true }).eq('estatus', 'Pendiente'),
    ]);
    [planes, incomp, pend].forEach((r) => { if (r.error) throw r.error; });
    if (t !== token || !root) return;
    const agg = new Map();
    disp.forEach((r) => { const c = agg.get(r.materia_prima_id) || { total: 0, lotes: 0 }; c.total += Number(r.disponible); if (Number(r.disponible) > 0) c.lotes += 1; agg.set(r.materia_prima_id, c); });
    const global = cat.materias.map((mp) => ({ mp, ...(agg.get(mp.id) || { total: 0, lotes: 0 }) })).sort((a, b) => b.total - a.total);
    const activos = disp.filter((r) => Number(r.disponible) > 0);
    datos = {
      global, sinStock: global.filter((g) => g.total <= 0).length, incompletos: incomp.count || 0, porConfirmar: pend.count || 0,
      planesHoy: planes.data.length, batchesHoy: planes.data.reduce((s, p) => s + p.batches_planeados, 0),
      lotesActivos: activos.length, retenidos: activos.filter((r) => lotes.get(r.lote_id)?.retenido).length,
    };
    pintar();
  } catch (err) { if (root) { root.querySelector('#pn-body').innerHTML = errorState(err); refreshIcons(); } }
}

export default {
  async render(el) {
    root = el; datos = null;
    const p = state.profile;
    const hora = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Mexico_City', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
    const saludo = hora < 12 ? 'Buenos días' : hora < 19 ? 'Buenas tardes' : 'Buenas noches';
    el.innerHTML = `<section class="page-intro pn-intro">
        <div><span class="eyebrow">Trazabilidad de materia prima</span>
          <h1 class="hello">${saludo}, ${esc(p.nombre.split(' ')[0])} ${emoji('huella', 'hello-ilus')}</h1>
          <p>Del almacén de materia prima a cada batch de producción: recepciones, lotes, abastecimiento por FIFO y confirmación en planta.</p></div>
        ${esAlmacen() ? `<div class="toolbar pn-per" style="margin:0"><button type="button" class="btn primary" data-go="#/recepciones?nueva=1">${icon('plus')} Nueva recepción</button><button type="button" class="btn secondary" data-go="#/plan?nuevo=1">${icon('calendar-plus')} Nuevo plan</button></div>` : ''}</section>
      <div id="pn-body"><div class="grid grid-4">${'<div class="skeleton" style="height:150px"></div>'.repeat(4)}</div><div class="skeleton" style="height:340px;margin-top:16px"></div></div>`;
    refreshIcons();
    el.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) { navigate(g.dataset.go); return; }
      if (e.target.closest('[data-action="retry"]')) cargar();
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-go]')) navigate(e.target.dataset.go); });
    await cargar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; datos = null; },
};
