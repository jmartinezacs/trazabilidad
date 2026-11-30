// =====================================================================
// Mi perfil (mismo lenguaje visual de Ruta de calidad y Servicio médico):
// fotografía, información laboral y permisos, acceso y versión,
// contraseña, apariencia, instalación y créditos («Desarrollado por»).
// =====================================================================
import {
  sb, state, esc, icon, refreshIcons, toast, errMsg, checkForm, avatarHTML, prepararFoto, subirFoto, borrarFotoPropia, APP_VERSION,
  emoji, prefs, fmtDateTime, permisosDe, getCatalogos, fotoDe, K_THEME, ROL_ILUS,
} from '../core.js';

// Créditos de la plataforma
const AUTOR = { nombre: 'Javier Martínez González', usuario: 'Javier Martínez' };
const fila = (ilus, label, valor) => `<div class="pf-t"><span class="pf-ico">${emoji(ilus)}</span><div><small>${esc(label)}</small><b>${esc(valor)}</b></div></div>`;
// Distintivo de cuenta identificada (propio): sello ondulado azul con palomita. No es una verificación externa.
const VERIFICADO = `<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="pf-v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3EA2FF"/><stop offset="1" stop-color="#1565E0"/></linearGradient></defs><g fill="url(#pf-v)">${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<circle cx="${(16 + 11.2 * Math.cos(a)).toFixed(2)}" cy="${(16 + 11.2 * Math.sin(a)).toFixed(2)}" r="4.4"/>`; }).join('')}<circle cx="16" cy="16" r="12.4"/></g><path d="M10.4 16.4l3.7 3.7 7.6-7.8" fill="none" stroke="#FFF" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

let instalar = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar = e; });
const instalada = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;

