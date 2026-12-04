// =====================================================================
// Preguntas frecuentes (centro de ayuda), con el diseño de Ruta de calidad:
// buscador, preguntas por tema, guía de cada módulo con sus procedimientos y
// tutorial ilustrado de instalación (Android, iPhone o iPad y computadora).
// Si cambia un flujo de la aplicación, actualiza aquí la respuesta.
// =====================================================================
import { esc, icon, refreshIcons, APP_VERSION, emoji, toast, errMsg } from '../core.js';
// Ilustración de cada tema y plataforma (public/emoji)
const ILUS_TEMA = { inicio: 'cohete', inventario: 'n_lotes', recepciones: 'recepcion', plan: 'abastecimiento', calidad: 'calidad', asignaciones: 'supervision',
  ajustes: 'k_stock', administracion: 'n_usuarios', uso: 'monitor', android: 'celular', ios: 'tableta', pc: 'monitor' };

// ---------------- Contenido ----------------
// Formato de las respuestas: párrafos separados por \n, viñetas con «- » y **negritas**.
// Las preguntas vienen de la v1 de Trazabilidad (todas se conservan) más las del ecosistema Pet's Table.
const TEMAS = [
  { id: 'inicio', titulo: 'Primeros pasos', preguntas: [
    ['¿Qué es Trazabilidad de materia prima?', 'Es el sistema de Producción que sigue cada lote de materia prima desde que llega al almacén hasta el batch de producción donde se usó: recepciones, lotes internos, inventario, plan de producción, abastecimiento por FIFO, confirmación del supervisor, conos, mermas y reingresos.'],
    ['¿Cómo entro?', 'Con tu correo corporativo **@petstable.mx** y la misma contraseña de las demás aplicaciones de Pet\'s Table, o con **Continuar con Google**. También puedes abrirla desde el portal Pet\'s Table, en el área de Producción.'],
    ['No tengo acceso, ¿qué hago?', 'Pide a un administrador que te dé de alta en **Usuarios** con tu rol (Almacén, Supervisor o Consulta).'],
    ['¿Los datos se actualizan solos?', 'Sí. Plan de producción, abastecimiento, asignaciones, corte de cárnicos e inventario se actualizan en vivo: si Almacén confirma un insumo, en planta se ve sin recargar, y al revés.'],
  ] },
  { id: 'inventario', titulo: 'Inventario y lotes', preguntas: [
    ['¿Cuál es la diferencia entre «Inventario global» e «Inventario por lote»?', '**Inventario global** (en el Panel) suma todos los lotes de cada materia prima en un solo número. **Inventario por lote** muestra cada lote por separado: es la vista que de verdad importa para trazabilidad, porque cada lote tiene su propio origen, fecha de recepción y disponible.'],
    ['¿Qué pasa cuando un lote llega a cero?', 'Deja de aparecer en Inventario por lote y se va a **Históricos**. No se borra nunca: todo su historial de movimientos (entradas, salidas, mermas, reingresos) sigue disponible.'],
    ['¿Se puede hacer un reingreso a un lote que ya está en cero?', 'Sí. Un reingreso puede regresarle cantidad a cualquier lote, incluido uno en cero; vuelve a aparecer en Inventario por lote en cuanto tiene disponible de nuevo. El formulario marca con ⚠️ los lotes sin movimiento en más de 2 días, como aviso: no lo bloquea, porque puede ser una devolución legítima aunque tardía.'],
    ['¿Qué es el lote interno y cómo se genera?', 'Es un código único que la base genera sola al registrar cada lote: código de materia prima + código de proveedor + fecha (DDMMAA) + consecutivo del día para esa combinación. Ejemplo: **CRC-BAC-190826-1**. Es el identificador propio de la empresa, distinto del lote que trae el proveedor; los dos se guardan por separado.'],
    ['¿Qué es «Históricos» y en qué se diferencia de «Inventario por lote»?', 'Inventario por lote solo muestra lotes que todavía tienen disponible. En cuanto un lote llega exactamente a cero, se va a Históricos: mismo detalle completo (lote interno, proveedor, fecha, cantidad recibida), solo que ya no ocupa espacio entre los lotes activos.'],
  ] },
  { id: 'recepciones', titulo: 'Recepciones', preguntas: [
    ['¿Quién puede registrar una recepción?', 'Los usuarios con rol **Almacén** o **Administrador**.'],
    ['¿Una recepción puede traer varios lotes de golpe?', 'Sí, es el caso normal cuando un proveedor entrega varias tarimas distintas en una sola entrega. Cada lote dentro de esa recepción es una fila independiente, con su propio lote interno y su propio consecutivo del día.'],
    ['¿Se puede editar una recepción ya registrada?', 'Sí, con un candado importante: solo si ninguno de sus lotes ha tenido movimiento todavía (ni una salida, ni una merma, ni una asignación). En cuanto un lote empieza a usarse, la recepción que lo originó queda fija. Si cambias el proveedor, el lote interno de cada lote se regenera con el nuevo código.'],
    ['¿Qué es la etiqueta de color de un lote?', 'Es la etiqueta física que se le pega a cada lote al recibirlo (rojo, azul, verde, amarillo, naranja, morado, negro o café), para identificarlo a simple vista en el almacén. Se elige al registrar la recepción y viaja con el lote a donde se use: aparece también en Abastecimiento y Asignaciones.'],
    ['¿La fecha de caducidad es obligatoria?', 'Sí. El FIFO usa primero el lote que caduca antes, así que cada lote necesita su fecha de caducidad.'],
  ] },
  { id: 'plan', titulo: 'Plan de producción y abastecimiento', preguntas: [
    ['¿Cómo se genera el abastecimiento? ¿Hay que darle a algún botón?', 'La primera vez sí: crear el plan no genera nada solo. En Abastecimiento aparece como **Sin generar** hasta que Almacén presiona **Generar ahora** (o **Generar abastecimiento**), y ahí corre el FIFO y se crean las asignaciones. Después de esa primera vez, todo reajuste (un faltante en confirmación, un cambio de batches) vuelve a correr solo.'],
    ['¿Se puede modificar la cantidad que se le asigna a un lote antes de que se confirme?', 'Sí, desde Abastecimiento con **Editar** en cada línea de lote (solo Almacén y solo mientras esté sin confirmar). Se puede subir la cantidad (por ejemplo, un colchón por pérdida de peso) o bajarla, y elegir el cono. Editar no cambia el lote: para otro lote usa **Eliminar** y **Añadir lote**. El sistema no deja subir más allá de lo que ese lote tiene disponible de verdad, considerando lo que ya reservan otros planes pendientes; la ventana muestra ese máximo.'],
    ['¿Cómo quito un lote que el sistema propuso o agrego uno que el FIFO no eligió?', 'Con **Eliminar** y **Añadir lote** en Abastecimiento (solo Almacén). Eliminar cancela la fila propuesta y el insumo vuelve a quedar como faltante; si tenía cono, se libera. Añadir lote deja elegir a mano cualquier lote con disponible, aunque el insumo ya esté cubierto o confirmado. El lote agregado queda sin confirmar hasta que Almacén lo confirme.'],
    ['¿Qué es el colchón?', 'Es la cantidad extra que Almacén decide mandar por encima de lo que pide la receta, para cubrir mermas por descongelación u otras pérdidas normales. En Asignaciones se ve como diferencia contra la teórica; en Corte de cárnicos sí se puede registrar, porque es material que realmente llegó a planta.'],
    ['En Asignaciones veo «Teórica», «Abastecida» y a veces «Colchón adicional», ¿qué es cada una?', '**Teórica** es lo que pide la receta, sin extras. **Abastecida** es lo que Almacén mandó de ese lote. **Colchón adicional** solo aparece cuando hay diferencia y muestra cuánto de más se mandó.'],
    ['¿Qué significa que un plan quede «Incompleto»?', 'Que no había suficiente inventario disponible de alguna materia prima para cubrir todos los batches planeados al generar el abastecimiento.'],
    ['¿Qué es «Completo con excepción»?', 'Un plan que sí se produjo aunque el abastecimiento por receta quedó incompleto, porque en planta se usó más de una materia prima y menos de otra. Almacén o un Administrador lo cierra con **Cerrar con excepción** en Abastecimiento (solo planes de hoy o anteriores, sin propuestas por confirmar). Sale de las alertas y ya no se le surte más material.'],
    ['¿Un plan incompleto se completa solo cuando llega más materia prima?', 'Sí, pero solo si la fecha del plan todavía no ha pasado. Si llega materia prima el día 21 y el plan era para el día 19, ese reajuste automático ya no toca ese plan.'],
    ['¿Se puede generar el abastecimiento de un plan cuya fecha ya pasó?', 'Sí. **Generar ahora** funciona para fechas pasadas: el sistema pide confirmar, pero lo genera igual. El candado de fecha solo aplica a los reajustes automáticos.'],
    ['Si un plan quedó vencido e incompleto, ¿qué se hace?', 'Se corrige a mano: Almacén edita los batches planeados para que reflejen lo que de verdad se alcanzó a producir.'],
    ['¿Se puede editar o borrar un plan ya creado?', 'Editar los batches sí, en cualquier momento: si sube, el sistema busca más inventario; si baja, cancela lo que ya no hace falta (nunca lo confirmado) y recorta la fila que quede a la mitad. Borrar el plan solo si ninguna de sus asignaciones está confirmada.'],
    ['¿El FIFO siempre usa primero el lote más viejo?', 'Usa primero el lote que **caduca antes** (y, con la misma caducidad, el que llegó primero), entre los lotes que no estén retenidos por calidad. Si un lote no alcanza para todos los batches, cubre los primeros y el siguiente entra para los últimos.'],
    ['¿Qué pasa si un lote no alcanza para completar un batch entero?', 'La asignación de ese lote termina justo donde se acaba su cantidad (aunque sea a la mitad de un batch) y se genera otra asignación con el siguiente lote por FIFO para completar exactamente lo que falta.'],
    ['¿Cuándo baja el inventario: al generar o al confirmar?', 'Al confirmar. Generar (o agregar o editar un lote) solo reserva la cantidad como propuesta **sin confirmar**; esa reserva se descuenta de lo que ven otros planes. La salida real ocurre cuando Almacén confirma el insumo (o **Confirmar todo**) y la asignación pasa a **Pendiente** para el supervisor.'],
    ['¿Hay un botón para confirmar todos los insumos de un plan?', 'Sí: **Confirmar este insumo** confirma solo esa materia prima y **Confirmar todo** (arriba del plan) confirma de una vez todo lo que siga sin confirmar.'],
    ['¿Cómo sé si un insumo ya está confirmado?', 'Por la etiqueta junto al nombre: morada **Sin confirmar** mientras tenga algún lote pendiente de confirmar, verde **Confirmado** cuando ya no le queda ninguno.'],
    ['Si Almacén reduce los batches después de generado, ¿qué pasa con lo reservado?', 'Se libera solo como reingreso, sin hacer nada manual.'],
    ['¿Se puede reducir un plan por debajo de lo ya confirmado?', 'No, el sistema lo rechaza. Si de diez batches ya se confirmaron cinco, lo más bajo es cinco.'],
    ['Lleno el plan de mañana hoy en la noche, ¿funciona igual?', 'Sí. Un plan puede tener cualquier fecha, incluida una futura. El abastecimiento se calcula contra el inventario que existe al generarlo.'],
    ['¿Se puede descargar el abastecimiento en PDF?', 'Sí, con **PDF** en el encabezado de cada plan dentro de Abastecimiento: un resumen por materia prima (necesario, cubierto, estatus) y un detalle por lote (lote interno, lote de proveedor, proveedor, etiqueta con su color, cono, cantidad y estatus).'],
  ] },
  { id: 'calidad', titulo: 'Calidad', preguntas: [
    ['¿Qué pasa si Calidad retiene un lote?', 'Almacén lo marca como **Retenido** en Inventario por lote. Mientras lo esté, el lote queda fuera del FIFO: no se considera al generar ni reabastecer ningún plan. Cuando Calidad lo libera, Almacén lo marca **Liberar** y vuelve a estar disponible.'],
  ] },
  { id: 'asignaciones', titulo: 'Asignaciones y corte de cárnicos', preguntas: [
    ['¿Qué muestra Asignaciones?', 'Lo que Almacén ya surtió, plan por plan: materia prima, lote interno y del proveedor, etiqueta, cono (o «No aplica»), batches que cubre, cantidad teórica según la receta y cantidad abastecida. Es teórico: reparte lo surtido entre los batches. Desde el 1/12/2026 ya no lleva confirmación del supervisor.'],
    ['¿Qué es el Corte de cárnicos?', 'Es lo real del acondicionamiento: de cada cono (lote) de cárnicos que Almacén surtió, se registra cuánto se usó en cada batch. Lo registran Supervisor, Almacén o un Administrador con **Registrar batch**. Solo aparecen las materias primas marcadas como cárnicas en Catálogos.'],
    ['¿Por qué no me deja registrar más batches de un cono?', 'Por el candado: lo registrado de un cono nunca puede pasar de lo que se surtió en él. Si un cono trae 300 kg y cada batch usa 150 kg, solo alcanza para 2 batches. Si te equivocaste, quita el batch con la ✕ o vuelve a registrarlo con la cantidad correcta.'],
    ['¿Para qué sirve el cono?', 'Es la identificación física de cada tarima surtida: Almacén elige el cono en Abastecimiento y en planta se usa para registrar el corte de cárnicos. Si el lote no lleva cono, aparece «No aplica».'],
    ['¿Puedo cambiar el cono de un abastecimiento ya surtido o de días pasados?', 'Sí. En Abastecimiento, cada lote ya surtido tiene **Cambiar cono** (Almacén o Administrador). Solo cambia el número de cono o lo deja en «No aplica»; la cantidad y el inventario no se tocan. Para planes de hoy y de ayer solo se ofrecen conos libres o que ya lleva ese mismo plan. Corte de cárnicos solo muestra los lotes que llevan cono.'],
    ['¿Un cono puede llevar varios lotes?', 'Sí, dentro del mismo plan: al elegir el cono aparece marcado «ya en este plan». Lo que no se puede es usar el mismo cono en otro plan de hoy o de ayer. El cono se libera cuando ya ningún lote lo usa.'],
    ['¿El supervisor puede cambiar cuántos batches tiene el plan?', 'No. Solo Almacén, desde Plan de producción.'],
  ] },
  { id: 'ajustes', titulo: 'Mermas y reingresos', preguntas: [
    ['¿Qué diferencia hay entre una merma y un reingreso?', '**Merma** es material que se pierde dentro del almacén (caducidad, daño, contaminación): resta del inventario para siempre. **Reingreso** es material que salió hacia producción y regresó sin usarse: suma de vuelta.'],
    ['¿Se puede registrar una merma mayor a lo disponible?', 'No, la base la rechaza: ningún lote queda en números negativos.'],
  ] },
  { id: 'administracion', titulo: 'Roles, permisos y catálogos', preguntas: [
    ['¿Quién puede hacer qué?', '- **Almacén**: recepciones, mermas, reingresos, plan de producción, conos, proveedores, materias primas, todo Abastecimiento y el corte de cárnicos.\n- **Supervisor**: registrar el corte de cárnicos.\n- **Administrador**: recepciones, corte de cárnicos, usuarios y bitácora.\n- **Todos**: crear y editar recetas y consultar todas las vistas.'],
    ['¿Los cambios a una receta afectan planes ya hechos?', 'No. Solo a los planes que se generen después. Las asignaciones ya generadas conservan su cantidad.'],
    ['¿Se puede editar un proveedor o una materia prima ya creados?', 'Sí, en **Catálogos** (solo Almacén): nombre y código. La unidad de medida de una materia prima no cambia una vez creada, para no dejar inconsistente el historial.'],
    ['Si cambio el código de una materia prima o un proveedor, ¿cambian los lotes que ya existen?', 'No. El lote interno se arma una sola vez, al crear el lote. El código nuevo solo afecta a los lotes que se registren después.'],
    ['¿Dónde veo quién hizo un cambio?', 'Los administradores lo ven en **Bitácora**: altas, cambios y confirmaciones con quién y cuándo.'],
  ] },
  { id: 'uso', titulo: 'Uso del sitio', preguntas: [
    ['¿Los menús desplegables con buscador se pueden usar sin mouse?', 'Sí: con las flechas arriba y abajo te mueves entre las opciones y Enter elige la marcada. Desde el botón del menú, Enter o las flechas lo abren.'],
  ] },
];

