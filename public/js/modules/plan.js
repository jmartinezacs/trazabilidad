// =====================================================================
// Plan de producción: qué receta, cuántos batches y para cuándo. Es el
// disparador del abastecimiento. Almacén crea, edita batches (si suben se
// busca más inventario; si bajan se cancela o recorta lo que sobra, nunca lo
// confirmado) y elimina (solo si nada está confirmado).
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, confirmDialog, checkForm, getCatalogos, fmtDate, fmtNum, esAlmacen,
  filtrosSesion, debounce, puntoReceta, estatusPill, personaId, todayISO, navigate,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto, chipsEstado } from '../ui.js';

const ESTATUS = ['Sin generar', 'Completo', 'Incompleto'];
let root = null, token = 0, planes = [], cat = null, fechas = null;
const est = () => filtrosSesion.get('pl.est') || '';

function pintar() {
  const body = root?.querySelector('#pl-body');
  if (!body) return;
  const q = root.querySelector('#pl-q').value;
  const conteo = Object.fromEntries(ESTATUS.map((e) => [e, planes.filter((p) => p.estatus_abastecimiento === e).length]));
  root.querySelector('#pl-chips').innerHTML = chipsEstado(ESTATUS, conteo, est());
  const lista = planes.filter((p) => (!est() || p.estatus_abastecimiento === est()) && (!q || coincide(q, cat.receta(p.receta_id)?.nombre_producto)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: planes.length ? 'Nada coincide con la búsqueda' : 'No hay planes de producción en este rango de fechas' }); refreshIcons(); return; }
  const alm = esAlmacen(), hoy = todayISO();
  body.innerHTML = `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Fecha</th><th class="izq">Receta</th><th class="num">Batches</th><th>Abastecimiento</th><th class="izq">Creó</th><th class="actions">Acciones</th></tr></thead><tbody>
    ${lista.map((p) => { const r = cat.receta(p.receta_id); return `<tr class="${p.fecha === hoy ? 'tz-hoy' : ''}">
      <td data-label="Fecha"><div class="td-in"><b>${fmtDate(p.fecha)}</b>${p.fecha === hoy ? ' <span class="pill info xs">Hoy</span>' : ''}</div></td>
      <td class="izq" data-label="Receta"><div class="td-in">${puntoReceta(r?.color)}<b>${esc(r?.nombre_producto || '—')}</b></div></td>
      <td class="num" data-label="Batches"><div class="td-in"><b>${fmtNum(p.batches_planeados)}</b></div></td>
      <td data-label="Abastecimiento"><div class="td-in">${estatusPill(p.estatus_abastecimiento)}</div></td>
      <td class="izq" data-label="Creó"><div class="td-in">${personaId(p.creado_por, cat)}</div></td>
      <td class="actions" data-label="Acciones"><div class="td-in"><div class="row-actions">
        <button class="icon-btn" data-abasto="${p.id}" title="Ver abastecimiento" aria-label="Ver abastecimiento">${icon('package-search')}</button>
        ${alm ? `<button class="icon-btn" data-edit="${p.id}" title="Editar batches" aria-label="Editar batches">${icon('pencil')}</button><button class="icon-btn warn" data-del="${p.id}" title="Eliminar plan" aria-label="Eliminar plan">${icon('trash-2')}</button>` : ''}
      </div></div></td></tr>`; }).join('')}</tbody></table></div>
    <p class="hint list-count">${lista.length} ${lista.length === 1 ? 'plan' : 'planes'}</p>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('pl.fechas', [desde, hasta]);
  try {
    cat = await getCatalogos();
    let q = sb.from('planes_traz').select('*').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(500);
    if (desde) q = q.gte('fecha', desde);
    if (hasta) q = q.lte('fecha', hasta);
    const { data, error } = await q;
    if (error) throw error;
    if (t !== token || !root) return;
    planes = data || [];
    pintar();
  } catch (err) { if (root) { root.querySelector('#pl-body').innerHTML = errorState(err); refreshIcons(); } }
}

export async function nuevoPlan() {
  const c = await getCatalogos();
  return openModal({
    title: 'Nuevo plan de producción', subtitle: 'Después genera su abastecimiento en Abastecimiento', size: 'sm', submitText: 'Guardar plan',
    body: `<div class="field"><label for="np-fecha">Fecha <span class="req">*</span></label><input id="np-fecha" name="fecha" type="date" required value="${todayISO()}"></div>
      <div class="field"><label for="np-receta">Receta <span class="req">*</span></label><select id="np-receta" name="receta" data-buscar required><option value="">Selecciona una receta…</option>${c.recetas.map((r) => `<option value="${r.id}">${esc(r.nombre_producto)}</option>`).join('')}</select></div>
      <div class="field"><label for="np-b">Batches planeados <span class="req">*</span></label><input id="np-b" name="batches" type="number" min="1" step="1" inputmode="numeric" required></div>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const { error } = await sb.rpc('crear_plan_traz', { p_fecha: form.fecha.value, p_receta_id: form.receta.value, p_batches: Number(form.batches.value) });
      if (error) throw error;
      toast('Plan guardado. Genera su abastecimiento cuando esté listo.', 'success');
      return true;
    },
  });
}

