// =====================================================================
// Componentes comunes de las vistas de Evaluación de proveedores: tarjetas, detalle,
// línea de tiempo, filtros por estado y periodo.
// =====================================================================
import { esc, icon, fmtDateTime, fmtDate, sb, toast, errMsg, refreshIcons, todayISO, addDays, emoji, openModal, kpiHTML, fmtNum, navigate } from './core.js';

// Dato del detalle: etiqueta y valor (valor en HTML ya escapado)
export const dato = (label, valorHTML, cls = '') => `<div class="md-dato ${cls}"><small>${esc(label)}</small><div>${valorHTML ?? '<span class="cell-sub">—</span>'}</div></div>`;
export const txt = (v) => (v === null || v === undefined || v === '' ? null : esc(v));
export const multilinea = (v) => (v ? `<p class="md-texto">${esc(v).replace(/\n/g, '<br>')}</p>` : null);

// Línea de tiempo: [{ t: 'Creada', f: fecha, ico, quien }]
export function lineaTiempo(pasos) {
  return `<ol class="tl">${pasos.map((p) => `<li class="${p.f ? 'ok' : 'pend'}">
    <span class="tl-dot">${icon(p.f ? (p.ico || 'check') : 'circle-dashed')}</span>
    <div><b>${esc(p.t)}</b><small>${p.f ? esc(fmtDateTime(p.f)) : esc(p.pend || 'Pendiente')}${p.quien ? ` · ${esc(p.quien)}` : ''}</small></div></li>`).join('')}</ol>`;
}

// Pestañas con contador
export function pestanas(lista, activa) {
  return `<div class="tabs mt-tabs" role="tablist">${lista.map((t) => `<button type="button" role="tab" data-tab="${esc(t.k)}" class="${t.k === activa ? 'active' : ''}" aria-selected="${t.k === activa}">
    ${t.ico ? icon(t.ico) : ''}<span>${esc(t.l)}</span>${t.n !== undefined ? `<em class="tab-n">${t.n}</em>` : ''}</button>`).join('')}</div>`;
}

// Chips de estado (filtro rápido)
export function chipsEstado(estados, conteo, sel) {
  return `<div class="est-chips">${['', ...estados].map((e) => `<button type="button" class="est-chip ${e === sel ? 'on' : ''}" data-est="${esc(e)}">${esc(e || 'Todos')}<em>${e ? (conteo[e] || 0) : Object.values(conteo).reduce((a, b) => a + b, 0)}</em></button>`).join('')}</div>`;
}

// Periodos de filtro. «Personalizado» guarda el rango como c:AAAA-MM-DD:AAAA-MM-DD
export const PERIODOS = [['7', 'Últimos 7 días'], ['30', 'Últimos 30 días'], ['90', 'Últimos 90 días'], ['mes', 'Este mes'], ['anio', 'Año en curso'], ['365', 'Último año'], ['todo', 'Todo el historial']];
const dmy = (f) => f.split('-').reverse().join('/');
export function rangoPeriodo(p) {
  const hoy = todayISO();
  if (!p || p === 'todo') return [null, null];
  if (p === 'mes') return [`${hoy.slice(0, 7)}-01`, hoy];
  if (p === 'anio') return [`${hoy.slice(0, 4)}-01-01`, hoy];
  if (p.startsWith('c:')) { const [, a, b] = p.split(':'); return [a, b]; }
  return [addDays(hoy, -Number(p) + 1), hoy];
}
export const textoPeriodo = (p) => (p?.startsWith('c:') ? `Del ${dmy(p.split(':')[1])} al ${dmy(p.split(':')[2])}` : (PERIODOS.find(([k]) => k === p)?.[1] || 'Todo el historial'));
export const selectPeriodo = (id, val) => `<label class="sr-only" for="${id}">Periodo</label><select id="${id}" data-periodo>${PERIODOS.map(([k, l]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}
  ${val?.startsWith('c:') ? `<option value="${esc(val)}" selected>${esc(textoPeriodo(val))}</option>` : ''}<option value="personalizado">Personalizado…</option></select>`;