// Guía de módulos: procedimientos paso a paso
const GUIA = [
  { t: 'Panel', sub: 'Vista general', ilus: 'n_panel', intro: 'Indicadores del día, alertas de inventario e inventario global.', pasos: ['Toca un indicador para ir a su detalle.', 'Revisa las alertas: planes incompletos y materias sin inventario.', 'Busca una materia prima en el inventario global.'] },
  { t: 'Recepciones', sub: 'Entradas al almacén', ilus: 'recepcion', intro: 'Cada entrega del proveedor con sus lotes.', pasos: ['Toca **Nueva recepción** o el botón flotante **+** (Almacén o Administrador).', 'Elige fecha y proveedor y agrega un renglón por lote: materia prima, lote del proveedor, cantidad, etiqueta y caducidad.', 'Guarda: cada lote recibe su lote interno.'] },
  { t: 'Plan de producción', sub: 'Qué se produce', ilus: 'receta', intro: 'Receta, batches y fecha de cada producción.', pasos: ['Toca **Nuevo plan** (Almacén).', 'Edita los batches si cambia lo planeado.', 'Abre su abastecimiento con el ícono de la caja.'] },
  { t: 'Abastecimiento', sub: 'FIFO por batch', ilus: 'abastecimiento', intro: 'Lo que necesita cada plan contra lo que cubrió el FIFO.', pasos: ['Toca **Generar ahora** en un plan sin generar.', 'Revisa las propuestas: edita, elimina o añade lotes y elige conos.', 'Confirma cada insumo o **Confirmar todo**; descarga el **PDF** si lo necesitas.'] },
  { t: 'Asignaciones', sub: 'Lo surtido por batch', ilus: 'supervision', intro: 'Qué lote y cono cubre qué batches, teórico contra abastecido.', pasos: ['Elige el rango de fechas.', 'Abre el plan para ver cada lote con sus batches.'] },
  { t: 'Corte de cárnicos', sub: 'Lo real en planta', ilus: 'acond_carnicos', intro: 'Cuánto de cada cono se usó en cada batch.', pasos: ['Abre el plan del día.', 'En cada cono toca **Registrar batch**, elige el batch y escribe la cantidad.', 'El sistema no deja pasar de lo surtido en el cono.'] },
  { t: 'Inventario por lote', sub: 'Disponible y calidad', ilus: 'n_lotes', intro: 'Cada lote con disponible e Históricos de los agotados.', pasos: ['Busca por materia prima, lote o proveedor.', 'Almacén retiene o libera lotes por calidad.'] },
  { t: 'Mermas y reingresos', sub: 'Ajustes de inventario', ilus: 'k_stock', intro: 'Pérdidas en el almacén y regresos de producción.', pasos: ['Toca **Nueva merma** o **Nuevo reingreso** (Almacén).', 'Elige materia prima, lote, cantidad, motivo y fecha.'] },
  { t: 'Catálogos y conos', sub: 'Datos base', ilus: 'n_catalogos', intro: 'Materias primas, proveedores, recetas y conos.', pasos: ['Almacén da de alta y edita materias primas, proveedores y conos.', 'Cualquier usuario crea y edita recetas.'] },
];

