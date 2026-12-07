// =====================================================================
// Corte de cárnicos (acondicionamiento, 2.4.0): lo real. Con lo que Almacén
// ya surtió de materias primas cárnicas, se registra por cono (lote) qué
// cantidad se usó en qué batch. Candado (también en la base): lo registrado
// de un cono/lote nunca pasa de lo surtido.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, confirmDialog, getCatalogos, fetchAll, fmtDate, fmtCant, fmtNum,
  filtrosSesion, debounce, puntoReceta, chipLote, todayISO, state, emoji, animarCifras,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto, seccionarPorFecha, htmlSecciones, resumenTiles, clicKpi } from '../ui.js';

let root = null, token = 0, filas = [], cortes = new Map(), cat = null, fechas = null, abiertos = new Set();
const puedeCortar = () => ['Supervisor', 'Almacén', 'Administrador'].includes(state.profile?.rol);
const usado = (a) => (cortes.get(a.id) || []).reduce((s, c) => s + Number(c.cantidad), 0);
const requerida = (a) => Number((cat.receta(a.plan?.receta_id)?.detalle || []).find((d) => d.materia_prima_id === a.materia_prima_id)?.cantidad_requerida || 0);

function tarjetaCono(a) {
  const mp = cat.materia(a.materia_prima_id), u = mp?.unidad_medida, surtido = Number(a.cantidad_asignada), us = usado(a), resta = Math.max(0, surtido - us);
  const pct = surtido > 0 ? Math.min(100, (us / surtido) * 100) : 0, cono = a.cono_id ? cat.cono(a.cono_id)?.numero : null;
  const lista = (cortes.get(a.id) || []).slice().sort((x, y) => x.batch - y.batch);
  return `<div class="tz-cono ${resta <= 0.009 ? 'lleno' : ''}">
    <div class="tz-cono-h"><span class="tz-cono-n ${cono ? '' : 'sin'}" data-largo="${Math.min(String(cono ?? '').length, 6)}" title="${cono ? `Cono ${esc(cono)}` : 'Sin cono'}">${emoji('cono_traz')}<b>${cono ? esc(cono) : '—'}</b></span>
      <span class="tz-cono-t"><b>${esc(mp?.nombre || '—')}</b><small>${chipLote(a.lote?.lote_interno)} ${a.lote?.lote_proveedor ? chipLote(a.lote.lote_proveedor, 'gray') : ''}</small></span></div>
    <div class="tz-cono-cif"><span><small>Surtido</small><b>${fmtCant(surtido, u)}</b></span><span><small>Utilizado</small><b>${fmtCant(us, u)}</b></span><span><small>Resta</small><b class="${resta <= 0.009 ? 'ok' : ''}">${fmtCant(resta, u)}</b></span></div>
    <span class="tz-cono-barra" aria-hidden="true"><i style="width:${pct}%"></i></span>
    <div class="tz-cono-batches">${lista.length ? lista.map((c) => `<span class="tz-bchip">Batch ${c.batch} · <b>${fmtCant(c.cantidad, u)}</b>${puedeCortar() ? `<button type="button" data-delcorte="${c.id}" aria-label="Quitar batch ${c.batch}">${icon('x')}</button>` : ''}</span>`).join('') : '<span class="cell-sub">Sin batches registrados</span>'}</div>
    ${puedeCortar() && resta > 0.009 ? `<button type="button" class="btn sm primary" data-corte="${a.id}">${icon('plus')} Registrar batch</button>` : ''}
  </div>`;
}

function grupoPlan({ plan, lista }) {
  const r = cat.receta(plan.receta_id), abierto = abiertos.has(plan.id);
  const tot = lista.reduce((s, a) => s + Number(a.cantidad_asignada), 0), us = lista.reduce((s, a) => s + usado(a), 0);
  const ordenadas = lista.slice().sort((a, b) => (cat.materia(a.materia_prima_id)?.nombre || '').localeCompare(cat.materia(b.materia_prima_id)?.nombre || '') || a.batch_inicio - b.batch_inicio);
  return `<article class="tz-grupo tz-plegable ${abierto ? 'abierto' : ''}"><header class="tz-grupo-h oscuro" data-toggle="${plan.id}">
      <span class="tz-fecha">${fmtDate(plan.fecha)}</span><b class="tz-grupo-t">${puntoReceta(r?.color)}${esc(r?.nombre_producto || '—')} · ${fmtNum(plan.batches_planeados)} batches</b>
      <span class="pill ${us >= tot - 0.01 ? 'ok' : us > 0 ? 'warn' : 'gray'}">${tot > 0 ? Math.round((us / tot) * 100) : 0}% registrado</span><span class="tz-chev">${icon('chevron-down')}</span></header>
    <div class="tz-grupo-b"><div class="tz-conos">${ordenadas.map(tarjetaCono).join('')}</div></div></article>`;
}

