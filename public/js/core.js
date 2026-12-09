// =====================================================================
// Núcleo compartido: cliente Supabase, estado de sesión y utilidades UI.
// =====================================================================
const cfg = window.TRAZ_CONFIG || {};
export const TZ = 'America/Mexico_City';
export const APP_VERSION = cfg.APP_VERSION || '1.0.0';
// Dentro del Portal Pet's Table (theme-init.js lo detecta) la app vive en /trazabilidad/ y comparte
// con el portal la sesión, «Mantener sesión» y el tema; sola, en /, conserva sus llaves de siempre.
export const BASE = window.APP_BASE || '/';
export const EN_PORTAL = !!window.APP_PORTAL;
export const K_REMEMBER = EN_PORTAL ? 'portal.remember' : 'traz.remember';
export const K_THEME = EN_PORTAL ? 'portal.theme' : 'traz.theme';

// ---------- Almacenamiento de sesión ("Mantener sesión") ----------
function safe(fn, fallback) { try { return fn(); } catch { return fallback; } }
export const prefs = {
  get: (k) => safe(() => localStorage.getItem(k), null),
  set: (k, v) => safe(() => localStorage.setItem(k, v)),
  del: (k) => safe(() => localStorage.removeItem(k)),
};
// Filtros del periodo: solo en memoria. Cada vez que se abre la app o se inicia sesión
// vuelven a los últimos 30 días; un cambio dura mientras la sesión siga abierta.
export const PERIODO_INICIAL = 30;
export const filtrosSesion = new Map();
const memory = new Map();
function activeStore() {
  const remember = prefs.get(K_REMEMBER) !== '0';
  return safe(() => (remember ? window.localStorage : window.sessionStorage), null);
}
const authStorage = {
  getItem: (k) => safe(() => activeStore()?.getItem(k), null) ?? memory.get(k) ?? null,
  setItem: (k, v) => { if (safe(() => (activeStore()?.setItem(k, v), true), false) !== true) memory.set(k, v); },
  removeItem: (k) => { memory.delete(k); safe(() => localStorage.removeItem(k)); safe(() => sessionStorage.removeItem(k)); },
};

if (!window.supabase || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) {
  throw new Error('Configuración de Supabase no disponible.');
}
export const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: authStorage, storageKey: EN_PORTAL ? 'portal-auth' : 'traz-auth' },
});

export const state = { session: null, profile: null, isAdmin: false };
// Funciones que un módulo publica para otro sin importarlo (evita dependencias circulares)
export const ganchos = {};

// ---------- Formato y fechas ----------
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export function nowHHMM() {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export function isoDow(iso) { const d = new Date(iso + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
export function isWeekday(iso) { const d = isoDow(iso); return d >= 1 && d <= 5; }
export const fmtDate = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '—');
export function fmtDateTime(ts) {
  if (!ts) return '—';
  return new Intl.DateTimeFormat('es-MX', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ts));
}
export function fmtLongDate(iso) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso + 'T12:00:00Z'));
}
export function monthShort(iso) {
  return new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', month: 'long' }).format(new Date(iso + 'T12:00:00Z'));
}
export const fmtNum = (n) => new Intl.NumberFormat('es-MX').format(Number(n || 0));

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}
export const pill = (text, cls = 'gray') => `<span class="pill ${cls}">${esc(text)}</span>`;
export const icon = (name, cls = '') => `<i data-lucide="${name}"${cls ? ` class="${cls}"` : ''}></i>`;
export function refreshIcons() { try { window.lucide?.createIcons(); } catch { /* sin íconos */ } }

export function sanitizeSearch(q) { return String(q || '').replace(/[%,()*\\"'`;:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); }
export function debounce(fn, ms = 300) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

// ---------- Catálogos de negocio ----------
// Cuatro roles (los mismos permisos que la v1): Almacén opera recepciones, mermas, reingresos, planes,
// abastecimiento, conos y catálogos; Supervisor confirma asignaciones; Administrador consulta todo y
// administra usuarios y bitácora; Consulta solo ve. Las recetas las da de alta y edita cualquier usuario.
export const ROLES = ['Administrador', 'Almacén', 'Supervisor', 'Consulta'];
export const AREAS_USUARIO = ['Almacén de materia prima', 'Producción', 'Calidad', 'Compras', 'Logística', 'Procesos y mejora continua', 'Mantenimiento', 'Alta Dirección'];
export const esAdmin = () => state.profile?.rol === 'Administrador';
export const esAlmacen = () => state.profile?.rol === 'Almacén';
export const esSupervisor = () => state.profile?.rol === 'Supervisor';
// Registrar, editar o eliminar recepciones: Almacén y Administrador
export const puedeRecibir = () => esAlmacen() || esAdmin();
// Qué puede hacer cada rol, en palabras (Perfil y Usuarios)
export const PERMISOS = {
  Administrador: 'Consulta todo, registra recepciones y el corte de cárnicos y administra usuarios y bitácora',
  'Almacén': 'Recepciones, plan de producción, abastecimiento, corte de cárnicos, mermas, reingresos, conos y catálogos',
  Supervisor: 'Registra el corte de cárnicos y consulta todo',
  Consulta: 'Consulta inventario, planes y asignaciones',
};
export const permisosDe = (u) => PERMISOS[u?.rol] || PERMISOS.Consulta;
export const ROL_ILUS = { Administrador: 'llave', 'Almacén': 'abastecimiento', Supervisor: 'supervision', Consulta: 'gafete' };

// Cantidades: 1,234.5 Kg (la unidad «kg» se muestra «Kg», como en la v1)
export const unidad = (u) => (u || '').replace(/^kg$/i, 'Kg');
export const fmtCant = (n, u = '') => (n === null || n === undefined || n === '' ? '—' : `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(Number(n))}${u ? ` ${unidad(u)}` : ''}`);
export const textoBatches = (a, b) => (a === b ? `${a}` : `del ${a} al ${b}`);
// Etiqueta de color física de cada lote
export const COLORES_ETIQUETA = { Rojo: '#C0392B', Azul: '#2B5FAD', Verde: '#2E9E5B', Amarillo: '#D4A017', Naranja: '#E8622E', Morado: '#6E4CB8', Negro: '#221F1A', 'Café': '#7A5230' };
export const chipEtiqueta = (c) => (COLORES_ETIQUETA[c] ? `<span class="tz-etq" style="--ec:${COLORES_ETIQUETA[c]}"><i></i>${esc(c)}</span>` : '<span class="cell-sub">—</span>');
export const puntoReceta = (color, big = false) => `<span class="tz-receta-dot${big ? ' lg' : ''}" style="background:${esc(color || '#94A3B8')}"></span>`;
export const chipLote = (t, cls = 'teal') => (t ? `<span class="tz-chip ${cls}">${esc(t)}</span>` : '<span class="cell-sub">—</span>');
// Estatus: color de su píldora
export const ESTATUS_PILL = { Completo: 'ok', 'Completo con excepción': 'teal', Incompleto: 'bad', 'Sin generar': 'violet', Borrador: 'violet', Pendiente: 'warn', Confirmado: 'ok', 'Con discrepancia': 'orange', 'No verificada': 'gray', Cancelado: 'gray' };
export const estatusPill = (e, txt) => `<span class="pill ${ESTATUS_PILL[e] || 'gray'}">${esc(txt || e)}</span>`;

// Catálogos (materias, proveedores, recetas con su fórmula, conos y usuarios) en caché de sesión
let catP = null;
export function getCatalogos({ force = false } = {}) {
  if (!catP || force) {
    catP = Promise.all([
      sb.from('materias_traz').select('*').order('nombre'),
      sb.from('proveedores_traz').select('*').order('nombre'),
      sb.from('recetas_traz').select('*, detalle:receta_detalle_traz(materia_prima_id, cantidad_requerida)').order('nombre_producto'),
      sb.from('conos_traz').select('*'),
      sb.from('usuarios_traz').select('id, nombre, correo, area, rol, puesto, activo, oculto, foto_url').order('nombre'),
    ]).then((rs) => {
      rs.forEach((r) => { if (r.error) throw r.error; });
      const [materias, proveedores, recetas, conos, usuarios] = rs.map((r) => r.data || []);
      conos.sort((a, b) => a.numero.localeCompare(b.numero, undefined, { numeric: true }));
      const porId = new Map(usuarios.map((u) => [u.id, { ...u, foto: fotoDe(u) }]));
      const mp = new Map(materias.map((m) => [m.id, m])), pv = new Map(proveedores.map((p) => [p.id, p])), rc = new Map(recetas.map((r) => [r.id, r])), cn = new Map(conos.map((c) => [c.id, c]));
      return {
        materias, proveedores, recetas, conos, usuarios: [...porId.values()],
        usuario: (id) => porId.get(id) || null, materia: (id) => mp.get(id) || null, proveedor: (id) => pv.get(id) || null,
        receta: (id) => rc.get(id) || null, cono: (id) => cn.get(id) || null,
      };
    }).catch((e) => { catP = null; throw e; });
  }
  return catP;
}
export function invalidarCatalogos() { catP = null; lotesP = null; }
// Todos los lotes con su recepción y proveedor (para nombrar lotes en inventario, mermas, reingresos y abastecimiento)
let lotesP = null;
export function getLotes({ force = false } = {}) {
  if (!lotesP || force) {
    lotesP = fetchAll(() => sb.from('lotes_traz').select('id, lote_proveedor, lote_interno, cantidad_recibida, recepcion_id, materia_prima_id, color_etiqueta, retenido, fecha_caducidad, created_at, recepcion:recepciones_traz(fecha, proveedor_id)').order('created_at'))
      .then((rows) => new Map(rows.map((l) => [l.id, { ...l, fecha_recepcion: l.recepcion?.fecha || null, proveedor_id: l.recepcion?.proveedor_id || null }])))
      .catch((e) => { lotesP = null; throw e; });
  }
  return lotesP;
}
export function invalidarLotes() { lotesP = null; }
// Persona con foto (por id de usuarios_traz)
export function personaId(id, cat, cls = 'sm') {
  const u = id && cat?.usuario(id);
  if (!u) return '<span class="cell-sub">—</span>';
  return `<span class="persona">${avatarHTML(u.nombre, u.foto, cls)}<span>${esc(u.nombre)}</span></span>`;
}
export const nombreDe = (id, cat) => cat?.usuario(id)?.nombre || '—';
// Ilustración a color propia (fuentes/ilustraciones.src → public/emoji), mismo estilo que los indicadores
// ---------------- Imágenes realistas (estándar Pet's Table, fase 2) ----------------
// Las ilustraciones se pueden sustituir por imágenes realistas en public/iconos3d/<nombre>.webp
// (256 × 256, fondo transparente; ver el README de esa carpeta). Solo se usan los nombres listados en
// ICONOS_3D; los demás conservan su ilustración. Si una imagen no carga, vuelve sola a la ilustración.
export const ICONOS_3D = new Set([ // Paquete de imágenes realistas (v1, 115 imágenes)
  'a_elaboracion', 'a_mp', 'a_otros', 'a_procesos', 'abastecimiento', 'abasto_incompleto', 'acond_carnicos',
  'acond_vegetales', 'activo', 'ajuste_potenciometro', 'ajuste_termometro', 'almacen_pt', 'almacenamiento',
  'amanecer', 'apariencia', 'atardecer', 'atrasada', 'auxiliar', 'bpm', 'buscar_vacio', 'calendario', 'calidad',
  'camara', 'celular', 'chicharo', 'choque_termico', 'cloro', 'cocimiento', 'cohete', 'congelacion',
  'cono_en_uso', 'cono_traz', 'contenedores', 'control_grapas', 'control_pesos', 'control_rafia',
  'deteccion_me', 'encestado', 'envasado', 'eq_blast', 'eq_bomba', 'eq_bomba_sci', 'eq_campana', 'eq_chiller',
  'eq_codificadora', 'eq_compresor', 'eq_contenedor', 'eq_cuter', 'eq_embutidora', 'eq_envasadora',
  'eq_esclusa', 'eq_espumadora', 'eq_extractor', 'eq_hidrolavadora', 'eq_lavadora', 'eq_marmita', 'eq_molino',
  'eq_puerta', 'eq_rayosx', 'eq_refrigerador', 'eq_secabotas', 'eq_tunel', 'fisicoquimicos', 'folio', 'gafete',
  'huella', 'inactivo', 'k_area', 'k_atencion', 'k_cono', 'k_cono_traz', 'k_correo', 'k_dias',
  'k_disponibilidad', 'k_dispositivo', 'k_falla', 'k_faq', 'k_firma', 'k_fuera', 'k_mtbf', 'k_mttr', 'k_paro',
  'k_pdf', 'k_stock', 'k_tecnico', 'k_vobo', 'lavado_vegetales', 'libro', 'llave', 'luna', 'material_empaque',
  'merma', 'microbiologia', 'monitor', 'mp_retenida', 'n_alerta', 'n_avisos', 'n_ayuda', 'n_bitacora',
  'n_catalogos', 'n_correctivo', 'n_equipos', 'n_importar', 'n_insignias', 'n_lotes', 'n_panel', 'n_perfil',
  'n_preventivo', 'n_recetas', 'n_reportes', 'n_ruta', 'n_rutina', 'n_solicitudes', 'n_usuarios', 'paquete',
  'pastilla', 'personas', 'proc_carnicos', 'proc_vegetales', 'produccion', 'proveedor', 'recepcion', 'receta',
  'reingreso', 'reloj', 'res', 'stock_bajo', 'supervision', 'tableta', 'turno',
]);
const ICO3D_VER = '40';
export function con3d(n) { return !!n && ICONOS_3D.has(n); }
document.addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('ico3d') || !img.dataset.respaldo) return;
  const r = img.dataset.respaldo; delete img.dataset.respaldo; img.classList.remove('ico3d'); img.src = r;
}, true);
export const emoji = (slug, cls = '') => (con3d(slug)
  ? `<img class="emoji ico3d ${cls}" src="iconos3d/${slug}.webp?v=${ICO3D_VER}" data-respaldo="emoji/${slug}.svg" alt="" loading="lazy" decoding="async">`
  : `<img class="emoji ${cls}" src="emoji/${slug}.svg" alt="" loading="lazy" decoding="async">`);