// ---------------- Instalación (ilustraciones propias) ----------------
const C = { navy: '#0B1E2D', navy2: '#1D4260', orange: '#f58020', orangeSoft: '#FED7AA', turq: '#0FA3A6', bg: '#F4F7FA', line: '#D5DEE6', muted: '#8A99A8', txt: '#1F2D3A', white: '#FFFFFF' };
const URL_APP = location.host || 'trazabilidad-petstable.vercel.app';
const appIcon = () => document.querySelector('img.app-icon')?.src || '';

const T = (x, y, s, size = 9, fill = C.txt, weight = 400, anchor = 'start') =>
  `<text x="${x}" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
const anillo = (cx, cy, r = 13) => `<circle cx="${cx}" cy="${cy}" r="${r + 7}" fill="${C.orange}" opacity=".16"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.orange}" stroke-width="3"/>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 240 300" width="240" height="300">${body}</svg>`;
// Teléfono con pantalla (x 51–189, y 16–284)
const telefono = (pantalla) => svg(`<rect x="44" y="6" width="152" height="288" rx="26" fill="${C.navy}"/><rect x="51" y="16" width="138" height="268" rx="18" fill="${C.bg}"/>
  <rect x="100" y="21" width="40" height="7" rx="3.5" fill="${C.navy}"/>${pantalla}`);
// Página de la app simulada dentro de la pantalla
const paginaApp = (y0 = 50, y1 = 244) => `<rect x="58" y="${y0}" width="124" height="22" rx="6" fill="${C.white}"/>
  <rect x="64" y="${y0 + 5}" width="12" height="12" rx="3" fill="${C.orange}"/>${T(81, y0 + 14.5, 'Trazabilidad', 8, C.navy, 700)}
  ${[0, 1, 2].map((i) => `<rect x="58" y="${y0 + 30 + i * 34}" width="124" height="27" rx="6" fill="${C.white}"/><rect x="64" y="${y0 + 37 + i * 34}" width="13" height="13" rx="4" fill="${[C.turq, C.orange, '#15985C'][i]}" opacity=".85"/>
    <rect x="82" y="${y0 + 38 + i * 34}" width="${70 - i * 12}" height="4" rx="2" fill="${C.line}"/><rect x="82" y="${y0 + 46 + i * 34}" width="${44 + i * 8}" height="4" rx="2" fill="${C.line}"/>`).join('')}
  <rect x="58" y="${y0 + 134}" width="124" height="${Math.max(0, y1 - y0 - 140)}" rx="6" fill="${C.white}"/>`;
const pantallaInicio = (resaltar = true) => `${[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => (r === 1 && c === 2 ? '' : `<rect x="${62 + c * 31}" y="${46 + r * 42}" width="22" height="22" rx="6" fill="${['#C9D6E2', '#B9E5E5', '#F8D8BC', '#D4D1F0'][(r + c) % 4]}"/>`)).join('')).join('')}
  <image x="124" y="88" width="22" height="22" href="${appIcon()}" xlink:href="${appIcon()}" preserveAspectRatio="xMidYMid slice"/>
  ${T(135, 119, 'Trazabilidad', 6.5, C.txt, 700, 'middle')}${resaltar ? anillo(135, 99, 16) : ''}
  <rect x="64" y="252" width="112" height="22" rx="11" fill="${C.white}" opacity=".85"/>`;
const hojaMenu = (y, filas, marcada, titulo = '') => `<rect x="51" y="16" width="138" height="268" rx="18" fill="${C.navy}" opacity=".35"/>
  <rect x="55" y="${y}" width="130" height="${284 - y - 6}" rx="12" fill="${C.white}"/>${titulo ? T(120, y + 16, titulo, 8, C.muted, 700, 'middle') : ''}
  ${filas.map((f, i) => {
    const yy = y + (titulo ? 26 : 10) + i * 24, on = i === marcada;
    return `${on ? `<rect x="59" y="${yy - 2}" width="122" height="22" rx="6" fill="${C.orangeSoft}" stroke="${C.orange}" stroke-width="1.6"/>` : `<line x1="63" y1="${yy + 21}" x2="177" y2="${yy + 21}" stroke="${C.line}"/>`}
      ${T(66, yy + 13, f, 7.4, on ? C.navy : C.txt, on ? 700 : 400)}<rect x="164" y="${yy + 4}" width="11" height="11" rx="3" fill="none" stroke="${on ? C.orange : C.muted}" stroke-width="1.4"/>`;
  }).join('')}`;
// Monitor con navegador (pantalla x 16–224, y 56–192)
const monitor = (contenido) => svg(`<rect x="10" y="48" width="220" height="152" rx="9" fill="${C.navy}"/><rect x="16" y="54" width="208" height="138" rx="4" fill="${C.bg}"/>
  <rect x="106" y="200" width="28" height="26" fill="${C.navy2}"/><rect x="78" y="226" width="84" height="7" rx="3.5" fill="${C.navy}"/>${contenido}`);
const barraNavegador = (instalar = false) => `<rect x="16" y="54" width="208" height="13" fill="#E3E9EF"/><rect x="22" y="57" width="46" height="10" rx="3" fill="${C.white}"/>${T(27, 64.5, 'Trazabilidad', 5.5, C.txt, 700)}
  <rect x="16" y="67" width="208" height="15" fill="${C.white}"/><rect x="40" y="70" width="160" height="10" rx="5" fill="${C.bg}"/>${T(48, 77.4, URL_APP, 5.6, C.muted)}
  <g transform="translate(184 70.5)"><rect x="0" y="0" width="11" height="8" rx="1.5" fill="none" stroke="${C.navy}" stroke-width="1.1"/><path d="M5.5 1.6v4M3.7 4l1.8 1.8L7.3 4" stroke="${C.navy}" stroke-width="1.1" fill="none"/></g>
  ${T(208, 77.6, '⋮', 8, C.txt, 700)}${instalar ? anillo(189.5, 74.5, 9) : ''}`;
const paginaPC = (y0 = 86) => `<rect x="22" y="${y0}" width="38" height="${188 - y0}" rx="3" fill="${C.navy}"/><rect x="27" y="${y0 + 6}" width="10" height="10" rx="2.5" fill="${C.orange}"/>
  ${[0, 1, 2, 3].map((i) => `<rect x="27" y="${y0 + 24 + i * 11}" width="26" height="4" rx="2" fill="#2E4A63"/>`).join('')}
  ${[0, 1, 2, 3].map((i) => `<rect x="${66 + i * 38}" y="${y0 + 4}" width="34" height="22" rx="3" fill="${C.white}"/><rect x="${70 + i * 38}" y="${y0 + 9}" width="9" height="9" rx="2.5" fill="${[C.turq, C.orange, '#15985C', '#C42F37'][i]}" opacity=".85"/>`).join('')}
  <rect x="66" y="${y0 + 32}" width="148" height="${188 - y0 - 36}" rx="3" fill="${C.white}"/>`;

const INSTALAR = [
  { id: 'android', ico: 'smartphone', titulo: 'Celular Android', sub: 'Google Chrome', pasos: [
    ['Abre el menú', 'Entra a la aplicación desde **Chrome** y toca el botón de menú **⋮** en la esquina superior derecha.',
      () => telefono(`<rect x="51" y="30" width="138" height="16" fill="${C.white}"/><rect x="58" y="33" width="104" height="10" rx="5" fill="${C.bg}"/>${T(64, 40.5, URL_APP, 5.4, C.muted)}${T(176, 41.5, '⋮', 11, C.txt, 700, 'middle')}${anillo(176, 38, 9)}${paginaApp(52)}`)],
    ['Elige «Instalar aplicación»', 'En el menú toca **Instalar aplicación** (en algunos teléfonos dice **Agregar a pantalla principal**).',
      () => telefono(`${paginaApp(52)}<rect x="96" y="30" width="90" height="150" rx="8" fill="${C.white}" stroke="${C.line}"/>
        ${['Nueva pestaña', 'Historial', 'Descargas', 'Instalar aplicación', 'Compartir…', 'Configuración'].map((f, i) => (i === 3
          ? `<rect x="99" y="${36 + i * 23}" width="84" height="19" rx="5" fill="${C.orangeSoft}" stroke="${C.orange}" stroke-width="1.5"/>${T(104, 49 + i * 23, f, 7.4, C.navy, 700)}`
          : T(104, 49 + i * 23, f, 7.4))).join('')}`)],
    ['Confirma', 'Toca **Instalar** en la ventana de confirmación. El teléfono crea el ícono de **Trazabilidad**.',
      () => telefono(`${paginaApp(52)}<rect x="51" y="16" width="138" height="268" rx="18" fill="${C.navy}" opacity=".45"/>
        <rect x="60" y="104" width="120" height="92" rx="12" fill="${C.white}"/>${T(70, 122, '¿Instalar la app?', 9, C.navy, 700)}
        <image x="70" y="132" width="22" height="22" href="${appIcon()}" xlink:href="${appIcon()}"/>${T(98, 141, 'Trazabilidad', 8, C.txt, 700)}${T(98, 151, URL_APP.slice(0, 22) + '…', 5.4, C.muted)}
        ${T(110, 184, 'Cancelar', 8, C.turq, 700, 'middle')}<rect x="132" y="173" width="40" height="17" rx="8.5" fill="${C.turq}"/>${T(152, 184.5, 'Instalar', 8, C.white, 700, 'middle')}${anillo(152, 181.5, 12)}`)],
    ['¡Listo!', 'Abre **Trazabilidad** desde el ícono de tu pantalla de inicio, como cualquier otra aplicación.',
      () => telefono(pantallaInicio())],
  ] },
  { id: 'ios', ico: 'tablet-smartphone', titulo: 'iPhone o iPad', sub: 'Safari', pasos: [
    ['Toca «Compartir»', 'Abre la aplicación en **Safari** y toca el botón **Compartir** (el cuadro con la flecha hacia arriba) en la barra inferior.',
      () => telefono(`${paginaApp(36, 238)}<rect x="51" y="244" width="138" height="40" rx="0" fill="${C.white}"/><rect x="62" y="248" width="116" height="10" rx="5" fill="${C.bg}"/>${T(120, 255.5, URL_APP, 5.2, C.muted, 400, 'middle')}
        ${[72, 96, 144, 168].map((x) => `<rect x="${x - 4}" y="265" width="8" height="8" rx="2" fill="none" stroke="${C.turq}" stroke-width="1.3"/>`).join('')}
        <g transform="translate(114 262)"><rect x="0" y="4" width="12" height="11" rx="2" fill="none" stroke="#1A73E8" stroke-width="1.5"/><path d="M6 0v9M3 3l3-3 3 3" fill="none" stroke="#1A73E8" stroke-width="1.5"/></g>${anillo(120, 270, 11)}`)],
    ['«Agregar a pantalla de inicio»', 'Desliza las opciones hacia arriba y toca **Agregar a pantalla de inicio**.',
      () => telefono(`${paginaApp(36)}${hojaMenu(110, ['Copiar', 'Agregar a favoritos', 'Agregar a pantalla de inicio', 'Buscar en la página', 'Imprimir'], 2, URL_APP.slice(0, 24))}`)],
    ['Toca «Agregar»', 'Confirma el nombre **Trazabilidad** y toca **Agregar** en la esquina superior derecha.',
      () => telefono(`<rect x="51" y="30" width="138" height="22" fill="${C.white}"/>${T(60, 44.5, 'Cancelar', 7.5, '#1A73E8')}${T(120, 44.5, 'Agregar a inicio', 7.5, C.navy, 700, 'middle')}${T(181, 44.5, 'Agregar', 7.5, '#1A73E8', 700, 'end')}${anillo(168, 41.5, 11)}
        <rect x="58" y="62" width="124" height="44" rx="8" fill="${C.white}"/><image x="66" y="70" width="28" height="28" href="${appIcon()}" xlink:href="${appIcon()}"/>
        ${T(102, 82, 'Trazabilidad', 9, C.txt, 700)}<line x1="102" y1="86" x2="174" y2="86" stroke="${C.line}"/>${T(102, 97, URL_APP.slice(0, 21) + '…', 5.4, C.muted)}
        ${T(60, 122, 'Se agregará un ícono a tu pantalla de inicio', 6.4, C.muted)}${T(60, 131, 'para abrir rápidamente este sitio.', 6.4, C.muted)}`)],
    ['¡Listo!', 'Abre **Trazabilidad** desde el nuevo ícono. Se abre en pantalla completa, como una aplicación.',
      () => telefono(pantallaInicio())],
  ] },
  { id: 'pc', ico: 'monitor', titulo: 'Computadora', sub: 'Chrome o Microsoft Edge', pasos: [
    ['Busca el ícono de instalar', 'Abre la aplicación en **Chrome** o **Edge** y haz clic en el ícono de **Instalar** de la barra de direcciones (una pantalla con una flecha).',
      () => monitor(`${barraNavegador(true)}${paginaPC()}`)],
    ['Confirma la instalación', 'Haz clic en **Instalar**. En Edge también puedes usar el menú **⋯ → Aplicaciones → Instalar este sitio como aplicación**.',
      () => monitor(`${barraNavegador()}${paginaPC()}<rect x="112" y="84" width="104" height="58" rx="7" fill="${C.white}" stroke="${C.line}"/>
        ${T(120, 98, '¿Instalar la aplicación?', 7, C.navy, 700)}<image x="120" y="104" width="14" height="14" href="${appIcon()}" xlink:href="${appIcon()}"/>${T(139, 114, 'Trazabilidad', 6.5, C.txt, 700)}
        <rect x="146" y="124" width="30" height="12" rx="6" fill="${C.white}" stroke="${C.line}"/>${T(161, 132.4, 'Cancelar', 5.5, C.txt, 400, 'middle')}
        <rect x="180" y="124" width="30" height="12" rx="6" fill="#1A73E8"/>${T(195, 132.4, 'Instalar', 5.5, C.white, 700, 'middle')}${anillo(195, 130, 10)}`)],
    ['Se abre en su propia ventana', 'Trazabilidad se abre como aplicación, sin barra de direcciones. Usa el botón de **pantalla completa** si lo prefieres.',
      () => monitor(`<rect x="16" y="54" width="208" height="14" fill="${C.navy}"/><image x="20" y="56" width="10" height="10" href="${appIcon()}" xlink:href="${appIcon()}"/>${T(34, 63.8, 'Trazabilidad', 6, C.white, 700)}
        ${T(214, 64, '— ▢ ✕', 6, C.white, 400, 'end')}${paginaPC(72)}`)],
    ['Ánclala para tenerla a la mano', 'Haz clic derecho en el ícono de la barra de tareas y elige **Anclar a la barra de tareas**. También aparece en el menú Inicio.',
      () => monitor(`${paginaPC(60)}<rect x="16" y="178" width="208" height="14" fill="${C.navy2}"/>
        ${[0, 1, 2, 4].map((i) => `<rect x="${78 + i * 18}" y="181" width="9" height="9" rx="2" fill="#7F96AA"/>`).join('')}
        <image x="148" y="180" width="11" height="11" href="${appIcon()}" xlink:href="${appIcon()}"/>${anillo(153.5, 185.5, 9)}
        <rect x="120" y="140" width="96" height="34" rx="5" fill="${C.white}" stroke="${C.line}"/>${T(127, 153, 'Trazabilidad', 6.5, C.txt, 700)}
        <rect x="123" y="157" width="90" height="13" rx="3" fill="${C.orangeSoft}"/>${T(127, 166, 'Anclar a la barra de tareas', 6, C.navy, 700)}`)],
  ] },
];

// ---------------- Vista ----------------
let root;
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plano = (s) => s.replace(/\*\*/g, '');
function htmlRespuesta(txt) {
  const fmt = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let html = '', lista = [];
  const cerrar = () => { if (lista.length) { html += `<ul>${lista.map((l) => `<li>${fmt(l)}</li>`).join('')}</ul>`; lista = []; } };
  txt.split('\n').forEach((l) => { if (l.startsWith('- ')) lista.push(l.slice(2)); else { cerrar(); html += `<p>${fmt(l)}</p>`; } });
  cerrar();
  return html;
}
const totalPreguntas = TEMAS.reduce((s, t) => s + t.preguntas.length, 0);

export default {
  async render(el) {
    root = el;
    el.innerHTML = `
      <section class="faq-hero">
        <div class="faq-hero-txt">
          <div class="faq-hero-cab"><span class="eyebrow">Centro de ayuda</span>
          <h1>Preguntas frecuentes y guía de uso</h1>
          <p>Respuestas rápidas, procedimientos paso a paso y la guía completa.</p></div>
          <div class="faq-search">${icon('search')}<input type="search" id="faq-q" placeholder="Escribe tu duda, por ejemplo «FIFO» o «cono»" aria-label="Buscar en preguntas frecuentes" autocomplete="off"></div>
          <div class="faq-meta"><span>${icon('message-circle-question')} ${totalPreguntas} respuestas</span><span>${icon('layers')} ${TEMAS.length + 2} temas</span><span>${icon('info')} Versión ${esc(APP_VERSION)}</span></div>
        </div>
        <div class="faq-guia">
          <span class="faq-guia-ico">${emoji('libro')}</span>
          <b>Guía de usuario</b>
          <span>Cómo usar todo el sistema: inicio de sesión, recepciones, inventario, plan de producción, abastecimiento, asignaciones, corte de cárnicos, mermas y reingresos, catálogos e instalación. En PDF tamaño carta, lista para imprimir o compartir.</span>
          <div class="faq-guia-btns"><button type="button" class="btn primary" id="faq-pdf">${icon('download')} Descargar guía (PDF)</button>
            <button type="button" class="btn faq-guia-ver" data-ir="modulos">${icon('book-open')} Consultar en línea</button></div>
        </div>
      </section>
      <nav class="faq-chips" aria-label="Temas">
        ${TEMAS.map((t) => `<a href="#faq-${t.id}" class="faq-chip" data-sec="${t.id}">${emoji(ILUS_TEMA[t.id], 'sm')} ${esc(t.titulo)}</a>`).join('')}
        <a href="#faq-modulos" class="faq-chip" data-sec="modulos">${emoji('libro', 'sm')} Guía de módulos</a>
        <a href="#faq-instalar" class="faq-chip" data-sec="instalar">${emoji('celular', 'sm')} Instalar la aplicación</a>
      </nav>
      <div class="faq-body">
        <section class="faq-sec faq-modulos" id="faq-modulos" data-texto="${esc(norm(GUIA.map((m) => `${m.t} ${m.intro} ${m.pasos.join(' ')}`).join(' ').replace(/\*\*/g, '')))}">
          <h2><span class="faq-sec-ico">${emoji('libro')}</span>Guía de módulos<small>${GUIA.length} módulos · procedimientos paso a paso</small></h2>
          <div class="gm-grid">${GUIA.map((m) => `<details class="gm-card"><summary>${emoji(m.ilus)}<span><b>${esc(m.t)}</b><small>${esc(m.sub)}</small></span>${icon('chevron-down')}</summary>
            <p class="gm-intro">${esc(m.intro)}</p><ol class="gm-pasos">${m.pasos.map((p) => `<li>${esc(p).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`).join('')}</ol></details>`).join('')}</div>
        </section>
        ${TEMAS.map((t) => `<section class="faq-sec" id="faq-${t.id}">
          <h2><span class="faq-sec-ico">${emoji(ILUS_TEMA[t.id])}</span>${esc(t.titulo)}<small>${t.preguntas.length} preguntas</small></h2>
          <div class="faq-list">${t.preguntas.map(([q, a]) => `<details class="faq-item" data-texto="${esc(norm(`${q} ${plano(a)}`))}">
            <summary><span>${esc(q)}</span>${icon('chevron-down')}</summary><div class="faq-a">${htmlRespuesta(a)}</div></details>`).join('')}</div>
        </section>`).join('')}
        <p class="faq-vacio hidden" id="faq-vacio">${icon('search-x')} No encontramos preguntas con esa búsqueda. Prueba con otras palabras o consulta a un administrador.</p>
        <section class="faq-sec faq-instalar" id="faq-instalar" data-texto="${esc(norm('instalar aplicacion celular android iphone ipad computadora chrome safari edge pantalla de inicio'))}">
          <h2><span class="faq-sec-ico">${emoji('celular')}</span>Instalar la aplicación<small>Paso a paso</small></h2>
          <p class="faq-intro">Se abre desde su ícono, en pantalla completa, y se actualiza sola.</p>
          <div class="faq-tabs" role="tablist">${INSTALAR.map((p, i) => `<button role="tab" class="faq-tab ${i === 0 ? 'on' : ''}" data-plat="${p.id}" aria-selected="${i === 0}">${emoji(ILUS_TEMA[p.id])}<span><b>${esc(p.titulo)}</b><small>${esc(p.sub)}</small></span></button>`).join('')}</div>
          ${INSTALAR.map((p, i) => `<div class="faq-pasos ${i === 0 ? '' : 'hidden'}" data-pasos="${p.id}">${p.pasos.map(([tit, txt, dib], k) => `
            <article class="faq-paso"><div class="faq-ilus">${dib()}</div>
              <div class="faq-paso-txt"><span class="faq-num">${k + 1}</span><b>${esc(tit)}</b>${htmlRespuesta(txt)}</div></article>`).join('')}</div>`).join('')}
        </section>
        <section class="faq-ayuda">${icon('life-buoy')}<div><b>¿No encontraste tu respuesta?</b><span>Comunícate con un administrador del sistema. Para dudas de operación, consulta al área de Procesos y Mejora continua.</span></div></section>
      </div>`;
    refreshIcons();
    const q = el.querySelector('#faq-q');
    if (window.matchMedia('(max-width: 520px)').matches) q.placeholder = 'Escribe tu duda…';
    q.addEventListener('input', () => filtrar(q.value));
    el.querySelectorAll('.faq-tab').forEach((b) => b.addEventListener('click', () => {
      el.querySelectorAll('.faq-tab').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
      el.querySelectorAll('[data-pasos]').forEach((x) => x.classList.toggle('hidden', x.dataset.pasos !== b.dataset.plat));
    }));
    el.querySelectorAll('.faq-chip').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      el.querySelector(`#faq-${a.dataset.sec}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    // Pestaña según el dispositivo actual
    const ua = navigator.userAgent;
    const plat = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /android/i.test(ua) ? 'android' : 'pc';
    el.querySelector(`.faq-tab[data-plat="${plat}"]`)?.click();
    el.querySelector('[data-ir]').addEventListener('click', () => {
      const s = el.querySelector('#faq-modulos');
      s?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      s?.querySelector('.gm-card')?.setAttribute('open', '');
    });
    el.querySelector('#faq-pdf').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true; b.innerHTML = `${icon('loader')} Generando…`; refreshIcons();
      try { await generarGuia(); } catch (err) { console.error(err); toast(errMsg(err), 'error'); }
      if (root) { b.disabled = false; b.innerHTML = `${icon('download')} Descargar guía (PDF)`; refreshIcons(); }
    });
  },
  destroy() { root = null; },
};

