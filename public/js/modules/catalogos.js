// =====================================================================
// Catálogos: Materias primas y Proveedores (código de 3 letras, único; los da
// de alta y edita Almacén; la unidad de medida no cambia después de creada) y
// Recetas con su fórmula por batch (cualquier usuario). El código solo afecta a
// los lotes internos que se generen después del cambio.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, checkForm, getCatalogos, invalidarCatalogos, fmtCant, unidad,
  esAlmacen, filtrosSesion, debounce, puntoReceta, animarCifras,
} from '../core.js';
import { encabezado, pestanas, coincide, resumenTiles, clicKpi } from '../ui.js';

const UNIDADES = ['kg', 'g', 'l', 'ml', 'pza'];
let root = null, token = 0, cat = null;
const tab = () => filtrosSesion.get('ct.tab') || 'materias';

function pintar() {
  const body = root?.querySelector('#ct-body');
  if (!body || !cat) return;
  const t = tab(), q = root.querySelector('#ct-q').value, alm = esAlmacen();
  root.querySelector('#ct-tabs').innerHTML = pestanas([{ k: 'materias', l: 'Materias primas', ico: 'package', n: cat.materias.length }, { k: 'proveedores', l: 'Proveedores', ico: 'truck', n: cat.proveedores.length }, { k: 'recetas', l: 'Recetas', ico: 'chef-hat', n: cat.recetas.length }], t);
  const nuevo = root.querySelector('#ct-nuevo');
  nuevo.innerHTML = t === 'recetas' || alm ? `<button class="btn primary" data-nuevo>${icon('plus')} ${t === 'materias' ? 'Nueva materia prima' : t === 'proveedores' ? 'Nuevo proveedor' : 'Nueva receta'}</button>` : '';
  root.querySelector('#ct-res').innerHTML = resumenTiles([
    { ilus: 'a_mp', l: 'Materias primas', v: cat.materias.length, tono: 'green', nota: 'En el catálogo', go: 'tab:materias' },
    { ilus: 'proveedor', l: 'Proveedores', v: cat.proveedores.length, tono: 'blue', nota: 'Surten las recepciones', go: 'tab:proveedores' },
    { ilus: 'receta', l: 'Recetas', v: cat.recetas.length, tono: 'gold', nota: 'Con su fórmula por batch', go: 'tab:recetas' },
  ]);
  animarCifras(root.querySelector('#ct-res'));
  if (t === 'recetas') {
    const lista = cat.recetas.filter((r) => !q || coincide(q, r.nombre_producto));
    body.innerHTML = lista.length ? `<div class="tz-recetas">${lista.map((r) => `<article class="tz-grupo"><header class="tz-grupo-h"><b class="tz-grupo-t">${puntoReceta(r.color, true)}${esc(r.nombre_producto)}</b>
        <span class="tz-grupo-m">${(r.detalle || []).length} insumos · por batch</span><span class="tz-grupo-acc"><button type="button" class="btn secondary sm" data-receta="${r.id}">${icon('pencil')} Editar</button></span></header>
      <div class="table-wrap"><table class="table compact"><thead><tr><th class="izq">Materia prima</th><th class="num">Cantidad por batch</th></tr></thead><tbody>
        ${(r.detalle || []).slice().sort((a, b) => b.cantidad_requerida - a.cantidad_requerida).map((d) => { const m = cat.materia(d.materia_prima_id); return `<tr><td class="izq">${esc(m?.nombre || '—')}</td><td class="num"><b>${fmtCant(d.cantidad_requerida, m?.unidad_medida)}</b></td></tr>`; }).join('')}
      </tbody></table></div></article>`).join('')}</div>` : emptyState({ ico: 'inbox', title: q ? 'Nada coincide con la búsqueda' : 'Todavía no hay recetas' });
    refreshIcons(); return;
  }
  const esMp = t === 'materias';
  const lista = (esMp ? cat.materias : cat.proveedores).filter((x) => !q || coincide(q, x.nombre, x.codigo));
  body.innerHTML = lista.length ? `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Código</th><th class="izq">Nombre</th>${esMp ? '<th>Unidad de medida</th><th>Tipo</th>' : ''}${alm ? '<th class="actions">Acciones</th>' : ''}</tr></thead><tbody>
    ${lista.map((x) => `<tr><td data-label="Código"><div class="td-in"><span class="tz-chip gray">${esc(x.codigo)}</span></div></td><td class="izq" data-label="Nombre"><div class="td-in"><b>${esc(x.nombre)}</b></div></td>
      ${esMp ? `<td data-label="Unidad"><div class="td-in">${esc(unidad(x.unidad_medida))}</div></td><td data-label="Tipo"><div class="td-in">${x.carnico ? '<span class="tz-chip red">Cárnico</span>' : '<span class="cell-sub">—</span>'}</div></td>` : ''}
      ${alm ? `<td class="actions" data-label="Acciones"><div class="td-in"><button class="icon-btn" data-edit="${x.id}" title="Editar" aria-label="Editar">${icon('pencil')}</button></div></td>` : ''}</tr>`).join('')}</tbody></table></div>`
    : emptyState({ ico: 'search-x', title: q ? 'Nada coincide con la búsqueda' : 'Catálogo vacío' });
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  try {
    invalidarCatalogos();
    const c = await getCatalogos();
    if (t !== token || !root) return;
    cat = c; pintar();
  } catch (err) { if (root) { root.querySelector('#ct-body').innerHTML = errorState(err); refreshIcons(); } }
}

