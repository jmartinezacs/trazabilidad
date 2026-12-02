// =====================================================================
// Arranque, autenticación, estructura (header/menú), enrutamiento y
// actualización en vivo (Supabase Realtime, como en la v1).
// =====================================================================
import {
  sb, state, prefs, esc, icon, refreshIcons, toast, errMsg, openModal, checkForm,
  destroyCharts, APP_VERSION, TZ, navigate, avatarHTML, restyleCharts, fotoDe, emoji, filtrosSesion, invalidarCatalogos, invalidarLotes, esAdmin, esAlmacen, esSupervisor, puedeRecibir,
  BASE, EN_PORTAL, K_REMEMBER, K_THEME,
  registrarServiceWorker,
} from './core.js';
import panel from './modules/panel.js';
import inventario from './modules/inventario.js';
import invGlobal from './modules/global.js';
import recepciones from './modules/recepciones.js';
import plan from './modules/plan.js';
import abastecimiento from './modules/abastecimiento.js';
import asignaciones from './modules/asignaciones.js';
import corte from './modules/corte.js';
import { mermas, reingresos } from './modules/ajustes.js';
import conos from './modules/conos.js';
import catalogos from './modules/catalogos.js';
import usuarios from './modules/usuarios.js';
import bitacora from './modules/bitacora.js';
import perfil from './modules/perfil.js';
import ayuda from './modules/ayuda.js';

const TODOS = () => true;
const ADMIN = () => esAdmin();
// mobile: prioridad en la barra inferior (se muestran las 5 primeras)
const ROUTES = {
  panel:          { mod: panel,          ilus: 'n_panel', icon: 'layout-dashboard', label: 'Panel', puede: TODOS, mobile: 1 },
  global:         { mod: invGlobal,      ilus: 'paquete', icon: 'warehouse', label: 'Inventario global', puede: TODOS },
  inventario:     { mod: inventario,     ilus: 'n_lotes', icon: 'layers', label: 'Inventario por lote', corto: 'Inventario', puede: TODOS, mobile: 4 },
  recepciones:    { mod: recepciones,    ilus: 'recepcion', icon: 'truck', label: 'Recepciones', corto: 'Recepción', puede: TODOS, mobile: 2 },
  plan:           { mod: plan,           ilus: 'receta', icon: 'calendar-days', label: 'Plan de producción', corto: 'Plan', puede: TODOS, mobile: 3 },
  abastecimiento: { mod: abastecimiento, ilus: 'abastecimiento', icon: 'package-check', label: 'Abastecimiento', corto: 'Abasto', puede: TODOS },
  corte:          { mod: corte,          ilus: 'acond_carnicos', icon: 'beef', label: 'Corte de cárnicos', corto: 'Corte', puede: TODOS },
  asignaciones:   { mod: asignaciones,   ilus: 'supervision', icon: 'clipboard-check', label: 'Asignaciones', puede: TODOS },
  mermas:         { mod: mermas,         ilus: 'k_stock', icon: 'trending-down', label: 'Mermas', puede: TODOS },
  reingresos:     { mod: reingresos,     ilus: 'almacenamiento', icon: 'undo-2', label: 'Reingresos', puede: TODOS },
  conos:          { mod: conos,          ilus: 'k_cono_traz', icon: 'traffic-cone', label: 'Conos', puede: TODOS },
  catalogos:      { mod: catalogos,      ilus: 'n_catalogos', icon: 'library', label: 'Catálogos', puede: TODOS },
  usuarios:       { mod: usuarios,       ilus: 'n_usuarios', icon: 'user-cog', label: 'Usuarios', puede: ADMIN },
  bitacora:       { mod: bitacora,       ilus: 'n_bitacora', icon: 'history', label: 'Bitácora', puede: ADMIN },
  perfil:         { mod: perfil,         ilus: 'n_perfil', icon: 'circle-user', label: 'Mi perfil', puede: TODOS, mobile: 5 },
  ayuda:          { mod: ayuda,          ilus: 'k_faq', icon: 'circle-help', label: 'Preguntas frecuentes', corto: 'Preguntas', puede: TODOS },
};