// Ilustraciones a color de los indicadores (SVG propio, nítido a cualquier tamaño).
// Van como imagen para que los degradados de cada una no choquen entre sí.
const SOMBRA = "<filter id='s' x='-30%' y='-30%' width='160%' height='160%'><feDropShadow dx='0' dy='1.6' stdDeviation='1.6' flood-color='#0F172A' flood-opacity='.25'/></filter>";
const ILUS = {
  registros: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='p' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#FFFFFF'/><stop offset='1' stop-color='#E8EEF5'/></linearGradient><linearGradient id='h' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#FFAE5E'/><stop offset='1' stop-color='#E2620A'/></linearGradient></defs>
    <rect x='11' y='9' width='42' height='50' rx='7' fill='url(#p)' stroke='#B8C4D2' stroke-width='1.4' filter='url(#s)'/>
    <rect x='22' y='4.5' width='20' height='10' rx='3.5' fill='url(#h)'/><rect x='27.5' y='7.5' width='9' height='3' rx='1.5' fill='#FFF' opacity='.9'/>
    <rect x='17' y='21' width='7' height='7' rx='2' fill='#22C55E'/><rect x='28' y='22.5' width='19' height='4' rx='2' fill='#94A3B8'/>
    <rect x='17' y='32' width='7' height='7' rx='2' fill='#22C55E'/><rect x='28' y='33.5' width='15' height='4' rx='2' fill='#94A3B8'/>
    <rect x='17' y='43' width='7' height='7' rx='2' fill='#F59E0B'/><rect x='28' y='44.5' width='17' height='4' rx='2' fill='#94A3B8'/>
    <path d='M18.6 24.6l1.6 1.6 2.6-3' fill='none' stroke='#FFF' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/><path d='M18.6 35.6l1.6 1.6 2.6-3' fill='none' stroke='#FFF' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/></svg>`,
  conforme: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#4ADE80'/><stop offset='1' stop-color='#15803D'/></linearGradient><radialGradient id='l' cx='.35' cy='.22' r='.65'><stop offset='0' stop-color='#FFF' stop-opacity='.55'/><stop offset='1' stop-color='#FFF' stop-opacity='0'/></radialGradient></defs>
    <circle cx='32' cy='32' r='26' fill='url(#g)' filter='url(#s)'/><circle cx='32' cy='32' r='26' fill='url(#l)'/><circle cx='32' cy='32' r='25.3' fill='none' stroke='#14532D' stroke-opacity='.35' stroke-width='1.4'/>
    <path d='M20 33.5l8.5 8.5L45 25' fill='none' stroke='#052E16' stroke-opacity='.28' stroke-width='7' stroke-linecap='round' stroke-linejoin='round' transform='translate(0 1.6)'/>
    <path d='M20 33.5l8.5 8.5L45 25' fill='none' stroke='#FFF' stroke-width='6.2' stroke-linecap='round' stroke-linejoin='round'/></svg>`,
  alerta: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='y' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#FFE45C'/><stop offset='1' stop-color='#F59E0B'/></linearGradient></defs>
    <path d='M28.4 9.6a4.2 4.2 0 0 1 7.2 0l22.6 39.7a4.2 4.2 0 0 1-3.6 6.3H9.4a4.2 4.2 0 0 1-3.6-6.3Z' fill='url(#y)' stroke='#B45309' stroke-width='1.8' stroke-linejoin='round' filter='url(#s)'/>
    <path d='M30.2 13.2 11.6 46' stroke='#FFF' stroke-opacity='.55' stroke-width='2.2' stroke-linecap='round' fill='none'/>
    <rect x='28.8' y='21' width='6.4' height='20' rx='3.2' fill='#111827'/><circle cx='32' cy='47.6' r='3.7' fill='#111827'/></svg>`,
  diana: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='r' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#F87171'/><stop offset='1' stop-color='#C81E1E'/></linearGradient><linearGradient id='d' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#6CC24F'/><stop offset='1' stop-color='#278719'/></linearGradient></defs>
    <g filter='url(#s)'><circle cx='29' cy='35' r='24' fill='url(#r)'/></g><circle cx='29' cy='35' r='18' fill='#FFF'/><circle cx='29' cy='35' r='12.5' fill='url(#r)'/><circle cx='29' cy='35' r='7' fill='#FFF'/><circle cx='29' cy='35' r='3.4' fill='#B91C1C'/>
    <path d='M29.5 34.5 52 12' stroke='#1E293B' stroke-width='2.6' stroke-linecap='round'/><path d='M50 8.5l2.2 5.4 5.4 2.2-4.4 1.7-4.9-4.9Z' fill='url(#d)' stroke='#1E3A8A' stroke-width='.8' stroke-linejoin='round'/></svg>`,
  indice: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='o' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#FDBA74'/><stop offset='1' stop-color='#EA580C'/></linearGradient><linearGradient id='b' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#F1F5F9'/><stop offset='1' stop-color='#CBD5E1'/></linearGradient></defs>
    <circle cx='30' cy='34' r='24' fill='url(#b)' stroke='#94A3B8' stroke-width='1.3' filter='url(#s)'/><circle cx='30' cy='34' r='11' fill='#FFF' opacity='.65'/>
    <path d='M34 30V5a25 25 0 0 1 23.8 32.5Z' fill='url(#o)' stroke='#C2410C' stroke-width='1.3' stroke-linejoin='round' filter='url(#s)'/></svg>`,
  pareto: `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><defs>${SOMBRA}<linearGradient id='v' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#6CC24F'/><stop offset='1' stop-color='#278719'/></linearGradient></defs>
    <g filter='url(#s)'><rect x='8' y='18' width='11' height='38' rx='2.5' fill='url(#v)'/><rect x='22' y='30' width='11' height='26' rx='2.5' fill='url(#v)' opacity='.85'/><rect x='36' y='40' width='11' height='16' rx='2.5' fill='url(#v)' opacity='.7'/><rect x='50' y='47' width='8' height='9' rx='2' fill='url(#v)' opacity='.55'/></g>
    <path d='M5 57.5h56' stroke='#64748B' stroke-width='2' stroke-linecap='round'/>
    <path d='M13.5 22 27.5 12.5 41.5 8.5 54 6.5' fill='none' stroke='#F97316' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>
    <g fill='#FFF' stroke='#EA580C' stroke-width='2'><circle cx='13.5' cy='22' r='3'/><circle cx='27.5' cy='12.5' r='3'/><circle cx='41.5' cy='8.5' r='3'/><circle cx='54' cy='6.5' r='3'/></g></svg>`,
};
const ilusCache = {};
export const ilustracion = (k) => (ilusCache[k] ||= `<img class="ilus" src="data:image/svg+xml,${encodeURIComponent(ILUS[k].replace(/\s*\n\s*/g, ''))}" alt="" width="64" height="64" decoding="async">`);

// Indicador (Panel y No conformidades). tono: orange, green, red, blue o violet.
// ilus: ilustración a color (registros, conforme, alerta, diana, indice, pareto).
// texto: el valor es una palabra (etapa, rubro). barra: porcentaje 0 a 100. go: ruta al pulsar.
export function kpiHTML({ tono, ico, ilus = '', label, valor, desc, go = '', texto = false, barra = null }) {
  const link = go ? ` data-go="${esc(go)}" role="link" tabindex="0"` : '';
  return `<div class="kx t-${tono}${texto ? ' texto' : ''}${go ? ' go' : ''}"${link}>
    <span class="kx-ico${ilus ? ' ilus-box' : ''}" aria-hidden="true">${ilus && ILUS[ilus] ? ilustracion(ilus) : ilus ? emoji(ilus) : icon(ico)}</span>
    <div class="kx-top"><small>${esc(label)}</small></div>
    <strong${texto ? '' : ' data-cifra'} title="${esc(valor)}">${esc(valor)}</strong><span class="kx-desc">${esc(desc)}</span>
    ${barra !== null ? `<span class="kx-barra" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, barra))}%"></i></span>` : ''}
    ${go ? `<span class="kx-go">Ver detalle ${icon('arrow-right')}</span>` : ''}</div>`;
}
// Las cifras de los indicadores cuentan desde 0 (1,832 · 95.0% · 6.4%). Sin animación si el usuario la reduce.
export function animarCifras(raiz) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  raiz.querySelectorAll('[data-cifra]').forEach((el) => {
    const m = el.textContent.trim().match(/^([\d,]+)(\.\d+)?(%?)$/);
    if (!m) return;
    const fin = Number(`${m[1].replace(/,/g, '')}${m[2] || ''}`), dec = m[2] ? m[2].length - 1 : 0, suf = m[3];
    if (!fin) return;
    const fmt = new Intl.NumberFormat('es-MX', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const t0 = performance.now(), dur = 900;
    const paso = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
      el.textContent = `${fmt.format(fin * e)}${suf}`;
      if (k < 1 && el.isConnected) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
}
// Meses con registros, para los filtros: 2026-11 → Noviembre 2026
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const mesTexto = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const rangoMes = (m) => { const [a, n] = m.split('-').map(Number); return [`${m}-01`, new Date(Date.UTC(a, n, 0)).toISOString().slice(0, 10)]; };
// Casilla con el estilo del sistema (las casillas nativas se deforman dentro de .field)
export function opcionCheck(name, value, label, checked, extra = '') {
  return `<label class="opt-check"><input type="checkbox" name="${esc(name)}" value="${esc(value)}" ${checked ? 'checked' : ''}><span class="mc-box">${icon('check')}</span><span>${extra}${esc(label)}</span></label>`;
}

// ---------- Errores ----------
const CONSTRAINT_MSG = {
};
export function errMsg(err) {
  if (!err) return 'Ocurrió un error inesperado.';
  const msg = err.message || String(err);
  for (const [k, v] of Object.entries(CONSTRAINT_MSG)) if (msg.includes(k) || err.details?.includes?.(k)) return v;
  if (err.code === '23505') return 'El registro ya existe (dato duplicado).';
  if (err.code === '23503') return 'No se puede eliminar porque tiene registros relacionados. Puede desactivarlo en su lugar.';
  if (err.code === '23514') return 'Algún dato no cumple las reglas de validación.';
  if (err.code === '42501') return msg.includes('permission denied') || msg.includes('row-level security') ? 'No tiene permiso para realizar esta acción.' : msg;
  if (err.code === 'P0001') return msg;
  if (/row-level security|permission denied|Unauthorized/i.test(msg)) return 'No tiene permiso para realizar esta acción.';
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg)) return 'El archivo es demasiado grande.';
  if (err.code === 'PGRST301' || /JWT expired|invalid JWT/i.test(msg)) return 'Su sesión expiró. Vuelva a iniciar sesión.';
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) return 'No hay conexión con el servidor. Verifique su red e intente de nuevo.';
  return msg;
}
// Lanza el error de una respuesta de Supabase
export function must(res) { if (res.error) throw res.error; return res; }

// ---------- Toasts ----------
export function toast(message, type = 'info', ms = 4200) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  const ic = { success: 'check-circle-2', error: 'alert-octagon', warning: 'alert-triangle', info: 'info' }[type] || 'info';
  el.className = `toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `${icon(ic)}<div class="t-body">${esc(message)}</div><button type="button" aria-label="Cerrar">${icon('x')}</button>`;
  el.querySelector('button').addEventListener('click', () => el.remove());
  root.appendChild(el); refreshIcons();
  setTimeout(() => el.remove(), type === 'error' ? Math.max(ms, 7000) : ms);
}

