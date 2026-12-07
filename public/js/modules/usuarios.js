// =====================================================================
// Usuarios (solo Administrador). Cuatro roles: Administrador, Almacén,
// Supervisor y Consulta. El acceso se reconoce por el correo corporativo: la
// cuenta es la misma de las demás aplicaciones de Pet's Table (Supabase Auth).
// Dar de baja oculta a la persona sin borrar nada: su historial se conserva y,
// si se da de alta otra vez con el mismo correo, vuelve a ligarse.
// Fotografía: la del almacenamiento compartido «avatares» se detecta por el
// nombre; también se puede elegir de la galería o subir una nueva.
// =====================================================================
import {
  sb, state, esc, icon, refreshIcons, toast, errMsg, openModal, confirmDialog, checkForm, emptyState, errorState, avatarHTML,
  fmtDateTime, fotoDe, prepararFoto, subirFoto, debounce, sanitizeSearch, invalidarCatalogos, ROLES, AREAS_USUARIO, emoji, permisosDe, ROL_ILUS, animarCifras, BASE,
} from '../core.js';
import { encabezado, norm, resumenTiles, clicKpi } from '../ui.js';

const URL_AVATARES = () => `${window.TRAZ_CONFIG.SUPABASE_URL}/storage/v1/object/public/avatares/`;
const ROL_CLS = { Administrador: 'admin', 'Almacén': 'almacen', Supervisor: 'supervisor', Consulta: 'usuario' };
const ROL_ICO = { Administrador: 'crown', 'Almacén': 'warehouse', Supervisor: 'clipboard-check', Consulta: 'eye' };
let root = null, usuarios = [], cuentas = new Map(), fotos = [], token = 0;

function fotoPorNombre(nombre) {
  if (!fotos.length || !nombre) return null;
  const base = (f) => norm(f.replace(/\.[a-z]+$/i, '').replace(/\s*\(\d+\)$/, ''));
  const partes = norm(nombre).split(/\s+/).filter(Boolean);
  const f = fotos.find((x) => base(x) === partes.slice(0, 2).join(' ')) || fotos.find((x) => base(x) === partes[0]);
  return f ? `${URL_AVATARES()}${encodeURIComponent(f)}` : null;
}
const fotoUsuario = (u) => fotoDe(u) || fotoPorNombre(u.nombre);