// Conecta el selector: «Personalizado…» abre un calendario de inicio y fin. onCambio(valor)
export function montarPeriodo(sel, onCambio) {
  let previo = sel.value;
  sel.addEventListener('change', async () => {
    if (sel.value !== 'personalizado') { previo = sel.value; onCambio(previo); return; }
    const [a0, b0] = previo.startsWith('c:') ? rangoPeriodo(previo) : [addDays(todayISO(), -29), todayISO()];
    let val = null;
    await openModal({
      title: 'Periodo personalizado', subtitle: 'Elige la fecha de inicio y de fin', submitText: 'Aplicar', size: 'sm', confirmDiscard: false,
      body: `<div class="form-grid"><div class="field"><label for="pp-a">Desde</label><input type="date" id="pp-a" name="a" value="${a0}" max="${todayISO()}" required></div>
        <div class="field"><label for="pp-b">Hasta</label><input type="date" id="pp-b" name="b" value="${b0}" max="${todayISO()}" required></div></div>`,
      onSubmit: ({ form, setError }) => {
        const a = form.a.value, b = form.b.value;
        if (!a || !b) { setError('Elige las dos fechas.'); return false; }
        if (a > b) { setError('La fecha de inicio debe ser anterior a la de fin.'); return false; }
        val = `c:${a}:${b}`; return true;
      },
    });
    if (!val) { sel.value = previo; return; }
    sel.querySelectorAll('option[value^="c:"]').forEach((o) => o.remove());
    sel.querySelector('option[value="personalizado"]').insertAdjacentHTML('beforebegin', `<option value="${esc(val)}">${esc(textoPeriodo(val))}</option>`);
    sel.value = val; previo = val;
    sel.dispatchEvent(new Event('periodo-cambio'));
    onCambio(val);
  });
}
// ¿La fecha (timestamp o date) cae en el rango?
export function enRango(f, [a, b]) {
  if (!a) return true;
  if (!f) return false;
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(f.length === 10 ? `${f}T12:00:00Z` : f));
  return d >= a && d <= b;
}

// Ejecuta una acción de la base y avisa
export async function accion(rpc, args, ok) {
  const { data, error } = await sb.rpc(rpc, args);
  if (error) throw error;
  if (ok) toast(ok, 'success');
  return data;
}

// Botones de acción del detalle: [{ k, l, ico, cls }]
export const botones = (lista) => (lista.length ? `<div class="md-acciones">${lista.map((b) => `<button type="button" class="btn ${b.cls || 'secondary'}" data-acc="${esc(b.k)}">${icon(b.ico)} ${esc(b.l)}</button>`).join('')}</div>` : '');

// Encabezado de página
export const encabezado = ({ eyebrow, titulo, texto, ilus, acciones = '' }) => `<section class="page-intro">
  <div class="pi-txt"><div><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(titulo)}</h1><p>${esc(texto)}</p></div></div>
  ${acciones ? `<div class="page-actions">${acciones}</div>` : ''}</section>`;

// Paginación sencilla en memoria
export function paginar(lista, pagina, porPagina = 24) {
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const p = Math.min(Math.max(1, pagina), total);
  return { items: lista.slice((p - 1) * porPagina, p * porPagina), pagina: p, total, html: total > 1 ? `<div class="pager"><button type="button" class="btn secondary sm" data-pag="-1" ${p === 1 ? 'disabled' : ''}>${icon('chevron-left')} Anterior</button><span>Página ${p} de ${total} · ${lista.length} registros</span><button type="button" class="btn secondary sm" data-pag="1" ${p === total ? 'disabled' : ''}>Siguiente ${icon('chevron-right')}</button></div>` : `<p class="hint list-count">${lista.length} ${lista.length === 1 ? 'registro' : 'registros'}</p>` };
}

// Normaliza para buscar sin acentos
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const coincide = (q, ...campos) => { const n = norm(q).split(/\s+/).filter(Boolean); const t = norm(campos.join(' ')); return n.every((w) => t.includes(w)); };

export const fechaCorta = (f) => (f ? (String(f).length === 10 ? fmtDate(f) : fmtDateTime(f)) : '—');
export function refrescar(root) { refreshIcons(); return root; }
export const avisoError = (err) => toast(errMsg(err), 'error', 7000);

// Promedio de una lista de números (null si está vacía)
export const promedio = (l) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);

// ---------- Ficha de detalle (evaluaciones y proveedores) ----------
// Encabezado: ilustración, folio, título, subtítulo y etiquetas
export const fichaHero = ({ ilus, folio, titulo, sub, pills = '', tono = 'gray' }) => `<div class="fh t-${esc(tono)}"><span class="fh-ilus">${ilus}</span>
  <div class="fh-txt"><span class="fh-folio">${esc(folio)}</span><h3>${esc(titulo)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}<div class="fh-pills">${pills}</div></div></div>`;
// Indicadores de la ficha: [{ ilus, l, v, tono, nota }]
export const metricas = (lista) => `<div class="fm">${lista.map((m) => `<div class="fm-it t-${m.tono || 'gray'}">${m.ilus ? emoji(m.ilus) : ''}<div><small>${esc(m.l)}</small><b>${m.v ?? '—'}</b>${m.nota ? `<em>${m.nota}</em>` : ''}</div></div>`).join('')}</div>`;
// Personas involucradas: [{ rol, html }] (html = personaId)
export const personas = (lista) => `<div class="fp">${lista.map((p) => `<div class="fp-it"><small>${esc(p.rol)}</small>${p.html || '<span class="cell-sub">Sin asignar</span>'}</div>`).join('')}</div>`;
// Sección con ilustración HD
export const seccionFicha = (ilus, titulo, contenido, extra = '') => `<section class="fs"><header class="fs-h">${emoji(ilus)}<h4>${esc(titulo)}</h4>${extra}</header><div class="fs-b">${contenido}</div></section>`;

