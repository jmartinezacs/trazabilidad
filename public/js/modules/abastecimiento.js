// =====================================================================
// Abastecimiento: por cada plan, cuánto se necesita de cada insumo contra
// cuánto quedó cubierto por el FIFO (por caducidad, sin lotes retenidos).
// Generar crea propuestas en Borrador (reservan sin descontar); Almacén las
// edita, elimina, añade lotes y las confirma (salida real → Pendiente para el
// supervisor). Reporte PDF por plan.
// =====================================================================
import {
  sb, esc, icon, refreshIcons, toast, errMsg, errorState, emptyState, openModal, confirmDialog, checkForm, getCatalogos, getLotes, invalidarLotes,
  fmtDate, fmtCant, fmtNum, unidad, esAlmacen, puedeRecibir, filtrosSesion, debounce, puntoReceta, estatusPill, chipEtiqueta, chipLote, todayISO, addDays, invalidarCatalogos, textoBatches, COLORES_ETIQUETA, emoji,
} from '../core.js';
import { encabezado, coincide, filtroFechas, montarFechas, rangoPorDefecto, chipsEstado, seccionarPorFecha, htmlSecciones, avisoExcepcion } from '../ui.js';

const ESTATUS = ['Sin generar', 'Completo', 'Completo con excepción', 'Incompleto'];
let root = null, token = 0, planes = [], cat = null, lotes = null, fechas = null, abiertos = new Set(), resumenPdf = new Map();
const est = () => filtrosSesion.get('ab.est') || '';

// Insumos del plan: necesario, cubierto y sus filas de asignación
function insumosDe(p) {
  const receta = cat.receta(p.receta_id);
  return (receta?.detalle || []).map((d) => {
    const filas = (p.asignaciones || []).filter((a) => a.materia_prima_id === d.materia_prima_id && a.estatus !== 'Cancelado')
      .sort((a, b) => a.batch_inicio - b.batch_inicio || a.created_at.localeCompare(b.created_at));
    const necesario = Number(d.cantidad_requerida) * Number(p.batches_planeados);
    const cubierto = filas.reduce((s, a) => s + Number(a.cantidad_asignada), 0);
    const mp = cat.materia(d.materia_prima_id);
    return { mp, mpId: d.materia_prima_id, necesario, cubierto, ok: cubierto >= necesario - 0.001, filas, hayBorrador: filas.some((a) => a.estatus === 'Borrador') };
  }).sort((a, b) => Number(a.ok) - Number(b.ok) || (a.mp?.nombre || '').localeCompare(b.mp?.nombre || ''));
}

function lineaLote(a, it, alm) {
  const l = lotes.get(a.lote_id), u = it.mp?.unidad_medida;
  const cono = a.cono_id ? cat.cono(a.cono_id)?.numero : null;
  return `<div class="tz-lote">
    <span><small>Lote interno</small>${chipLote(l?.lote_interno)}</span>
    <span><small>Lote proveedor</small>${chipLote(l?.lote_proveedor, 'gray')}</span>
    <span><small>Proveedor</small>${esc(cat.proveedor(l?.proveedor_id)?.nombre || '—')}</span>
    ${l?.color_etiqueta ? `<span><small>Etiqueta</small>${chipEtiqueta(l.color_etiqueta)}</span>` : ''}
    <span><small>Cono</small>${cono ? `<span class="tz-chip blue">${esc(cono)}</span>` : '<span class="cell-sub">—</span>'}</span>
    <span><small>Cantidad</small><b>${fmtCant(a.cantidad_asignada, u)}</b></span>
    <span><small>Estatus</small>${estatusPill(a.estatus, a.estatus === 'Borrador' ? 'Sin confirmar' : a.estatus)}</span>
    ${a.estatus !== 'Borrador' && puedeRecibir() ? `<span class="tz-lote-acc"><button type="button" class="btn secondary sm" data-cono="${a.id}">${icon('traffic-cone')} Cambiar cono</button></span>` : ''}
    ${alm && a.estatus === 'Borrador' ? `<span class="tz-lote-acc"><button type="button" class="btn secondary sm" data-edasig="${a.id}">${icon('pencil')} Editar</button><button type="button" class="btn sm s-red" data-delasig="${a.id}">${icon('x')} Eliminar</button></span>` : ''}
  </div>`;
}