function filtrar(texto) {
  const t = norm(texto.trim());
  let visibles = 0;
  root.querySelectorAll('.faq-sec').forEach((sec) => {
    if (sec.classList.contains('faq-instalar') || sec.classList.contains('faq-modulos')) { const ok = !t || sec.dataset.texto.includes(t); sec.classList.toggle('hidden', !ok); visibles += ok; return; }
    let n = 0;
    sec.querySelectorAll('.faq-item').forEach((it) => {
      const ok = !t || it.dataset.texto.includes(t);
      it.classList.toggle('hidden', !ok);
      it.open = !!t && ok;
      n += ok;
    });
    sec.classList.toggle('hidden', !n);
    visibles += n;
  });
  root.querySelector('#faq-vacio').classList.toggle('hidden', visibles > 0);
}


// ---------------- Guía de usuario en PDF (mismo formato que Ruta de calidad) ----------------
const JSPDF = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
let cargandoPdf = null;
function cargarJsPDF() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  cargandoPdf ||= new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = JSPDF; s.async = true;
    s.onload = () => (window.jspdf?.jsPDF ? ok(window.jspdf.jsPDF) : mal(new Error('No se pudo cargar el generador de PDF.')));
    s.onerror = () => { cargandoPdf = null; mal(new Error('No se pudo cargar el generador de PDF. Revisa tu conexión.')); };
    document.head.appendChild(s);
  });
  return cargandoPdf;
}
// Las fuentes estándar del PDF solo tienen Latin-1: se sustituyen los símbolos que no existen
const pdfTxt = (s) => String(s ?? '').replace(/[→›]/g, '>').replace(/⋮/g, '(tres puntos)').replace(/⋯/g, '(...)').replace(/…/g, '...')
  .replace(/[“”]/g, '"').replace(/[‘’]/g, '\'').replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, '');