function pintar() {
  const body = root?.querySelector('#co-body');
  if (!body) return;
  const q = root.querySelector('#co-q').value;
  const lista = filas.filter((a) => !q || coincide(q, cat.receta(a.plan?.receta_id)?.nombre_producto, cat.materia(a.materia_prima_id)?.nombre, a.lote?.lote_interno, a.lote?.lote_proveedor, a.cono_id ? cat.cono(a.cono_id)?.numero : ''));
  const hoy = filas.filter((a) => a.plan.fecha === todayISO());
  const surtHoy = hoy.reduce((s, a) => s + Number(a.cantidad_asignada), 0), usHoy = hoy.reduce((s, a) => s + usado(a), 0);
  root.querySelector('#co-res').innerHTML = resumenTiles([
    { ilus: 'cono_traz', l: 'Conos de hoy', v: hoy.length, tono: 'blue', nota: 'Lotes cárnicos surtidos hoy', go: '@co-body' },
    { ilus: 'acond_carnicos', l: 'Registrado hoy', v: fmtCant(usHoy, 'kg'), tono: 'green', nota: `De ${fmtCant(surtHoy, 'kg')} surtidos`, go: '@co-body' },
    { ilus: 'k_atencion', l: 'Por registrar hoy', v: fmtCant(Math.max(0, surtHoy - usHoy), 'kg'), tono: 'gold', nota: 'Material surtido sin batch', go: '@co-body' },
  ]);
  animarCifras(root.querySelector('#co-res'));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'beef', title: filas.length ? 'Nada coincide con la búsqueda' : 'No hay cárnicos surtidos en este rango de fechas' }); refreshIcons(); return; }
  const planes = new Map();
  lista.forEach((a) => { if (!planes.has(a.plan.id)) planes.set(a.plan.id, { plan: a.plan, lista: [] }); planes.get(a.plan.id).lista.push(a); });
  const grupos = [...planes.values()].sort((x, y) => y.plan.fecha.localeCompare(x.plan.fecha));
  body.innerHTML = htmlSecciones(seccionarPorFecha(grupos, (g) => g.plan.fecha), grupoPlan);
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('co.fechas', [desde, hasta]);
  try {
    cat = await getCatalogos();
    const carnicos = new Set(cat.materias.filter((m) => m.carnico).map((m) => m.id));
    const data = await fetchAll(() => {
      let q = sb.from('asignaciones_traz').select('id, plan_id, materia_prima_id, lote_id, batch_inicio, batch_fin, cantidad_asignada, estatus, cono_id, lote:lotes_traz(lote_proveedor, lote_interno), plan:planes_traz!inner(id, fecha, receta_id, batches_planeados)')
        .not('estatus', 'in', '("Borrador","Cancelado")').order('created_at');
      if (desde) q = q.gte('plan.fecha', desde);
      if (hasta) q = q.lte('plan.fecha', hasta);
      return q;
    }, 5000);
    if (t !== token || !root) return;
    filas = data.filter((a) => carnicos.has(a.materia_prima_id) && a.cono_id && a.estatus !== 'Borrador' && a.estatus !== 'Cancelado');
    cortes = new Map();
    const ids = filas.map((a) => a.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { data: cs, error } = await sb.from('cortes_traz').select('id, asignacion_id, batch, cantidad').in('asignacion_id', ids.slice(i, i + 200));
      if (error) throw error;
      (cs || []).forEach((c) => { if (!cortes.has(c.asignacion_id)) cortes.set(c.asignacion_id, []); cortes.get(c.asignacion_id).push(c); });
    }
    if (t !== token || !root) return;
    pintar();
  } catch (err) { if (root) { root.querySelector('#co-body').innerHTML = errorState(err); refreshIcons(); } }
}