function tarjetaInsumo(p, it, alm) {
  const u = it.mp?.unidad_medida, pct = it.necesario > 0 ? Math.min(100, (it.cubierto / it.necesario) * 100) : 100;
  return `<div class="tz-insumo ${it.ok ? 'ok' : 'falta'}">
    <div class="tz-insumo-h"><b>${esc(it.mp?.nombre || '—')}</b>
      ${it.hayBorrador ? '<span class="pill violet">Sin confirmar</span>' : it.filas.length ? '<span class="pill ok">Confirmado</span>' : ''}
      ${it.ok ? `<span class="tz-chip green">${icon('check')} Cubierto</span>` : `<span class="tz-chip red">Faltan ${fmtCant(it.necesario - it.cubierto, u)}</span>`}
      ${alm ? `<button type="button" class="btn secondary sm tz-der" data-addlote="${p.id}" data-mp="${it.mpId}">${icon('plus')} Añadir lote</button>` : ''}</div>
    <div class="tz-barra"><i style="width:${pct}%"></i></div>
    <div class="tz-insumo-n">Necesario: <b>${fmtCant(it.necesario, u)}</b> · Cubierto: <b>${fmtCant(it.cubierto, u)}</b></div>
    <div class="tz-lotes">${it.filas.length ? it.filas.map((a) => lineaLote(a, it, alm)).join('') : '<p class="cell-sub tz-sinlote">Sin lote disponible para asignar.</p>'}</div>
    ${alm && it.hayBorrador ? `<div class="tz-insumo-f"><button type="button" class="btn sm s-green" data-confins="${p.id}" data-mp="${it.mpId}">${icon('check')} Confirmar este insumo</button></div>` : ''}
  </div>`;
}

function tarjetaPlan(p) {
  const r = cat.receta(p.receta_id), alm = esAlmacen(), abierto = abiertos.has(p.id);
  const cab = `<span class="tz-fecha">${fmtDate(p.fecha)}</span><b class="tz-grupo-t">${puntoReceta(r?.color)}${esc(r?.nombre_producto || '—')} · ${fmtNum(p.batches_planeados)} batches</b>${estatusPill(p.estatus_abastecimiento)}`;
  if (p.estatus_abastecimiento === 'Sin generar') {
    return `<article class="tz-grupo tz-plegable ${abierto ? 'abierto' : ''}" data-plan="${p.id}"><header class="tz-grupo-h oscuro" data-toggle="${p.id}">${cab}<span class="tz-chev">${icon('chevron-down')}</span></header>
      <div class="tz-grupo-b tz-centro"><p class="cell-sub">Todavía no se ha generado el abastecimiento para este plan.</p>${alm ? `<button type="button" class="btn primary" data-generar="${p.id}">${icon('sparkles')} Generar ahora</button>` : ''}</div></article>`;
  }
  const ins = insumosDe(p);
  resumenPdf.set(p.id, { p, r, ins });
  const falta = ins.filter((i) => !i.ok), cub = ins.filter((i) => i.ok), borr = ins.some((i) => i.hayBorrador);
  return `<article class="tz-grupo tz-plegable ${abierto ? 'abierto' : ''}" data-plan="${p.id}"><header class="tz-grupo-h oscuro" data-toggle="${p.id}">${cab}
      <span class="tz-grupo-acc">${puedeRecibir() && p.estatus_abastecimiento === 'Incompleto' && !borr && p.fecha <= todayISO() ? `<button type="button" class="btn sm secondary" data-cerrar="${p.id}">${icon('circle-check-big')} Cerrar con excepción</button>` : ''}${alm && borr ? `<button type="button" class="btn sm s-green" data-conftodo="${p.id}">${icon('check-check')} Confirmar todo</button>` : ''}<button type="button" class="btn secondary sm" data-pdf="${p.id}">${icon('file-down')} PDF</button></span>
      <span class="tz-chev">${icon('chevron-down')}</span></header>
    <div class="tz-grupo-b">
      ${falta.length ? `<div class="tz-subt ${p.estatus_abastecimiento === 'Completo con excepción' ? 'exc' : 'bad'}">${emoji(p.estatus_abastecimiento === 'Completo con excepción' ? 'atrasada' : 'n_alerta', 'sm')} ${p.estatus_abastecimiento === 'Completo con excepción' ? 'Insumos con diferencia: el plan se cerró con excepción' : 'Insumos con faltante'} (${falta.length})</div>${falta.map((i) => tarjetaInsumo(p, i, alm)).join('')}` : `<div class="tz-subt ok">${emoji('activo', 'sm')} Todos los insumos están cubiertos</div>`}
      ${cub.length ? `<div class="tz-subt">Insumos cubiertos (${cub.length})</div>${cub.map((i) => tarjetaInsumo(p, i, alm)).join('')}` : ''}
    </div></article>`;
}