export default {
  async render(el) {
    const p = state.profile;
    const user = state.session?.user;
    const tema = prefs.get(K_THEME) || 'system';
    el.innerHTML = `
      <section class="page-intro"><div class="pi-txt"><div><span class="eyebrow">Cuenta</span><h1>Mi perfil</h1><p>Tus datos, permisos, notificaciones y preferencias.</p></div></div></section>
      <div class="pf">
        <section class="pf-id">
          <div class="pf-foto">${avatarHTML(p.nombre, p.foto_url, 'xl')}<span class="pf-verif" role="img" aria-label="Cuenta identificada de Pet's Table" title="Cuenta identificada de Pet's Table">${VERIFICADO}</span></div>
          <span class="pf-rol ${p.rol === 'Administrador' ? 'admin' : ''}">${icon(p.rol === 'Administrador' ? 'crown' : 'user-round')} ${esc(p.rol)}</span>
          <h2>${esc(p.nombre)}</h2>
          <p class="pf-puesto">${esc(p.puesto || 'Puesto no registrado')}</p>
          <span class="pf-mail">${icon('mail')} ${esc(p.correo)}</span>
          <label class="btn pf-cambiar" for="pf-foto">${icon('camera')} Cambiar fotografía</label>
          <input id="pf-foto" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only">
        </section>
        <div class="pf-info">
          <section class="pf-bloque"><h3 class="pf-sec">${icon('briefcase')} Información laboral</h3>
            <div class="pf-tiles t3">${fila('gafete', 'Puesto', p.puesto || 'Sin puesto registrado')}${fila('produccion', 'Área', p.area || 'Sin área registrada')}${fila(ROL_ILUS[p.rol] || 'gafete', 'Rol', p.rol)}</div></section>
          <section class="pf-bloque"><h3 class="pf-sec">${icon('shield-check')} Acceso y permisos</h3>
            <div class="pf-tiles t2">${fila('llave', 'Permisos', permisosDe(p))}${fila('reloj', 'Último acceso', user?.last_sign_in_at ? fmtDateTime(user.last_sign_in_at) : '—')}</div></section>
          <section class="pf-sistema"><span class="brand-logo pf-logo" aria-hidden="true"></span>
            <div><small>Trazabilidad de materia prima</small><b>Producción <i aria-hidden="true">|</i> <span>Pet's Table</span></b></div>
            <span class="pf-ver"><small>Versión</small><b>${esc(APP_VERSION)}</b></span></section>
        </div>
      </div>

      <div class="grid grid-2 mt">
        <div class="card">
          <div class="card-head"><div class="pend-h">${emoji('llave')}<div><h3>Cambiar contraseña</h3><p>Aplica a todas las aplicaciones de Pet's Table que usan esta cuenta.</p></div></div></div>
          <form id="pw-form" novalidate>
            <div class="field"><label for="pw1">Nueva contraseña <span class="req">*</span></label>
              <div class="pw-wrap"><input id="pw1" name="p1" type="password" autocomplete="new-password" minlength="8" maxlength="128" required>
              <button type="button" class="pw-toggle" data-action="toggle-pw" aria-label="Mostrar contraseña">${icon('eye')}</button></div></div>
            <div class="field"><label for="pw2">Confirmar contraseña <span class="req">*</span></label>
              <input id="pw2" name="p2" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
            <p class="hint">Mínimo 8 caracteres. Combina mayúsculas, minúsculas, números y símbolos.</p>
            <div class="form-error" role="alert"></div>
            <button type="submit" class="btn c-blue">${icon('key-round')} Actualizar contraseña</button>
          </form>
        </div>
        <div class="card">
          <div class="card-head"><div class="pend-h">${emoji('turno')}<div><h3>Apariencia</h3><p>Se guarda en este dispositivo.</p></div></div></div>
          <div class="seg" role="radiogroup" aria-label="Tema">
            <button type="button" data-tema="light" class="${tema === 'light' ? 'active' : ''}">${icon('sun')} Claro</button>
            <button type="button" data-tema="dark" class="${tema === 'dark' ? 'active' : ''}">${icon('moon')} Oscuro</button>
            <button type="button" data-tema="system" class="${tema === 'system' ? 'active' : ''}">${icon('monitor-smartphone')} Sistema</button>
          </div>
          <div class="section-title" style="margin-top:22px">${icon('smartphone')} Instalar en la pantalla de inicio</div>
          ${instalada() ? `<p class="hint">${icon('check-circle-2')} Ya estás usando la aplicación instalada.</p>` : `
          <button type="button" class="btn secondary" id="install-btn">${icon('download')} Instalar aplicación</button>
          <p class="hint" style="margin:10px 0 6px"><b>iPhone / iPad (Safari):</b></p>
          <ol class="steps"><li>Toca el botón <b>Compartir</b>.</li><li>Elige <b>Agregar a pantalla de inicio</b>.</li><li>Confirma el nombre «Trazabilidad» y toca <b>Agregar</b>.</li></ol>
          <p class="hint" style="margin:10px 0 6px"><b>Android (Chrome) y computadora:</b></p>
          <ol class="steps"><li>Abre el menú <b>⋮</b> del navegador.</li><li>Elige <b>Instalar aplicación</b> o <b>Agregar a pantalla principal</b>.</li></ol>`}
        </div>
      </div>

      <section class="cr mt" aria-labelledby="cr-t">
        <div class="cr-foto" id="cr-foto">${avatarHTML(AUTOR.nombre, null, 'xl')}</div>
        <div class="cr-cuerpo">
          <span class="cr-eyebrow">${icon('sparkles')} Desarrollado por</span>
          <h3 id="cr-t">${esc(AUTOR.nombre)}</h3>
          <p class="cr-rol">Creador y desarrollador de la plataforma</p>
          <p class="cr-txt">Concibió, diseñó, desarrolló e implementó la plataforma de Trazabilidad de materia prima: las recepciones y sus lotes internos, el abastecimiento por FIFO y por batch, la confirmación en planta, los conos, las mermas y reingresos, la base de datos y sus permisos, y la experiencia en escritorio y móvil.</p>
          <ul class="cr-etapas" aria-label="Participación"><li>Conceptualización</li><li>Diseño</li><li>Desarrollo</li><li>Implementación</li></ul>
        </div>
        <figure class="cr-firma"><span class="cr-firma-img" role="img" aria-label="Firma de ${esc(AUTOR.nombre)}"></span>
          <figcaption><b>${esc(AUTOR.nombre)}</b><small>Autor de la plataforma</small></figcaption></figure>
      </section>`;
    refreshIcons();
    // Fotografía del autor: la de su cuenta en el catálogo de usuarios
    getCatalogos().then((c) => {
      const a = c.usuarios.find((u) => u.nombre === AUTOR.usuario || u.nombre === AUTOR.nombre);
      const caja = el.querySelector('#cr-foto');
      const f = a ? fotoDe(a) : null;
      if (f && caja) caja.innerHTML = avatarHTML(AUTOR.nombre, f, 'xl');
    }).catch(() => {});

    el.querySelectorAll('[data-tema]').forEach((b) => b.addEventListener('click', () => {
      window.__trazSetTheme?.(b.dataset.tema);
      el.querySelectorAll('[data-tema]').forEach((x) => x.classList.toggle('active', x === b));
    }));
    el.querySelector('#install-btn')?.addEventListener('click', async () => {
      if (instalar) { instalar.prompt(); const r = await instalar.userChoice.catch(() => null); if (r?.outcome === 'accepted') toast('Aplicación instalada.', 'success'); instalar = null; }
      else toast('Usa el menú del navegador: «Instalar aplicación» o «Agregar a pantalla de inicio».', 'info', 7000);
    });

    el.querySelector('#pf-foto').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const anterior = p.foto_url;
        const url = await subirFoto(await prepararFoto(f));
        const { error } = await sb.rpc('actualizar_mi_foto_traz', { p_url: url });
        if (error) { borrarFotoPropia(url); throw error; }
        borrarFotoPropia(anterior);
        p.foto_url = url;
        document.querySelectorAll('#top-avatar img, .pf-foto .avatar img').forEach((img) => { img.src = url; });
        if (!el.querySelector('.pf-foto .avatar img')) el.querySelector('.pf-foto .avatar').outerHTML = avatarHTML(p.nombre, url, 'xl');
        toast('Fotografía actualizada.', 'success');
      } catch (err) { toast(errMsg(err), 'error'); }
      e.target.value = '';
    });

    const form = el.querySelector('#pw-form');
    let busy = false;
    form.addEventListener('click', (e) => {
      if (!e.target.closest('[data-action="toggle-pw"]')) return;
      const i = form.querySelector('#pw1'); i.type = i.type === 'password' ? 'text' : 'password';
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      form.querySelector('.form-error').textContent = '';
      if (!checkForm(form, { p2: (v, f) => (v !== f.p1.value ? 'Las contraseñas no coinciden.' : '') })) return;
      busy = true;
      const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
      const { error } = await sb.auth.updateUser({ password: form.p1.value });
      busy = false; btn.disabled = false;
      if (error) {
        form.querySelector('.form-error').textContent = /same|different from the old/i.test(error.message)
          ? 'La nueva contraseña debe ser distinta de la actual.'
          : /weak|short|characters/i.test(error.message) ? 'La contraseña no cumple los requisitos de seguridad.'
          : /reauthentication|recent/i.test(error.message) ? 'Por seguridad, cierra sesión, vuelve a entrar e inténtalo de nuevo.'
          : errMsg(error);
        return;
      }
      form.reset();
      toast('Contraseña actualizada.', 'success');
    });
  },
  destroy() {},
};