// ---------- Registrar un batch ----------
function registrar(a) {
  const mp = cat.materia(a.materia_prima_id), u = mp?.unidad_medida, surtido = Number(a.cantidad_asignada), r = cat.receta(a.plan.receta_id);
  const previos = new Map((cortes.get(a.id) || []).map((c) => [c.batch, Number(c.cantidad)]));
  const usadoTot = usado(a), req = requerida(a), cono = a.cono_id ? cat.cono(a.cono_id)?.numero : null;
  // Sugerencia: el siguiente batch sin registro dentro del rango teórico de este lote
  let sug = a.batch_inicio; while (previos.has(sug) && sug < a.plan.batches_planeados) sug += 1;
  const tope = (b) => surtido - usadoTot + (previos.get(b) || 0);
  return openModal({
    title: 'Registrar batch', subtitle: `${r?.nombre_producto || '—'} · ${fmtDate(a.plan.fecha)} · ${mp?.nombre || ''}`, submitText: 'Guardar',
    body: `<div class="tz-info">${cono ? `Cono <span class="tz-chip blue">${esc(cono)}</span> · ` : ''}Lote ${chipLote(a.lote?.lote_interno)} · Surtido <b>${fmtCant(surtido, u)}</b> · Utilizado <b>${fmtCant(usadoTot, u)}</b></div>
      <div class="grid grid-2">
        <div class="field"><label for="co-batch">Batch <span class="req">*</span></label><select id="co-batch" name="batch" required>${Array.from({ length: a.plan.batches_planeados }, (_, i) => i + 1).map((b) => `<option value="${b}" ${b === sug ? 'selected' : ''}>Batch ${b}${previos.has(b) ? ` (ya tiene ${fmtCant(previos.get(b), u)})` : ''}</option>`).join('')}</select></div>
        <div class="field"><label for="co-cant">Cantidad utilizada (${esc(u === 'kg' ? 'Kg' : u || '')}) <span class="req">*</span></label><input id="co-cant" name="cantidad" type="number" min="0.01" step="0.01" inputmode="decimal" required></div>
      </div>
      <p class="hint" data-tope></p>`,
    onOpen: ({ wrap }) => {
      const sel = wrap.querySelector('#co-batch'), inp = wrap.querySelector('#co-cant'), hint = wrap.querySelector('[data-tope]');
      const act = () => { const b = Number(sel.value), max = Math.max(0, tope(b)); inp.max = max.toFixed(2); hint.innerHTML = `${icon('info')} Máximo para este batch: <b>${fmtCant(max, u)}</b>${req ? ` · la receta pide ${fmtCant(req, u)} por batch` : ''}.`; if (!inp.value || previos.has(b)) inp.value = (previos.get(b) ?? Math.min(req || max, max)).toFixed(2); refreshIcons(); };
      sel.addEventListener('change', act); act();
    },
    onSubmit: async ({ form, setError }) => {
      const b = Number(form.batch.value), c = Number(form.cantidad.value);
      if (!(c > 0)) { setError('La cantidad debe ser mayor a cero.'); return false; }
      if (c > tope(b) + 0.0001) { setError(`No alcanza: a este cono le quedan ${fmtCant(Math.max(0, tope(b)), u)} para el batch ${b}.`); return false; }
      const { error } = await sb.rpc('registrar_corte_traz', { p_asignacion_id: a.id, p_batch: b, p_cantidad: Math.round(c * 100) / 100 });
      if (error) throw error;
      toast(`Batch ${b} registrado: ${fmtCant(c, u)} de ${mp?.nombre || ''}.`, 'success');
      return true;
    },
  });
}

export default {
  async render(el) {
    root = el; abiertos = new Set();
    const rango = filtrosSesion.get('co.fechas') || rangoPorDefecto(2, 1);
    el.innerHTML = `${encabezado({ eyebrow: 'Acondicionamiento', titulo: 'Corte de cárnicos', texto: 'Lo real: de cada cono surtido, cuánto se usó en cada batch.' })}
      <div class="pt-kpis" id="co-res"></div>
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="co-q" type="search" placeholder="Buscar receta, materia prima, lote o cono" autocomplete="off"></div>${filtroFechas('co', rango)}</div>
        <p class="hint tz-nota">${icon('traffic-cone')} Lo registrado de un cono nunca puede pasar de lo que se surtió en él.</p></div>
      <div id="co-body"><div class="skeleton" style="height:320px"></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'co', () => cargar());
    el.querySelector('#co-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        if (clicKpi(e, el)) return;
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const rc = e.target.closest('[data-corte]');
        if (rc) { const a = filas.find((x) => x.id === rc.dataset.corte); if (a && await registrar(a)) await cargar(); return; }
        const dc = e.target.closest('[data-delcorte]');
        if (dc) {
          if (!await confirmDialog({ title: 'Quitar batch', message: 'Se borra lo registrado de ese batch para este cono.', confirmText: 'Quitar', danger: true })) return;
          const { error } = await sb.rpc('eliminar_corte_traz', { p_corte_id: dc.dataset.delcorte });
          if (error) throw error;
          toast('Registro quitado.', 'success'); await cargar(); return;
        }
        const tg = e.target.closest('[data-toggle]');
        if (tg) { const id = tg.dataset.toggle; abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); tg.parentElement.classList.toggle('abierto', abiertos.has(id)); }
      } catch (err) { toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
    filas.filter((a) => a.plan.fecha === todayISO()).forEach((a) => abiertos.add(a.plan.id));
    pintar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
