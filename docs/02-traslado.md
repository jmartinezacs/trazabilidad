# Traslado de datos y corte a la v2

## Estado (29-nov-2026)

- Hecho: esquema `_traz` aplicado y probado en el proyecto compartido; 13 usuarios dados de alta en `usuarios_traz`; `cargar_traslado_traz(jsonb)` instalada; app v2 en la rama `ecosistema`.
- Hecho (29-nov-2026, con autorización del usuario): datos de la v1 copiados con el método de abajo. Conteos idénticos: 279 recepciones, 918 lotes, 2,405 movimientos, 63 planes, 2,747 asignaciones (721 Borrador, 721 Canceladas, 1,304 No verificada, 1 Con discrepancia), 34 mermas, 24 reingresos, 60 conos (7 en uso), 41 materias, 54 proveedores, 6 recetas (112 renglones), 3 lotes retenidos; disponible total 240,413.640 y suma de movimientos 821,244.740 en ambos; ningún lote negativo; 11 usuarios ligados por correo (los 2 de Consulta no tenían rol en la v1). La función temporal se eliminó de la v1 y la respuesta de `net._http_response` se borró.
- Hecho (29-nov-2026): sin capturas nuevas en la v1 después de la copia; `ecosistema` unida a `main` (2.0.0 publicada en https://trazabilidad-petstable.vercel.app) e integración al portal en `/trazabilidad/` (portal 2.11.0).
- Pendiente: imagen realista `ilus/trazabilidad.webp` del portal (hoy usa la SVG) y decidir cuándo pausar el proyecto `xtjkvakezgujoqhyibau`.

## Cómo se copian los datos

`cargar_traslado_traz(d)` recibe un JSON con estas llaves (cada una, el arreglo de filas de la tabla de la v1 tal como la da `to_jsonb`): `usuarios` (`usuarios_trazabilidad`, se ligan por `email`), `materias`, `proveedores`, `recetas`, `receta_detalle`, `conos`, `recepciones`, `lotes` (`lotes_mp`), `movimientos`, `mermas`, `reingresos`, `planes`, `asignaciones` (`asignacion_mp_rango`). Vacía y recarga las tablas de trabajo con los mismos `id`, sin disparar el FIFO ni la bitácora (`traz.importando = 1`), y deja un renglón IMPORT en la bitácora.

Método previsto (sin que los datos pasen por la conversación): en la v1 una función temporal `exportar_traslado_temp(p_secreto)` (SECURITY DEFINER, solo lectura, ejecutable por `anon` únicamente con un secreto de 48 caracteres) devuelve el JSON; el proyecto compartido la llama con `net.http_post` a `…/rest/v1/rpc/exportar_traslado_temp`, lee `net._http_response` y ejecuta `select public.cargar_traslado_traz(content::jsonb)`; al terminar se elimina la función de la v1.

## Pasos del corte

1. Avisar a Almacén y supervisores la hora del corte (unos minutos sin capturar en la v1).
2. Copiar los datos (arriba) y comparar conteos con la v1.
3. Unir `ecosistema` a `main` y comprobar `version.json` = 2.0.0 en https://trazabilidad-petstable.vercel.app.
4. Portal: rewrite y redirect `/trazabilidad/`, fila en `portal_apps`, `usuarios_traz` en `portal_detectar`, ilustración (ver CLAUDE.md, sección Portal).
5. La v1 queda como archivo de consulta: el proyecto `xtjkvakezgujoqhyibau` puede pausarse después de unos días sin novedades (decisión del usuario).
