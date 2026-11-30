// =====================================================================
// Mermas (material que se pierde dentro del almacén: resta para siempre) y
// Reingresos (material que salió a producción y regresó sin usarse: suma de
// vuelta y reabastece planes incompletos). Solo Almacén registra.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, checkForm, getCatalogos, getLotes, invalidarLotes, fetchAll, fmtDate,
  fmtCant, unidad, esAlmacen, filtrosSesion, debounce, chipLote, personaId, todayISO,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto } from '../ui.js';
import { cargarDisponible } from './inventario.js';

const TIPOS = {
  merma: {
    tabla: 'mermas_traz', rpc: 'registrar_merma_traz', titulo: 'Mermas', eyebrow: 'Almacén', nuevo: 'Nueva merma', pill: 'red',
    texto: 'Materia prima perdida dentro del almacén, no en producción.',
    motivos: ['Caducidad', 'Daño en el empaque o producto', 'Contaminación', 'Merma por manejo', 'Condiciones de almacenamiento', 'Corrección de conteo de inventario', 'Otro'],
  },
  reingreso: {
    tabla: 'reingresos_traz', rpc: 'registrar_reingreso_traz', titulo: 'Reingresos', eyebrow: 'Almacén', nuevo: 'Nuevo reingreso', pill: 'green',
    texto: 'Materia prima que regresó de producción sin usarse.',
    motivos: ['Sobró del batch', 'Cambio de plan de producción', 'Error en la asignación de lote', 'No cumplió especificación de calidad', 'Producción cancelada o pausada', 'Otro'],
  },
};