// ---------------- Actualización en vivo ----------------
// Cambios de otra persona en planes, asignaciones, movimientos o lotes refrescan la vista abierta.
let canal = null, rtTimer = null;
function iniciarRealtime() {
  if (canal) return;
  const refrescar = () => {
    clearTimeout(rtTimer);
    rtTimer = setTimeout(() => {
      invalidarLotes();
      if (document.querySelector('#modal-root .modal')) return; // no se interrumpe un formulario abierto
      current?.mod?.actualizar?.();
    }, 800);
  };
  canal = sb.channel('traz-cambios');
  ['planes_traz', 'asignaciones_traz', 'movimientos_traz', 'lotes_traz', 'cortes_traz'].forEach((t) => canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, refrescar));
  canal.subscribe();
}
function detenerRealtime() { if (canal) { sb.removeChannel(canal); canal = null; } }

const $ = (s) => document.querySelector(s);
let current = null;
let booted = false;
let routing = false;

document.getElementById('year').textContent = new Date().getFullYear();
$('#app-version').textContent = `Versión ${APP_VERSION}`;
refreshIcons();
bindGlobalEvents();

sb.auth.onAuthStateChange((event, session) => {
  setTimeout(() => handleAuth(event, session), 0);
});

async function handleAuth(event, session) {
  if (event === 'PASSWORD_RECOVERY') { await recoveryFlow(); return; }
  if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') { state.session = session; return; }
  if (!session) {
    state.session = null; state.profile = null;
    showLogin(event === 'SIGNED_OUT' ? null : undefined);
    return;
  }
  if (state.session?.user?.id === session.user.id && state.profile) { state.session = session; return; }
  state.session = session;
  filtrosSesion.clear();
  await loadProfileAndStart();
}

async function loadProfileAndStart() {
  try {
    const { data, error } = await sb.rpc('perfil_traz');
    if (error) throw error;
    const p = data?.[0];
    if (!p || !p.activo) {
      // Dentro del portal la sesión es la del portal: no se cierra, se vuelve al tablero con aviso
      if (EN_PORTAL) { location.replace('/#/inicio?sin=trazabilidad'); return; }
      await sb.auth.signOut({ scope: 'local' });
      showLogin('Tu cuenta no tiene acceso a Trazabilidad de materia prima o está inactiva. Solicítalo a un administrador.');
      return;
    }
    state.profile = { ...p, email: p.correo, foto_url: fotoDe(p) };
    state.isAdmin = esAdmin();
    invalidarCatalogos();
    startApp();
  } catch (err) {
    console.error(err);
    showLogin(errMsg(err));
  }
}

function hideSplash() { $('#splash')?.classList.add('hidden'); }

function showLogin(message) {
  // El aviso de acceso denegado se conserva aunque enseguida llegue el evento de cierre de sesión
  if (!message) message = tomarErrorGoogle() || (Date.now() - (window.__avisoLogin?.t || 0) < 3000 ? window.__avisoLogin.m : message);
  if (message) window.__avisoLogin = { t: Date.now(), m: message };
  revisarGoogle();
  hideSplash();
  detenerRealtime(); current?.mod?.destroy?.(); current = null; destroyCharts();
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  document.body.classList.remove('menu-open');
  const msg = $('#login-msg');
  if (message) { msg.textContent = message; msg.className = 'login-msg error'; } else { msg.className = 'login-msg hidden'; }
  const btn = $('#login-submit'); btn.disabled = false;
  btn.innerHTML = `${icon('log-in')} Entrar`;
  $('#login-remember').checked = prefs.get(K_REMEMBER) !== '0';
  refreshIcons();
}

// ---------------- Nueva versión publicada ----------------
let nuevaVersion = false;
async function revisarVersion() {
  if (nuevaVersion || !navigator.onLine || document.hidden) return;
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
    const { version } = await r.json();
    if (version && version !== APP_VERSION) {
      nuevaVersion = true;
      $('#update-ver').textContent = version;
      $('#update-bar').classList.remove('hidden');
      refreshIcons();
      // Actualización obligatoria (como en el portal): se aplica sola; si la persona está
      // escribiendo, espera a que deje el campo o la pantalla para no perder lo capturado.
      $('#update-bar [data-action="update-later"]')?.remove();
      const aplicar = () => { $('#update-bar span').textContent = `Actualizando a la versión ${version}…`; setTimeout(() => location.reload(), 1200); };
      const escribiendo = () => document.activeElement?.matches?.('input, textarea, select, [contenteditable]') || !!document.querySelector('#modal-root .modal-box');
      if (!escribiendo()) aplicar();
      else {
        const esperar = () => { if (escribiendo() && !document.hidden) return; document.removeEventListener('focusout', tarde); document.removeEventListener('visibilitychange', esperar); aplicar(); };
        const tarde = () => setTimeout(esperar, 400);
        document.addEventListener('focusout', tarde);
        document.addEventListener('visibilitychange', esperar);
      }
    }
  } catch { /* sin conexión */ }
}

