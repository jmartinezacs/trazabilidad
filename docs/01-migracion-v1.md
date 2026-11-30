# Trazabilidad de materia prima · de la v1 a la v2 (29-nov-2026)

## Qué era la v1

- Un solo `index.html` (3,600 líneas, 1.1 MB con imágenes incrustadas) publicado desde `jmartinezacs/trazabilidad` en https://trazabilidad-petstable.vercel.app. Copia en `legacy/index-v1.html`.
- Proyecto propio de Supabase «Trazabilidad de materia prima» (`xtjkvakezgujoqhyibau`, región ca-central-1), 60 migraciones (001–060), 13 cuentas de Auth.
- 14 pantallas en pestañas: Inventario global, Inventario por lote, Recepciones, Plan de producción, Abastecimiento, Asignaciones y, en «Más», Mermas, Reingresos, Conos, Materias primas, Recetas, Proveedores, Usuarios, Históricos y Preguntas frecuentes. 11 ventanas (recepción, merma, reingreso, plan, editar plan, generar abastecimiento, editar asignación, añadir lote, confirmar asignación, materia prima, receta, cono, proveedor).
- Uso al 29-nov-2026: 279 recepciones, 918 lotes, 2,405 movimientos, 63 planes, 2,747 asignaciones (721 en Borrador, 1,304 No verificada, 721 Canceladas, 1 Con discrepancia), 34 mermas, 24 reingresos, 60 conos, 41 materias primas, 54 proveedores, 6 recetas. Última captura: 25-nov-2026.

## Equivalencias

| v1 (`public` en xtjk…) | v2 (`public` en domumnsezocubigfqwry) |
|---|---|
| `usuarios_trazabilidad` (Almacen, Supervisor, Admin) + `perfiles_trazabilidad` (Administrador, Usuario) + `roles_pendientes_trazabilidad` | `usuarios_traz` (Administrador, Almacén, Supervisor, Consulta) |
| `materias_primas_trazabilidad` | `materias_traz` |
| `proveedores_trazabilidad` | `proveedores_traz` |
| `recetas_trazabilidad`, `receta_detalle_trazabilidad` | `recetas_traz`, `receta_detalle_traz` |
| `conos` | `conos_traz` |
| `recepciones_trazabilidad` | `recepciones_traz` |
| `lotes_mp` | `lotes_traz` |
| `movimientos_inventario_trazabilidad` | `movimientos_traz` |
| `mermas_trazabilidad`, `reingresos_trazabilidad` | `mermas_traz`, `reingresos_traz` |
| `plan_produccion_trazabilidad` | `planes_traz` |
| `asignacion_mp_rango` | `asignaciones_traz` |
| vistas `disponible_por_lote_…`, `disponible_real_por_lote_…`, `abastecimiento_faltante_…` | `disponible_lote_traz`, `disponible_real_lote_traz`, `abastecimiento_faltante_traz` (security_invoker) |
| `fn_asignar_fifo`, `fn_generar_abastecimiento`, `fn_agregar_lote_abastecimiento`, `fn_editar_asignacion`, `fn_eliminar_asignacion_borrador`, `fn_confirmar_abastecimiento_insumo/_todo`, `fn_crear/editar/eliminar_recepcion`, `fn_eliminar_plan`, `fn_toggle_retencion`, `fn_crear_receta`, `fn_actualizar_receta`, `fn_recalcular_estatus` | `asignar_fifo_traz`, `generar_abastecimiento_traz`, `agregar_lote_abasto_traz`, `editar_asignacion_traz`, `eliminar_asignacion_traz`, `confirmar_insumo_traz`, `confirmar_abasto_traz`, `crear/editar/eliminar_recepcion_traz`, `eliminar_plan_traz`, `retencion_lote_traz`, `crear_receta_traz`, `actualizar_receta_traz`, `recalcular_estatus_traz` |
| INSERT/UPDATE directos con RLS (plan, mermas, reingresos, confirmación del supervisor) | funciones `crear_plan_traz`, `editar_plan_traz`, `registrar_merma_traz`, `registrar_reingreso_traz`, `confirmar_asignacion_traz` |
| disparadores `t_generar_lote_interno`, `t_lotes_mp_insert`, `t_mermas_insert`, `t_reingresos_insert`, `t_validar_stock_movimiento`, `t_asignacion_confirmar_before/after`, `t_plan_produccion_update_batches`, `t_plan_validar_columna_por_rol`, `t_autocompletar_*`, `t_asignar_perfil_nuevo_usuario` (en auth.users) | `trg_lotes_traz_interno`, `trg_lotes_traz_despues`, `trg_mermas_traz_despues`, `trg_reingresos_traz_despues`, `trg_movimientos_traz_validar`, `trg_asignaciones_traz_antes/despues`, `trg_planes_traz_batches`; la validación por rol y el «registrado por» van dentro de las funciones; ya no hay disparador en `auth.users` |
| cron `marcar_no_verificadas`, `liberar_conos_diario` (fallaba) | `traz_no_verificadas`, `traz_liberar_conos` (corregido) |
| bucket privado `avatares` (13 fotos) | bucket público compartido `avatares` (las mismas fotos ya estaban; Rafa → Rafael.png, Felipe → Felipe.jpg) |

## Cambios de forma (no de reglas)

- Diseño, menú lateral y barra inferior en celular, encabezado, modo claro/oscuro, Mi perfil, Usuarios, Bitácora y Centro de ayuda iguales a las demás apps de Pet's Table; color del área Producción.
- Inventario global pasó al Panel (con indicadores del día y las mismas alertas); Inventario por lote e Históricos son pestañas de una vista; Materias primas, Proveedores y Recetas son pestañas de Catálogos.
- Rol **Consulta** para quien solo tenía perfil (antes «Usuario» sin rol operativo). **Administrador** conserva lo que tenía (consulta) y suma Usuarios y Bitácora.
- Fecha de «hoy» en hora de la Ciudad de México (la v1 usaba UTC en el navegador y en las funciones: después de las 18:00 «hoy» ya era mañana).
- El PDF de abastecimiento usa los colores del área; mismo contenido.
- Recepción: «Editar» ahora también avisa si algún lote ya tiene asignación (en la v1 fallaba con un error técnico).
- Confirmación del supervisor: no deja confirmar más de lo abastecido ni confirmar dos veces.
