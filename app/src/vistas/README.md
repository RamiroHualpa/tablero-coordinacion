# Vistas

Cada vista del tablero vive en su propia subcarpeta `vistas/<nombre>/` y exporta por defecto una `DefinicionDeVista` desde `index.ts` (o `index.tsx`). El registro (`nucleo/registro.ts`) las descubre solas con `import.meta.glob`: **no hay que editar ningún archivo compartido**. Ninguna vista edita archivos de otra ni de `nucleo/`, `datos/`, `filtros/`, `motor/` o `ui/`. La guía completa (contrato, hooks, filtros, selección cruzada, demo) está en [`app/README.md`](../../README.md).