// ---------------- Pantalla completa (app instalada en computadora) ----------------
const PC_INSTALADA = matchMedia('(display-mode: standalone)').matches && matchMedia('(pointer: fine)').matches && !!document.documentElement.requestFullscreen;
let fsMontada = false;
function entrarPantallaCompleta() { if (!document.fullscreenElement) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }
function alternarPantallaCompleta() {
  if (document.fullscreenElement) { prefs.set('traz.pantalla', 'no'); document.exitFullscreen().catch(() => {}); }
  else { prefs.set('traz.pantalla', 'si'); entrarPantallaCompleta(); }
}
function montarPantallaCompleta() {
  if (!PC_INSTALADA || fsMontada) return;
  fsMontada = true;
  const btn = $('.fs-btn');
  btn.classList.remove('hidden');
  const pintar = () => {
    const en = !!document.fullscreenElement;
    btn.innerHTML = icon(en ? 'minimize' : 'maximize');
    btn.title = en ? 'Salir de pantalla completa' : 'Pantalla completa';
    btn.setAttribute('aria-label', btn.title);
    refreshIcons();
  };
  document.addEventListener('fullscreenchange', pintar);
  pintar();
  const auto = (e) => {
    document.removeEventListener('pointerdown', auto, true);
    document.removeEventListener('keydown', auto, true);
    if (prefs.get('traz.pantalla') === 'no' || e.target.closest?.('.fs-btn')) return;
    entrarPantallaCompleta();
  };
  document.addEventListener('pointerdown', auto, true);
  document.addEventListener('keydown', auto, true);
}

