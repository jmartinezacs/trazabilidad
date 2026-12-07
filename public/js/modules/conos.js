// =====================================================================
// Conos: ayuda visual física. Almacén coloca un cono numerado en la tarima de
// cada asignación y el supervisor lo compara al confirmar. Rotan solos con dos
// días de colchón después de usarse (tarea traz_liberar_conos, 23:00 UTC).
// =====================================================================
import { sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, checkForm, getCatalogos, invalidarCatalogos, fmtDate, esAlmacen, filtrosSesion, debounce, animarCifras } from '../core.js';
import { encabezado, chipsEstado, resumenTiles, clicKpi } from '../ui.js';

let root = null, token = 0, conos = [], uso = new Map(), cat = null;
const est = () => filtrosSesion.get('cn.est') || '';
const estado = (c) => (!c.activo ? 'Desactivado' : c.disponible ? 'Disponible' : 'En uso');

function pintar() {
  const body = root?.querySelector('#cn-body');
  if (!body) return;
  const q = root.querySelector('#cn-q').value.trim().toLowerCase();
  const E = ['Disponible', 'En uso', 'Desactivado'];
  root.querySelector('#cn-chips').innerHTML = chipsEstado(E, Object.fromEntries(E.map((e) => [e, conos.filter((c) => estado(c) === e).length])), est());
  root.querySelector('#cn-res').innerHTML = resumenTiles([
    { ilus: 'cono_traz', l: 'Conos activos', v: conos.filter((c) => c.activo).length, tono: 'blue', nota: `de ${conos.length} registrados`, go: 'chip:' },
    { ilus: 'activo', l: 'Disponibles', v: conos.filter((c) => c.activo && c.disponible).length, tono: 'green', nota: 'Listos para asignarse', go: 'chip:Disponible' },
    { ilus: 'cono_en_uso', l: 'En uso', v: conos.filter((c) => c.activo && !c.disponible).length, tono: 'gold', nota: 'Pegados a una asignación', go: 'chip:En uso' },
  ]);
  animarCifras(root.querySelector('#cn-res'));
  const lista = conos.filter((c) => (!est() || estado(c) === est()) && (!q || String(c.numero).toLowerCase().includes(q)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'search-x', title: 'Nada coincide con la búsqueda' }); refreshIcons(); return; }
  const alm = esAlmacen();
  body.innerHTML = `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Cono</th><th>Estatus</th><th class="izq">Materia prima</th><th>Fecha del plan</th>${alm ? '<th class="actions">Acciones</th>' : ''}</tr></thead><tbody>
    ${lista.map((c) => { const u = uso.get(c.id); const e = estado(c); return `<tr class="${c.activo ? '' : 'inactivo'}">
      <td data-label="Cono"><div class="td-in"><span class="tz-chip blue">#${esc(c.numero)}</span></div></td>
      <td data-label="Estatus"><div class="td-in"><span class="pill ${e === 'Disponible' ? 'ok' : e === 'En uso' ? 'warn' : 'gray'}">${e}</span></div></td>
      <td class="izq" data-label="Materia prima"><div class="td-in">${u ? esc(cat.materia(u.materia_prima_id)?.nombre || '—') : '<span class="cell-sub">—</span>'}</div></td>
      <td data-label="Fecha del plan"><div class="td-in">${u ? fmtDate(u.plan?.fecha) : '<span class="cell-sub">—</span>'}</div></td>
      ${alm ? `<td class="actions" data-label="Acciones"><div class="td-in"><div class="row-actions">
        <button class="icon-btn" data-ren="${c.id}" title="Renombrar" aria-label="Renombrar">${icon('pencil')}</button>
        ${c.activo ? (c.disponible ? `<button class="btn sm s-red" data-act="${c.id}" data-v="0">Desactivar</button>` : '') : `<button class="btn sm s-green" data-act="${c.id}" data-v="1">Activar</button>`}</div></div></td>` : ''}</tr>`; }).join('')}</tbody></table></div>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  try {
    invalidarCatalogos();
    const [c, cn, u] = await Promise.all([getCatalogos(), sb.from('conos_traz').select('*'),
      sb.from('asignaciones_traz').select('cono_id, materia_prima_id, created_at, plan:planes_traz(fecha)').neq('estatus', 'Cancelado').not('cono_id', 'is', null).order('created_at', { ascending: false }).limit(2000)]);
    if (cn.error) throw cn.error; if (u.error) throw u.error;
    if (t !== token || !root) return;
    cat = c; conos = (cn.data || []).sort((a, b) => a.numero.localeCompare(b.numero, undefined, { numeric: true }));
    uso = new Map(); (u.data || []).forEach((a) => { if (!uso.has(a.cono_id)) uso.set(a.cono_id, a); });
    conos.forEach((x) => { if (x.disponible) uso.delete(x.id); });
    pintar();
  } catch (err) { if (root) { root.querySelector('#cn-body').innerHTML = errorState(err); refreshIcons(); } }
}

function formulario(c = null) {
  return openModal({
    title: c ? 'Renombrar cono' : 'Nuevo cono', size: 'sm', submitText: 'Guardar',
    body: `<div class="field"><label for="cn-num">Número o etiqueta <span class="req">*</span></label><input id="cn-num" name="numero" required maxlength="20" value="${esc(c?.numero || '')}" placeholder="Ej. 1 o ZM1"></div>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const numero = form.numero.value.trim();
      const { error } = c ? await sb.from('conos_traz').update({ numero }).eq('id', c.id) : await sb.from('conos_traz').insert({ numero, disponible: true });
      if (error) throw error.code === '23505' ? new Error('Ese número de cono ya existe.') : error;
      toast(c ? 'Cono renombrado.' : 'Cono registrado.', 'success');
      return true;
    },
  });
}

export default {
  async render(el) {
    root = el;
    el.innerHTML = `${encabezado({ eyebrow: 'Almacén', titulo: 'Conos', texto: 'Cuáles están libres y a qué asignación está ligado cada uno.', acciones: esAlmacen() ? `<button class="btn primary" data-nuevo>${icon('plus')} Nuevo cono</button>` : '' })}
      <div class="pt-kpis" id="cn-res"></div>
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="cn-q" type="search" placeholder="Buscar número de cono" autocomplete="off"></div></div><div id="cn-chips"></div>
        <div id="cn-body"><div class="skeleton" style="height:300px"></div></div></div>`;
    refreshIcons();
    el.querySelector('#cn-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      try {
        if (clicKpi(e, el)) return;
        const ch = e.target.closest('[data-est]');
        if (ch) { filtrosSesion.set('cn.est', ch.dataset.est); pintar(); return; }
        if (e.target.closest('[data-nuevo]')) { if (await formulario()) await cargar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        const r = e.target.closest('[data-ren]');
        if (r) { if (await formulario(conos.find((x) => x.id === r.dataset.ren))) await cargar(); return; }
        const a = e.target.closest('[data-act]');
        if (a) { a.disabled = true; const { error } = await sb.from('conos_traz').update({ activo: a.dataset.v === '1' }).eq('id', a.dataset.act); if (error) throw error; await cargar(); }
      } catch (err) { toast(errMsg(err), 'error'); }
    });
    await cargar();
  },
  actualizar() { return cargar(); },
  destroy() { token++; root = null; },
};