function pintar() {
  const body = root?.querySelector('#ab-body');
  if (!body) return;
  const q = root.querySelector('#ab-q').value;
  const conteo = Object.fromEntries(ESTATUS.map((e) => [e, planes.filter((p) => p.estatus_abastecimiento === e).length]));
  root.querySelector('#ab-chips').innerHTML = chipsEstado(ESTATUS, conteo, est());
  const lista = planes.filter((p) => (!est() || p.estatus_abastecimiento === est()) && (!q || coincide(q, cat.receta(p.receta_id)?.nombre_producto)));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'inbox', title: planes.length ? 'Nada coincide con la búsqueda' : 'No hay planes de producción en este rango de fechas' }); refreshIcons(); return; }
  resumenPdf = new Map();
  body.innerHTML = htmlSecciones(seccionarPorFecha(lista, (p) => p.fecha), tarjetaPlan);
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  const [desde, hasta] = fechas();
  filtrosSesion.set('ab.fechas', [desde, hasta]);
  try {
    const [c, l] = await Promise.all([getCatalogos(), getLotes()]);
    let q = sb.from('planes_traz').select('id, fecha, receta_id, batches_planeados, estatus_abastecimiento, asignaciones:asignaciones_traz(id, materia_prima_id, lote_id, cantidad_asignada, estatus, cono_id, batch_inicio, batch_fin, created_at)')
      .order('fecha', { ascending: false }).limit(300);
    if (desde) q = q.gte('fecha', desde);
    if (hasta) q = q.lte('fecha', hasta);
    const { data, error } = await q;
    if (error) throw error;
    if (t !== token || !root) return;
    cat = c; lotes = l; planes = data || [];
    pintar();
  } catch (err) { if (root) { root.querySelector('#ab-body').innerHTML = errorState(err); refreshIcons(); } }
}
const recargar = async () => { invalidarLotes(); await cargar(); };

// ---------- Acciones ----------
async function generar(planId) {
  const p = planes.find((x) => x.id === planId);
  if (p && p.fecha < todayISO() && !await confirmDialog({ title: 'Plan de fecha pasada', message: 'Se puede generar igual, solo para dejarlo registrado. ¿Continuar?', confirmText: 'Generar' })) return;
  const { error } = await sb.rpc('generar_abastecimiento_traz', { p_plan_id: planId });
  if (error) throw error;
  abiertos.add(planId);
  toast('Abastecimiento generado. Revisa las propuestas y confírmalas.', 'success');
  await recargar();
}

async function elegirPlan() {
  const { data, error } = await sb.from('planes_traz').select('id, fecha, receta_id, batches_planeados').eq('estatus_abastecimiento', 'Sin generar').order('fecha', { ascending: false }).limit(200);
  if (error) throw error;
  let elegido = null;
  await openModal({
    title: 'Generar abastecimiento', subtitle: 'El FIFO propone los lotes de cada insumo', size: 'sm', submitText: 'Generar',
    body: `<div class="field"><label for="ga-plan">Plan de producción <span class="req">*</span></label><select id="ga-plan" name="plan" data-buscar required><option value="">${data.length ? 'Selecciona un plan…' : 'No hay planes pendientes de generar'}</option>
        ${data.map((p) => `<option value="${p.id}">${fmtDate(p.fecha)} · ${esc(cat.receta(p.receta_id)?.nombre_producto || '—')} · ${p.batches_planeados} batches</option>`).join('')}</select></div>
      <p class="hint">${icon('info')} Solo la primera vez por plan; si después falta material, se reabastece solo.</p>`,
    onSubmit: ({ form }) => { if (!checkForm(form)) return false; elegido = form.plan.value; return true; },
  });
  if (elegido) await generar(elegido);
}