function startApp() {
  hideSplash();
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  const p = state.profile;
  $('#top-avatar').outerHTML = avatarHTML(p.nombre, p.foto_url).replace('class="avatar ', 'id="top-avatar" class="avatar ');
  $('#top-name').textContent = p.nombre;
  $('#top-role').textContent = p.rol;
  buildNav();
  updateThemeButton();
  montarDial();
  if (!booted) {
    booted = true;
    startClock();
    window.addEventListener('hashchange', route);
    revisarVersion();
    setInterval(revisarVersion, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', revisarVersion);
    registrarServiceWorker(); // sola: el de la app; en el portal: el del portal
  }
  closeMenu();
  montarPantallaCompleta();
  route();
  iniciarRealtime();
}

// ---------------- Navegación ----------------
function allowed(name) { const r = ROUTES[name]; return !!r && !!state.profile && r.puede(); }
const prioridad = (r) => (typeof r.mobile === 'function' ? r.mobile() : r.mobile);

function buildNav() {
  const items = Object.entries(ROUTES).filter(([k, r]) => allowed(k) && !r.oculto);
  $('#nav').innerHTML = items.map(([k, r]) => `<a href="#/${k}" data-route="${k}">${r.ilus ? emoji(r.ilus, 'nav-ilus') : icon(r.icon)}<span>${esc(r.label)}</span>${k === 'perfil' ? '<em class="nav-badge hidden" data-avisos-n></em>' : ''}</a>`).join('');
  $('#mobile-nav').innerHTML = items.filter(([, r]) => r.mobile).sort((a, b) => prioridad(a[1]) - prioridad(b[1])).slice(0, 5)
    .map(([k, r]) => `<a href="#/${k}" data-route="${k}">${r.ilus ? emoji(r.ilus, 'nav-ilus') : icon(r.icon)}<span>${esc(r.corto || r.label)}</span>${k === 'perfil' ? '<em class="nav-badge hidden" data-avisos-n></em>' : ''}</a>`).join('');
  refreshIcons();
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  return { name: path || 'panel', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

let pendingRoute = false;
async function route() {
  if (!state.profile) return;
  if (routing) { pendingRoute = true; return; }
  routing = true;
  try {
    let { name, params } = parseHash();
    // La vista Avisos se integró a Mi perfil (enlaces anteriores)
    if (name === 'avisos') { name = 'perfil'; history.replaceState(null, '', '#/perfil'); }
    if (!allowed(name)) {
      if (ROUTES[name]) toast('No tienes permiso para acceder a esa sección.', 'warning');
      name = 'panel'; params = {};
      history.replaceState(null, '', '#/panel');
    }
    document.getElementById('modal-root').replaceChildren();
    document.body.classList.remove('modal-open');
    current?.mod?.destroy?.();
    destroyCharts();
    const r = ROUTES[name];
    current = r;
    document.querySelectorAll('[data-route]').forEach((a) => {
      const on = a.dataset.route === name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = name === 'panel' ? 'Trazabilidad de materia prima' : `${r.label} · Trazabilidad`;
    closeMenu();
    const viejo = $('#view');
    const view = viejo.cloneNode(false);
    view.classList.add('entra');
    viejo.replaceWith(view);
    document.body.classList.add('cargando');
    window.scrollTo(0, 0);
    await r.mod.render(view, params);
    refreshIcons();
  } catch (err) {
    console.error(err);
    $('#view').innerHTML = `<div class="card">${esc(errMsg(err))}</div>`;
  } finally {
    routing = false;
    document.body.classList.remove('cargando');
    if (pendingRoute) { pendingRoute = false; route(); }
  }
}

// ---------------- Acceso rápido (botón flotante) ----------------
// Un toque despliega, con animación, los accesos del rol: Almacén captura (formularios directos);
// los demás roles saltan a sus vistas más usadas. Con un solo acceso, el botón lo abre directo.
const A = {
  recepcion: { go: '#/recepciones?nueva=1', l: 'Nueva recepción', ico: 'truck', c: '#2563EB' },
  plan: { go: '#/plan?nuevo=1', l: 'Nuevo plan de producción', ico: 'calendar-plus', c: '#7C3AED' },
  generar: { go: '#/abastecimiento?generar=1', l: 'Generar abastecimiento', ico: 'package-check', c: '#278719' },
  merma: { go: '#/mermas?nuevo=1', l: 'Nueva merma', ico: 'trending-down', c: '#DC2626' },
  reingreso: { go: '#/reingresos?nuevo=1', l: 'Nuevo reingreso', ico: 'undo-2', c: '#0D9488' },
  verCorte: { go: '#/corte', l: 'Corte de cárnicos', ico: 'beef', c: '#B91C1C' },
  verGlobal: { go: '#/global', l: 'Inventario global', ico: 'warehouse', c: '#0D9488' },
  verAbasto: { go: '#/abastecimiento', l: 'Abastecimiento', ico: 'package-check', c: '#278719' },
  verPlan: { go: '#/plan', l: 'Plan de producción', ico: 'calendar-days', c: '#7C3AED' },
  verAsig: { go: '#/asignaciones', l: 'Asignaciones', ico: 'clipboard-check', c: '#D97706' },
  verBitacora: { go: '#/bitacora', l: 'Bitácora', ico: 'history', c: '#475569' },
};
const ACCESOS_ROL = {
  'Almacén': ['recepcion', 'plan', 'generar', 'merma', 'reingreso'],
  Administrador: ['recepcion', 'verGlobal', 'verAbasto', 'verCorte', 'verBitacora'],
  Supervisor: ['verCorte', 'verAsig', 'verPlan', 'verGlobal'],
  Consulta: ['verGlobal', 'verPlan', 'verAbasto', 'verAsig'],
};
const accesos = () => (ACCESOS_ROL[state.profile?.rol] || []).map((k) => A[k]);
function montarDial() {
  const l = accesos(), dial = $('#fab-dial');
  if (!dial) return;
  dial.classList.toggle('hidden', !l.length);
  const btn = dial.querySelector('.fab-cita');
  const tip = l.length === 1 ? l[0].l : 'Acceso rápido';
  btn.setAttribute('aria-label', tip); btn.querySelector('.fab-tip').textContent = tip;
  $('#fab-dial-menu').innerHTML = l.length > 1 ? l.map((x, i) => `<button type="button" class="fab-dial-item" role="menuitem" data-action="acceso" data-go="${esc(x.go)}" style="--dc:${x.c};--i:${l.length - 1 - i}" tabindex="-1"><span class="fdi-l">${esc(x.l)}</span><span class="fdi-ico">${icon(x.ico)}</span></button>`).join('') : '';
  refreshIcons();
}
function abrirDial(abrir) {
  document.body.classList.toggle('dial-open', abrir);
  $('#fab-dial .fab-cita')?.setAttribute('aria-expanded', String(abrir));
  document.querySelectorAll('.fab-dial-item').forEach((b) => { b.tabIndex = abrir ? 0 : -1; });
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('dial-open')) abrirDial(false); });
window.addEventListener('hashchange', () => abrirDial(false));

// ---------------- Eventos globales ----------------

function bindGlobalEvents() {
  document.addEventListener('click', async (e) => {
    if (e.target.closest('#nav a, #mobile-nav a')) closeMenu();
    const a = e.target.closest('[data-action]');
    if (!a) return;
    switch (a.dataset.action) {
      case 'toggle-menu': toggleMenu(); break;
      case 'close-menu': closeMenu(); break;
      case 'toggle-theme': cycleTheme(); break;
      case 'set-theme': setTheme(a.dataset.tema); break;
      case 'go-profile': navigate('#/perfil'); break;
      case 'go-home': navigate('#/panel'); break;
      case 'go-nueva': navigate('#/recepciones?nueva=1'); break;
      case 'dial': { const l = accesos(); if (l.length === 1) navigate(l[0].go); else abrirDial(!document.body.classList.contains('dial-open')); break; }
      case 'dial-cerrar': abrirDial(false); break;
      case 'acceso': abrirDial(false); navigate(a.dataset.go); break;
      case 'toggle-fs': alternarPantallaCompleta(); break;
      case 'logout': await logout(); break;
      case 'reload-app': location.reload(); break;
      case 'update-later': $('#update-bar').classList.add('hidden'); break;
      case 'toggle-pw': togglePw(a); break;
      case 'forgot': await forgotPassword(); break;
      case 'login-google': await loginGoogle(a); break;
      default: break;
    }
  });
  $('#login-form').addEventListener('submit', login);
  window.addEventListener('online', updateNet);
  window.addEventListener('offline', updateNet);
  updateNet();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open') && !document.querySelector('.modal')) closeMenu();
  });
}

function setMenu(open) {
  document.body.classList.toggle('menu-open', open);
  document.querySelector('.top .menu-btn')?.setAttribute('aria-expanded', String(open));
}
function toggleMenu() { setMenu(!document.body.classList.contains('menu-open')); }
function closeMenu() { setMenu(false); }

function togglePw(btn) {
  const inp = btn.parentElement.querySelector('input');
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  btn.setAttribute('aria-label', show ? 'Ocultar contraseña' : 'Mostrar contraseña');
  btn.innerHTML = icon(show ? 'eye-off' : 'eye');
  refreshIcons();
}

function updateNet() {
  const el = $('#net-status');
  if (!el) return;
  const on = navigator.onLine;
  el.textContent = on ? 'En vivo' : 'Sin conexión';
  el.classList.toggle('off', !on);
  if (booted && !on) toast('Sin conexión. Los cambios no se guardarán hasta recuperar la red.', 'warning');
}

function startClock() {
  const dEl = $('#clock-date'), tEl = $('#clock-time');
  const parts = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const time = new Intl.DateTimeFormat('es-MX', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const tick = () => {
    const now = new Date();
    const p = Object.fromEntries(parts.formatToParts(now).map((x) => [x.type, x.value]));
    const wd = p.weekday.charAt(0).toUpperCase() + p.weekday.slice(1);
    dEl.textContent = `${wd} ${p.day} de ${p.month} del ${p.year}`;
    tEl.textContent = time.format(now);
  };
  tick(); setInterval(tick, 1000);
}

// ---------------- Tema ----------------
function currentTheme() { return prefs.get(K_THEME) || 'system'; }
// Cambio de tema: fundido de toda la pantalla con View Transitions (lo hace el compositor, sin
// recalcular cada elemento ni dejar textos a medio color). Sin soporte o con movimiento reducido, al instante.
export function setTheme(t) {
  const ya = () => aplicarTema(t);
  if (document.startViewTransition && document.visibilityState === 'visible' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // Un cambio rápido cancela el fundido anterior: no es un error
    const vt = document.startViewTransition(ya);
    [vt.ready, vt.finished, vt.updateCallbackDone].forEach((p) => p.catch(() => {}));
  }
  else ya();
}
function aplicarTema(t) {
  if (t === 'light' || t === 'dark') { document.documentElement.setAttribute('data-theme', t); prefs.set(K_THEME, t); }
  else { document.documentElement.removeAttribute('data-theme'); prefs.del(K_THEME); }
  updateThemeButton();
  requestAnimationFrame(restyleCharts);
}
window.__trazSetTheme = setTheme;
window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
  if (currentTheme() !== 'system') return;
  updateThemeButton();
  requestAnimationFrame(restyleCharts);
});
function effectiveDark() {
  const t = currentTheme();
  return t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
}
function cycleTheme() { setTheme(effectiveDark() ? 'light' : 'dark'); }
function updateThemeButton() {
  // Selector del menú lateral (celular), como en Ruta de calidad y Servicio médico
  document.querySelectorAll('.side-tema [data-tema]').forEach((b) => { const on = (b.dataset.tema === 'dark') === effectiveDark(); b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
  const dark = effectiveDark();
  const btn = document.querySelector('.theme-toggle');
  btn.classList.toggle('is-dark', dark);
  btn.setAttribute('aria-label', dark ? 'Modo oscuro activo. Cambiar a modo claro' : 'Modo claro activo. Cambiar a modo oscuro');
}

// ---------------- Inicio de sesión con Google (Supabase Auth) ----------------
// Google solo identifica a la persona. La cuenta debe existir (el servidor impide altas nuevas:
// disparador portal_bloquear_alta_oauth) y, igual que con contraseña, después se revisa que esté
// activa y con acceso en la tabla de usuarios de esta app; si no, se cierra la sesión con un aviso.
async function loginGoogle(btn) {
  const msg = $('#login-msg');
  msg.className = 'login-msg hidden';
  prefs.set(K_REMEMBER, $('#login-remember').checked ? '1' : '0');
  btn.disabled = true;
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}${location.pathname}`, queryParams: { prompt: 'select_account', hd: 'petstable.mx' } },
  });
  if (error) { btn.disabled = false; msg.textContent = 'No se pudo abrir Google. Intenta de nuevo.'; msg.className = 'login-msg error'; }
}
// El botón aparece solo cuando el proveedor Google está activo en Supabase (configuración pública
// de Auth); mientras no lo esté, el inicio de sesión se ve como siempre.
var googleRevisado = null;
function revisarGoogle() {
  googleRevisado ||= fetch(`${sb.supabaseUrl}/auth/v1/settings`, { headers: { apikey: sb.supabaseKey } })
    .then((r) => (r.ok ? r.json() : null)).then((s) => !!s?.external?.google).catch(() => false);
  googleRevisado.then((ok) => document.querySelectorAll('.login-o, .btn-google').forEach((el) => el.classList.toggle('hidden', !ok)));
}


// Error que Google o Supabase devuelven en la dirección (#error=… o ?error=…): se muestra una vez
// en el inicio de sesión y se limpia la dirección.
function tomarErrorGoogle() {
  const p = new URLSearchParams(location.hash.slice(1)), q = new URLSearchParams(location.search);
  const desc = p.get('error_description') || q.get('error_description') || '';
  const code = p.get('error') || q.get('error') || '';
  if (!desc && !code) return '';
  history.replaceState(history.state, '', location.pathname);
  if (/saving new user|portal_sin_registro|not allowed|signup/i.test(desc)) return 'Tu cuenta de Google no está registrada en Pet\'s Table. Pide tu acceso a un administrador.';
  if (code === 'access_denied') return 'Se canceló el inicio de sesión con Google.';
  return `No se pudo entrar con Google${desc ? `: ${desc}` : '.'}`;
}


// ---------------- Autenticación ----------------
async function login(e) {
  e.preventDefault();
  const form = e.currentTarget;
  const msg = $('#login-msg');
  msg.className = 'login-msg hidden';
  if (!checkForm(form, { email: (v) => (/@petstable\.mx$/i.test(v) ? '' : 'Usa tu correo corporativo @petstable.mx.') })) return;
  const btn = $('#login-submit');
  if (btn.disabled) return;
  btn.disabled = true; btn.innerHTML = '<span class="spinner sm"></span> Verificando…';
  prefs.set(K_REMEMBER, $('#login-remember').checked ? '1' : '0');
  const { error } = await sb.auth.signInWithPassword({ email: form.email.value.trim().toLowerCase(), password: form.password.value });
  if (error) {
    btn.disabled = false; btn.innerHTML = `${icon('log-in')} Entrar`; refreshIcons();
    msg.className = 'login-msg error';
    msg.textContent = /invalid login credentials/i.test(error.message) ? 'Correo o contraseña incorrectos.'
      : /email not confirmed/i.test(error.message) ? 'Tu correo aún no está confirmado. Revisa tu bandeja de entrada.'
      : /rate limit|too many/i.test(error.message) ? 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' : errMsg(error);
    return;
  }
  form.password.value = '';
}

async function logout() {
  // scope "local": cierra solo esta sesión (las demás apps de Pet's Table comparten la cuenta)
  await sb.auth.signOut({ scope: 'local' });
  // Dentro del portal se cierra la sesión del portal: se vuelve a su inicio de sesión
  if (EN_PORTAL) { location.replace('/'); return; }
  state.profile = null; state.session = null;
  filtrosSesion.clear();
  history.replaceState(null, '', location.pathname);
  showLogin();
  toast('Sesión cerrada.', 'success');
}

async function forgotPassword() {
  const email = $('#login-email').value.trim();
  await openModal({
    title: 'Restablecer contraseña', subtitle: 'Te enviaremos un enlace a tu correo corporativo.',
    size: 'sm', submitText: 'Enviar enlace', confirmDiscard: false,
    body: `<div class="field"><label for="fp-email">Correo corporativo <span class="req">*</span></label>
      <input id="fp-email" name="email" type="email" required maxlength="120" value="${esc(email)}" placeholder="nombre@petstable.mx"></div>
      <p class="hint">Es la misma contraseña de tu cuenta Pet's Table en las demás aplicaciones.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form, { email: (v) => (/@petstable\.mx$/i.test(v) ? '' : 'Usa tu correo @petstable.mx.') })) return false;
      const { error } = await sb.auth.resetPasswordForEmail(form.email.value.trim().toLowerCase(), { redirectTo: `${location.origin}${BASE}` });
      if (error) throw error;
      toast('Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.', 'success', 7000);
    },
  });
}