// ---------- Tarjetas de resumen (KPI compactos) ----------
// [{ ilus, l, v, tono: green|gold|blue|slate|red|violet|teal, nota }]
// Desde v3.14.0 usan el indicador estándar (kpiHTML, como el Panel de Gestión documental); t.go = «Ver detalle»
export const resumenTiles = (lista) => lista.map((t) => kpiHTML({ tono: t.tono || 'green', ilus: t.ilus, label: t.l, valor: typeof t.v === 'number' ? fmtNum(t.v) : String(t.v), desc: t.nota || '', go: t.go || '', barra: t.barra ?? null })).join('');
// «Ver detalle» de un indicador: '#/ruta' navega, '@id' baja a esa sección, 'chip:X' y 'tab:X' tocan ese filtro o pestaña y
// 'id:valor|id:valor' llena los campos de la vista y llama alFiltrar. Devuelve true si el clic fue en un indicador.
export function clicKpi(e, raiz, alFiltrar) {
  const k = e.target.closest('.kx[data-go]'); if (!k) return false;
  const g = k.dataset.go, [tipo, ...r] = g.split(':'), v = r.join(':');
  if (g.startsWith('#')) navigate(g);
  else if (g.startsWith('@')) raiz.querySelector(`#${g.slice(1)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  else if (tipo === 'chip') raiz.querySelector(`[data-est="${CSS.escape(v)}"]:not(.kx)`)?.click();
  else if (tipo === 'tab') raiz.querySelector(`[data-tab="${CSS.escape(v)}"]:not(.kx)`)?.click();
  else { g.split('|').forEach((par) => { const [id, ...x] = par.split(':'); const c = raiz.querySelector(`#${id}`); if (c) c.value = x.join(':'); }); alFiltrar?.(); }
  return true;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches?.('.kx[data-go]')) e.target.click(); });

// ---------- Trazabilidad: rango de fechas (desde / hasta) con «Hoy» ----------
// Los valores se recuerdan durante la sesión (filtrosSesion) para que el realtime y la navegación no los borren.
export const rangoPorDefecto = (atras, adelante) => [addDays(todayISO(), -atras), addDays(todayISO(), adelante)];
export const filtroFechas = (id, [desde, hasta]) => `<span class="date-range">${icon('calendar')}<input type="date" id="${id}-desde" value="${esc(desde || '')}" aria-label="Desde"> a <input type="date" id="${id}-hasta" value="${esc(hasta || '')}" aria-label="Hasta"></span>
  <button type="button" class="btn secondary sm" data-hoy="${id}" title="Solo hoy">${icon('calendar-check')} Hoy</button>`;
export function montarFechas(root, id, onCambio) {
  const d = root.querySelector(`#${id}-desde`), h = root.querySelector(`#${id}-hasta`);
  [d, h].forEach((i) => i.addEventListener('change', onCambio));
  root.querySelector(`[data-hoy="${id}"]`)?.addEventListener('click', () => { d.value = todayISO(); h.value = todayISO(); onCambio(); });
  return () => [d.value || null, h.value || null];
}
// Secciones Hoy · Próximas · Anteriores (Abastecimiento y Asignaciones)
export function seccionarPorFecha(items, getFecha) {
  const hoy = todayISO(), s = { hoy: [], proximas: [], anteriores: [] };
  items.forEach((it) => { const f = getFecha(it); (f === hoy ? s.hoy : f > hoy ? s.proximas : s.anteriores).push(it); });
  s.proximas.sort((a, b) => getFecha(a).localeCompare(getFecha(b)));
  s.anteriores.sort((a, b) => getFecha(b).localeCompare(getFecha(a)));
  return s;
}
export function htmlSecciones(s, renderItem) {
  const sec = (t, ico, l) => (l.length ? `<div class="tz-sec">${icon(ico)}<b>${t}</b><em>${l.length}</em></div>${l.map(renderItem).join('')}` : '');
  return sec('Hoy', 'calendar-check', s.hoy) + sec('Próximas', 'calendar-clock', s.proximas) + sec('Anteriores', 'history', s.anteriores);
}

// Aviso fijo arriba de Plan y Abastecimiento (3.17.0; diseño 3.18.0): qué significa «Completo con excepción».
export const avisoExcepcion = () => `<aside class="tz-excepcion" role="note">
  <span class="tz-exc-ico">${icon('badge-check')}</span>
  <div class="tz-exc-txt">
    <div class="tz-exc-tit"><span class="pill teal">Completo con excepción</span><span>Cómo leer este estatus</span></div>
    <p>El plan se produjo y se dio por cerrado, aunque la producción se ajustó respecto a lo programado: por ejemplo, se redujeron los batches o se sustituyó parcialmente una materia prima por otra. Por eso lo surtido puede no coincidir exactamente con la receta.</p>
  </div>
</aside>`;