// ---------- Modales ----------
let modalDepth = 0;
export function openModal({ title, subtitle = '', body = '', submitText = 'Guardar', onSubmit = null, size = '', danger = false, onOpen = null, confirmDiscard = true }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const wrap = document.createElement('div');
    wrap.className = 'modal';
    wrap.innerHTML = `
      <form class="modal-box ${size}" role="dialog" aria-modal="true" aria-labelledby="mt-${modalDepth}" novalidate>
        <header class="modal-head">
          <div><h3 id="mt-${modalDepth}">${esc(title)}</h3>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
          <button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('x')}</button>
        </header>
        <div class="modal-body">${body}</div>
        <footer class="modal-foot">
          ${onSubmit
            ? `<div class="form-error" role="alert"></div>
               <button type="button" class="btn secondary" data-close>Cancelar</button>
               <button type="submit" class="btn ${danger ? 'danger' : 'primary'}" data-submit>${esc(submitText)}</button>`
            : `<button type="button" class="btn secondary" data-close>Cerrar</button>`}
        </footer>
      </form>`;
    modalDepth++;
    root.appendChild(wrap);
    document.body.classList.add('modal-open');
    const form = wrap.querySelector('form');
    const errBox = wrap.querySelector('.form-error');
    let dirty = false, busy = false, result;
    form.addEventListener('input', () => { dirty = true; });

    const finish = () => {
      csCerrar();
      wrap.remove(); modalDepth--;
      document.removeEventListener('keydown', onKey);
      if (!root.children.length) document.body.classList.remove('modal-open');
      resolve(result);
    };
    const close = async (force = false) => {
      if (busy) return;
      if (!force && dirty && onSubmit && confirmDiscard) {
        const ok = await confirmDialog({ title: '¿Descartar cambios?', message: 'Hay información capturada que no se ha guardado.', confirmText: 'Descartar', danger: true });
        if (!ok) return;
      }
      finish();
    };
    const onKey = (e) => { if (e.key === 'Escape' && root.lastElementChild === wrap) { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });

    const ctx = {
      form, wrap,
      setError: (m) => { if (errBox) errBox.textContent = m || ''; },
      close: (value) => { result = value; finish(); },
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!onSubmit || busy) return;
      ctx.setError('');
      const btn = form.querySelector('[data-submit]');
      busy = true; btn.disabled = true;
      const label = btn.innerHTML; btn.innerHTML = `<span class="spinner sm"></span> Guardando…`;
      try {
        const r = await onSubmit(ctx);
        if (r !== false) { result = r === undefined ? true : r; busy = false; finish(); return; }
      } catch (err) {
        console.error(err);
        ctx.setError(errMsg(err));
      }
      busy = false; btn.disabled = false; btn.innerHTML = label; refreshIcons();
    });
    refreshIcons();
    onOpen?.(ctx);
    setTimeout(() => form.querySelector('input:not([type=hidden]):not([disabled]), select, textarea')?.focus({ preventScroll: true }), 30);
  });
}

// Confirmación (opcionalmente con texto obligatorio, p. ej. motivo de cancelación)
export function confirmDialog({ title, message = '', confirmText = 'Confirmar', danger = false, input = null }) {
  const body = `<p style="margin:0 0 6px">${esc(message)}</p>
    ${input ? `<div class="field"><label for="cd-input">${esc(input.label)} ${input.required ? '<span class="req">*</span>' : ''}</label>
      <textarea id="cd-input" name="value" maxlength="${input.maxlength || 300}" ${input.required ? 'required' : ''} placeholder="${esc(input.placeholder || '')}"></textarea></div>` : ''}`;
  return openModal({
    title, body, submitText: confirmText, danger, size: 'sm', confirmDiscard: false,
    onSubmit: ({ form }) => {
      if (input) {
        if (!checkForm(form)) return false;
        return { value: form.elements.value.value.trim() };
      }
      return true;
    },
  }).then((r) => r || false);
}

// ---------- Validación de formularios ----------
function validityMessage(el) {
  const v = el.validity;
  if (v.valueMissing) return 'Campo obligatorio.';
  if (v.typeMismatch) return el.type === 'email' ? 'Correo electrónico inválido.' : 'Formato inválido.';
  if (v.patternMismatch) return el.dataset.patternMsg || 'Formato inválido.';
  if (v.tooShort) return `Mínimo ${el.minLength} caracteres.`;
  if (v.tooLong) return `Máximo ${el.maxLength} caracteres.`;
  if (v.rangeUnderflow) return `El valor mínimo es ${el.min}.`;
  if (v.rangeOverflow) return `El valor máximo es ${el.max}.`;
  if (v.stepMismatch) return 'Use un número entero.';
  if (v.badInput) return 'Valor inválido.';
  return 'Valor inválido.';
}
export function fieldError(el, msg) {
  const field = el.closest('.field') || el.parentElement;
  field.classList.add('invalid');
  const s = document.createElement('small'); s.className = 'field-error'; s.textContent = msg;
  field.appendChild(s);
}
export function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('.invalid').forEach((e) => e.classList.remove('invalid'));
}
export function checkForm(form, custom = {}) {
  clearErrors(form);
  let first = null;
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.type === 'button' || el.type === 'submit') continue;
    let msg = '';
    if (el.required && typeof el.value === 'string' && el.type !== 'radio' && !el.value.trim()) msg = 'Campo obligatorio.';
    else if (el.willValidate && !el.checkValidity()) msg = validityMessage(el);
    if (!msg && custom[el.name]) msg = custom[el.name](el.value, form) || '';
    if (msg && !el.closest('.field')?.classList.contains('invalid')) { fieldError(el, msg); first ??= el; }
  }
  if (first) (first._cs?.btn || first).focus();
  return !first;
}
export function formValues(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === 'string' ? v.trim() : v;
  return o;
}
export const nullIfEmpty = (v) => (v === '' || v === undefined ? null : v);

// Contadores de caracteres en textareas con data-counter
export function bindCounters(root) {
  root.querySelectorAll('textarea[maxlength][data-counter]').forEach((ta) => {
    const lab = root.querySelector(`label[for="${ta.id}"]`);
    if (!lab) return;
    const c = document.createElement('span'); c.className = 'counter'; lab.appendChild(c);
    const upd = () => { c.textContent = `${ta.value.length}/${ta.maxLength}`; };
    ta.addEventListener('input', upd); upd();
  });
}

