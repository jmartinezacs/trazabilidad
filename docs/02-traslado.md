# Traslado de datos y corte a la v2

## Estado (29-nov-2026)

- Hecho: esquema `_traz` aplicado y probado en el proyecto compartido; 13 usuarios dados de alta en `usuarios_traz`; `cargar_traslado_traz(jsonb)` instalada; app v2 en la rama `ecosistema`.
- Pendiente: copiar los datos de la v1 (el clasificador de seguridad bloqueó exponer la exportación por una función anónima; requiere la autorización explícita del usuario o uno de los otros métodos), unir `ecosistema` a `main` e integrar al portal.

## Cómo se copian los datos

`cargar_traslado_traz(d)` recibe un JSON con estas llaves (cada una, el arreglo de filas de la tabla de la v1 tal como la da `to_jsonb`): `usuarios` (`usuarios_trazabilidad`, se ligan por `email`), `materias`, `proveedores`, `recetas`, `receta_detalle`, `conos`, `recepciones`, `lotes` (`lotes_mp`), `movimientos`, `mermas`, `reingresos`, `planes`, `asignaciones` (`asignacion_mp_rango`). Vacía y recarga las tablas de trabajo con los mismos `id`, sin disparar el FIFO ni la bitácora (`traz.importando = 1`), y deja un renglón IMPORT en la bitácora.

Método previsto (sin que los datos pasen por la conversación): en la v1 una función temporal `exportar_traslado_temp(p_secreto)` (SECURITY DEFINER, solo lectura, ejecutable por `anon` únicamente con un secreto de 48 caracteres) devuelve el JSON; el proyecto compartido la llama con `net.http_post` a `…/rest/v1/rpc/exportar_traslado_temp`, lee `net._http_response` y ejecuta `select public.cargar_traslado_traz(content::jsonb)`; al terminar se elimina la función de la v1.

## Pasos del corte

1. Avisar a Almacén y supervisores la hora del corte (unos minutos sin capturar en la v1).
2. Copiar los datos (arriba) y comparar conteos con la v1.
3. Unir `ecosistema` a `main` y comprobar `version.json` = 2.0.0 en https://trazabilidad-petstable.vercel.app.
4. Portal: rewrite y redirect `/trazabilidad/`, fila en `portal_apps`, `usuarios_traz` en `portal_detectar`, ilustración (ver CLAUDE.md, sección Portal).
5. La v1 queda como archivo de consulta: el proyecto `xtjkvakezgujoqhyibau` puede pausarse después de unos días sin novedades (decisión del usuario).
