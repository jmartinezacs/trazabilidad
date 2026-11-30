// =====================================================================
// Recepciones: entregas de proveedor registradas por Almacén, con los lotes
// que generó cada una (lote interno automático, etiqueta de color y caducidad).
// Se editan o eliminan solo mientras ningún lote tenga movimientos.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, confirmDialog, checkForm, getCatalogos, invalidarLotes, fmtDate, fmtCant,
  chipEtiqueta, chipLote, esAlmacen, filtrosSesion, debounce, personaId, todayISO, COLORES_ETIQUETA, emoji,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto } from '../ui.js';

let root = null, token = 0, recs = [], cat = null, fechas = null;

function pintar() {
  const body = root?.querySelector('#rc-body');
  if (!body) return;
  const q = root.querySelector('#rc-q').value;
  const lista = recs.filter((r) => !q || coincide(q, cat.proveedor(r.proveedor_id)?.nombre, ...(r.lotes || []).map((l) => `${l.lote_interno} ${l.lote_proveedor} ${cat.materia(l.materia_prima_id)?.nombre}`)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: recs.length ? 'Nada coincide con la búsqueda' : 'No hay recepciones en este rango de fechas' }); refreshIcons(); return; }
  const alm = esAlmacen();
  body.innerHTML = lista.map((r) => `<article class="tz-grupo">
    <header class="tz-grupo-h"><span class="tz-fecha">${fmtDate(r.fecha)}</span><b class="tz-grupo-t">${emoji('proveedor', 'sm')} ${esc(cat.proveedor(r.proveedor_id)?.nombre || '—')}</b>
      <span class="tz-grupo-m">Registró: ${personaId(r.registrado_por, cat)}</span><span class="tz-grupo-m">${(r.lotes || []).length} lote(s)</span>
      ${alm ? `<span class="tz-grupo-acc"><button type="button" class="btn secondary sm" data-edit="${r.id}">${icon('pencil')} Editar</button><button type="button" class="btn sm s-red" data-del="${r.id}">${icon('trash-2')} Eliminar</button></span>` : ''}</header>
    <div class="table-wrap responsive"><table class="table compact"><thead><tr><th>Lote interno</th><th>Lote proveedor</th><th class="izq">Materia prima</th><th>Etiqueta</th><th>Caducidad</th><th class="num">Cantidad recibida</th></tr></thead><tbody>
      ${(r.lotes || []).map((l) => { const mp = cat.materia(l.materia_prima_id); return `<tr>
        <td data-label="Lote interno"><div class="td-in">${chipLote(l.lote_interno)}</div></td>
        <td data-label="Lote proveedor"><div class="td-in">${chipLote(l.lote_proveedor, 'gray')}</div></td>
        <td class="izq" data-label="Materia prima"><div class="td-in">${esc(mp?.nombre || '—')}</div></td>
        <td data-label="Etiqueta"><div class="td-in">${chipEtiqueta(l.color_etiqueta)}</div></td>
        <td data-label="Caducidad"><div class="td-in">${fmtDate(l.fecha_caducidad)}</div></td>
        <td class="num" data-label="Cantidad recibida"><div class="td-in"><b>${fmtCant(l.cantidad_recibida, mp?.unidad_medida)}</b></div></td></tr>`; }).join('') || '<tr><td colspan="6"><span class="cell-sub">Sin lotes registrados.</span></td></tr>'}
    </tbody></table></div></article>`).join('') + `<p class="hint list-count">${lista.length} ${lista.length === 1 ? 'recepción' : 'recepciones'}</p>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('rc.fechas', [desde, hasta]);
  try {
    cat = await getCatalogos();
    let q = sb.from('recepciones_traz').select('id, fecha, proveedor_id, registrado_por, created_at, lotes:lotes_traz(id, lote_proveedor, lote_interno, cantidad_recibida, materia_prima_id, color_etiqueta, fecha_caducidad)')
      .order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(500);
    if (desde) q = q.gte('fecha', desde);
    if (hasta) q = q.lte('fecha', hasta);
    const { data, error } = await q;
    if (error) throw error;
    if (t !== token || !root) return;
    recs = data || [];
    recs.forEach((r) => r.lotes?.sort((a, b) => (a.lote_interno || '').localeCompare(b.lote_interno || '', undefined, { numeric: true })));
    pintar();
  } catch (err) { if (root) { root.querySelector('#rc-body').innerHTML = errorState(err); refreshIcons(); } }
}

const opcionesMp = (sel) => `<option value="">Materia prima…</option>${cat.materias.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.nombre)} (${esc(m.codigo)})</option>`).join('')}`;
const opcionesColor = (sel) => `<option value="">Sin etiqueta de color</option>${Object.keys(COLORES_ETIQUETA).map((c) => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('')}`;
function filaLote(l = {}) {
  return `<div class="tz-linea" data-lote>
    <span class="tz-linea-n"></span>
    <div class="field"><label>Materia prima <span class="req">*</span></label><select data-buscar data-f="mp" required>${opcionesMp(l.materia_prima_id)}</select></div>
    <div class="field"><label>Lote proveedor</label><input data-f="lp" maxlength="60" value="${esc(l.lote_proveedor || '')}" placeholder="Como viene en la etiqueta"></div>
    <div class="field"><label>Cantidad <span class="req">*</span></label><input data-f="cant" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${esc(l.cantidad_recibida ?? '')}"></div>
    <div class="field"><label>Etiqueta</label><select data-f="color">${opcionesColor(l.color_etiqueta)}</select></div>
    <div class="field"><label>Caducidad <span class="req">*</span></label><input data-f="cad" type="date" required value="${esc(l.fecha_caducidad || '')}"></div>
    <button type="button" class="icon-btn warn tz-quitar" data-quitar aria-label="Quitar lote" title="Quitar lote">${icon('x')}</button></div>`;
}