function pintar() {
  const body = root?.querySelector('#u-body');
  if (!body) return;
  const q = sanitizeSearch(root.querySelector('#u-q').value).toLowerCase();
  const rol = root.querySelector('#u-rol').value, est = root.querySelector('#u-est').value;
  const lista = usuarios.filter((u) => (est === 'baja' ? u.oculto : !u.oculto && (!est || String(u.activo) === est)) && (!rol || u.rol === rol)
    && (!q || `${u.nombre} ${u.correo} ${u.puesto} ${u.area}`.toLowerCase().includes(q)));
  const activos = usuarios.filter((u) => !u.oculto && u.activo);
  root.querySelector('#u-res').innerHTML = resumenTiles([
    { ilus: 'personas', l: 'Usuarios activos', v: activos.length, tono: 'green', nota: `de ${usuarios.filter((u) => !u.oculto).length} registrados`, go: 'u-est:true|u-rol:|u-q:' },
    { ilus: 'abastecimiento', l: 'Almacén', v: activos.filter((u) => u.rol === 'Almacén').length, tono: 'blue', nota: 'Operan el almacén', go: 'u-est:true|u-rol:Almacén|u-q:' },
    { ilus: 'supervision', l: 'Supervisores', v: activos.filter((u) => u.rol === 'Supervisor').length, tono: 'violet', nota: 'Confirman en producción', go: 'u-est:true|u-rol:Supervisor|u-q:' },
    { ilus: 'llave', l: 'Administradores', v: activos.filter((u) => u.rol === 'Administrador').length, tono: 'gold', nota: 'Usuarios y bitácora', go: 'u-est:true|u-rol:Administrador|u-q:' },
  ]);
  animarCifras(root.querySelector('#u-res'));
  if (!lista.length) { body.innerHTML = emptyState({ ico: 'users', title: est === 'baja' ? 'Nadie dado de baja' : 'Sin usuarios', text: est === 'baja' ? 'Las personas dadas de baja aparecerán aquí con su historial.' : 'No hay usuarios que coincidan. Usa «Nuevo usuario» para dar acceso.' }); refreshIcons(); return; }
  body.innerHTML = `<div class="table-wrap responsive"><table class="table u-tabla"><thead><tr><th class="col-user">Usuario</th><th class="izq">Puesto</th><th>Rol</th><th>Último acceso</th><th>Estado</th><th class="actions">Acciones</th></tr></thead><tbody>
    ${lista.map((u) => {
      const c = cuentas.get(u.id), yo = u.id === state.profile?.id;
      return `<tr class="${u.activo && !u.oculto ? '' : 'inactivo'}">
      <td class="col-user" data-label="Usuario"><div class="td-in"><div class="user-cell"><span class="u-foto">${avatarHTML(u.nombre, fotoUsuario(u))}${u.activo && !u.oculto ? '<i class="u-on" title="Acceso activo"></i>' : ''}</span><span class="user-txt"><b>${esc(u.nombre)}${yo ? ' <small class="tu">(tú)</small>' : ''}</b><small>${esc(u.correo)}</small></span></div></div></td>
      <td class="izq" data-label="Puesto"><div class="td-in"><span class="u-puesto"><span>${esc(u.puesto || '—')}</span><small>${esc(u.area || '')}</small></span></div></td>
      <td data-label="Rol"><div class="td-in"><span class="u-rol ${ROL_CLS[u.rol] || 'usuario'}">${icon(ROL_ICO[u.rol] || 'user-round')} ${esc(u.rol)}</span></div></td>
      <td data-label="Último acceso"><div class="td-in">${c?.tiene_cuenta ? (c.ultimo_acceso ? `<span class="u-acc">${icon('log-in')} ${fmtDateTime(c.ultimo_acceso)}</span>` : '<span class="cell-sub">Aún no ha entrado</span>') : '<span class="cell-sub u-sin">Sin cuenta de acceso</span>'}</div></td>
      <td data-label="Estado"><div class="td-in">${u.oculto ? '<span class="pill gray">Dado de baja</span>' : u.activo ? '<span class="pill ok">Activo</span>' : '<span class="pill gray">Inactivo</span>'}</div></td>
      <td class="actions" data-label="Acciones"><div class="td-in"><div class="row-actions">
        ${u.oculto ? `<button class="btn secondary sm" data-alta="${esc(u.id)}">${icon('user-plus')} Dar de alta</button>` : `
        <button class="icon-btn" data-edit="${esc(u.id)}" aria-label="Editar" title="Editar">${icon('pencil')}</button>
        ${c?.tiene_cuenta ? `<button class="icon-btn" data-reset="${esc(u.id)}" aria-label="Enviar restablecimiento de contraseña" title="Enviar restablecimiento de contraseña">${icon('key-round')}</button>` : ''}
        ${yo ? '' : `<button class="icon-btn warn" data-baja="${esc(u.id)}" aria-label="Dar de baja" title="Dar de baja (conserva su historial)">${icon('user-minus')}</button>`}`}
      </div></div></td></tr>`;
    }).join('')}</tbody></table></div>
    <div class="u-ayuda">${emoji('llave')}<p>${ROLES.map((r) => `<b>${r}</b>: ${esc(permisosDe({ rol: r }))}.`).join(' ')} Las recetas las puede editar cualquier usuario. Dar de baja <b>no borra</b> el historial. Las personas sin cuenta de acceso la obtienen desde el portal Pet's Table.</p></div>`;
  refreshIcons();
}

async function cargar() {
  const t = ++token;
  root.querySelector('#u-body').innerHTML = '<div class="skeleton" style="height:220px"></div>';
  try {
    const [u, c, f] = await Promise.all([sb.from('usuarios_traz').select('*').order('nombre'), sb.rpc('estado_cuentas_traz'), sb.rpc('fotos_precargadas_traz')]);
    if (u.error) throw u.error;
    if (t !== token || !root) return;
    usuarios = u.data; cuentas = new Map((c.data || []).map((x) => [x.id, x])); fotos = (f.data || []).map((x) => x.nombre);
    pintar();
  } catch (err) { if (root) { root.querySelector('#u-body').innerHTML = errorState(err); refreshIcons(); } }
}