// Conos que puede usar un plan: activos y que ningún OTRO plan de ayer en adelante tenga en uso.
// Un mismo cono puede llevar varios lotes del mismo plan (3.3.0): esos se marcan «ya en este plan».
async function conosParaPlan(planId) {
  const [{ data: cs, error: e1 }, { data: usos, error: e2 }] = await Promise.all([
    sb.from('conos_traz').select('id, numero, disponible').eq('activo', true),
    sb.from('asignaciones_traz').select('cono_id, plan_id, plan:planes_traz!inner(fecha)').not('cono_id', 'is', null).neq('estatus', 'Cancelado').gte('plan.fecha', addDays(todayISO(), -1)),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const planesDe = new Map();
  (usos || []).forEach((u) => { if (!u.cono_id) return; if (!planesDe.has(u.cono_id)) planesDe.set(u.cono_id, new Set()); planesDe.get(u.cono_id).add(u.plan_id); });
  return (cs || []).map((c) => {
    const ps = planesDe.get(c.id) || new Set();
    return { ...c, enEste: ps.has(planId), libre: [...ps].every((p) => p === planId) };
  }).sort((x, y) => x.numero.localeCompare(y.numero, undefined, { numeric: true }));
}

async function opcionesConos(actualId, planId) {
  const lista = (await conosParaPlan(planId)).filter((c) => c.libre || c.id === actualId);
  return `<option value="">${actualId ? 'Sin cambio de cono' : 'Sin cono por ahora'}</option>${lista.map((c) => `<option value="${c.id}" ${c.id === actualId ? 'selected' : ''}>${esc(c.numero)}${c.id === actualId ? ' (el que ya tiene)' : c.enEste ? ' · ya en este plan' : ''}</option>`).join('')}`;
}

// Cambiar solo el cono de un lote ya surtido (también de días pasados). Para hoy y ayer solo se ofrecen conos libres.
async function cambiarCono(id) {
  const { data: a, error } = await sb.from('asignaciones_traz').select('id, plan_id, cono_id, lote_id, materia_prima_id, batch_inicio, batch_fin, plan:planes_traz(fecha)').eq('id', id).single();
  if (error) throw error;
  const reciente = a.plan.fecha >= addDays(todayISO(), -1);
  const lista = (await conosParaPlan(a.plan_id)).filter((c) => !reciente || c.libre || c.id === a.cono_id).map((c) => ({ ...c, disponible: !reciente || c.libre }));
  const mp = cat.materia(a.materia_prima_id), l = lotes.get(a.lote_id);
  const ok = await openModal({
    title: 'Cambiar cono', subtitle: `${mp?.nombre || '—'} · lote ${l?.lote_interno || '—'} · ${fmtDate(a.plan.fecha)}`, size: 'sm', submitText: 'Guardar',
    body: `<div class="field"><label for="cc-cono">Cono</label><select id="cc-cono" name="cono" data-buscar>
        <option value="" ${a.cono_id ? '' : 'selected'}>No aplica (sin cono)</option>
        ${lista.map((c) => `<option value="${c.id}" ${c.id === a.cono_id ? 'selected' : ''}>${esc(c.numero)}${c.id !== a.cono_id && c.enEste ? ' · ya en este plan' : ''}</option>`).join('')}</select></div>
      <p class="hint">${icon('info')} Solo cambia el número de cono; la cantidad y el inventario no se tocan.${reciente ? ' Para hoy y ayer solo aparecen conos libres o que ya lleva este mismo plan: un cono puede llevar varios lotes.' : ''}</p>`,
    onSubmit: async ({ form }) => {
      const { error: e } = await sb.rpc('cambiar_cono_traz', { p_asignacion_id: id, p_cono_id: form.cono.value || null });
      if (e) throw e;
      return true;
    },
  });
  if (ok) { invalidarCatalogos(); toast('Cono actualizado.', 'success'); await recargar(); }
}

async function editarAsignacion(id) {
  const { data: a, error } = await sb.from('asignaciones_traz').select('*').eq('id', id).single();
  if (error) throw error;
  if (a.estatus !== 'Borrador') { toast('Esta asignación ya no está sin confirmar; se actualizó la vista.', 'warning'); await recargar(); return; }
  const mp = cat.materia(a.materia_prima_id), u = mp?.unidad_medida, l = lotes.get(a.lote_id);
  const { data: dr } = await sb.from('disponible_real_lote_traz').select('disponible_real').eq('lote_id', a.lote_id).maybeSingle();
  const tope = Number(dr?.disponible_real || 0) + Number(a.cantidad_asignada);
  const ok = await openModal({
    title: 'Editar asignación', subtitle: `${mp?.nombre || '—'} · lote ${l?.lote_interno || '—'} · batches ${a.batch_inicio === a.batch_fin ? a.batch_inicio : `${a.batch_inicio} a ${a.batch_fin}`}`, size: 'sm', submitText: 'Guardar',
    body: `<div class="tz-info">Cantidad actual: <b>${fmtCant(a.cantidad_asignada, u)}</b><br>Máximo posible: <b>${fmtCant(tope, u)}</b> <small>(considerando otros abastecimientos pendientes de este mismo lote)</small></div>
      <div class="field"><label for="ea-c">Cantidad a abastecer (${esc(unidad(u))}) <span class="req">*</span></label><input id="ea-c" name="cant" type="number" min="0.01" step="0.01" max="${tope}" inputmode="decimal" required value="${a.cantidad_asignada}"></div>
      <p class="hint">Si subes de lo teórico, el supervisor lo verá marcado al confirmar.</p>
      <div class="field"><label for="ea-cono">Cono</label><select id="ea-cono" name="cono" data-buscar>${await opcionesConos(a.cono_id, a.plan_id)}</select></div>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const { error: e } = await sb.rpc('editar_asignacion_traz', { p_asignacion_id: id, p_nueva_cantidad: Number(form.cant.value), p_nuevo_cono_id: form.cono.value || null });
      if (e) throw e;
      return true;
    },
  });
  if (ok) { toast('Asignación actualizada.', 'success'); await recargar(); }
}

async function agregarLote(planId, mpId) {
  const mp = cat.materia(mpId), u = mp?.unidad_medida;
  const { data, error } = await sb.from('disponible_real_lote_traz').select('lote_id, disponible_real').eq('materia_prima_id', mpId).gt('disponible_real', 0);
  if (error) throw error;
  const opciones = (data || []).map((r) => ({ ...r, l: lotes.get(r.lote_id) })).filter((r) => r.l && !r.l.retenido)
    .sort((a, b) => (a.l.fecha_caducidad || '9999').localeCompare(b.l.fecha_caducidad || '9999'));
  const ok = await openModal({
    title: 'Añadir lote', subtitle: mp?.nombre || '', size: 'sm', submitText: 'Añadir',
    body: `<div class="field"><label for="al-l">Lote <span class="req">*</span></label><select id="al-l" name="lote" data-buscar required><option value="">${opciones.length ? 'Elegir lote…' : 'Sin lotes con disponible'}</option>
        ${opciones.map((r) => `<option value="${r.lote_id}">${esc(r.l.lote_interno || r.lote_id.slice(0, 8))} · ${fmtCant(r.disponible_real, u)} disp.${r.l.fecha_caducidad ? ` · cad. ${fmtDate(r.l.fecha_caducidad)}` : ''}</option>`).join('')}</select></div>
      <p class="hint">Solo lotes de esta materia prima, sin retener y con disponible.</p>
      <div class="field"><label for="al-c">Cantidad a abastecer (${esc(unidad(u))}) <span class="req">*</span></label><input id="al-c" name="cant" type="number" min="0.01" step="0.01" inputmode="decimal" required></div>
      <div class="field"><label for="al-cono">Cono</label><select id="al-cono" name="cono" data-buscar>${await opcionesConos(null, planId)}</select></div>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form)) return false;
      const { error: e } = await sb.rpc('agregar_lote_abasto_traz', { p_plan_id: planId, p_materia_prima_id: mpId, p_lote_id: form.lote.value, p_cantidad: Number(form.cant.value), p_cono_id: form.cono.value || null });
      if (e) throw e;
      return true;
    },
  });
  if (ok) { toast('Lote añadido sin confirmar.', 'success'); await recargar(); }
}