// ---------- Estados vacíos ----------
// Ilustración de los estados vacíos según el ícono pedido
const ILUS_VACIO = { award: 'calidad', 'badge-check': 'activo', 'clipboard-list': 'n_bitacora', history: 'reloj', 'search-x': 'buscar_vacio', users: 'personas', inbox: 'paquete' };
export function emptyState({ ico = 'inbox', title, text = '', action = '' }) {
  return `<div class="empty"><div class="empty-ico${ILUS_VACIO[ico] ? ' ilus' : ''}">${ILUS_VACIO[ico] ? emoji(ILUS_VACIO[ico]) : icon(ico)}</div><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}
export function errorState(err, retryAction = 'retry') {
  return `<div class="empty error"><div class="empty-ico ilus">${emoji('n_alerta')}</div><b>No se pudo cargar la información</b><p>${esc(errMsg(err))}</p>
    <button class="btn secondary" data-action="${retryAction}">${icon('refresh-cw')} Reintentar</button></div>`;
}


// ---------- Gráficas ----------
const charts = new Set();
const chartConfigs = new WeakMap();
export function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
// Colores distintos para cada barra o segmento (no se repiten mientras alcancen)
export const PALETTE = ['#F58020', '#1BC7C7', '#7C3AED', '#16A34A', '#DB2777', '#278719', '#CA8A04', '#0891B2', '#DC2626', '#65A30D',
  '#9333EA', '#0D9488', '#E8890C', '#4F46E5', '#BE185D', '#475569'];
export const colorN = (i) => PALETTE[i % PALETTE.length];
// Etiqueta de datos: el valor centrado dentro de cada barra o segmento de pastel
// (se dibuja en el canvas, así que también aparece al copiar la gráfica)
const etiquetasDatos = {
  id: 'trazEtiquetas',
  afterDatasetsDraw(chart) {
    const tipo = chart.config.type;
    if (!['bar', 'doughnut', 'pie'].includes(tipo)) return;
    const { ctx } = chart;
    const horiz = chart.options.indexAxis === 'y';
    ctx.save();
    ctx.font = `800 ${chart.canvas.dataset.zoom ? 15 : 11}px Inter, Segoe UI, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    chart.data.datasets.forEach((ds, di) => {
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden || meta.type === 'line') return;
      meta.data.forEach((el, i) => {
        const v = Number(ds.data[i]);
        if (!v || el.hidden) return;
        // _porcentaje: el segmento muestra su proporción del total (gráficas de pastel)
        const total = ds._porcentaje ? ds.data.reduce((s, n) => s + Number(n || 0), 0) : 0;
        const label = ds._porcentaje ? `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format((v / total) * 100)} %`
          : `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(v)}${ds._sufijo || ''}`;
        let x, y, dentro = true;
        if (tipo === 'bar') {
          const p = el.getProps(['x', 'y', 'base'], true);
          const largo = horiz ? Math.abs(p.x - p.base) : Math.abs(p.base - p.y);
          const ancho = ctx.measureText(label).width + 6;
          dentro = largo >= (horiz ? ancho : 16);
          if (dentro) { x = horiz ? (p.x + p.base) / 2 : p.x; y = horiz ? p.y : (p.y + p.base) / 2; }
          else { x = horiz ? p.x + ancho / 2 + 8 : p.x; y = horiz ? p.y : p.y - 13; }
        } else {
          if (el.circumference < 0.12) return;
          // Dona con cifra al centro: el segmento dominante no repite la cifra
          if (ds._centro && el.circumference > Math.PI * 1.6) return;
          ({ x, y } = el.tooltipPosition(true));
        }
        if (dentro) {
          ctx.shadowColor = 'rgba(9, 13, 18, .45)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(label, x, y);
          ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        } else {
          // Fuera de la barra: píldora con el color de la tarjeta y borde del color de la barra
          const w = ctx.measureText(label).width + 12, h = chart.canvas.dataset.zoom ? 22 : 18;
          const col = Array.isArray(ds._color) ? ds._color[i] : (ds._color || cssVar('--muted'));
          ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
          ctx.fillStyle = cssVar('--card') || '#fff'; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = typeof col === 'string' ? col : '#94A3B8'; ctx.stroke();
          ctx.fillStyle = cssVar('--text') || '#172431';
          ctx.fillText(label, x, y + .5);
        }
      });
    });
    ctx.restore();
  },
};
// Color hexadecimal → rgba (para degradados); otros formatos se devuelven igual
export function rgba(hex, a = 1) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
// Mezcla con blanco (0–1): tono claro del mismo color para el degradado de las barras
function aclarar(hex, k) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16), f = (c) => Math.round(c + (255 - c) * k);
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
const colorDe = (col, i) => (Array.isArray(col) ? col[i % col.length] : col);
// Barras: degradado del color pleno (extremo de la barra) a un tono más claro (base)
function degradadoBarra(c, col, horiz) {
  const base = colorDe(col, c.dataIndex);
  const area = c.chart.chartArea;
  if (!area || typeof base !== 'string' || !base.startsWith('#')) return base;
  const g = horiz ? c.chart.ctx.createLinearGradient(area.left, 0, area.right, 0) : c.chart.ctx.createLinearGradient(0, area.bottom, 0, area.top);
  g.addColorStop(0, aclarar(base, 0.4));
  g.addColorStop(1, base);
  return g;
}
// Líneas: área bajo la curva que se desvanece hacia abajo
function degradadoArea(c, col) {
  const area = c.chart.chartArea;
  if (!area || typeof col !== 'string') return rgba(col, 0.12);
  const g = c.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
  g.addColorStop(0, rgba(col, 0.26));
  g.addColorStop(1, rgba(col, 0));
  return g;
}
// Dona: cifra principal al centro (dataset._centro = { valor, etiqueta, color })
const centroDona = {
  id: 'trazCentro',
  afterDatasetsDraw(chart) {
    const ds = chart.data.datasets[0];
    if (chart.config.type !== 'doughnut' || !ds?._centro) return;
    const arco = chart.getDatasetMeta(0).data.find((a) => a && !a.hidden);
    if (!arco) return;
    const { x, y, innerRadius } = arco.getProps(['x', 'y', 'innerRadius'], true);
    const zoom = !!chart.canvas.dataset.zoom;
    const t = Math.max(14, Math.min(innerRadius * 0.42, zoom ? 46 : 30));
    const { ctx } = chart;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `900 ${t}px Inter, Segoe UI, system-ui, sans-serif`;
    ctx.fillStyle = ds._centro.color || cssVar('--text') || '#172431';
    ctx.fillText(ds._centro.valor, x, y - (ds._centro.etiqueta ? t * 0.3 : 0));
    if (ds._centro.etiqueta) {
      ctx.font = `700 ${Math.max(10, t * 0.38)}px Inter, Segoe UI, system-ui, sans-serif`;
      ctx.fillStyle = cssVar('--muted') || '#687B8C';
      ctx.fillText(ds._centro.etiqueta, x, y + t * 0.6);
    }
    ctx.restore();
  },
};
// Gráficas con muchas categorías: en la tarjeta se ven unas cuantas barras (o meses) y el resto se
// desplaza; al ampliarla (pantalla completa) se ven todas. Pastel y dona no cambian.
function graficaDesplazable(canvas, config) {
  if (canvas.dataset.zoom) return;
  let inner = canvas.parentElement?.classList.contains('chart-inner') ? canvas.parentElement : null;
  const box = inner ? inner.parentElement : canvas.parentElement;
  if (!box) return;
  const tipos = [config.type, ...(config.data?.datasets || []).map((d) => d.type)].filter(Boolean);
  const n = config.data?.labels?.length || 0, horiz = config.options?.indexAxis === 'y';
  const conEjes = !tipos.some((t) => ['pie', 'doughnut', 'polarArea', 'radar', 'bubble', 'scatter'].includes(t));
  const paso = horiz ? 34 : tipos.includes('bar') ? 56 : 44;
  const disponible = horiz ? box.clientHeight : box.clientWidth;
  const necesario = n * paso + (horiz ? 70 : 90);
  const quitar = () => { if (inner) { inner.replaceWith(canvas); inner = null; } box.classList.remove('chart-desliza', 'chart-desliza-h', 'chart-desliza-v'); };
  if (!conEjes || !n || !disponible || necesario <= disponible + 8) { quitar(); return; }
  if (!inner) { inner = document.createElement('div'); inner.className = 'chart-inner'; canvas.replaceWith(inner); inner.append(canvas); }
  inner.style.cssText = horiz ? `position:relative;width:100%;height:${necesario}px` : `position:relative;height:100%;width:${necesario}px`;
  box.classList.add('chart-desliza', horiz ? 'chart-desliza-v' : 'chart-desliza-h');
  if (!box.dataset.desliza) {
    box.dataset.desliza = '1';
    box.addEventListener('scroll', () => { const v = box.classList.contains('chart-desliza-v'); box.classList.toggle('al-final', v ? box.scrollTop + box.clientHeight >= box.scrollHeight - 4 : box.scrollLeft + box.clientWidth >= box.scrollWidth - 4); }, { passive: true });
  }
}
// ---------- Plus de las gráficas (04/12/2026) ----------
// 1) Línea punteada de promedio (o de meta, si la gráfica trae options._meta) en barras y líneas de una serie.
// 2) Comparación con el periodo anterior junto al título cuando las categorías son meses.
// 3) La barra mayor resalta: las demás se suavizan un poco.
// 4) El recuadro de información dice qué porcentaje del total representa cada valor.
// Se desactivan por gráfica con options._sinPromedio, _sinComparar, _sinResaltar o dataset._sinTotal.
// (Chart.js descarta las opciones que empiezan con «_»: los complementos las leen de canvas.__ptCfg.)
const fmtG = (v) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(v);
const numerosG = (ds) => (ds?.data || []).map((v) => (v && typeof v === 'object' ? Number(v.y ?? v.x) : Number(v)));
const apiladaG = (chart) => !!(chart.options.scales?.x?.stacked || chart.options.scales?.y?.stacked);
function unaSerieG(chart) {
  const vis = chart.data.datasets.filter((d, i) => !chart.getDatasetMeta(i).hidden);
  return vis.length === 1 && !vis[0].stack && !apiladaG(chart) ? vis[0] : null;
}
const sinEjesG = (t) => ['pie', 'doughnut', 'polarArea', 'radar'].includes(t);
const lineaPromedio = {
  id: 'ptPromedio',
  afterDatasetsDraw(chart) {
    const o = chart.canvas.__ptCfg?.options || {};
    if (sinEjesG(chart.config.type) || o._sinPromedio) return;
    const ds = unaSerieG(chart); if (!ds) return;
    const vals = numerosG(ds).filter(Number.isFinite);
    const meta = Number(o._meta), hayMeta = o._meta !== undefined && Number.isFinite(meta);
    if (vals.length < 3 && !hayMeta) return;
    const v = hayMeta ? meta : vals.reduce((s, n) => s + n, 0) / vals.length;
    if (!hayMeta && !v) return;
    const horiz = chart.options.indexAxis === 'y', eje = horiz ? chart.scales.x : chart.scales.y;
    if (!eje) return;
    const p = eje.getPixelForValue(v), { left, right, top, bottom } = chart.chartArea;
    if (p < (horiz ? left : top) - 1 || p > (horiz ? right : bottom) + 1) return;
    const { ctx } = chart, z = chart.canvas.dataset.zoom ? 1.3 : 1;
    const col = hayMeta ? '#15A34A' : '#0F9488';
    ctx.save();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 1.6; ctx.strokeStyle = col;
    ctx.beginPath(); if (horiz) { ctx.moveTo(p, top); ctx.lineTo(p, bottom); } else { ctx.moveTo(left, p); ctx.lineTo(right, p); } ctx.stroke();
    ctx.setLineDash([]);
    const txt = `${hayMeta ? 'Meta' : 'Promedio'} ${fmtG(v)}${ds._sufijo || ''}`;
    ctx.font = `700 ${10.5 * z}px Inter, Segoe UI, system-ui, sans-serif`;
    const w = ctx.measureText(txt).width + 14 * z, h = 18 * z;
    let x = horiz ? Math.min(p + 4, right - w) : left + 6, y = horiz ? top - h - 2 : p - h - 4;
    if (y < 0) y = horiz ? top : p + 4;
    ctx.fillStyle = col; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  },
};
const resaltaMayor = {
  id: 'ptMayor',
  afterDatasetsDraw(chart) {
    if (chart.config.type !== 'bar' || chart.canvas.__ptCfg?.options?._sinResaltar) return;
    const ds = unaSerieG(chart); if (!ds) return;
    const vals = numerosG(ds); if (vals.filter((n) => n > 0).length < 3) return;
    const max = Math.max(...vals.filter(Number.isFinite));
    if (vals.filter((n) => n === max).length > 1) return;
    const meta = chart.getDatasetMeta(chart.data.datasets.indexOf(ds));
    const { ctx } = chart, horiz = chart.options.indexAxis === 'y';
    const fondo = getComputedStyle(document.documentElement).getPropertyValue('--card').trim() || '#FFFFFF';
    ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = fondo;
    meta.data.forEach((el, i) => {
      if (vals[i] === max || !vals[i]) return;
      const p = el.getProps(['x', 'y', 'base', 'width', 'height'], true);
      if (horiz) ctx.fillRect(Math.min(p.x, p.base), p.y - p.height / 2, Math.abs(p.x - p.base), p.height);
      else ctx.fillRect(p.x - p.width / 2, Math.min(p.y, p.base), p.width, Math.abs(p.base - p.y));
    });
    ctx.restore();
  },
};
function etiquetaTooltip(c) {
  const ds = c.dataset, t = c.chart.config.type, dona = sinEjesG(t);
  const v = c.parsed && typeof c.parsed === 'object' ? (c.chart.options.indexAxis === 'y' ? c.parsed.x : c.parsed.y) : c.parsed;
  const nombre = dona ? c.label : ds.label || '';
  let s = ` ${nombre ? `${nombre}: ` : ''}${c.formattedValue}${ds._sufijo || ''}`;
  const vals = numerosG(ds).filter(Number.isFinite);
  const tot = vals.reduce((a, n) => a + n, 0);
  const aplica = !ds._sinTotal && !ds._porcentaje && !String(ds._sufijo || '').includes('%') && (dona || (ds.type || t) === 'bar') && vals.every((n) => n >= 0) && vals.length > 1;
  if (aplica && tot > 0 && Number(v) >= 0) s += ` · ${fmtG((Number(v) / tot) * 100)}% del total`;
  return s;
}
const MES_G = /^(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(\s|$|\d|-)|^\d{4}-\d{2}/i;
function comparativoGrafica(canvas, config) {
  if (canvas.dataset.zoom) return;
  const h = canvas.closest('.card')?.querySelector('.card-head h3, .card-head h2');
  if (!h) return;
  h.querySelector('.pt-delta')?.remove();
  if (config.options?._sinComparar || sinEjesG(config.type)) return;
  const labels = (config.data?.labels || []).map((l) => String(Array.isArray(l) ? l.join(' ') : l).trim());
  if (labels.length < 3 || !labels.slice(-3).every((l) => MES_G.test(l))) return;
  const vis = (config.data.datasets || []).filter((d) => !d.hidden);
  if (vis.length !== 1) return;
  const vals = numerosG(vis[0]), n = vals.length, a = vals[n - 1], b = vals[n - 2];
  if (!Number.isFinite(a) || !Number.isFinite(b)) return;
  const pct = b ? ((a - b) / Math.abs(b)) * 100 : null;
  const sube = a > b, igual = a === b;
  const s = document.createElement('span');
  s.className = `pt-delta ${igual ? 'igual' : sube ? 'sube' : 'baja'}`;
  s.title = `${labels[n - 1]}: ${fmtG(a)} · ${labels[n - 2]}: ${fmtG(b)}`;
  s.textContent = igual ? `= igual que ${labels[n - 2]}` : `${sube ? '▲' : '▼'} ${pct === null ? fmtG(Math.abs(a - b)) : `${fmtG(Math.abs(pct))}%`} vs. ${labels[n - 2]}`;
  h.append(s);
}
export function makeChart(canvas, config) {
  if (!window.Chart || !canvas) return null;
  canvas.__ptCfg = config;
  graficaDesplazable(canvas, config);
  // Redibujar sobre el mismo lienzo: se destruye la gráfica anterior
  const previa = window.Chart.getChart(canvas);
  if (previa) { charts.delete(previa); previa.destroy(); }
  const muted = cssVar('--muted') || '#687B8C', line = cssVar('--line') || '#E3EAEF', text = cssVar('--text') || '#172431';
  window.Chart.defaults.font.family = 'Inter, Segoe UI, system-ui, sans-serif';
  window.Chart.defaults.color = muted;
  const horiz = config.options?.indexAxis === 'y';
  const tipo = config.type;
  config.data.datasets.forEach((d) => {
    // Pastel y dona: la separación entre segmentos toma el color de la tarjeta (sin bordes blancos en modo oscuro)
    if (['pie', 'doughnut'].includes(tipo)) {
      d.borderColor = cssVar('--card') || '#fff'; d._bordeTarjeta = true;
      d.borderWidth = 3; d.hoverOffset = 8;
      if (tipo === 'doughnut') d.borderRadius = 6;
      return;
    }
    // Barras con degradado (el color base se guarda en _color: la gráfica ampliada copia los datos como JSON)
    if ((d.type || tipo) === 'bar') {
      if (d._color === undefined) d._color = d.backgroundColor;
      const col = d._color;
      d.backgroundColor = (c) => degradadoBarra(c, d._color, horiz);
      d.hoverBackgroundColor = (c) => colorDe(d._color, c.dataIndex);
      d.borderRadius = d.stack ? 4 : 8;
      d.borderSkipped = d.stack ? 'middle' : 'start';
      return;
    }
    // Línea principal: área sombreada bajo la curva y puntos con aro del color de la tarjeta
    if ((d.type || tipo) === 'line' && d._area) {
      if (d._color === undefined) d._color = d.borderColor;
      const col = d._color;
      d.fill = 'start';
      d.backgroundColor = (c) => degradadoArea(c, col);
      d.pointBorderColor = cssVar('--card') || '#fff'; d._bordeTarjeta = true;
      d.pointBorderWidth = 2;
    }
  });
  const chico = (canvas.parentElement?.clientWidth || canvas.clientWidth || 600) < 420; // móvil: menos marcas y letra compacta
  const ejes = { grid: { color: line, drawTicks: false, lineWidth: 1 }, ticks: { color: muted, precision: 0, padding: chico ? 6 : 8, maxTicksLimit: chico ? 5 : 8, font: { size: chico ? 10.5 : 11, weight: '500' } }, border: { display: false, dash: [3, 5] } };
  const ox = config.options?.scales?.x || {}, oy = config.options?.scales?.y || {};
  const c = new window.Chart(canvas, {
    ...config,
    plugins: [...(config.plugins || []), lineaPromedio, resaltaMayor, etiquetasDatos, centroDona],
    options: {
      responsive: true, maintainAspectRatio: false,
      animation: { duration: 750, easing: 'easeOutCubic' },
      transitions: { active: { animation: { duration: 160 } } },
      ...(config.options?.interaction ? { interaction: config.options.interaction } : {}),
      layout: config.options?.layout || { padding: { top: 12, right: 10, bottom: 2, left: 4 } },
      plugins: {
        legend: { labels: { color: text, boxWidth: 8, boxHeight: 8, usePointStyle: true, pointStyle: 'circle', padding: chico ? 12 : 16, font: { size: chico ? 11 : 12, weight: '600' } }, ...(config.options?.plugins?.legend || {}) },
        tooltip: {
          backgroundColor: 'rgba(17, 17, 19, .96)', titleColor: '#FFFFFF', bodyColor: '#E2E2E5', footerColor: '#A2A2A6',
          titleFont: { size: 12, weight: '700' }, bodyFont: { size: 12, weight: '500' }, titleMarginBottom: 6, bodySpacing: 4,
          padding: { x: 12, y: 10 }, cornerRadius: 10, caretSize: 5, caretPadding: 8, boxPadding: 5, usePointStyle: true, animation: { duration: 140 },
          borderColor: 'rgba(255, 255, 255, .14)', borderWidth: 1,
          callbacks: { label: etiquetaTooltip },
          ...(config.options?.plugins?.tooltip || {}),
        },
      },
      scales: ['doughnut', 'pie'].includes(tipo) ? {} : {
        x: { ...ejes, ...ox, grid: { ...ejes.grid, display: horiz || tipo === 'line', ...(ox.grid || {}) }, ticks: { ...ejes.ticks, ...(ox.ticks || {}) } },
        y: { ...ejes, beginAtZero: true, ...oy, grid: { ...ejes.grid, display: !horiz, ...(oy.grid || {}) }, ticks: { ...ejes.ticks, ...(oy.ticks || {}) } },
        // Ejes adicionales (por ejemplo, el porcentaje acumulado del Pareto)
        ...Object.fromEntries(Object.entries(config.options?.scales || {}).filter(([k]) => k !== 'x' && k !== 'y').map(([k, s]) => [k, { ...ejes, ...s, grid: { ...ejes.grid, ...(s.grid || {}) }, ticks: { ...ejes.ticks, ...(s.ticks || {}) } }])),
      },
      ...(config.options?.indexAxis ? { indexAxis: config.options.indexAxis } : {}),
      ...(tipo === 'doughnut' ? { cutout: '66%' } : {}),
    },
  });
  charts.add(c);
  comparativoGrafica(canvas, config);
  chartConfigs.set(c, config);
  // El recuadro de información se oculta al salir de la gráfica (no se queda fijo)
  const ocultar = () => { try { c.setActiveElements([]); c.tooltip?.setActiveElements([], { x: 0, y: 0 }); c.update('none'); } catch { /* gráfica destruida */ } };
  canvas.addEventListener('mouseleave', ocultar);
  canvas.addEventListener('pointerleave', ocultar);
  canvas.addEventListener('blur', ocultar);
  return c;
}
// Paleta categórica (validada para daltonismo en claro y oscuro): una por barra o serie, siempre en este orden
const PALETA_CAT = { claro: ['#2A78D6', '#EB6834', '#1BAF7A', '#EDA100', '#E87BA4', '#008300', '#6250D6', '#E34948'], oscuro: ['#3987E5', '#D95926', '#199E70', '#C98500', '#D55181', '#008300', '#9085E9', '#E66767'] };
export const temaOscuro = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
export const paletaCat = () => PALETA_CAT[temaOscuro() ? 'oscuro' : 'claro'];
// Cambio de tema inmediato: re-colorea las gráficas sin volver a consultar datos
export function restyleCharts() {
  const muted = cssVar('--muted'), line = cssVar('--line'), text = cssVar('--text');
  charts.forEach((c) => {
    try {
      const o = c.options;
      if (o.plugins?.legend?.labels) o.plugins.legend.labels.color = text;
      c.data.datasets.forEach((d) => { if (d._colores) d._color = d._colores(); if (!d._bordeTarjeta) return; if (['pie', 'doughnut'].includes(c.config.type)) d.borderColor = cssVar('--card'); else d.pointBorderColor = cssVar('--card'); });
      for (const s of Object.values(o.scales || {})) {
        if (s.ticks) s.ticks.color = muted;
        if (s.grid) s.grid.color = line;
      }
      c.update('none');
    } catch { /* gráfica ya destruida */ }
  });
}
export function destroyCharts() { charts.forEach((c) => { try { c.destroy(); } catch { /* ya destruida */ } }); charts.clear(); }

// ---------- Gráfica ampliada ----------
// Al tocar o hacer clic en una gráfica se abre sola, en grande, sobre un fondo
// limpio (útil para tomar captura) y con la opción de guardarla como imagen.
let zoomAbierto = null;
export function ampliarGrafica(canvas) {
  const orig = window.Chart?.getChart(canvas);
  const config = orig && chartConfigs.get(orig);
  if (!config || zoomAbierto) return;
  const card = canvas.closest('.card');
  const titulo = card?.querySelector('.card-head h3')?.textContent.trim() || canvas.getAttribute('aria-label') || 'Gráfica';
  const sub = card?.querySelector('.card-head p')?.textContent.trim() || '';
  const total = card?.querySelector('.card-head .total-badge')?.textContent.trim() || '';
  const ov = document.createElement('div');
  ov.className = 'chart-zoom';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', titulo);
  ov.innerHTML = `
    <div class="cz-card">
      <div class="cz-head">
        <div class="cz-tit"><h2>${esc(titulo)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}${total ? `<span class="total-badge">${esc(total)}</span>` : ''}</div>
        <div class="cz-acts">
          <button type="button" class="btn secondary" data-cz="png">${icon('image-down')} <span>Guardar imagen</span></button>
          <button type="button" class="icon-btn" data-cz="cerrar" aria-label="Cerrar" title="Cerrar (Esc)">${icon('x')}</button>
        </div>
      </div>
      <div class="cz-body"><canvas data-zoom="1" role="img" aria-label="${esc(titulo)}"></canvas></div>
      <div class="cz-pie"><span>Trazabilidad de materia prima · Pet's Table</span><span class="cz-girar">${icon('smartphone')} Gira el teléfono para verla más grande</span></div>
    </div>`;
  document.body.appendChild(ov);
  document.body.classList.add('modal-open');
  refreshIcons();
  const cfg = { ...config, data: JSON.parse(JSON.stringify(config.data)) };
  cfg.data.datasets?.forEach((d) => { if (d.maxBarThickness) d.maxBarThickness = Math.round(d.maxBarThickness * 1.8); });
  const zc = makeChart(ov.querySelector('canvas'), cfg);
  charts.delete(zc);
  // Letras más grandes en la vista ampliada
  try {
    for (const s of Object.values(zc.options.scales || {})) if (s.ticks) s.ticks.font = { size: 14, weight: '600' };
    if (zc.options.plugins?.legend?.labels) zc.options.plugins.legend.labels.font = { size: 14 };
    zc.update('none');
  } catch { /* opciones no disponibles */ }
  const cerrar = () => {
    document.removeEventListener('keydown', onKey);
    try { zc.destroy(); } catch { /* ya destruida */ }
    ov.remove();
    if (!document.querySelector('.modal')) document.body.classList.remove('modal-open');
    zoomAbierto = null;
    canvas.focus?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', onKey);
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-cz="cerrar"]')) cerrar();
    else if (e.target.closest('[data-cz="png"]')) guardarGrafica(zc, titulo, [sub, total].filter(Boolean).join(' · '));
  });
  zoomAbierto = cerrar;
  ov.querySelector('[data-cz="cerrar"]').focus();
}
export function cerrarGraficaAmpliada() { zoomAbierto?.(); }
window.addEventListener('hashchange', () => zoomAbierto?.());