function formularioCodigo(tipo, x = null) {
  const esMp = tipo === 'materias', tabla = esMp ? 'materias_traz' : 'proveedores_traz';
  return openModal({
    title: x ? (esMp ? 'Editar materia prima' : 'Editar proveedor') : (esMp ? 'Nueva materia prima' : 'Nuevo proveedor'), size: 'sm', submitText: 'Guardar',
    body: `<div class="field"><label for="cc-n">Nombre <span class="req">*</span></label><input id="cc-n" name="nombre" required maxlength="120" value="${esc(x?.nombre || '')}"></div>
      <div class="field"><label for="cc-c">Código (3 letras, único) <span class="req">*</span></label><input id="cc-c" name="codigo" required minlength="3" maxlength="3" style="text-transform:uppercase" value="${esc(x?.codigo || '')}"></div>
      ${esMp ? `<div class="field"><label for="cc-u">Unidad de medida <span class="req">*</span></label><select id="cc-u" name="unidad" ${x ? 'disabled' : ''}>${UNIDADES.map((u) => `<option value="${u}" ${u === (x?.unidad_medida || 'kg') ? 'selected' : ''}>${unidad(u)}</option>`).join('')}</select>
        ${x ? '<p class="hint">La unidad no se cambia una vez creada, para proteger el historial.</p>' : ''}</div>` : ''}
      ${esMp ? `<label class="switch-row"><span><b>Es cárnico</b><br><small class="hint">Aparece en Corte de cárnicos cuando se surte.</small></span><input type="checkbox" name="carnico" ${x?.carnico ? 'checked' : ''}></label>` : ''}
      <p class="hint">${icon('info')} Cambiar el código solo afecta a los lotes que se registren después.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const datos = { nombre: form.nombre.value.trim(), codigo: form.codigo.value.trim().toUpperCase() };
      if (esMp && !x) datos.unidad_medida = form.unidad.value;
      if (esMp) datos.carnico = form.carnico.checked;
      const { error } = x ? await sb.from(tabla).update(datos).eq('id', x.id) : await sb.from(tabla).insert(datos);
      if (error) throw error.code === '23505' ? new Error('Ese código o nombre ya existe.') : error;
      toast('Catálogo actualizado.', 'success');
      return true;
    },
  });
}

const filaInsumo = (d = {}) => `<div class="tz-linea tz-linea-receta" data-ins><span class="tz-linea-n"></span>
  <div class="field"><label>Materia prima <span class="req">*</span></label><select data-buscar data-f="mp" required><option value="">Materia prima…</option>${cat.materias.map((m) => `<option value="${m.id}" ${m.id === d.materia_prima_id ? 'selected' : ''}>${esc(m.nombre)} (${esc(unidad(m.unidad_medida))})</option>`).join('')}</select></div>
  <div class="field"><label>Cantidad por batch <span class="req">*</span></label><input data-f="cant" type="number" min="0.001" step="0.001" inputmode="decimal" required value="${esc(d.cantidad_requerida ?? '')}"></div>
  <button type="button" class="icon-btn warn tz-quitar" data-quitar aria-label="Quitar insumo">${icon('x')}</button></div>`;

function formularioReceta(r = null) {
  return openModal({
    title: r ? 'Editar receta' : 'Nueva receta', subtitle: 'Solo afecta a los planes que se generen después', size: 'lg', submitText: 'Guardar receta',
    body: `<div class="form-grid"><div class="field"><label for="rc-n">Nombre <span class="req">*</span></label><input id="rc-n" name="nombre" required maxlength="120" value="${esc(r?.nombre_producto || '')}"></div>
        <div class="field"><label for="rc-col">Color de identificación</label><input id="rc-col" name="color" type="color" value="${esc(r?.color || '#E8622E')}" class="tz-color"></div></div>
      <h4 class="u-sec">${icon('list')} Insumos por batch</h4>
      <div id="rc-ins">${(r?.detalle?.length ? r.detalle : [{}]).map(filaInsumo).join('')}</div>
      <button type="button" class="btn secondary sm" data-agregar>${icon('plus')} Agregar insumo</button>`,
    onOpen: ({ wrap }) => {
      const cont = wrap.querySelector('#rc-ins');
      const numerar = () => cont.querySelectorAll('[data-ins]').forEach((d, i) => { d.querySelector('.tz-linea-n').textContent = `Insumo ${i + 1}`; });
      numerar();
      wrap.querySelector('[data-agregar]').addEventListener('click', () => { cont.insertAdjacentHTML('beforeend', filaInsumo()); numerar(); refreshIcons(); });
      cont.addEventListener('click', (e) => { const b = e.target.closest('[data-quitar]'); if (!b) return; if (cont.querySelectorAll('[data-ins]').length === 1) { toast('La receta necesita al menos un insumo.', 'warning'); return; } b.closest('[data-ins]').remove(); numerar(); });
    },
    onSubmit: async ({ form, setError }) => {
      if (!checkForm(form)) return false;
      const detalle = [...form.querySelectorAll('[data-ins]')].map((d) => ({ materia_prima_id: d.querySelector('[data-f="mp"]').value, cantidad_requerida: Number(d.querySelector('[data-f="cant"]').value) }));
      if (detalle.some((d) => !d.materia_prima_id || !(d.cantidad_requerida > 0))) { setError('Cada insumo necesita materia prima y una cantidad mayor a cero.'); return false; }
      if (new Set(detalle.map((d) => d.materia_prima_id)).size !== detalle.length) { setError('Una materia prima aparece dos veces en la receta.'); return false; }
      const args = { p_nombre: form.nombre.value.trim(), p_color: form.color.value, p_detalle: detalle };
      const { error } = r ? await sb.rpc('actualizar_receta_traz', { p_receta_id: r.id, ...args }) : await sb.rpc('crear_receta_traz', args);
      if (error) throw error;
      toast(r ? 'Receta actualizada.' : 'Receta creada.', 'success');
      return true;
    },
  });
}

export default {
  async render(el, params = {}) {
    root = el;
    if (params.tab) filtrosSesion.set('ct.tab', params.tab);
    el.innerHTML = `${encabezado({ eyebrow: 'Catálogos', titulo: 'Catálogos', texto: 'Materias primas, proveedores y recetas: la base de todo lo demás.', acciones: '<span id="ct-nuevo"></span>' })}
      <div class="pt-kpis" id="ct-res"></div><div id="ct-tabs"></div>
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="ct-q" type="search" placeholder="Buscar por nombre o código" autocomplete="off"></div></div>
        <div id="ct-body"><div class="skeleton" style="height:300px"></div></div></div>`;
    refreshIcons();
    el.querySelector('#ct-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        if (clicKpi(e, el)) return;
        const tb = e.target.closest('[data-tab]');
        if (tb) { filtrosSesion.set('ct.tab', tb.dataset.tab); el.querySelector('#ct-q').value = ''; pintar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        if (e.target.closest('[data-nuevo]')) { if (await (tab() === 'recetas' ? formularioReceta() : formularioCodigo(tab()))) await cargar(); return; }
        const ed = e.target.closest('[data-edit]');
        if (ed) { const lista = tab() === 'materias' ? cat.materias : cat.proveedores; if (await formularioCodigo(tab(), lista.find((x) => x.id === ed.dataset.edit))) await cargar(); return; }
        const rc = e.target.closest('[data-receta]');
        if (rc) { if (await formularioReceta(cat.receta(rc.dataset.receta))) await cargar(); }
      } catch (err) { toast(errMsg(err), 'error'); }
    });
    await cargar();
  },
  destroy() { token++; root = null; },
};