async function elegirFoto(nombre) {
  const sugerida = fotoPorNombre(nombre);
  let url = null;
  await openModal({
    title: 'Fotos precargadas', subtitle: `${fotos.length} fotos en el almacenamiento de Pet's Table`, size: 'lg', submitText: 'Usar esta foto', confirmDiscard: false,
    body: `<div class="search">${icon('search')}<input id="ga-q" type="search" autocomplete="off" placeholder="Buscar por nombre" value="${esc((nombre || '').split(' ')[0])}"></div>
      <div class="galeria">${fotos.map((f, i) => { const u = `${URL_AVATARES()}${encodeURIComponent(f)}`; return `<button type="button" class="ga-foto ${u === sugerida ? 'sel' : ''}" data-i="${i}" data-n="${esc(norm(f))}"><img src="${esc(u)}" alt="" loading="lazy"><small>${esc(f.replace(/\.[a-z]+$/i, ''))}</small></button>`; }).join('')}</div>`,
    onOpen: ({ form }) => {
      if (sugerida) url = sugerida;
      const filtrar = (q) => form.querySelectorAll('.ga-foto').forEach((b) => b.classList.toggle('hidden', !!q && !b.dataset.n.includes(norm(q))));
      form.querySelector('#ga-q').addEventListener('input', (e) => filtrar(e.target.value));
      filtrar(form.querySelector('#ga-q').value);
      form.querySelector('.galeria').addEventListener('click', (e) => {
        const b = e.target.closest('.ga-foto');
        if (!b) return;
        form.querySelectorAll('.ga-foto').forEach((x) => x.classList.toggle('sel', x === b));
        url = `${URL_AVATARES()}${encodeURIComponent(fotos[Number(b.dataset.i)])}`;
      });
    },
    onSubmit: ({ setError }) => { if (!url) { setError('Elige una foto.'); return false; } return true; },
  });
  return url;
}

