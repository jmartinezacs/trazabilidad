// Simulador para probar la interfaz sin credenciales ni base de datos.
// Uso: tools\build-single.ps1 -Prueba -Out <carpeta>; copia este archivo a la carpeta e inyecta
// <script src="/simulado.js"></script> antes del último </body>. ?rol=almacen|supervisor|consulta|admin
(function () {
  const M = window.__trazModules;
  if (!M) { console.error('Compila con -Prueba'); return; }
  const sb = M.core.sb;
  const hoy = M.core.todayISO(), dia = (n) => M.core.addDays(hoy, n);
  const uid = (p, i) => `${p.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const rolParam = (new URLSearchParams(location.search).get('rol') || 'almacen').toLowerCase();
  const ROL = { almacen: 'Almacén', supervisor: 'Supervisor', consulta: 'Consulta', admin: 'Administrador' }[rolParam] || 'Almacén';

  // ---------- Datos ----------
  const usuarios = [
    { id: uid('u', 1), nombre: 'Felipe Gutiérrez', correo: 'almacen@petstable.mx', rol: 'Almacén', puesto: 'Auxiliar de trazabilidad', area: 'Almacén de materia prima', activo: true, oculto: false, foto_url: null },
    { id: uid('u', 2), nombre: 'Lidia Bautista', correo: 'supervisor@petstable.mx', rol: 'Supervisor', puesto: 'Supervisora de producción', area: 'Producción', activo: true, oculto: false, foto_url: null },
    { id: uid('u', 3), nombre: 'Javier Martínez', correo: 'admin@petstable.mx', rol: 'Administrador', puesto: 'Procesos y mejora continua', area: 'Procesos y mejora continua', activo: true, oculto: false, foto_url: null },
    { id: uid('u', 4), nombre: 'Nelisa Ramírez', correo: 'consulta@petstable.mx', rol: 'Consulta', puesto: 'Gerente', area: 'Procesos y mejora continua', activo: true, oculto: false, foto_url: null },
  ];
  const yo = usuarios.find((u) => u.rol === ROL);
  const materias = [['CRC', 'Carne de res', 'kg'], ['POL', 'Pollo', 'kg'], ['CHI', 'Chícharo', 'kg'], ['ZAN', 'Zanahoria', 'kg'], ['ARR', 'Arroz', 'kg'], ['ACE', 'Aceite', 'l']]
    .map(([codigo, nombre, u], i) => ({ id: uid('m', i), codigo, nombre, unidad_medida: u, carnico: i < 2 }));
  const cortes = [];
  const proveedores = [['BAC', 'Bachoco'], ['SUK', 'SuKarne'], ['VER', 'Verduras del Bajío']].map(([codigo, nombre], i) => ({ id: uid('p', i), codigo, nombre }));
  const recetas = [{ id: uid('r', 1), nombre_producto: 'Chicken Chase', color: '#E8622E' }, { id: uid('r', 2), nombre_producto: 'Meat Festival', color: '#7A2E9E' }];
  const detalle = [[1, 1, 12], [1, 2, 4], [1, 4, 2.5], [2, 0, 15], [2, 2, 3], [2, 4, 5]].map(([r, m, c], i) => ({ id: uid('d', i), receta_id: recetas[r - 1].id, materia_prima_id: materias[m].id, cantidad_requerida: c }));
  const conos = Array.from({ length: 12 }, (_, i) => ({ id: uid('c', i), numero: String(i + 1), disponible: i > 2, activo: i !== 11 }));
  const recepciones = [], lotes = [], movimientos = [], mermas = [], reingresos = [], planes = [], asignaciones = [];
  const colores = ['Rojo', 'Azul', 'Verde', 'Amarillo', null];
  [[-6, 0, [[1, 120], [2, 40], [4, 60]]], [-3, 1, [[0, 200], [1, 80]]], [-1, 2, [[3, 50], [2, 30], [5, 20]]], [0, 0, [[1, 90]]]].forEach(([d, p, ls], i) => {
    const r = { id: uid('rc', i), fecha: dia(d), proveedor_id: proveedores[p].id, registrado_por: usuarios[0].id, created_at: `${dia(d)}T15:00:00Z` };
    recepciones.push(r);
    ls.forEach(([m, cant], j) => {
      const mp = materias[m];
      const l = { id: uid('l', i * 10 + j), recepcion_id: r.id, materia_prima_id: mp.id, lote_proveedor: `PV-${1000 + i * 10 + j}`, cantidad_recibida: cant,
        lote_interno: `${mp.codigo}-${proveedores[p].codigo}-${r.fecha.slice(8, 10)}${r.fecha.slice(5, 7)}${r.fecha.slice(2, 4)}-${j + 1}`, color_etiqueta: colores[(i + j) % 5], retenido: i === 2 && j === 2,
        fecha_caducidad: dia(d + 20 + j * 5), created_at: `${r.fecha}T15:0${j}:00Z` };
      lotes.push(l);
      movimientos.push({ id: uid('mv', movimientos.length), tipo: 'entrada', lote_id: l.id, cantidad: cant, fecha: l.created_at });
    });
  });
  const plan = (d, r, b, est) => { const p = { id: uid('pl', planes.length), fecha: dia(d), receta_id: recetas[r].id, batches_planeados: b, batches_realizados: null, estatus_abastecimiento: est, creado_por: usuarios[0].id, created_at: `${dia(d - 1)}T20:00:00Z` }; planes.push(p); return p; };
  const asig = (p, m, l, bi, bf, cant, est, cono = null, conf = null) => asignaciones.push({ id: uid('a', asignaciones.length), plan_id: p.id, materia_prima_id: materias[m].id, lote_id: lotes[l].id, batch_inicio: bi, batch_fin: bf,
    cantidad_asignada: cant, cono_id: cono, cantidad_confirmada: conf, cono_verificado: conf === null ? null : true, estatus: est, confirmado_por: conf === null ? null : usuarios[1].id, fecha_confirmacion: null, created_at: `${p.fecha}T08:00:0${asignaciones.length % 10}Z` });
  const p1 = plan(-1, 0, 4, 'Completo'); asig(p1, 1, 0, 1, 4, 48, 'Confirmado', conos[0].id, 48); asig(p1, 2, 1, 1, 4, 16, 'Con discrepancia', conos[1].id, 14); asig(p1, 4, 2, 1, 4, 10, 'No verificada');
  const p2 = plan(0, 1, 6, 'Incompleto'); asig(p2, 0, 3, 1, 6, 90, 'Pendiente', conos[2].id); asig(p2, 2, 6, 1, 6, 18, 'Borrador'); asig(p2, 4, 2, 1, 4, 22, 'Borrador');
  const p3 = plan(0, 0, 3, 'Completo'); asig(p3, 1, 4, 1, 3, 36, 'Borrador'); asig(p3, 2, 1, 1, 3, 12, 'Borrador'); asig(p3, 4, 5, 1, 3, 7.5, 'Borrador');
  const p4 = plan(-2, 1, 4, 'Completo con excepción'); asig(p4, 0, 0, 1, 3, 40, 'No verificada');
  const p5 = plan(-3, 0, 2, 'Incompleto'); asig(p5, 1, 0, 1, 1, 12, 'No verificada');
  plan(1, 1, 5, 'Sin generar');
  asignaciones.filter((a) => a.estatus !== 'Borrador' && a.estatus !== 'Cancelado').forEach((a) => movimientos.push({ id: uid('mv', movimientos.length), tipo: 'salida', lote_id: a.lote_id, cantidad: a.cantidad_asignada, fecha: `${hoy}T09:00:00Z` }));
  mermas.push({ id: uid('mr', 0), lote_id: lotes[1].id, cantidad: 2, motivo: 'Daño en el empaque o producto', fecha: dia(-2), registrado_por: usuarios[0].id, created_at: `${dia(-2)}T10:00:00Z` });
  movimientos.push({ id: uid('mv', 900), tipo: 'merma', lote_id: lotes[1].id, cantidad: 2, fecha: `${dia(-2)}T10:00:00Z` });
  reingresos.push({ id: uid('ri', 0), lote_id: lotes[1].id, cantidad: 2, motivo: 'Sobró del batch', fecha: dia(-1), registrado_por: usuarios[0].id, created_at: `${dia(-1)}T18:00:00Z` });
  movimientos.push({ id: uid('mv', 901), tipo: 'reingreso', lote_id: lotes[1].id, cantidad: 2, fecha: `${dia(-1)}T18:00:00Z` });

  const disponible = () => lotes.map((l) => {
    const s = (t) => movimientos.filter((m) => m.lote_id === l.id && m.tipo === t).reduce((x, m) => x + m.cantidad, 0);
    return { lote_id: l.id, materia_prima_id: l.materia_prima_id, disponible: l.cantidad_recibida + s('reingreso') - s('salida') - s('merma') };
  });
  const byId = (arr, id) => arr.find((x) => x.id === id);
  const TABLAS = {
    usuarios_traz: () => usuarios, materias_traz: () => materias, proveedores_traz: () => proveedores, conos_traz: () => conos, cortes_traz: () => cortes,
    recetas_traz: () => recetas.map((r) => ({ ...r, detalle: detalle.filter((d) => d.receta_id === r.id) })),
    recepciones_traz: () => recepciones.map((r) => ({ ...r, lotes: lotes.filter((l) => l.recepcion_id === r.id) })),
    lotes_traz: () => lotes.map((l) => ({ ...l, recepcion: byId(recepciones, l.recepcion_id) })),
    movimientos_traz: () => movimientos, mermas_traz: () => mermas, reingresos_traz: () => reingresos,
    planes_traz: () => planes.map((p) => ({ ...p, asignaciones: asignaciones.filter((a) => a.plan_id === p.id) })),
    asignaciones_traz: () => asignaciones.map((a) => ({ ...a, lote: byId(lotes, a.lote_id), plan: byId(planes, a.plan_id) })),
    disponible_lote_traz: disponible,
    disponible_real_lote_traz: () => disponible().map((d) => { const r = asignaciones.filter((a) => a.lote_id === d.lote_id && a.estatus === 'Borrador').reduce((s, a) => s + a.cantidad_asignada, 0); return { ...d, disponible_bruto: d.disponible, reservado_borrador: r, disponible_real: d.disponible - r }; }),
    bitacora_traz: () => [{ id: 1, tabla: 'planes_traz', registro_id: planes[1].id, accion: 'UPDATE', cambios: { batches_planeados: [5, 6] }, usuario_id: usuarios[0].id, usuario_nombre: usuarios[0].nombre, created_at: new Date().toISOString() },
      { id: 2, tabla: 'lotes_traz', registro_id: lotes[8].lote_interno, accion: 'UPDATE', cambios: { retenido: [false, true] }, usuario_id: usuarios[0].id, usuario_nombre: usuarios[0].nombre, created_at: new Date(Date.now() - 3600e3).toISOString() }],
  };
  const val = (row, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), row);
  function consulta(tabla) {
    const f = []; let orden = [], lim = null, rango = null, cuenta = false, head = false, uno = 0;
    const q = {
      select: (_s, o) => { if (o?.count) cuenta = true; if (o?.head) head = true; return q; },
      eq: (c, v) => (f.push((r) => String(val(r, c)) === String(v)), q), neq: (c, v) => (f.push((r) => String(val(r, c)) !== String(v)), q),
      gt: (c, v) => (f.push((r) => Number(val(r, c)) > Number(v)), q), gte: (c, v) => (f.push((r) => String(val(r, c)) >= String(v)), q), lte: (c, v) => (f.push((r) => String(val(r, c)) <= String(v)), q),
      in: (c, v) => (f.push((r) => v.includes(val(r, c))), q), not: (c, _op, _v) => (f.push((r) => val(r, c) !== null && val(r, c) !== undefined), q), or: () => q, ilike: () => q,
      order: (c, o) => (orden.push([c, o?.ascending !== false]), q), limit: (n) => (lim = n, q), range: (a, b) => (rango = [a, b], q),
      single: () => (uno = 1, q), maybeSingle: () => (uno = 2, q),
      insert: () => Promise.resolve({ data: null, error: null }), update: () => ({ eq: () => Promise.resolve({ data: null, error: null }) }),
      then: (ok, mal) => {
        try {
          let rows = (TABLAS[tabla]?.() || []).filter((r) => f.every((fn) => fn(r)));
          orden.slice().reverse().forEach(([c, asc]) => rows.sort((a, b) => (String(val(a, c)) < String(val(b, c)) ? -1 : String(val(a, c)) > String(val(b, c)) ? 1 : 0) * (asc ? 1 : -1)));
          const total = rows.length;
          if (rango) rows = rows.slice(rango[0], rango[1] + 1); else if (lim) rows = rows.slice(0, lim);
          const res = { data: head ? null : uno ? (rows[0] || null) : rows, error: null, count: cuenta ? total : null };
          return Promise.resolve(res).then(ok, mal);
        } catch (e) { return Promise.reject(e).then(ok, mal); }
      },
    };
    return q;
  }
  sb.from = (t) => consulta(t);
  sb.rpc = function (fn) { return rpcSim.apply(null, arguments); };
  const rpcSim = function (fn) {
    if (fn === 'perfil_traz') return Promise.resolve({ data: [yo], error: null });
    if (fn === 'estado_cuentas_traz') return Promise.resolve({ data: usuarios.map((u) => ({ id: u.id, tiene_cuenta: true, ultimo_acceso: new Date().toISOString() })), error: null });
    if (fn === 'fotos_precargadas_traz') return Promise.resolve({ data: [], error: null });
    if (fn === 'registrar_corte_traz') { const p = arguments[1]; const a = asignaciones.find((x) => x.id === p.p_asignacion_id); const otros = cortes.filter((c) => c.asignacion_id === a.id && c.batch !== p.p_batch).reduce((s, c) => s + c.cantidad, 0);
      if (otros + p.p_cantidad > a.cantidad_asignada + 0.0001) return Promise.resolve({ data: null, error: { message: `No alcanza: el cono/lote trae ${a.cantidad_asignada} Kg, ya se registraron ${otros} Kg.` } });
      const ex = cortes.find((c) => c.asignacion_id === a.id && c.batch === p.p_batch); if (ex) ex.cantidad = p.p_cantidad; else cortes.push({ id: uid('ct', cortes.length + 1), asignacion_id: a.id, batch: p.p_batch, cantidad: p.p_cantidad }); return Promise.resolve({ data: null, error: null }); }
    if (fn === 'eliminar_corte_traz') { const i = cortes.findIndex((c) => c.id === arguments[1].p_corte_id); if (i >= 0) cortes.splice(i, 1); return Promise.resolve({ data: null, error: null }); }
    console.info('[simulado] rpc', fn);
    return Promise.resolve({ data: null, error: null });
  };
  sb.channel = () => ({ on() { return this; }, subscribe() { return this; } });
  sb.removeChannel = () => {};
  const session = { access_token: 'x', user: { id: uid('auth', 1), email: yo.correo, last_sign_in_at: new Date().toISOString() } };
  sb.auth.getSession = () => Promise.resolve({ data: { session }, error: null });
  setTimeout(() => sb.auth._notifyAllSubscribers('SIGNED_IN', session), 50);
})();
