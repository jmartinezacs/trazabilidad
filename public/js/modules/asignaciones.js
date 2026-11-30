// =====================================================================
// Asignaciones: qué lote se asignó a qué rango de batches, con su cono y la
// confirmación del supervisor. El supervisor confirma batch por batch
// (alcanzó / faltó); la diferencia regresa al lote como reingreso y el FIFO
// busca el faltante en el siguiente lote.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, getCatalogos, invalidarLotes, fetchAll, fmtDate, fmtCant, esSupervisor,
  filtrosSesion, debounce, puntoReceta, estatusPill, chipLote, chipEtiqueta, textoBatches, todayISO, personaId, unidad, emoji,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto, chipsEstado, seccionarPorFecha, htmlSecciones } from '../ui.js';

const ESTATUS = ['Pendiente', 'Confirmado', 'Con discrepancia', 'No verificada', 'Cancelado'];
let root = null, token = 0, asigs = [], cat = null, fechas = null, abiertos = new Set();
const est = () => filtrosSesion.get('as.est') || '';
const requerida = (a) => Number((cat.receta(a.plan?.receta_id)?.detalle || []).find((d) => d.materia_prima_id === a.materia_prima_id)?.cantidad_requerida || 0);

function linea(a) {
  const r = cat.receta(a.plan?.receta_id), u = cat.materia(a.materia_prima_id)?.unidad_medida;
  const teorico = (a.batch_fin - a.batch_inicio + 1) * requerida(a), colchon = Math.max(0, Number(a.cantidad_asignada) - teorico);
  const cono = a.cono_id ? cat.cono(a.cono_id)?.numero : null;
  const puede = esSupervisor() && (a.estatus === 'Pendiente' || a.estatus === 'No verificada');
  return `<div class="tz-lote">
    <span><small>Receta</small><span class="tz-inline">${puntoReceta(r?.color)}${esc(r?.nombre_producto || "—")}</span></span>
    <span><small>Lote interno</small>${chipLote(a.lote?.lote_interno)}</span>
    <span><small>Lote proveedor</small>${chipLote(a.lote?.lote_proveedor, 'gray')}</span>
    ${a.lote?.color_etiqueta ? `<span><small>Etiqueta</small>${chipEtiqueta(a.lote.color_etiqueta)}</span>` : ''}
    <span><small>Cono</small>${cono ? `<span class="tz-chip blue">${esc(cono)}</span>` : '<span class="cell-sub">—</span>'}</span>
    <span><small>Batches</small><span class="tz-chip orange">${textoBatches(a.batch_inicio, a.batch_fin)}</span></span>
    <span><small>Teórica</small>${fmtCant(teorico, u)}</span>
    <span><small>Abastecida</small><b>${fmtCant(a.cantidad_asignada, u)}</b></span>
    ${colchon > 0.001 ? `<span><small>Colchón adicional</small><span class="tz-chip orange">+${fmtCant(colchon, u)}</span></span>` : ''}
    <span><small>Confirmado</small>${a.cantidad_confirmada !== null ? `<span class="tz-chip green">${fmtCant(a.cantidad_confirmada, u)}</span>` : '<span class="cell-sub">—</span>'}</span>
    <span><small>Estatus</small>${estatusPill(a.estatus)}</span>
    <span><small>Confirmó</small>${a.confirmado_por ? personaId(a.confirmado_por, cat) : '<span class="cell-sub">—</span>'}</span>
    ${puede ? `<span class="tz-lote-acc"><button type="button" class="btn sm s-green" data-confirmar="${a.id}">${icon('check')} Confirmar</button></span>` : ''}
  </div>`;
}

function grupoFecha([fecha, lista]) {
  const porMp = new Map();
  lista.forEach((a) => { if (!porMp.has(a.materia_prima_id)) porMp.set(a.materia_prima_id, []); porMp.get(a.materia_prima_id).push(a); });
  const abierto = abiertos.has(fecha);
  return `<article class="tz-grupo tz-plegable ${abierto ? 'abierto' : ''}"><header class="tz-grupo-h oscuro" data-toggle="${fecha}"><span class="tz-fecha">${fmtDate(fecha)}</span>
      <b class="tz-grupo-t">${fecha === todayISO() ? 'Hoy · ' : ''}${lista.length} asignación(es) · ${porMp.size} insumo(s)</b>
      ${lista.some((a) => a.estatus === 'Pendiente') ? `<span class="pill warn">${lista.filter((a) => a.estatus === 'Pendiente').length} por confirmar</span>` : ''}<span class="tz-chev">${icon('chevron-down')}</span></header>
    <div class="tz-grupo-b">${[...porMp.entries()].sort((a, b) => (cat.materia(a[0])?.nombre || '').localeCompare(cat.materia(b[0])?.nombre || '')).map(([mp, l]) => {
      const pend = l.some((a) => a.estatus === 'Pendiente' || a.estatus === 'No verificada');
      return `<div class="tz-insumo ${pend ? 'falta' : 'ok'}"><div class="tz-insumo-h"><b>${esc(cat.materia(mp)?.nombre || '—')}</b><span class="tz-chip ${pend ? 'orange' : 'green'}">${l.length} lote(s)</span></div>
        <div class="tz-lotes">${l.sort((a, b) => a.batch_inicio - b.batch_inicio).map(linea).join('')}</div></div>`;
    }).join('')}</div></article>`;
}