const selec = (name, label, ops, val) => `<div class="field"><label for="uf-${name}">${esc(label)}</label><select id="uf-${name}" name="${name}"><option value="">Selecciona</option>${ops.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;

function formulario(u = null) {
  const yo = u?.id === state.profile?.id;
  let foto = null, fotoUrl = u ? fotoUsuario(u) : null, fotoNueva = u && !u.foto_url && fotoUrl ? fotoUrl : null;
  const rolActual = u?.rol || 'Consulta';
  return openModal({
    title: u ? 'Editar usuario' : 'Nuevo usuario', subtitle: u ? u.correo : 'Da acceso con su correo corporativo', submitText: u ? 'Guardar cambios' : 'Dar acceso', size: 'lg',
    body: `<div class="u-form">
      <div class="photo-pick">${avatarHTML(u?.nombre || '?', fotoUrl, 'xl')}<div class="foto-acc">
        <label class="btn secondary" for="uf-foto">${emoji('camara', 'sm')} Subir fotografía</label>
        <button type="button" class="btn secondary" data-galeria>${emoji('personas', 'sm')} Fotos precargadas</button>
        <input id="uf-foto" type="file" accept="image/jpeg,image/png,image/webp" class="sr-only">
        <p class="hint" data-foto-nota>${fotoNueva ? `${icon('sparkles')} Se encontró su foto en el almacenamiento; se guardará con el usuario.` : 'JPG, PNG o WEBP de hasta 5 MB. Si ya hay una foto suya en el almacenamiento, aparece sola al escribir el nombre.'}</p></div></div>
      <h4 class="u-sec">${icon('id-card')} Datos de la persona</h4>
      <div class="form-grid">
        <div class="field full"><label for="uf-nombre">Nombre completo <span class="req">*</span></label><input id="uf-nombre" name="nombre" required maxlength="120" autocomplete="off" value="${esc(u?.nombre || '')}" placeholder="Nombre y apellidos"></div>
        <div class="field full"><label for="uf-correo">Correo corporativo <span class="req">*</span></label><input id="uf-correo" name="correo" type="email" required maxlength="120" value="${esc(u?.correo || '')}" placeholder="nombre@petstable.mx" ${u ? 'readonly' : ''}></div>
      </div>
      <h4 class="u-sec">${icon('briefcase')} Información laboral</h4>
      <div class="form-grid">
        <div class="field"><label for="uf-puesto">Puesto</label><input id="uf-puesto" name="puesto" maxlength="80" autocomplete="off" value="${esc(u?.puesto || '')}" placeholder="Ej. Auxiliar de trazabilidad"></div>
        ${selec('area', 'Área', [...new Set([...AREAS_USUARIO, ...(u?.area && !AREAS_USUARIO.includes(u.area) ? [u.area] : [])])], u?.area)}
      </div>
      <h4 class="u-sec">${icon('shield-check')} Rol y acceso</h4>
      <div class="u-roles tz-roles" role="radiogroup" aria-label="Rol">${ROLES.map((r) => `<label class="u-rolop ${rolActual === r ? 'on' : ''} ${yo ? 'off' : ''}"><input type="radio" name="rol" value="${r}" ${rolActual === r ? 'checked' : ''} ${yo ? 'disabled' : ''}>
        ${emoji(ROL_ILUS[r])}<span><b>${r}</b><small>${esc(permisosDe({ rol: r }))}.</small></span></label>`).join('')}</div>
      ${u && !yo ? `<label class="switch-row"><span><b>Acceso activo</b><br><small class="hint">Si lo desactivas, no podrá entrar a Trazabilidad.</small></span><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}></label>` : ''}
      ${yo ? `<p class="hint">${icon('lock')} No puedes cambiar tu propio rol ni darte de baja.</p>` : ''}
      ${u ? '' : `<p class="hint">${icon('history')} Si la persona ya tenía registros (se dio de baja antes), al usar el mismo correo se recupera su historial.</p>`}
    </div>`,
    onOpen: ({ form, wrap }) => {
      const pick = wrap.querySelector('.photo-pick');
      const pintarFoto = (url, nota) => { pick.querySelector('.avatar').outerHTML = avatarHTML(form.nombre.value || '?', url, 'xl'); if (nota !== undefined) pick.querySelector('[data-foto-nota]').innerHTML = nota; refreshIcons(); };
      form.querySelectorAll('input[name=rol]').forEach((r) => r.addEventListener('change', () => form.querySelectorAll('.u-rolop').forEach((l) => l.classList.toggle('on', l.contains(form.querySelector('input[name=rol]:checked'))))));
      form.nombre.addEventListener('input', debounce(() => {
        if (foto || u?.foto_url) return;
        const m = fotoPorNombre(form.nombre.value);
        if (m !== fotoNueva) { fotoNueva = m; pintarFoto(m, m ? `${icon('sparkles')} Se encontró su foto en el almacenamiento; se guardará con el usuario.` : 'JPG, PNG o WEBP de hasta 5 MB.'); }
      }, 350));
      form.querySelector('[data-galeria]').addEventListener('click', async () => {
        try { const url = await elegirFoto(form.nombre.value); if (url) { fotoNueva = url; foto = null; pintarFoto(url, `${icon('images')} Foto elegida de las precargadas.`); } } catch (err) { toast(errMsg(err), 'error'); }
      });
      form.querySelector('#uf-foto').addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try { foto = await prepararFoto(f); fotoNueva = null; pintarFoto(URL.createObjectURL(foto), `${icon('camera')} Foto nueva lista para subir.`); } catch (err) { toast(err.message, 'error'); }
      });
    },
    onSubmit: async ({ form }) => {
      if (!checkForm(form, { correo: (v) => (/@petstable\.mx$/i.test(v) ? '' : 'Usa el correo corporativo @petstable.mx.') })) return false;
      const datos = { nombre: form.nombre.value.trim(), correo: form.correo.value.trim().toLowerCase(), area: form.area.value, puesto: form.puesto.value.trim(),
        rol: yo ? u.rol : (form.querySelector('input[name=rol]:checked')?.value || 'Consulta'), activo: yo ? true : form.activo ? form.activo.checked : true };
      if (foto) datos.foto_url = await subirFoto(foto, state.session.user.id);
      else if (fotoNueva) datos.foto_url = fotoNueva;
      const { data, error } = await sb.rpc('usuario_guardar_traz', { p_id: u?.id || null, p: datos });
      if (error) throw error;
      if (yo) Object.assign(state.profile, datos);
      invalidarCatalogos();
      toast(u ? 'Usuario actualizado.' : data?.reactivado ? `${datos.nombre} vuelve a tener acceso y recuperó su historial.` : `${datos.nombre} ya tiene acceso a Trazabilidad.`, 'success', 6000);
      return true;
    },
  });
}

async function restablecer(id) {
  const u = usuarios.find((x) => x.id === id);
  if (!await confirmDialog({ title: 'Restablecer contraseña', message: `${u.nombre} recibirá un enlace para definir una nueva contraseña (es la misma de todas las apps de Pet's Table).`, confirmText: 'Enviar' })) return;
  const { error } = await sb.auth.resetPasswordForEmail(u.correo, { redirectTo: `${location.origin}${BASE}` });
  if (error) throw error;
  toast('Enlace de restablecimiento enviado.', 'success');
}