// ---------- Reporte PDF (jsPDF bajo demanda) ----------
const cargarScript = (src) => new Promise((ok, mal) => { if (document.querySelector(`script[src="${src}"]`)) { ok(); return; } const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el generador de PDF. Revisa tu conexión.')); document.head.appendChild(s); });
async function libPdf() {
  if (!window.jspdf) await cargarScript('https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js');
  if (!window.jspdf?.jsPDF?.API?.autoTable) await cargarScript('https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js');
  return window.jspdf.jsPDF;
}
async function iconoPng() {
  try { const b = await (await fetch('notif/icono-192.png')).blob(); return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); } catch { return null; }
}
async function pdf(planId) {
  const info = resumenPdf.get(planId);
  if (!info) return;
  const [JsPDF, logo] = await Promise.all([libPdf(), iconoPng()]);
  const { p, r, ins } = info;
  const doc = new JsPDF(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const VERDE = [39, 135, 25], TINTA = [23, 36, 49], GRIS = [104, 123, 140], LINEA = [227, 234, 239];
  doc.setFillColor(...VERDE); doc.rect(0, 0, W, 28, 'F');
  if (logo) { try { doc.addImage(logo, 'PNG', 12, 5, 18, 18); } catch { /* sin logotipo */ } }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(255, 255, 255); doc.text("Pet's Table", 35, 14);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.text('Trazabilidad de materia prima · Reporte de abastecimiento', 35, 21);
  doc.setFontSize(8.5); doc.text(`Emitido: ${new Date().toLocaleString('es-MX', { timeZone: 'America/Mexico_City' })}`, W - 12, 11, { align: 'right' });
  doc.text(`Folio del plan: ${p.id.slice(0, 8).toUpperCase()}`, W - 12, 16, { align: 'right' });
  let y = 36;
  doc.setDrawColor(...LINEA); doc.setFillColor(246, 250, 245); doc.roundedRect(12, y, W - 24, 20, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...GRIS);
  [['FECHA', 18], ['RECETA', 62], ['BATCHES', 132], ['ESTATUS', 160]].forEach(([t, x]) => doc.text(t, x, y + 7));
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(...TINTA);
  doc.text(fmtDate(p.fecha), 18, y + 15); doc.text(String(r?.nombre_producto || '—').slice(0, 34), 62, y + 15); doc.text(String(p.batches_planeados), 132, y + 15); doc.text(p.estatus_abastecimiento, 160, y + 15);
  y += 30;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Resumen por materia prima', 12, y);
  const estilo = { theme: 'grid', headStyles: { fillColor: VERDE, textColor: 255, fontStyle: 'bold', fontSize: 9 }, styles: { fontSize: 8.6, cellPadding: 2.8, lineColor: LINEA, lineWidth: 0.25, textColor: TINTA }, alternateRowStyles: { fillColor: [248, 250, 252] } };
  doc.autoTable({ ...estilo, startY: y + 4, head: [['Materia prima', 'Necesario', 'Cubierto', 'Estatus']],
    body: ins.map((i) => [i.mp?.nombre || '—', fmtCant(i.necesario, i.mp?.unidad_medida), fmtCant(i.cubierto, i.mp?.unidad_medida), i.ok ? 'Cubierto' : `Falta ${fmtCant(i.necesario - i.cubierto, i.mp?.unidad_medida)}`]),
    didParseCell: (d) => { if (d.section === 'body' && d.column.index === 3) { d.cell.styles.textColor = d.cell.raw === 'Cubierto' ? [22, 128, 61] : [185, 28, 28]; d.cell.styles.fontStyle = 'bold'; } } });
  // Detalle con el orden del formato de Almacén: Cono · Materia prima · Lote proveedor · Cantidad · Lote interno,
  // y después lo que agrega la app (batches, proveedor y etiqueta). Ordenado por número de cono; sin cono al final.
  const det = [], numCono = (a) => { const n = a.cono_id ? cat.cono(a.cono_id)?.numero : null; return n ?? null; };
  const filasDet = [];
  ins.forEach((i) => {
    if (!i.filas.length) { filasDet.push({ orden: [2, '', i.mp?.nombre || ''], fila: ['—', i.mp?.nombre || '—', 'Sin lote disponible', '—', '—', '—', '—', '—'] }); return; }
    i.filas.forEach((a) => {
      const l = lotes.get(a.lote_id), n = numCono(a);
      filasDet.push({ orden: [n === null ? 1 : 0, n === null ? '' : String(n).padStart(6, '0'), i.mp?.nombre || '', a.batch_inicio],
        fila: [n === null ? 'No aplica' : String(n), i.mp?.nombre || '—', l?.lote_proveedor || '—', fmtCant(a.cantidad_asignada, i.mp?.unidad_medida) + (a.estatus === 'Borrador' ? ' *' : ''),
          l?.lote_interno || '—', textoBatches(a.batch_inicio, a.batch_fin), cat.proveedor(l?.proveedor_id)?.nombre || '—', l?.color_etiqueta || '—'] });
    });
  });
  filasDet.sort((x, y) => { for (let k = 0; k < 4; k++) { const a = x.orden[k] ?? 0, b = y.orden[k] ?? 0; if (a < b) return -1; if (a > b) return 1; } return 0; }).forEach((f) => det.push(f.fila));
  const hayBorrador = ins.some((i) => i.filas.some((a) => a.estatus === 'Borrador'));
  const y2 = doc.lastAutoTable.finalY + 12;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...TINTA); doc.text('Abastecimiento por cono', 12, y2);
  doc.autoTable({ ...estilo, startY: y2 + 4, styles: { ...estilo.styles, fontSize: 7.8, cellPadding: 2.4 }, head: [['Cono', 'Materia prima', 'Lote proveedor', 'Cantidad', 'Lote interno', 'Batches', 'Proveedor', 'Etiqueta']], body: det,
    columnStyles: { 0: { halign: 'center', fontStyle: 'bold' }, 3: { halign: 'right', fontStyle: 'bold' }, 5: { halign: 'center' }, 7: { cellPadding: { top: 2.4, right: 2.4, bottom: 2.4, left: 7 } } },
    didDrawCell: (d) => { if (d.section === 'body' && d.column.index === 7) { const h = COLORES_ETIQUETA[d.cell.raw]; if (h) { doc.setFillColor(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)); doc.circle(d.cell.x + 3.6, d.cell.y + d.cell.height / 2, 1.4, 'F'); } } } });
  if (hayBorrador) { doc.setFont('helvetica', 'italic'); doc.setFontSize(8); doc.setTextColor(...GRIS); doc.text('* Propuesta todavía sin confirmar por Almacén (aún no sale del inventario).', 12, doc.lastAutoTable.finalY + 6); }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setDrawColor(...LINEA); doc.line(12, H - 12, W - 12, H - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GRIS);
    doc.text("Pet's Table S.A. de C.V. · Trazabilidad de materia prima", 12, H - 7); doc.text(`Página ${i} de ${n}`, W - 12, H - 7, { align: 'right' });
  }
  doc.save(`abastecimiento_${p.fecha}_${String(r?.nombre_producto || 'plan').replace(/\s+/g, '-')}.pdf`);
}

