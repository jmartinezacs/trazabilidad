// =====================================================================
// Panel principal: bienvenida, resumen del día (recepciones, plan y
// abasto de hoy), indicadores, alertas de inventario (las de la v1) e
// Inventario global: el disponible total de cada materia prima.
// =====================================================================
import {
  sb, state, esc, icon, refreshIcons, kpiHTML, animarCifras, fmtNum, fmtCant, navigate, emoji, errorState, getCatalogos, getLotes, invalidarLotes,
  todayISO, esAlmacen, puedeRecibir, filtrosSesion, debounce, puntoReceta, estatusPill,
} from '../core.js';
import { coincide } from '../ui.js';
import { cargarDisponible } from './inventario.js';

let root = null, token = 0, datos = null;
const seccion = (titulo, sub) => `<div class="pn-sec"><h2>${esc(titulo)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
const plural = (n, uno, varios) => `${fmtNum(n)} ${n === 1 ? uno : varios}`;

function pintarGlobal() {
  const box = root?.querySelector('#pn-global');
  if (!box || !datos) return;
  const q = root.querySelector('#pn-q').value;
  const lista = datos.global.filter((f) => !q || coincide(q, f.mp.nombre, f.mp.codigo));
  box.innerHTML = lista.length ? `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Materia prima</th><th>Código</th><th>Lotes activos</th><th>Disponible total</th></tr></thead><tbody>
    ${lista.map((f) => `<tr class="${f.total <= 0 ? 'tz-sin' : ''}"><td data-label="Materia prima"><div class="td-in"><b>${esc(f.mp.nombre)}</b></div></td>
      <td data-label="Código"><div class="td-in"><span class="tz-chip gray">${esc(f.mp.codigo)}</span></div></td>
      <td data-label="Lotes activos"><div class="td-in">${fmtNum(f.lotes)}</div></td>
      <td data-label="Disponible total"><div class="td-in"><b>${fmtCant(f.total, f.mp.unidad_medida)}</b>${f.total <= 0 ? ' <span class="pill bad xs">Sin inventario</span>' : ''}</div></td></tr>`).join('')}</tbody></table></div>`
    : `<p class="hint">Nada coincide con la búsqueda.</p>`;
}

// Tarjeta del resumen del día: encabezado con cifra y lista corta
const tarjetaDia = ({ tono, ilus, titulo, cifra, sub, go, filas, vacio }) => `<article class="tz-dia-card t-${tono}">
  <button type="button" class="tz-dia-head" data-go="${go}">
    <span class="tz-dia-ico">${emoji(ilus)}</span>
    <span class="tz-dia-tit"><small>${esc(titulo)}</small><b data-cifra>${esc(cifra)}</b><em>${esc(sub)}</em></span>
    ${icon('chevron-right')}</button>
  <div class="tz-dia-lista">${filas.length ? filas.join('') : `<p class="tz-dia-vacio">${esc(vacio)}</p>`}</div></article>`;
const filaDia = (izq, der, sub = '') => `<div class="tz-dia-row"><span class="tz-dia-izq">${izq}${sub ? `<small>${sub}</small>` : ''}</span><span class="tz-dia-der">${der}</span></div>`;

function resumenDia(d, cat) {
  const recep = tarjetaDia({
    tono: 'blue', ilus: 'recepcion', titulo: 'Recepciones', cifra: fmtNum(d.recepHoy.length), sub: plural(d.lotesHoy, 'lote', 'lotes'), go: '#/recepciones', vacio: 'Todavía no llega ninguna entrega hoy.',
    filas: d.recepHoy.map((r) => filaDia(`<b>${esc(cat.proveedor(r.proveedor_id)?.nombre || '—')}</b>`, `<span class="tz-chip gray">${plural(r.lotes.length, 'lote', 'lotes')}</span>`,
      esc(r.lotes.map((l) => cat.materia(l.materia_prima_id)?.nombre).filter(Boolean).join(' · ')))),
  });
  const plan = tarjetaDia({
    tono: 'violet', ilus: 'receta', titulo: 'Plan de producción', cifra: fmtNum(d.planesHoy.length), sub: plural(d.planesHoy.reduce((s, p) => s + p.batches_planeados, 0), 'batch', 'batches'), go: '#/plan', vacio: 'No hay producción planeada para hoy.',
    filas: d.planesHoy.map((p) => { const r = cat.receta(p.receta_id); return filaDia(`<span class="tz-inline">${puntoReceta(r?.color)}<b>${esc(r?.nombre_producto || '—')}</b></span>`, estatusPill(p.estatus_abastecimiento), plural(p.batches_planeados, 'batch', 'batches')); }),
  });
  const abasto = tarjetaDia({
    tono: 'green', ilus: 'abastecimiento', titulo: 'Abastecido', cifra: fmtNum(d.abastoHoy.length), sub: d.abastoHoy.length === 1 ? 'materia prima surtida' : 'materias primas surtidas', go: '#/abastecimiento', vacio: 'Todavía no se surte material a producción.',
    filas: d.abastoHoy.map((a) => filaDia(`<b>${esc(a.mp?.nombre || '—')}</b>`, `<b class="tz-dia-cant">${fmtCant(a.cant, a.mp?.unidad_medida)}</b>`, plural(a.lotes.size, 'lote', 'lotes'))),
  });
  return `<div class="tz-dia">${recep}${plan}${abasto}</div>`;
}

function pintar() {
  const d = datos, box = root.querySelector('#pn-body');
  const hoy = todayISO();
  const alertas = [];
  if (d.incompletos > 0) alertas.push({ t: `${plural(d.incompletos, 'plan incompleto', 'planes incompletos')}`, s: 'Les falta material para producir', nivel: 'Alta', cls: 'bad', ilus: 'n_alerta', go: '#/abastecimiento' });
  if (d.sinStock > 0) alertas.push({ t: `${plural(d.sinStock, 'materia prima', 'materias primas')} sin inventario`, s: 'Revisa el inventario global', nivel: 'Media', cls: 'warn', ilus: 'stock_bajo', go: '#/global' });
  box.innerHTML = `${seccion('Resumen del día', hoy.split('-').reverse().join('/'))}
    ${resumenDia(d, d.cat)}
    ${seccion('Indicadores', '')}
    <div class="grid grid-4 pn-kpis">
      ${kpiHTML({ tono: 'red', ilus: 'abasto_incompleto', label: 'Abasto incompleto', valor: fmtNum(d.incompletos), desc: 'Planes a los que les falta material', go: '#/abastecimiento' })}
      ${kpiHTML({ tono: 'amber', ilus: 'acond_carnicos', label: 'Corte pendiente', valor: fmtCant(d.cortePend, 'kg'), desc: 'Cárnicos surtidos hoy sin batch registrado', go: '#/corte', texto: true })}
      ${kpiHTML({ tono: 'teal', ilus: 'n_lotes', label: 'Lotes activos', valor: fmtNum(d.lotesActivos), desc: `${fmtNum(d.retenidos)} retenidos por calidad`, go: '#/inventario' })}
      ${kpiHTML({ tono: 'slate', ilus: 'stock_bajo', label: 'Sin inventario', valor: fmtNum(d.sinStock), desc: 'Materias primas en cero', go: '#/global' })}
    </div>
    ${seccion('Alertas de inventario', '')}
    <div class="card tz-alertas">${alertas.length ? alertas.map((a) => `<button type="button" class="pend-item" data-go="${a.go}"><span class="pend-ico">${emoji(a.ilus)}</span><span class="pend-txt"><b>${esc(a.t)}</b><small>${esc(a.s)}</small></span><span class="pill ${a.cls}">${a.nivel}</span></button>`).join('')
      : `<div class="pend-vacio">${emoji('activo')}<p>Sin alertas: abastecimiento e inventario al día.</p></div>`}</div>
    ${seccion('Inventario global', 'Lo disponible de cada materia prima, sumando sus lotes')}
    <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="pn-q" type="search" placeholder="Buscar materia prima" autocomplete="off" value="${esc(filtrosSesion.get('pn.q') || '')}"></div><button type="button" class="btn secondary sm" data-go="#/global">${icon('warehouse')} Ver inventario global</button></div><div id="pn-global"></div></div>`;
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
    const [cat, lotes, disp, planes, incomp, pend, salidas] = await Promise.all([
      getCatalogos(), getLotes(), cargarDisponible(),
      sb.from('planes_traz').select('id, receta_id, batches_planeados, estatus_abastecimiento').eq('fecha', hoy).order('created_at'),
      sb.from('planes_traz').select('id', { count: 'exact', head: true }).eq('estatus_abastecimiento', 'Incompleto'),
      // Cárnicos surtidos para los planes de hoy (para el corte pendiente)
      sb.from('asignaciones_traz').select('id, materia_prima_id, cantidad_asignada, estatus, cono_id, plan:planes_traz!inner(fecha)').eq('plan.fecha', hoy).not('estatus', 'in', '("Borrador","Cancelado")'),
      // La Ciudad de México no tiene horario de verano: el día empieza a las 00:00 -06:00
      sb.from('movimientos_traz').select('lote_id, cantidad').eq('tipo', 'salida').gte('fecha', `${hoy}T00:00:00-06:00`),
    ]);
    [planes, incomp, pend, salidas].forEach((r) => { if (r.error) throw r.error; });
    const carnHoy = (pend.data || []).filter((a) => cat.materia(a.materia_prima_id)?.carnico && a.cono_id && a.estatus !== 'Borrador' && a.estatus !== 'Cancelado');
    let cortado = 0;
    if (carnHoy.length) { const { data: cs, error: ec } = await sb.from('cortes_traz').select('cantidad').in('asignacion_id', carnHoy.map((a) => a.id)); if (ec) throw ec; cortado = (cs || []).reduce((s, c) => s + Number(c.cantidad), 0); }
    if (t !== token || !root) return;
    const agg = new Map();
    disp.forEach((r) => { const c = agg.get(r.materia_prima_id) || { total: 0, lotes: 0 }; c.total += Number(r.disponible); if (Number(r.disponible) > 0) c.lotes += 1; agg.set(r.materia_prima_id, c); });
    const global = cat.materias.map((mp) => ({ mp, ...(agg.get(mp.id) || { total: 0, lotes: 0 }) })).sort((a, b) => b.total - a.total);
    const activos = disp.filter((r) => Number(r.disponible) > 0);
    // Recepciones de hoy, desde los lotes ya cargados
    const rec = new Map();
    lotes.forEach((l) => { if (l.fecha_recepcion !== hoy) return; const r = rec.get(l.recepcion_id) || { id: l.recepcion_id, proveedor_id: l.proveedor_id, lotes: [] }; r.lotes.push(l); rec.set(l.recepcion_id, r); });
    // Lo abastecido hoy (salidas reales) por materia prima
    const ab = new Map();
    salidas.data.forEach((m) => { const l = lotes.get(m.lote_id); if (!l) return; const a = ab.get(l.materia_prima_id) || { mp: cat.materia(l.materia_prima_id), cant: 0, lotes: new Set() }; a.cant += Number(m.cantidad); a.lotes.add(m.lote_id); ab.set(l.materia_prima_id, a); });
    datos = {
      cat, global, sinStock: global.filter((g) => g.total <= 0).length, incompletos: incomp.count || 0, cortePend: Math.max(0, carnHoy.reduce((s, a) => s + Number(a.cantidad_asignada), 0) - cortado),
      planesHoy: planes.data, recepHoy: [...rec.values()], lotesHoy: [...rec.values()].reduce((s, r) => s + r.lotes.length, 0),
      abastoHoy: [...ab.values()].sort((a, b) => b.cant - a.cant),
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
    const botones = [
      puedeRecibir() ? `<button type="button" class="btn primary" data-go="#/recepciones?nueva=1">${icon('plus')} Nueva recepción</button>` : '',
      esAlmacen() ? `<button type="button" class="btn secondary" data-go="#/plan?nuevo=1">${icon('calendar-plus')} Nuevo plan</button>` : '',
    ].join('');
    el.innerHTML = `<section class="page-intro pn-intro">
        <div><span class="eyebrow">Trazabilidad de materia prima</span>
          <h1 class="hello">${saludo}, ${esc(p.nombre.split(' ')[0])} ${emoji('huella', 'hello-ilus')}</h1>
          <p>Control total de la materia prima: desde su recepción hasta su abastecimiento y procesamiento.</p></div>
        ${botones ? `<div class="toolbar pn-per" style="margin:0">${botones}</div>` : ''}</section>
      <div id="pn-body"><div class="tz-dia">${'<div class="skeleton" style="height:220px"></div>'.repeat(3)}</div><div class="skeleton" style="height:340px;margin-top:16px"></div></div>`;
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