const RGB = { navy: [11, 30, 45], navy2: [29, 66, 96], orange: [39, 135, 25], orangeSoft: [222, 240, 214], turq: [15, 163, 166], turqSoft: [230, 244, 226],
  bg: [244, 247, 250], line: [213, 222, 230], muted: [118, 133, 148], txt: [31, 45, 58] };
async function svgAPng(svgTxt, escala = 3) {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgTxt)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 240 * escala; c.height = 300 * escala;
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}
async function imagenAPng(src) {
  if (!src) return null;
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  c.getContext('2d').drawImage(img, 0, 0);
  return { url: c.toDataURL('image/png'), r: img.naturalHeight / img.naturalWidth };
}

const urlLogo = () => { const el = document.querySelector('.top-logo'); const m = el && /url\(["']?(.+?)["']?\)/.exec(getComputedStyle(el).backgroundImage); return m ? m[1] : 'img/logo-petstable.webp'; };
async function generarGuia() {
  const jsPDF = await cargarJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });
  const W = 215.9, H = 279.4, M = 20, CW = W - 2 * M;
  const [icono, logo] = await Promise.all([imagenAPng(appIcon()).catch(() => null), imagenAPng(urlLogo()).catch(() => null)]);
  const ilus = await Promise.all(INSTALAR.map((p) => Promise.all(p.pasos.map(([, , dib]) => svgAPng(dib())))));
  const hoy = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });
  const color = (k, tipo = 'text') => { const c = RGB[k]; if (tipo === 'text') doc.setTextColor(...c); else if (tipo === 'fill') doc.setFillColor(...c); else doc.setDrawColor(...c); };
  const fuente = (estilo, size) => { doc.setFont('helvetica', estilo); doc.setFontSize(size); };
  const ponerLogo = (x, y, w) => { if (logo) doc.addImage(logo.url, 'PNG', x, y, w, w * logo.r, 'logo', 'FAST'); };

  // ---- Portada ----
  color('navy', 'fill'); doc.rect(0, 0, W, H, 'F');
  color('navy2', 'fill'); doc.circle(W + 10, -10, 95, 'F');
  color('orange', 'fill'); doc.rect(0, H - 14, W, 14, 'F'); doc.rect(M, 112, 34, 2.2, 'F');
  ponerLogo(M, 26, 34);
  if (icono) doc.addImage(icono.url, 'PNG', W - M - 26, 27, 26, 26, 'icono', 'FAST');
  fuente('bold', 11); doc.setTextColor(147, 209, 127); doc.text('PRODUCCIÓN', M, 96, { charSpace: 0.8 });
  fuente('bold', 32); doc.setTextColor(255, 255, 255); doc.text('Trazabilidad de materia prima', M, 108);
  fuente('bold', 20); doc.text('Guía de usuario', M, 128);
  fuente('normal', 12); doc.setTextColor(200, 214, 226);
  doc.text(doc.splitTextToSize('Cómo usar todo el sistema: instalación, inicio de sesión, recepciones, inventario, plan de producción, abastecimiento, asignaciones, corte de cárnicos y administración.', 130), M, 140);
  [['Módulos', String(GUIA.length)], ['Preguntas', String(totalPreguntas)], ['Plataformas', '3']].forEach(([k, v], i) => {
    const x = M + i * 44;
    doc.setDrawColor(60, 90, 115); doc.setLineWidth(0.3); doc.roundedRect(x, 168, 38, 24, 3, 3, 'S');
    fuente('bold', 18); doc.setTextColor(255, 255, 255); doc.text(v, x + 5, 181);
    fuente('normal', 8.5); doc.setTextColor(170, 190, 206); doc.text(k, x + 5, 188);
  });
  fuente('normal', 9); doc.setTextColor(170, 190, 206);
  doc.text([`Versión de la aplicación ${APP_VERSION}`, `Actualizada el ${hoy}`, URL_APP], M, 236);
  fuente('bold', 9); doc.setTextColor(255, 255, 255); doc.text('Pet\'s Table S.A. de C.V.', M, H - 5.5);
  fuente('normal', 9); doc.text('Uso interno', W - M, H - 5.5, { align: 'right' });

  // ---- Índice (se llena al final) ----
  doc.addPage(); const pagIndice = 2;
  const indice = [];
  let y = 0;
  const nuevaPagina = () => { doc.addPage(); y = 30; };
  const espacio = (h) => { if (y + h > H - 22) nuevaPagina(); };
  const encabezadoSeccion = (titulo, sub) => {
    espacio(30);
    if (y > 40) y += 4;
    indice.push([titulo, doc.getNumberOfPages()]);
    color('orange', 'fill'); doc.roundedRect(M, y, 3, 13, 1, 1, 'F');
    fuente('bold', 17); color('navy'); doc.text(pdfTxt(titulo), M + 7, y + 6.5);
    fuente('normal', 9); color('muted'); doc.text(pdfTxt(sub), M + 7, y + 12.2);
    y += 20;
  };
  // Párrafo con **negritas** en línea
  const parrafo = (txt, x, ancho, size = 9.6, sangria = 0) => {
    fuente('normal', size);
    const piezas = pdfTxt(txt).split(/(\*\*.+?\*\*)/).filter(Boolean).flatMap((p) => {
      const b = p.startsWith('**'); return (b ? p.slice(2, -2) : p).split(/(\s+)/).filter((w) => w !== '').map((w) => ({ w, b }));
    });
    const lh = size * 0.47;
    let cx = x + sangria;
    const lineas = [[]];
    piezas.forEach((p) => {
      fuente(p.b ? 'bold' : 'normal', size);
      const w = doc.getTextWidth(p.w);
      if (cx + w > x + ancho && p.w.trim() && lineas[lineas.length - 1].length) { lineas.push([]); cx = x + sangria; }
      if (!lineas[lineas.length - 1].length && !p.w.trim()) return;
      lineas[lineas.length - 1].push({ ...p, x: cx }); cx += w;
    });
    lineas.forEach((l) => {
      espacio(lh + 1);
      l.forEach((p) => { fuente(p.b ? 'bold' : 'normal', size); color(p.b ? 'navy' : 'txt'); doc.text(p.w, p.x, y); });
      y += lh;
    });
  };
  const respuesta = (txt, x, ancho) => {
    txt.split('\n').forEach((l) => {
      if (l.startsWith('- ')) {
        espacio(6);
        color('orange', 'fill'); doc.circle(x + 1.6, y - 1.15, 0.85, 'F');
        parrafo(l.slice(2), x + 5, ancho - 5);
      } else parrafo(l, x, ancho);
      y += 1.6;
    });
  };

  // ---- Guía de módulos: procedimientos ----
  nuevaPagina();
  encabezadoSeccion('Guía de módulos', `${GUIA.length} módulos · procedimientos paso a paso`);
  GUIA.forEach((m) => {
    espacio(26);
    color('turqSoft', 'fill'); doc.roundedRect(M, y - 5, CW, 11, 2, 2, 'F');
    fuente('bold', 12); color('navy'); doc.text(pdfTxt(m.t), M + 4, y + 2);
    fuente('normal', 9); color('muted'); doc.text(pdfTxt(m.sub), W - M - 4, y + 2, { align: 'right' });
    y += 11;
    parrafo(m.intro, M, CW, 9.6); y += 2;
    m.pasos.forEach((p, i) => {
      espacio(8);
      color('orange', 'fill'); doc.circle(M + 2.6, y - 1.3, 2.6, 'F');
      fuente('bold', 7.5); doc.setTextColor(255, 255, 255); doc.text(String(i + 1), M + 2.6, y - 0.2, { align: 'center' });
      parrafo(p, M + 8, CW - 8, 9.4); y += 1.4;
    });
    y += 5;
  });

  // ---- Preguntas frecuentes ----
  let n = 0;
  TEMAS.forEach((t, it) => {
    if (it === 0) nuevaPagina();
    encabezadoSeccion(t.titulo, `${t.preguntas.length} preguntas frecuentes`);
    t.preguntas.forEach(([q, a]) => {
      n++;
      fuente('bold', 10.8);
      const lq = doc.splitTextToSize(pdfTxt(q), CW - 12);
      espacio(lq.length * 5.2 + 14);
      color('orangeSoft', 'fill'); doc.roundedRect(M, y - 4.6, 9, 6.6, 1.4, 1.4, 'F');
      fuente('bold', 8); color('orange'); doc.text(String(n).padStart(2, '0'), M + 4.5, y - 0.15, { align: 'center' });
      fuente('bold', 10.8); color('navy'); doc.text(lq, M + 12, y);
      y += lq.length * 5.2 + 0.8;
      respuesta(a, M + 12, CW - 12);
      y += 2.5;
      color('line', 'draw'); doc.setLineWidth(0.2); doc.line(M + 12, y - 1.5, W - M, y - 1.5);
      y += 3.5;
    });
  });

  // ---- Tutorial de instalación ----
  INSTALAR.forEach((p, ip) => {
    nuevaPagina();
    encabezadoSeccion({ android: 'Instalar en celular Android', ios: 'Instalar en iPhone o iPad', pc: 'Instalar en computadora' }[p.id], `Paso a paso con ${p.sub} · se abre desde su propio ícono`);
    const colW = (CW - 8) / 2, imgH = 66, imgW = imgH * 0.8;
    p.pasos.forEach(([tit, txt], k) => {
      const col = k % 2, fila = Math.floor(k / 2);
      const x = M + col * (colW + 8), y0 = y + fila * 104;
      color('bg', 'fill'); color('line', 'draw'); doc.setLineWidth(0.25); doc.roundedRect(x, y0, colW, 100, 3, 3, 'FD');
      doc.addImage(ilus[ip][k], 'PNG', x + (colW - imgW) / 2, y0 + 4, imgW, imgH, `ilus-${ip}-${k}`, 'FAST');
      color('orange', 'fill'); doc.circle(x + 8, y0 + imgH + 11, 4, 'F');
      fuente('bold', 9.5); doc.setTextColor(255, 255, 255); doc.text(String(k + 1), x + 8, y0 + imgH + 12.4, { align: 'center' });
      fuente('bold', 10.5); color('navy'); doc.text(pdfTxt(tit), x + 15, y0 + imgH + 12.4);
      const yy = y; y = y0 + imgH + 19;
      parrafo(txt, x + 5, colW - 10, 8.6);
      y = yy;
    });
  });

  // ---- Índice ----
  doc.setPage(pagIndice);
  y = 30;
  fuente('bold', 22); color('navy'); doc.text('Contenido', M, y + 4);
  color('orange', 'fill'); doc.rect(M, y + 8, 22, 1.6, 'F');
  y += 22;
  indice.forEach(([titulo, pag], i) => {
    color(i % 2 ? 'bg' : 'turqSoft', 'fill'); doc.roundedRect(M, y - 5.5, CW, 10, 2, 2, 'F');
    fuente('bold', 10.5); color('navy'); doc.text(`${String(i + 1).padStart(2, '0')}   ${pdfTxt(titulo)}`, M + 4, y + 1);
    color('orange'); doc.text(String(pag), W - M - 4, y + 1, { align: 'right' });
    y += 12.5;
  });
  y += 6;
  color('orangeSoft', 'fill'); doc.roundedRect(M, y, CW, 30, 3, 3, 'F');
  y += 8; fuente('bold', 10.5); color('navy'); doc.text('Cómo usar esta guía', M + 6, y); y += 6;
  parrafo('Consulta el tema que necesites en el índice. Los pasos y las preguntas están numerados y las palabras en **negritas** corresponden a botones o secciones de la aplicación. También puedes consultar este contenido en la aplicación, en **Preguntas frecuentes**.', M + 6, CW - 12, 9.2);

  // ---- Encabezado y pie en cada página (excepto la portada) ----
  const total = doc.getNumberOfPages();
  for (let i = 2; i <= total; i++) {
    doc.setPage(i);
    color('navy', 'fill'); doc.rect(0, 0, W, 12, 'F');
    color('orange', 'fill'); doc.rect(0, 12, W, 0.9, 'F');
    ponerLogo(M, 2.2, 9);
    fuente('bold', 9); doc.setTextColor(255, 255, 255); doc.text('Trazabilidad de materia prima · Guía de usuario', M + 12, 7.8);
    fuente('normal', 8); doc.setTextColor(170, 190, 206); doc.text('Producción', W - M, 7.8, { align: 'right' });
    color('line', 'draw'); doc.setLineWidth(0.2); doc.line(M, H - 14, W - M, H - 14);
    fuente('normal', 8); color('muted'); doc.text(`Pet's Table S.A. de C.V. · Versión ${APP_VERSION}`, M, H - 9);
    doc.text(`Página ${i} de ${total}`, W - M, H - 9, { align: 'right' });
  }
  doc.setProperties({ title: 'Trazabilidad de materia prima · Guía de usuario', subject: 'Guía de módulos, preguntas frecuentes e instalación', author: 'Pet\'s Table S.A. de C.V.', creator: 'Trazabilidad de materia prima' });
  doc.save(`Guia-Trazabilidad-v${APP_VERSION}.pdf`);
  toast('Guía descargada.', 'success');
}