export default {
  async render(el, params = {}) {
    root = el; abiertos = new Set();
    if (params.plan) abiertos.add(params.plan);
    const rango = filtrosSesion.get('ab.fechas') || rangoPorDefecto(30, 2);
    el.innerHTML = `${encabezado({ eyebrow: 'Producción', titulo: 'Abastecimiento', texto: 'Lo que necesita cada plan contra lo que cubre el FIFO.', acciones: esAlmacen() ? `<button class="btn primary" data-elegir>${icon('sparkles')} Generar abastecimiento</button>` : '' })}
      ${avisoExcepcion()}
      <div class="card"><div class="toolbar"><div class="search">${icon('search')}<input id="ab-q" type="search" placeholder="Buscar receta" autocomplete="off"></div>${filtroFechas('ab', rango)}</div><div id="ab-chips"></div></div>
      <div id="ab-body"><div class="skeleton" style="height:320px"></div></div>`;
    refreshIcons();
    fechas = montarFechas(el, 'ab', () => cargar());
    el.querySelector('#ab-q').addEventListener('input', debounce(pintar, 200));
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      try {
        const ch = e.target.closest('[data-est]');
        if (ch) { filtrosSesion.set('ab.est', ch.dataset.est); pintar(); return; }
        if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
        if (e.target.closest('[data-elegir]')) { await elegirPlan(); return; }
        if (b?.dataset.generar) { b.disabled = true; await generar(b.dataset.generar); return; }
        if (b?.dataset.pdf) { b.disabled = true; await pdf(b.dataset.pdf); b.disabled = false; return; }
        if (b?.dataset.edasig) { await editarAsignacion(b.dataset.edasig); return; }
        if (b?.dataset.cono) { await cambiarCono(b.dataset.cono); return; }
        if (b?.dataset.addlote) { await agregarLote(b.dataset.addlote, b.dataset.mp); return; }
        if (b?.dataset.delasig) {
          if (!await confirmDialog({ title: 'Quitar lote de la propuesta', message: 'El insumo vuelve a quedar como faltante y, si tenía cono, se libera.', confirmText: 'Quitar', danger: true })) return;
          const { error } = await sb.rpc('eliminar_asignacion_traz', { p_asignacion_id: b.dataset.delasig });
          if (error) throw error;
          toast('Lote quitado de la propuesta.', 'success'); await recargar(); return;
        }
        if (b?.dataset.confins) {
          b.disabled = true;
          const { error } = await sb.rpc('confirmar_insumo_traz', { p_plan_id: b.dataset.confins, p_materia_prima_id: b.dataset.mp });
          if (error) throw error;
          toast('Insumo confirmado: el material salió del inventario y espera la confirmación del supervisor.', 'success'); await recargar(); return;
        }
        if (b?.dataset.cerrar) {
          if (!await confirmDialog({ title: 'Cerrar con excepción', message: 'Úsalo cuando el plan sí se produjo, aunque se usó más de una materia prima y menos de otra. El plan queda «Completo con excepción», sale de las alertas y ya no se le surte más material.', confirmText: 'Cerrar plan' })) return;
          const { error } = await sb.rpc('cerrar_plan_excepcion_traz', { p_plan_id: b.dataset.cerrar });
          if (error) throw error;
          toast('Plan cerrado como «Completo con excepción».', 'success'); await recargar(); return;
        }
        if (b?.dataset.conftodo) {
          b.disabled = true;
          const { error } = await sb.rpc('confirmar_abasto_traz', { p_plan_id: b.dataset.conftodo });
          if (error) throw error;
          toast('Abastecimiento confirmado.', 'success'); await recargar(); return;
        }
        const tg = e.target.closest('[data-toggle]');
        if (tg) { const id = tg.dataset.toggle; abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id); tg.parentElement.classList.toggle('abierto', abiertos.has(id)); }
      } catch (err) { if (b) b.disabled = false; toast(errMsg(err), 'error', 8000); }
    });
    await cargar();
    // Hoy expandido por defecto; o el plan pedido desde Plan de producción
    planes.filter((p) => p.fecha === todayISO()).forEach((p) => abiertos.add(p.id));
    pintar();
    if (params.plan) root?.querySelector(`[data-plan="${CSS.escape(params.plan)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Acceso rápido: #/abastecimiento?generar=1 abre «Generar abastecimiento»
    if (params.generar) { history.replaceState(null, '', '#/abastecimiento'); root?.querySelector('[data-elegir]')?.click(); }
  },
  actualizar() { invalidarLotes(); return cargar(); },
  destroy() { token++; root = null; },
};