function crear(tipo) {
  const T = TIPOS[tipo];
  let root = null, token = 0, filas = [], cat = null, lotes = null, fechas = null;
  const k = (s) => `${tipo}.${s}`;

  function pintar() {
    const body = root?.querySelector('#aj-body');
    if (!body) return;
    const q = root.querySelector('#aj-q').value;
    const lista = filas.filter((r) => { const l = lotes.get(r.lote_id); return !q || coincide(q, cat.materia(l?.materia_prima_id)?.nombre, r.motivo, l?.lote_interno, l?.lote_proveedor); });
    if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: filas.length ? 'Nada coincide con la búsqueda' : `No hay ${T.titulo.toLowerCase()} en este rango de fechas` }); refreshIcons(); return; }
    body.innerHTML = `<div class="table-wrap responsive"><table class="table"><thead><tr><th>Fecha</th><th class="izq">Materia prima</th><th>Lote interno</th><th>Lote proveedor</th><th class="num">Cantidad</th><th class="izq">Motivo</th><th class="izq">Registró</th></tr></thead><tbody>
      ${lista.map((r) => { const l = lotes.get(r.lote_id), mp = cat.materia(l?.materia_prima_id); return `<tr>
        <td data-label="Fecha"><div class="td-in"><b>${fmtDate(r.fecha)}</b></div></td>
        <td class="izq" data-label="Materia prima"><div class="td-in">${esc(mp?.nombre || '—')}</div></td>
        <td data-label="Lote interno"><div class="td-in">${chipLote(l?.lote_interno)}</div></td>
        <td data-label="Lote proveedor"><div class="td-in">${chipLote(l?.lote_proveedor || r.lote_id.slice(0, 8), 'gray')}</div></td>
        <td class="num" data-label="Cantidad"><div class="td-in"><span class="tz-chip ${T.pill}">${fmtCant(r.cantidad, mp?.unidad_medida)}</span></div></td>
        <td class="izq" data-label="Motivo"><div class="td-in">${esc(r.motivo || '—')}</div></td>
        <td class="izq" data-label="Registró"><div class="td-in">${personaId(r.registrado_por, cat)}</div></td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint list-count">${lista.length} ${lista.length === 1 ? 'registro' : 'registros'}</p>`;
    refreshIcons();
  }

  async function cargar() {
    const t = ++token;
    const [desde, hasta] = fechas();
    filtrosSesion.set(k('fechas'), [desde, hasta]);
    try {
      const [c, l] = await Promise.all([getCatalogos(), getLotes()]);
      let q = sb.from(T.tabla).select('id, fecha, cantidad, motivo, lote_id, registrado_por, created_at').order('fecha', { ascending: false }).order('created_at', { ascending: false }).limit(500);
      if (desde) q = q.gte('fecha', desde);
      if (hasta) q = q.lte('fecha', hasta);
      const { data, error } = await q;
      if (error) throw error;
      if (t !== token || !root) return;
      cat = c; lotes = l; filas = data || [];
      pintar();
    } catch (err) { if (root) { root.querySelector('#aj-body').innerHTML = errorState(err); refreshIcons(); } }
  }

  // Lotes elegibles: merma → con disponible; reingreso → todos los de esa materia, con aviso si llevan más de 2 días sin movimiento
  async function opcionesLote(mpId) {
    const mp = cat.materia(mpId), u = mp?.unidad_medida;
    if (tipo === 'merma') {
      const disp = (await cargarDisponible()).filter((r) => r.materia_prima_id === mpId && Number(r.disponible) > 0).sort((a, b) => b.disponible - a.disponible);
      return disp.length ? `<option value="">Selecciona un lote…</option>${disp.map((r) => { const l = lotes.get(r.lote_id); return `<option value="${r.lote_id}">${esc(l?.lote_interno || l?.lote_proveedor || r.lote_id.slice(0, 8))} (${fmtCant(r.disponible, u)} disp.)</option>`; }).join('')}` : '<option value="">Sin lotes con disponible</option>';
    }
    const ids = [...lotes.values()].filter((l) => l.materia_prima_id === mpId).map((l) => l.id);
    if (!ids.length) return '<option value="">Esta materia prima no tiene lotes</option>';
    const movs = await fetchAll(() => sb.from('movimientos_traz').select('lote_id, fecha').in('lote_id', ids.slice(0, 300)).order('fecha', { ascending: false }));
    const ult = new Map(); movs.forEach((m) => { if (!ult.has(m.lote_id)) ult.set(m.lote_id, m.fecha); });
    const ahora = Date.now();
    return `<option value="">Selecciona un lote…</option>${ids.map((id) => { const l = lotes.get(id), f = ult.get(id), d = f ? Math.floor((ahora - new Date(f)) / 864e5) : null; return { id, l, d: d ?? 999999, txt: `${d !== null && d > 2 ? '⚠️ ' : ''}${l.lote_interno || l.lote_proveedor || id.slice(0, 8)}${d !== null ? ` · sin movimiento hace ${d} d` : ' · sin movimientos'}` }; })
      .sort((a, b) => a.d - b.d).map((o) => `<option value="${o.id}">${esc(o.txt)}</option>`).join('')}`;
  }

  async function formulario() {
    [cat, lotes] = await Promise.all([getCatalogos(), getLotes()]);
    return openModal({
      title: T.nuevo, subtitle: T.texto, size: 'sm', submitText: tipo === 'merma' ? 'Guardar merma' : 'Guardar reingreso',
      body: `<div class="field"><label for="aj-mp">Materia prima <span class="req">*</span></label><select id="aj-mp" name="mp" data-buscar required><option value="">Selecciona…</option>${cat.materias.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('')}</select></div>
        <div class="field"><label for="aj-lote">Lote <span class="req">*</span></label><select id="aj-lote" name="lote" data-buscar required disabled><option value="">Primero elige la materia prima</option></select></div>
        <div class="field"><label for="aj-cant">Cantidad <span class="req">*</span> <small data-u></small></label><input id="aj-cant" name="cant" type="number" min="0.01" step="0.01" inputmode="decimal" required></div>
        <div class="field"><label for="aj-mot">Motivo <span class="req">*</span></label><select id="aj-mot" name="motivo" required>${T.motivos.map((m) => `<option>${m}</option>`).join('')}</select></div>
        <div class="field hidden" data-otro><label for="aj-otro">Especifica el motivo <span class="req">*</span></label><input id="aj-otro" name="otro" maxlength="200"></div>
        <div class="field"><label for="aj-fecha">Fecha <span class="req">*</span></label><input id="aj-fecha" name="fecha" type="date" required value="${todayISO()}"></div>
        ${tipo === 'reingreso' ? '<p class="hint">⚠️ marca los lotes sin movimiento en más de 2 días; es solo un aviso.</p>' : ''}`,
      onOpen: ({ form }) => {
        form.mp.addEventListener('change', async () => {
          form.lote.disabled = true; form.lote.innerHTML = '<option value="">Cargando…</option>';
          form.querySelector('[data-u]').textContent = form.mp.value ? `(${unidad(cat.materia(form.mp.value)?.unidad_medida)})` : '';
          try { form.lote.innerHTML = await opcionesLote(form.mp.value); form.lote.disabled = form.lote.options.length <= 1; } catch (err) { toast(errMsg(err), 'error'); }
        });
        form.motivo.addEventListener('change', () => { const o = form.motivo.value === 'Otro'; form.querySelector('[data-otro]').classList.toggle('hidden', !o); form.otro.required = o; });
      },
      onSubmit: async ({ form }) => {
        if (!checkForm(form)) return false;
        const motivo = form.motivo.value === 'Otro' ? form.otro.value.trim() : form.motivo.value;
        const { error } = await sb.rpc(T.rpc, { p_lote_id: form.lote.value, p_cantidad: Number(form.cant.value), p_motivo: motivo, p_fecha: form.fecha.value });
        if (error) throw error;
        invalidarLotes();
        toast(tipo === 'merma' ? 'Merma registrada: se descontó del lote.' : 'Reingreso registrado: el material volvió al lote.', 'success');
        return true;
      },
    });
  }

  return {
    async render(el, params = {}) {
      root = el;
      const rango = filtrosSesion.get(k('fechas')) || rangoPorDefecto(30, 0);
      el.innerHTML = `${encabezado({ eyebrow: T.eyebrow, titulo: T.titulo, texto: T.texto, acciones: esAlmacen() ? `<button class="btn primary" data-nuevo>${icon('plus')} ${esc(T.nuevo)}</button>` : '' })}
        <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="aj-q" type="search" placeholder="Buscar materia prima, lote o motivo" autocomplete="off"></div>${filtroFechas('aj', rango)}</div>
          <div id="aj-body"><div class="skeleton" style="height:300px"></div></div></div>`;
      refreshIcons();
      fechas = montarFechas(el, 'aj', () => cargar());
      el.querySelector('#aj-q').addEventListener('input', debounce(pintar, 200));
      el.addEventListener('click', async (e) => {
        try {
          if (e.target.closest('[data-nuevo]')) { if (await formulario()) await cargar(); return; }
          if (e.target.closest('[data-action="retry"]')) await cargar();
        } catch (err) { toast(errMsg(err), 'error', 8000); }
      });
      await cargar();
      // Acceso rápido: ?nuevo=1 abre el formulario
      if (params.nuevo) { history.replaceState(null, '', tipo === 'merma' ? '#/mermas' : '#/reingresos'); root?.querySelector('[data-nuevo]')?.click(); }
    },
    actualizar() { return cargar(); },
    destroy() { token++; root = null; },
  };
}

export const mermas = crear('merma');
export const reingresos = crear('reingreso');