function pintar() {
  const body = root?.querySelector('#as-body');
  if (!body) return;
  const q = root.querySelector('#as-q').value;
  const conteo = Object.fromEntries(ESTATUS.map((e) => [e, asigs.filter((a) => a.estatus === e).length]));
  root.querySelector('#as-chips').innerHTML = chipsEstado(ESTATUS, conteo, est());
  const lista = asigs.filter((a) => (!est() || a.estatus === est()) && (!q || coincide(q, cat.receta(a.plan?.receta_id)?.nombre_producto, cat.materia(a.materia_prima_id)?.nombre, a.lote?.lote_interno, a.lote?.lote_proveedor)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: asigs.length ? 'Nada coincide con la búsqueda' : 'No hay asignaciones en este rango de fechas' }); refreshIcons(); return; }
  const porFecha = new Map();
  lista.forEach((a) => { const f = a.plan?.fecha || ''; if (!porFecha.has(f)) porFecha.set(f, []); porFecha.get(f).push(a); });
  body.innerHTML = htmlSecciones(seccionarPorFecha([...porFecha.entries()], (x) => x[0]), grupoFecha);
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('as.fechas', [desde, hasta]);
  try {
    cat = await getCatalogos();
    const data = await fetchAll(() => {
      let q = sb.from('asignaciones_traz').select('id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, cantidad_confirmada, cono_verificado, estatus, cono_id, confirmado_por, created_at, lote:lotes_traz(lote_proveedor, lote_interno, color_etiqueta), plan:planes_traz!inner(id, fecha, receta_id, batches_planeados)')
        .neq('estatus', 'Borrador').order('created_at', { ascending: false });
      if (desde) q = q.gte('plan.fecha', desde);
      if (hasta) q = q.lte('plan.fecha', hasta);
      return q;
    }, 5000);
    if (t !== token || !root) return;
    asigs = data;
    pintar();
  } catch (err) { if (root) { root.querySelector('#as-body').innerHTML = errorState(err); refreshIcons(); } }
}