async function formulario(r = null) {
  cat = await getCatalogos();
  return openModal({
    title: r ? 'Editar recepción' : 'Nueva recepción', subtitle: r ? 'Solo mientras ningún lote tenga movimientos' : 'Una entrega del proveedor puede traer varios lotes', size: 'xl', submitText: r ? 'Guardar cambios' : 'Guardar recepción',
    body: `<div class="form-grid">
        <div class="field"><label for="rc-fecha">Fecha <span class="req">*</span></label><input id="rc-fecha" name="fecha" type="date" required value="${esc(r?.fecha || todayISO())}"></div>
        <div class="field"><label for="rc-prov">Proveedor <span class="req">*</span></label><select id="rc-prov" name="proveedor" data-buscar required><option value="">Selecciona…</option>${cat.proveedores.map((p) => `<option value="${p.id}" ${p.id === r?.proveedor_id ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('')}</select></div></div>
      <h4 class="u-sec">${icon('layers')} Lotes de esta recepción</h4>
      <div id="rc-lotes">${(r?.lotes?.length ? r.lotes : [{}]).map(filaLote).join('')}</div>
      <button type="button" class="btn secondary sm" data-agregar>${icon('plus')} Agregar lote</button>
      <p class="hint">${icon('info')} El lote interno se genera solo: código de materia prima + código de proveedor + fecha (DDMMAA) + consecutivo del día. Si cambias el proveedor, se regenera.</p>`,
    onOpen: ({ wrap }) => {
      const cont = wrap.querySelector('#rc-lotes');
      const numerar = () => cont.querySelectorAll('[data-lote]').forEach((d, i) => { d.querySelector('.tz-linea-n').textContent = `Lote ${i + 1}`; });
      numerar();
      wrap.querySelector('[data-agregar]').addEventListener('click', () => { cont.insertAdjacentHTML('beforeend', filaLote()); numerar(); refreshIcons(); });
      cont.addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (!b) return; if (cont.querySelectorAll('[data-lote]').length === 1) { toast('La recepción necesita al menos un lote.', 'warning'); return; } b.closest('[data-lote]').remove(); numerar(); });
    },
    onSubmit: async ({ form, setError }) => {
      if (!checkForm(form)) return false;
      const lotes = [...form.querySelectorAll('[data-lote]')].map((d) => ({
        materia_prima_id: d.querySelector('[data-f="mp"]').value, lote_proveedor: d.querySelector('[data-f="lp"]').value.trim(),
        cantidad_recibida: Number(d.querySelector('[data-f="cant"]').value), color_etiqueta: d.querySelector('[data-f="color"]').value, fecha_caducidad: d.querySelector('[data-f="cad"]').value,
      }));
      if (lotes.some((l) => !l.materia_prima_id || !(l.cantidad_recibida > 0))) { setError('Cada lote necesita materia prima y una cantidad mayor a cero.'); return false; }
      if (lotes.some((l) => !l.fecha_caducidad)) { setError('Falta la fecha de caducidad en al menos un lote.'); return false; }
      const args = { p_fecha: form.fecha.value, p_proveedor_id: form.proveedor.value, p_lotes: lotes };
      const { error } = r ? await sb.rpc('editar_recepcion_traz', { p_recepcion_id: r.id, ...args }) : await sb.rpc('crear_recepcion_traz', args);
      if (error) throw error;
      invalidarLotes();
      toast(r ? 'Recepción actualizada.' : `Recepción registrada con ${lotes.length} lote(s).`, 'success');
      return true;
    },
  });
}

export default {
  async render(el, params = {}) {
    root = el;
    const rango = filtrosSesion.get('rc.fechas') || rangoPorDefecto(30, 0);
    el.innerHTML = `${encabezado({ eyebrow: 'Almacén', titulo: 'Recepciones', texto: 'Entregas de proveedor registradas por Almacén, con los lotes internos que generó cada una.', acciones: esAlmacen() ? `<button class="btn primary" data-nueva>${icon('plus')} Nueva recepción</button>` : '' })}
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="rc-q" type="search" placeholder="Buscar proveedor, lote o materia prima" autocomplete="off"></div>${filtroFechas('rc', rango)}</div></div>
      <div id="rc-body"><div class="skeleton" style="height:320px"></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'rc', () => cargar());
    el.querySelector('#rc-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        if (e.target.closest('[data-nueva]')) { if (await formulario()) await cargar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) { if (await formulario(recs.find((x) => x.id === ed.dataset.edit))) await cargar(); return; }
        const del = e.target.closest('[data-del]');
        if (del) {
          if (!await confirmDialog({ title: 'Eliminar recepción', message: 'Se elimina la recepción completa con todos sus lotes. Solo funciona si ninguno ha tenido movimiento o asignación. No se puede deshacer.', confirmText: 'Eliminar', danger: true })) return;
          const { error } = await sb.rpc('eliminar_recepcion_traz', { p_recepcion_id: del.dataset.del });
          if (error) throw error;
          invalidarLotes(); toast('Recepción eliminada.', 'success'); await cargar();
        }
      } catch (err) { toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
    if (params.nueva && esAlmacen()) { history.replaceState(null, '', '#/recepciones'); if (await formulario()) await cargar(); }
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