function editar(p) {
  const r = cat.receta(p.receta_id);
  return openModal({
    title: 'Editar plan de producción', subtitle: `${r?.nombre_producto || '—'} · ${fmtDate(p.fecha)} · actualmente ${p.batches_planeados} batches`, size: 'sm', submitText: 'Guardar cambio',
    body: `<div class="field"><label for="ep-b">Batches planeados <span class="req">*</span></label><input id="ep-b" name="batches" type="number" min="1" step="1" inputmode="numeric" required value="${p.batches_planeados}"></div>
      <p class="hint">${icon('info')} Si subes, el sistema busca más inventario por FIFO. Si bajas, cancela o recorta lo que ya no hace falta (nunca lo confirmado) y lo regresa al inventario.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const { error } = await sb.rpc('editar_plan_traz', { p_plan_id: p.id, p_batches: Number(form.batches.value) });
      if (error) throw error;
      toast('Plan actualizado.', 'success');
      return true;
    },
  });
}

export default {
  async render(el, params = {}) {
    root = el;
    const rango = filtrosSesion.get('pl.fechas') || rangoPorDefecto(30, 2);
    el.innerHTML = `${encabezado({ eyebrow: 'Producción', titulo: 'Plan de producción', texto: 'Qué receta, cuántos batches y para cuándo: el disparador de todo el abastecimiento.', acciones: esAlmacen() ? `<button class="btn primary" data-nuevo>${icon('plus')} Nuevo plan</button>` : '' })}
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="pl-q" type="search" placeholder="Buscar receta" autocomplete="off"></div>${filtroFechas('pl', rango)}</div>
        <div id="pl-chips"></div><div id="pl-body"><div class="skeleton" style="height:320px"></div></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'pl', () => cargar());
    el.querySelector('#pl-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        const ch = e.target.closest('[data-est]');
        if (ch) { filtrosSesion.set('pl.est', ch.dataset.est); pintar(); return; }
        if (e.target.closest('[data-nuevo]')) { if (await nuevoPlan()) await cargar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const ab = e.target.closest('[data-abasto]');
        if (ab) { const p = planes.find((x) => x.id === ab.dataset.abasto); filtrosSesion.set('ab.fechas', [p.fecha, p.fecha]); navigate(`#/abastecimiento?plan=${p.id}`); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) { if (await editar(planes.find((x) => x.id === ed.dataset.edit))) await cargar(); return; }
        const del = e.target.closest('[data-del]');
        if (del) {
          if (!await confirmDialog({ title: 'Eliminar plan', message: 'Se elimina el plan y sus asignaciones sin confirmar; lo que ya había salido regresa al inventario y los conos se liberan. Solo funciona si ninguna asignación está confirmada. No se puede deshacer.', confirmText: 'Eliminar', danger: true })) return;
          const { error } = await sb.rpc('eliminar_plan_traz', { p_plan_id: del.dataset.del });
          if (error) throw error;
          toast('Plan eliminado.', 'success'); await cargar();
        }
      } catch (err) { toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
    if (params.nuevo && esAlmacen()) { history.replaceState(null, '', '#/plan'); if (await nuevoPlan()) await cargar(); }
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