// Imagen PNG con título, subtítulo y la gráfica sobre fondo sólido
async function guardarGrafica(chart, titulo, sub) {
  const src = chart.canvas, esc2 = 2;
  const w = src.width, h = src.height, pad = 24 * esc2, top = (sub ? 78 : 56) * esc2;
  const c = document.createElement('canvas');
  c.width = w + pad * 2; c.height = h + top + pad;
  const ctx = c.getContext('2d');
  ctx.fillStyle = cssVar('--card') || '#FFFFFF';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = cssVar('--text') || '#172431';
  ctx.font = `800 ${22 * esc2}px Inter, Segoe UI, system-ui, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.fillText(titulo, pad, pad);
  if (sub) {
    ctx.fillStyle = cssVar('--muted') || '#687B8C';
    ctx.font = `500 ${14 * esc2}px Inter, Segoe UI, system-ui, sans-serif`;
    ctx.fillText(sub, pad, pad + 32 * esc2);
  }
  ctx.drawImage(src, pad, top);
  const nombre = `${titulo.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'grafica'}.png`;
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  if (!blob) { toast('No se pudo generar la imagen.', 'error'); return; }
  const file = new File([blob], nombre, { type: 'image/png' });
  // En celulares: compartir / guardar en fotos; en computadora: descarga directa
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: titulo }); return; } catch (err) { if (err?.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Imagen de la gráfica guardada.', 'success');
}
document.addEventListener('click', (e) => {
  const box = e.target.closest('.chart-box');
  const cv = box?.querySelector('canvas');
  if (cv && !e.target.closest('.chart-zoom')) ampliarGrafica(cv);
});
// En pantallas táctiles, tocar fuera de una gráfica oculta su recuadro de información
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('canvas')) return;
  charts.forEach((c) => { try { if (c.tooltip?.getActiveElements?.().length) { c.setActiveElements([]); c.tooltip.setActiveElements([], { x: 0, y: 0 }); c.update('none'); } } catch { /* destruida */ } });
}, true);
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.chart-box')) { e.preventDefault(); const cv = e.target.querySelector('canvas'); if (cv) ampliarGrafica(cv); }
});


// ---------- Exportación de archivos ----------
// Lee todas las filas de una consulta en páginas de 1,000 (límite del servidor)
export async function fetchAll(build, max = 50000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw error;
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}
// CSV compatible con Excel (UTF-8 con BOM, separado por comas)
export function toCSV(rows, cols) {
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return String(v);
    // Evita que Excel interprete texto como fórmula
    const s = /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [cols.map((c) => cell(c.label)).join(','), ...rows.map((r) => cols.map((c) => cell(c.get(r))).join(','))].join('\r\n');
}
// ---------- Exportar a Excel (.xlsx sin librerías) ----------
// Toda descarga CSV sale como libro .xlsx: encabezado verde fijo, filtro y anchos de columna.
// Se abre en Excel y en Google Sheets (Archivo › Importar o subiéndolo a Drive).
export function descargar(nombre, contenido, tipo = 'text/csv;charset=utf-8') {
  if (typeof contenido === 'string' && /^text\/csv/.test(tipo)) {
    contenido = xlsxDeFilas(csvAFilas(contenido), String(nombre).replace(/\.csv$/i, ''));
    nombre = String(nombre).replace(/\.csv$/i, '') + '.xlsx';
    tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  const url = URL.createObjectURL(contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// Lee el CSV que arma toCSV (comillas dobles, BOM, «'» que evita fórmulas)
export function csvAFilas(t) {
  t = String(t).replace(/^﻿/, '');
  const filas = []; let fila = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { fila.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; fila.push(c); filas.push(fila); fila = []; c = ''; }
    else c += ch;
  }
  if (c !== '' || fila.length) { fila.push(c); filas.push(fila); }
  return filas.map((f) => f.map((v) => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v)));
}
const XLSX_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function xlsxZip(archivos) {
  const enc = new TextEncoder(); const partes = []; const central = []; let pos = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255]; const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [ruta, texto] of archivos) {
    const nom = enc.encode(ruta); const dat = enc.encode(texto);
    let crc = 0xFFFFFFFF; for (let i = 0; i < dat.length; i++) crc = XLSX_CRC[(crc ^ dat[i]) & 255] ^ (crc >>> 8); crc = (crc ^ 0xFFFFFFFF) >>> 0;
    const comun = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(dat.length), ...u32(dat.length), ...u16(nom.length), ...u16(0)];
    const loc = new Uint8Array([...u32(0x04034B50), ...comun]);
    partes.push(loc, nom, dat);
    central.push(new Uint8Array([...u32(0x02014B50), ...u16(20), ...comun, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(pos)]), nom);
    pos += loc.length + nom.length + dat.length;
  }
  const tam = central.reduce((s, p) => s + p.length, 0);
  const fin = new Uint8Array([...u32(0x06054B50), ...u16(0), ...u16(0), ...u16(archivos.length), ...u16(archivos.length), ...u32(tam), ...u32(pos), ...u16(0)]);
  return new Blob([...partes, ...central, fin], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export function xlsxDeFilas(filas, hoja = 'Datos') {
  const x = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const nCols = Math.max(1, ...filas.map((f) => f.length));
  const anchos = Array.from({ length: nCols }, (_, j) => Math.min(60, Math.max(10, ...filas.slice(0, 400).map((f) => String(f[j] ?? '').length + 2))));
  const esNum = (v) => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(v);
  const filasXml = filas.map((f, i) => `<row r="${i + 1}">${f.map((v, j) => {
    const ref = `${col(j)}${i + 1}`; const s = i === 0 ? ' s="1"' : '';
    if (v === '' || v == null) return i === 0 ? `<c r="${ref}"${s}/>` : '';
    if (i > 0 && esNum(v)) return `<c r="${ref}"><v>${v}</v></c>`;
    return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const ult = `${col(nCols - 1)}${Math.max(1, filas.length)}`;
  const nombreHoja = x(String(hoja).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Datos');
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${filasXml}</sheetData>${filas.length > 1 ? `<autoFilter ref="A1:${ult}"/>` : ''}</worksheet>`;
  const estilos = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF188038"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>';
  return xlsxZip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nombreHoja}" sheetId="1" r:id="rId1"/></sheets>${filas.length > 1 ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${nombreHoja.replace(/'/g, "''")}'!$A$1:$${col(nCols - 1)}$${filas.length}</definedName></definedNames>` : ''}</workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', sheet],
    ['xl/styles.xml', estilos],
  ]);
}
// Ícono de Google Sheets para los botones de exportar (hoja verde con su cuadrícula blanca)
export const ICONO_SHEETS = '<svg class="ico-sheets" viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 2H6.2A2.2 2.2 0 0 0 4 4.2v15.6A2.2 2.2 0 0 0 6.2 22h11.6a2.2 2.2 0 0 0 2.2-2.2V7.5Z" fill="#0F9D58"/><path d="M14.5 2v4.3c0 .7.5 1.2 1.2 1.2H20Z" fill="#87CEAC"/><path d="M7.6 10.6h8.8v7.2H7.6Zm1.3 1.3v1.6h2.4v-1.6Zm3.7 0v1.6h2.5v-1.6Zm-3.7 2.9v1.7h2.4v-1.7Zm3.7 0v1.7h2.5v-1.7Z" fill="#fff"/></svg>';

// ---------- Fotos de usuario ----------
// Avatar con foto (si existe) y respaldo de iniciales cuando la imagen no carga
export function avatarHTML(nombre, fotoUrl, cls = '') {
  const ini = esc(initials(nombre));
  if (fotoUrl && /^https:\/\//.test(fotoUrl)) {
    return `<span class="avatar has-img ${cls}" data-ini="${ini}"><img src="${esc(fotoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  }
  return `<span class="avatar ${cls}">${ini}</span>`;
}
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img?.tagName === 'IMG' && img.parentElement?.classList.contains('avatar')) {
    const span = img.parentElement; span.classList.remove('has-img'); span.textContent = span.dataset.ini || '?';
  }
}, true);

export const FOTO_MAX_MB = 5;
// Recorta al centro, reduce a 320×320 y convierte a JPEG antes de subir (fotos ligeras)
export async function prepararFoto(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('La foto debe ser JPG, PNG o WEBP.');
  if (file.size > FOTO_MAX_MB * 1024 * 1024) throw new Error(`La foto no debe superar ${FOTO_MAX_MB} MB.`);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen.')); i.src = url; });
    const s = Math.min(img.naturalWidth, img.naturalHeight), size = 320;
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo procesar la imagen.'))), 'image/jpeg', 0.86));
  } finally { URL.revokeObjectURL(url); }
}
// Cada foto va en la carpeta del usuario dueño: avatares_traz/<uid>/<aleatorio>.jpg
export async function subirFoto(blob, uid = state.session?.user?.id) {
  const path = `${uid}/${crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)}.jpg`;
  const { error } = await sb.storage.from('avatares_traz').upload(path, blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' });
  if (error) throw /bucket not found/i.test(error.message) ? new Error('El almacenamiento de fotos todavía no está habilitado. Solicítalo al administrador del sistema.') : error;
  return sb.storage.from('avatares_traz').getPublicUrl(path).data.publicUrl;
}
// Borra una foto anterior solo si pertenece al bucket propio (nunca toca "avatares")
export async function borrarFotoPropia(url) {
  const m = /\/storage\/v1\/object\/public\/avatares_traz\/(.+)$/.exec(url || '');
  if (m) await sb.storage.from('avatares_traz').remove([decodeURIComponent(m[1])]).catch(() => {});
}
// La foto de cada persona vive en usuarios_traz.foto_url (propia o elegida del bucket compartido «avatares»).
export function fotoDe(u) { return u?.foto_url || null; }

// ---------- Menús desplegables con el estilo del sistema ----------
// Reemplaza visualmente <select> y <input list> por un menú propio. El control
// original se conserva (oculto) para validación, FormData y eventos "change".
const CHEVRON = '<svg class="cs-chev" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
let csAbierto = null;
function csCerrar(enfocar = false) {
  if (!csAbierto) return;
  const { panel, anchor } = csAbierto;
  panel.remove(); anchor.setAttribute('aria-expanded', 'false');
  csAbierto = null;
  if (enfocar) anchor.focus();
}
function csUbicar(panel, anchor) {
  const r = anchor.getBoundingClientRect();
  const alto = Math.min(panel.scrollHeight, 300);
  const abajo = innerHeight - r.bottom;
  panel.style.width = `${Math.max(r.width, 200)}px`;
  panel.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 8 - Math.max(r.width, 200)))}px`;
  if (abajo < alto + 12 && r.top > abajo) { panel.style.top = ''; panel.style.bottom = `${innerHeight - r.top + 6}px`; }
  else { panel.style.bottom = ''; panel.style.top = `${r.bottom + 6}px`; }
}
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Mientras se escribe en el buscador del menú, el teclado del celular cambia el tamaño
// de la ventana y desplaza la página: en ese caso el menú se reacomoda en lugar de cerrarse
// (cerrarlo provocaba un ciclo abrir/cerrar con el teclado).
const csEscribiendo = () => !!csAbierto?.buscador && document.activeElement === csAbierto.buscador;
// items: [{ value, label, disabled, selected }]; onPick(value); buscar: muestra un buscador arriba
function csAbrir(anchor, items, onPick, { buscar = false } = {}) {
  csCerrar();
  if (!items.length) return;
  const panel = document.createElement('div');
  panel.className = `cs-panel${buscar ? ' cs-con-buscador' : ''}`; panel.setAttribute('role', 'listbox');
  panel.innerHTML = (buscar ? `<div class="cs-buscar"><input type="search" placeholder="Buscar…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Buscar en la lista"></div>` : '')
    + items.map((it, i) => `<div class="cs-opt ${it.selected ? 'sel' : ''} ${it.disabled ? 'dis' : ''} ${it.ph ? 'ph' : ''}" role="option" data-i="${i}" aria-selected="${it.selected ? 'true' : 'false'}" ${it.disabled ? 'aria-disabled="true"' : ''}>
      <span class="cs-lbl">${it.ico ? icoOpcion(it.ico) : ""}${esc(it.label)}</span>${it.selected ? CHECK : ''}</div>`).join('')
    + (buscar ? '<div class="cs-vacio hidden">Sin coincidencias.</div>' : '');
  document.body.appendChild(panel);
  if (items.some((x) => x.ico)) refreshIcons();
  csUbicar(panel, anchor);
  anchor.setAttribute('aria-expanded', 'true');
  const opts = [...panel.querySelectorAll('.cs-opt')];
  let visibles = items.map((_, i) => i);
  let hl = Math.max(0, items.findIndex((x) => x.selected));
  const pintar = (desplazar = true) => {
    opts.forEach((o, i) => o.classList.toggle('hl', i === hl));
    if (desplazar) opts[hl]?.scrollIntoView({ block: 'nearest' });
  };
  pintar();
  const elegir = (i) => { const it = items[i]; if (!it || it.disabled) return; csCerrar(true); onPick(it.value); };
  const mover = (d) => {
    const pos = visibles.indexOf(hl);
    let p = pos < 0 ? (d > 0 ? -1 : visibles.length) : pos;
    do { p += d; } while (p >= 0 && p < visibles.length && items[visibles[p]].disabled);
    if (p >= 0 && p < visibles.length) { hl = visibles[p]; pintar(); }
  };
  let buscador = null;
  if (buscar) {
    buscador = panel.querySelector('.cs-buscar input');
    buscador.addEventListener('input', () => {
      const q = sinAcentos(buscador.value.trim());
      const palabras = q.split(/\s+/).filter(Boolean);
      visibles = [];
      items.forEach((it, i) => {
        const ok = !it.ph && palabras.every((w) => sinAcentos(it.label).includes(w));
        const mostrar = !q || ok;
        opts[i].classList.toggle('hidden', !mostrar);
        if (mostrar) visibles.push(i);
      });
      panel.querySelector('.cs-vacio').classList.toggle('hidden', visibles.length > 0);
      if (!visibles.includes(hl)) hl = visibles.find((i) => !items[i].disabled) ?? -1;
      pintar(false);
      panel.scrollTop = 0;
    });
    // Solo en computadora se enfoca el buscador al abrir; en celular/tableta el teclado
    // aparece únicamente si la persona toca el buscador.
    if (matchMedia('(pointer: fine)').matches) buscador.focus({ preventScroll: true });
  }
  // Evita que el botón pierda el foco al tocar una opción (pero sí deja enfocar el buscador)
  panel.addEventListener('mousedown', (e) => { if (e.target !== buscador) e.preventDefault(); });
  panel.addEventListener('click', (e) => { const o = e.target.closest('.cs-opt'); if (o) elegir(Number(o.dataset.i)); });
  csAbierto = {
    panel, anchor, buscador,
    key: (e) => {
      const enBuscador = e.target === buscador;
      if (e.key === 'ArrowDown') { e.preventDefault(); mover(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mover(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); elegir(hl); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); csCerrar(true); }
      else if (e.key === 'Tab') csCerrar();
      else if (!enBuscador && e.key.length === 1 && /\S/.test(e.key) && anchor.tagName !== 'INPUT') {
        if (buscador) { buscador.focus({ preventScroll: true }); return; }
        const k = e.key.toLowerCase();
        const j = items.findIndex((it, i) => i > hl && !it.disabled && it.label.toLowerCase().startsWith(k));
        const j2 = j >= 0 ? j : items.findIndex((it) => !it.disabled && it.label.toLowerCase().startsWith(k));
        if (j2 >= 0) { hl = j2; pintar(); }
      }
    },
  };
}
document.addEventListener('mousedown', (e) => {
  if (csAbierto && !csAbierto.panel.contains(e.target) && !csAbierto.anchor.contains(e.target)) csCerrar();
}, true);
document.addEventListener('scroll', (e) => {
  if (!csAbierto || csAbierto.panel.contains(e.target)) return;
  if (csEscribiendo()) csUbicar(csAbierto.panel, csAbierto.anchor); else csCerrar();
}, true);
window.addEventListener('resize', () => {
  if (csEscribiendo()) csUbicar(csAbierto.panel, csAbierto.anchor); else csCerrar();
});
document.addEventListener('keydown', (e) => {
  if (csAbierto && (e.target === csAbierto.anchor || (csAbierto.buscador && e.target === csAbierto.buscador))) csAbierto.key(e);
}, true);

const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
function mejorarSelect(sel) {
  if (sel._cs || sel.multiple || sel.size > 1 || 'native' in sel.dataset) return;
  const wrap = document.createElement('div');
  wrap.className = 'cs';
  if (sel.style.cssText) { wrap.style.cssText = sel.style.cssText; sel.style.cssText = ''; }
  sel.parentNode.insertBefore(wrap, sel);
  wrap.appendChild(sel);
  sel.classList.add('cs-native'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'cs-btn';
  btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  const lab = sel.id ? document.querySelector(`label[for="${CSS.escape(sel.id)}"]`) : null;
  btn.setAttribute('aria-label', sel.getAttribute('aria-label') || lab?.textContent.replace('*', '').trim() || 'Seleccionar');
  wrap.appendChild(btn);
  const sync = () => {
    const o = sel.options[sel.selectedIndex];
    btn.innerHTML = `<span class="cs-val ${!sel.value ? 'ph' : ''}">${o?.dataset.ico ? icoOpcion(o.dataset.ico) : ''}${esc(o ? o.textContent : '—')}</span>${CHEVRON}`;
    if (o?.dataset.ico) refreshIcons();
    btn.disabled = sel.disabled;
  };
  // Reflejar cambios hechos por código (value / selectedIndex / opciones / disabled)
  Object.defineProperty(sel, 'value', { configurable: true, get() { return valueDesc.get.call(this); }, set(v) { valueDesc.set.call(this, v); sync(); } });
  Object.defineProperty(sel, 'selectedIndex', { configurable: true, get() { return indexDesc.get.call(this); }, set(v) { indexDesc.set.call(this, v); sync(); } });
  new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
  sel.addEventListener('change', sync);
  btn.addEventListener('click', () => {
    if (csAbierto?.anchor === btn) { csCerrar(); return; }
    const items = [...sel.options].filter((o) => !o.hidden).map((o) => ({
      value: o.value, label: o.textContent, ico: o.dataset.ico, disabled: o.disabled, selected: o.index === sel.selectedIndex, ph: o.value === '',
    }));
    csAbrir(btn, items, (v) => {
      valueDesc.set.call(sel, v); sync();
      sel.dispatchEvent(new Event('input', { bubbles: true }));
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }, { buscar: 'buscar' in sel.dataset });
  });
  btn.addEventListener('keydown', (e) => {
    if (!csAbierto && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); btn.click(); }
  });
  sel._cs = { btn, sync };
  sync();
}
function mejorarDatalist(inp) {
  if (inp._cs) return;
  const dl = document.getElementById(inp.getAttribute('list'));
  if (!dl) return;
  inp.removeAttribute('list');
  inp.setAttribute('autocomplete', 'off');
  inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-expanded', 'false');
  inp.parentElement.classList.add('cs-dl');
  // Al entrar al campo se muestran todas las opciones; al escribir, solo las que coinciden
  const mostrar = (todo = false) => {
    const q = todo === true ? '' : inp.value.trim().toLowerCase();
    const items = [...dl.options].map((o) => ({ value: o.value, label: o.label && o.label !== o.value ? `${o.value} · ${o.label}` : o.value }))
      .filter((it) => !q || it.label.toLowerCase().includes(q));
    if (!items.length || (items.length === 1 && items[0].value.toLowerCase() === q)) { if (csAbierto?.anchor === inp) csCerrar(); return; }
    csAbrir(inp, items.slice(0, 50), (v) => {
      inp.value = v;
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(() => csCerrar(), 0);
    });
  };
  inp.addEventListener('focus', () => mostrar(true));
  inp.addEventListener('click', () => { if (csAbierto?.anchor !== inp) mostrar(true); });
  inp.addEventListener('input', (e) => { if (e.isTrusted) mostrar(); });
  inp.addEventListener('keydown', (e) => { if (!csAbierto && e.key === 'ArrowDown') { e.preventDefault(); mostrar(true); } });
  inp._cs = { mostrar };
}
export function mejorarControles(root = document) {
  root.querySelectorAll?.('select').forEach(mejorarSelect);
  root.querySelectorAll?.('input[list]').forEach(mejorarDatalist);
}
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) {
    if (n.nodeType !== 1) continue;
    if (n.tagName === 'SELECT') mejorarSelect(n);
    else if (n.tagName === 'INPUT' && n.hasAttribute('list')) mejorarDatalist(n);
    else mejorarControles(n);
  }
}).observe(document.documentElement, { childList: true, subtree: true });
// Un clic en la etiqueta de un select mejorado enfoca su botón
document.addEventListener('click', (e) => {
  const lab = e.target.closest('label[for]');
  const c = lab && document.getElementById(lab.htmlFor);
  if (c?._cs?.btn) { e.preventDefault(); c._cs.btn.focus(); }
});