async function recoveryFlow() {
  hideSplash();
  $('#login').classList.remove('hidden');
  await openModal({
    title: 'Define tu nueva contraseña', size: 'sm', submitText: 'Guardar contraseña', confirmDiscard: false,
    body: `<div class="field"><label for="np1">Nueva contraseña <span class="req">*</span></label>
        <input id="np1" name="p1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
      <div class="field"><label for="np2">Confirmar contraseña <span class="req">*</span></label>
        <input id="np2" name="p2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
      <p class="hint">Mínimo 8 caracteres. Combina letras, números y símbolos.</p>`,
    onSubmit: async ({ form }) => {
      if (!checkForm(form, { p2: (v, f) => (v !== f.p1.value ? 'Las contraseñas no coinciden.' : '') })) return false;
      const { error } = await sb.auth.updateUser({ password: form.p1.value });
      if (error) throw error;
      toast('Contraseña actualizada.', 'success');
    },
  });
  history.replaceState(null, '', location.pathname);
  const { data } = await sb.auth.getSession();
  if (data.session) { state.session = data.session; await loadProfileAndStart(); } else showLogin();
}

setTimeout(async () => {
  if (!$('#splash').classList.contains('hidden')) {
    const { data } = await sb.auth.getSession();
    if (!data.session) showLogin();
  }
}, 2500);