// ---------- Confirmación del supervisor ----------
function confirmar(a) {
  const mp = cat.materia(a.materia_prima_id), u = mp?.unidad_medida, r = cat.receta(a.plan?.receta_id);
  const req = requerida(a), n = a.batch_fin - a.batch_inicio + 1, asignado = Number(a.cantidad_asignada);
  const colchon = asignado > n * req + 0.001;
  // Con colchón, la teórica se reparte pareja (nunca se muestra el colchón como receta); sin él, el último batch puede quedar parcial
  const teoricas = Array.from({ length: n }, (_, i) => (colchon ? req : (i === n - 1 ? asignado - (n - 1) * req : req)));
  const cono = a.cono_id ? cat.cono(a.cono_id)?.numero : null;
  const leer = (row) => {
    const t = Number(row.dataset.t), v = row.querySelector('[data-real]').value;
    if (row.querySelector('[data-ok]').checked) return t;
    if (row.dataset.modo === 'falto') { const f = v === '' ? t : Number(v); return Number.isNaN(f) || f < 0 ? null : Math.max(0, t - f); }
    const x = v === '' ? 0 : Number(v); return Number.isNaN(x) || x < 0 ? null : x;
  };
  return openModal({
    title: 'Confirmar asignación', subtitle: `${r?.nombre_producto || '—'} · ${fmtDate(a.plan?.fecha)} · ${mp?.nombre || ''}`, size: 'lg', submitText: 'Confirmar', confirmDiscard: false,
    body: `<div class="tz-info">Lote interno: ${chipLote(a.lote?.lote_interno)} · Lote proveedor: ${chipLote(a.lote?.lote_proveedor, 'gray')}<br>
        Cono asignado: ${cono ? `<span class="tz-chip blue">${esc(cono)}</span>` : 'ninguno'} · Cantidad abastecida: <b>${fmtCant(asignado, u)}</b>
        ${colchon ? `<br><span class="tz-aviso">${icon('alert-triangle')} Incluye colchón extra de Almacén; la teórica de cada batch sigue siendo la de la receta.</span>` : ''}</div>
      <h4 class="u-sec">${emoji('paquete', 'sm')} Batches de este lote</h4>
      <p class="hint">Cada batch queda marcado como cubierto. Desmarca solo el que no alcanzó y escribe cuánto sí se usó (o cuánto faltó); la diferencia se busca sola en el siguiente lote.</p>
      <div class="tz-batches">${teoricas.map((t, i) => `<div class="tz-batch" data-t="${t}" data-modo="alcanzo">
        <span class="tz-batch-n">${a.batch_inicio + i}</span><label class="opt-check"><input type="checkbox" data-ok checked><span class="mc-box">${icon('check')}</span><span>Batch ${a.batch_inicio + i}</span></label>
        <span class="tz-batch-t">Teórica: ${fmtCant(t, u)}</span>
        <span class="seg tz-modo hidden"><button type="button" class="active" data-modo="alcanzo">Alcanzó</button><button type="button" data-modo="falto">Faltó</button></span>
        <input type="number" class="hidden" data-real min="0" step="0.01" inputmode="decimal" placeholder="0 si no se usó nada" aria-label="Cantidad del batch ${a.batch_inicio + i} (${esc(unidad(u))})"></div>`).join('')}</div>
      <div class="tz-vivo" data-vivo></div>
      <h4 class="u-sec">${emoji('k_cono', 'sm')} Cono</h4>
      <label class="switch-row"><span><b>El cono físico coincide con el que muestra el sistema</b><br><small class="hint">Si no coincide, la asignación queda «Con discrepancia».</small></span><input type="checkbox" name="cono" checked></label>`,
    onOpen: ({ wrap }) => {
      const vivo = wrap.querySelector('[data-vivo]');
      const resumen = () => {
        const total = [...wrap.querySelectorAll('.tz-batch')].reduce((s, row) => s + (leer(row) ?? 0), 0);
        const completo = total >= asignado - 0.001;
        vivo.className = `tz-vivo ${completo ? 'ok' : 'falta'}`;
        vivo.textContent = completo ? `✓ Vas a confirmar el total abastecido: ${fmtCant(total, u)}` : `Vas a confirmar ${fmtCant(total, u)} de ${fmtCant(asignado, u)}; la diferencia se reabastece sola del siguiente lote.`;
      };
      wrap.querySelectorAll('.tz-batch').forEach((row) => {
        const chk = row.querySelector('[data-ok]'), real = row.querySelector('[data-real]'), modo = row.querySelector('.tz-modo');
        chk.addEventListener('change', () => { row.classList.toggle('off', !chk.checked); real.classList.toggle('hidden', chk.checked); modo.classList.toggle('hidden', chk.checked); if (!chk.checked) real.focus(); resumen(); });
        modo.addEventListener('click', (e) => { const b = e.target.closest('[data-modo]'); if (!b) return; row.dataset.modo = b.dataset.modo; modo.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b)); real.placeholder = b.dataset.modo === 'falto' ? '¿Cuánto faltó?' : '0 si no se usó nada'; resumen(); });
        real.addEventListener('input', resumen);
      });
      resumen();
    },
    onSubmit: async ({ form, setError }) => {
      const vals = [...form.querySelectorAll('.tz-batch')].map(leer);
      if (vals.some((v) => v === null)) { setError('La cantidad no puede ser negativa.'); return false; }
      const total = Math.round(vals.reduce((s, v) => s + v, 0) * 1000) / 1000;
      const { error } = await sb.rpc('confirmar_asignacion_traz', { p_asignacion_id: a.id, p_cantidad: total, p_cono_verificado: form.cono.checked });
      if (error) throw error;
      invalidarLotes();
      toast(total >= asignado - 0.001 && form.cono.checked ? 'Asignación confirmada.' : 'Asignación confirmada con discrepancia; el faltante se reabastece solo.', 'success', 6000);
      return true;
    },
  });
}

export default {
  async render(el) {
    root = el; abiertos = new Set([todayISO()]);
    const rango = filtrosSesion.get('as.fechas') || rangoPorDefecto(7, 2);
    el.innerHTML = `${encabezado({ eyebrow: 'Producción', titulo: 'Asignaciones', texto: 'El detalle: qué lote se asignó a qué rango de batches, con su cono y la confirmación del supervisor.' })}
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="as-q" type="search" placeholder="Buscar receta, materia prima o lote" autocomplete="off"></div>${filtroFechas('as', rango)}</div><div id="as-chips"></div></div>
      <div id="as-body"><div class="skeleton" style="height:320px"></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'as', () => cargar());
    el.querySelector('#as-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        const ch = e.target.closest('[data-est]');
        if (ch) { filtrosSesion.set('as.est', ch.dataset.est); pintar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const c = e.target.closest('[data-confirmar]');
        if (c) { const a = asigs.find((x) => x.id === c.dataset.confirmar); if (a && await confirmar(a)) await cargar(); return; }
        const tg = e.target.closest('[data-toggle]');
        if (tg) { const id = tg.dataset.toggle; abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); tg.parentElement.classList.toggle('abierto', abiertos.has(id)); }
      } catch (err) { toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