async function onClick(e) {
  if (clicKpi(e, root, pintar)) return;
  if (e.target.closest('[data-u="nuevo"]')) { if (await formulario()) await cargar(); return; }
  if (e.target.closest('[data-action="retry"]')) { await cargar(); return; }
  const ed = e.target.closest('[data-edit], [data-alta]');
  if (ed) { if (await formulario(usuarios.find((x) => x.id === (ed.dataset.edit || ed.dataset.alta)))) await cargar(); return; }
  const rs = e.target.closest('[data-reset]');
  if (rs) { await restablecer(rs.dataset.reset); return; }
  const b = e.target.closest('[data-baja]');
  if (b) {
    const u = usuarios.find((x) => x.id === b.dataset.baja);
    if (!await confirmDialog({ title: 'Dar de baja', message: `${u.nombre} dejará de aparecer en Usuarios y no podrá entrar a Trazabilidad. Sus registros se conservan; si lo das de alta otra vez con el mismo correo, recupera su historial.`, confirmText: 'Dar de baja', danger: true })) return;
    const { error } = await sb.rpc('usuario_ocultar_traz', { p_id: u.id });
    if (error) throw error;
    invalidarCatalogos();
    toast(`${u.nombre} fue dado de baja. Su historial se conserva.`, 'success');
    await cargar();
  }
}

export default {
  async render(el) {
    root = el;
    el.innerHTML = `${encabezado({ eyebrow: 'Administración', titulo: 'Usuarios', texto: 'Quién tiene acceso y con qué rol, puesto y área.', acciones: `<button class="btn primary" data-u="nuevo">${icon('user-plus')} Nuevo usuario</button>` })}
      <div class="pt-kpis" id="u-res"></div>
      <div class="card"><div class="toolbar">
        <div class="search">${icon('search')}<input id="u-q" type="search" placeholder="Buscar por nombre, correo o puesto" aria-label="Buscar usuario" autocomplete="off"></div>
        <label class="sr-only" for="u-rol">Rol</label><select id="u-rol"><option value="">Todos los roles</option>${ROLES.map((r) => `<option>${r}</option>`).join('')}</select>
        <label class="sr-only" for="u-est">Estado</label><select id="u-est"><option value="">Activos e inactivos</option><option value="true">Activos</option><option value="false">Inactivos</option><option value="baja">Dados de baja (historial)</option></select>
      </div><div id="u-body"></div></div>`;
    el.querySelector('#u-q').addEventListener('input', debounce(pintar, 200));
    el.querySelectorAll('#u-rol, #u-est').forEach((s) => s.addEventListener('change', pintar));
    el.addEventListener('click', (e) => onClick(e).catch((err) => { console.error(err); toast(errMsg(err), 'error'); }));
    await cargar();
  },
  destroy() { token++; root = null; },
};