export function navigate(hash) { if (location.hash !== hash) location.hash = hash; else window.dispatchEvent(new HashChangeEvent('hashchange')); }

// Sola, la app registra su service worker; dentro del portal solo trabaja el del portal (el de la app
// que registraron versiones anteriores en /<app>/ se retira para que no intercepte los avisos).
export function registrarServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (!EN_PORTAL) { navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {}); return; }
  navigator.serviceWorker.getRegistration(BASE).then((r) => { if (r && r.scope === `${location.origin}${BASE}`) r.unregister(); }).catch(() => {});
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
}

// ---------- Botón «Regresar» (Pet's Table 09/12/2026, diseño en la sección 31 de marca.css) ----------
// Botón flotante en la misma columna .fabs, justo arriba de la casita: vuelve a la vista anterior de la app con
// history.back(); si la vista se abrió directo (enlace, aviso o recarga sin historia), lleva al Panel. Cada entrada del
// historial guarda su profundidad (ptN) en history.state, y replaceState la conserva, así que el conteo sigue bien
// aunque la app reescriba la dirección.
(function regresarFlotante() {
  if (window.__ptRegresar) return; window.__ptRegresar = true;
  const reemplazar = history.replaceState.bind(history);
  const prof = () => (history.state && typeof history.state.ptN === 'number' ? history.state.ptN : null);
  let actual = prof() ?? 0;
  history.replaceState = function (s, t, u) {
    const base = (s && typeof s === 'object') ? s : {};
    return reemplazar({ ...base, ptN: typeof base.ptN === 'number' ? base.ptN : actual }, t, u);
  };
  if (prof() === null) reemplazar({ ...(history.state || {}), ptN: actual }, '');
  const enInicio = () => { const r = location.hash.replace(/^#\/?/, '').split('?')[0]; return !r || r === 'panel'; };
  let btn = null;
  const pintar = () => {
    if (!btn) return;
    btn.hidden = !(actual > 0 || !enInicio());
    btn.setAttribute('aria-label', actual > 0 ? 'Regresar a la vista anterior' : 'Regresar al Panel');
  };
  window.addEventListener('hashchange', () => {
    const p = prof();
    if (p === null) { actual += 1; reemplazar({ ...(history.state || {}), ptN: actual }, ''); } else actual = p;
    pintar();
  });
  window.addEventListener('popstate', () => { const p = prof(); if (p !== null) { actual = p; pintar(); } });
  const montar = () => {
    const fabs = document.querySelector('.fabs');
    if (!fabs || btn) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fab fab-regresar'; btn.hidden = true;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg><span class="fab-tip">Regresar</span>';
    btn.addEventListener('click', () => { if (actual > 0) history.back(); else navigate('#/panel'); });
    const casa = fabs.querySelector(':scope > .fab-home');
    if (casa) casa.before(btn); else fabs.appendChild(btn);
    pintar();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();

// ---------- Menú de accesos del botón «+» (Pet's Table 09/12/2026, como el de Trazabilidad) ----------
// montarAccesos(lista) convierte el botón .fab-cita en un menú de accesos directos. Cada acceso es
// { l: texto, ico: ícono lucide, go: '#/ruta' } o { l, ico, accion: 'data-action de la app' } (lo atiende el manejador
// de clics de la app, p. ej. abrir el formulario de nuevo registro). Con un solo acceso, el botón lo abre directo; sin
// accesos, el botón no se muestra. Trazabilidad y Descongelación tienen su propio menú con el mismo marcado.
const PT_DIAL_COLORES = ['#2563EB', '#7C3AED', '#0D9488', '#D97706', '#DB2777', '#475569'];
let ptAccesos = [];
function ptAbrirDial(abrir) {
  document.body.classList.toggle('dial-open', abrir);
  document.querySelector('.pt-dial .fab-cita')?.setAttribute('aria-expanded', String(abrir));
  document.querySelectorAll('.pt-dial .fab-dial-item').forEach((b) => { b.tabIndex = abrir ? 0 : -1; });
}
export function montarAccesos(lista) {
  const fabs = document.querySelector('.fabs');
  if (!fabs) return;
  ptAccesos = (lista || []).filter(Boolean);
  let dial = fabs.querySelector('.pt-dial');
  if (!dial) {
    const cita = fabs.querySelector(':scope > .fab-cita');
    if (!cita) return;
    dial = document.createElement('div');
    dial.className = 'fab-dial pt-dial';
    dial.innerHTML = '<div class="fab-dial-menu" id="pt-dial-menu" role="menu" aria-label="Acceso rápido"></div>';
    cita.replaceWith(dial);
    dial.appendChild(cita);
    cita.dataset.action = 'pt-dial';
    cita.setAttribute('aria-controls', 'pt-dial-menu');
    cita.setAttribute('aria-haspopup', 'menu');
    cita.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg><span class="fab-tip"></span>';
    if (!document.querySelector('.fab-velo')) {
      const velo = document.createElement('div');
      velo.className = 'fab-velo'; velo.dataset.action = 'pt-dial-cerrar'; velo.setAttribute('aria-hidden', 'true');
      fabs.before(velo);
    }
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-action="pt-dial"], [data-action="pt-dial-cerrar"], .pt-dial .fab-dial-item');
      if (!a) return;
      if (a.dataset.action === 'pt-dial') {
        if (ptAccesos.length === 1 && ptAccesos[0].go) { navigate(ptAccesos[0].go); return; }
        ptAbrirDial(!document.body.classList.contains('dial-open')); return;
      }
      ptAbrirDial(false);
      if (a.dataset.ptGo) navigate(a.dataset.ptGo);
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('dial-open')) ptAbrirDial(false); });
    window.addEventListener('hashchange', () => ptAbrirDial(false));
  }
  const cita = dial.querySelector('.fab-cita');
  cita.classList.remove('hidden');
  dial.classList.toggle('hidden', !ptAccesos.length);
  const uno = ptAccesos.length === 1 ? ptAccesos[0] : null;
  // Con un solo acceso que es una acción de la app, el botón la dispara directo
  cita.dataset.action = uno?.accion || 'pt-dial';
  const tip = uno ? uno.l : 'Acceso rápido';
  cita.setAttribute('aria-label', tip); cita.querySelector('.fab-tip').textContent = tip;
  let v = 0;
  dial.querySelector('.fab-dial-menu').innerHTML = ptAccesos.length > 1 ? ptAccesos.map((x, i) => {
    const c = x.c || (x.accion ? '#F58020' : PT_DIAL_COLORES[v++ % PT_DIAL_COLORES.length]);
    const act = x.accion ? ` data-action="${esc(x.accion)}"` : ` data-pt-go="${esc(x.go)}"`;
    return `<button type="button" class="fab-dial-item" role="menuitem"${act} style="--dc:${c};--i:${ptAccesos.length - 1 - i}" tabindex="-1"><span class="fdi-l">${esc(x.l)}</span><span class="fdi-ico">${icon(x.ico || 'arrow-right')}</span></button>`;
  }).join('') : '';
  refreshIcons();
}
