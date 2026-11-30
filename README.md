# Trazabilidad de materia prima · Pet's Table

Sistema de Producción que sigue cada lote de materia prima desde la recepción hasta el batch de producción.

- Código fuente en `public/`; `index.html` de la raíz es generado por `tools/build-single.ps1`.
- Base de datos: Supabase compartido (objetos `_traz`), migraciones en `supabase/migrations/`.
- De la v1 a la v2 y traslado de datos: `docs/`. Reglas de trabajo: `CLAUDE.md`.
- La v1 (un solo archivo) se conserva en `legacy/index-v1.html` (no se publica).
