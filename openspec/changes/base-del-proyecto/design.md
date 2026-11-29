# Design: base-del-proyecto

## Context

Repositorio nuevo, vacío salvo `docs/` y `openspec/`, en `C:\Python Scripts\tablero-coordinacion` (Python solo corre desde `C:\Python Scripts`, Python 3.14 instalado, Node disponible). Será público en GitHub (`RamiroHualpa/tablero-coordinacion`). No hay Docker, PostgreSQL ni Deno. Ver `proposal.md` para el motivo y `docs/arquitectura.md` sección 10 para la estructura objetivo.

## Goals / Non-Goals

**Goals:**
- Que `npm ci && npm run lint && npm run typecheck && npm test && npm run build` y los comandos de Python pasen en verde con armazones mínimos.
- Que cada change posterior encuentre su carpeta, su herramienta de pruebas y su flujo de CI sin tocar la configuración.
- Que sea imposible versionar por descuido datos personales o secretos.

**Non-Goals:**
- Elegir versiones definitivas de bibliotecas: se fijan con el `package-lock.json` y los rangos de `pyproject.toml` al implementar, usando la última mayor estable.
- Diseñar el sistema de diseño visual del tablero (lo hace el change 8).

## Decisiones

1. **Un solo `package-lock.json` en la raíz con tres espacios de trabajo: `app`, `contrato`, `supabase`.** El espacio `supabase` no contiene el producto, solo `supabase/package.json` (nombre `@tablero/supabase`, privado) con Vitest y PGlite para las pruebas del change 3. Alternativa descartada: instalar PGlite dentro de `app/` (mezcla dependencias de pruebas de SQL con las del navegador y obliga a compilar el tablero para probar la base).
2. **Nombres de paquetes npm**: `@tablero/app`, `@tablero/contrato`, `@tablero/supabase`. El change 2 consume `@tablero/contrato` desde `app` por dependencia de espacio de trabajo (`"@tablero/contrato": "*"`).
3. **Tres proyectos Python, no uno.** `skill/` (paquete `relevamiento`), `herramientas/` (paquete `guardia_datos`; el change 2 suma `generador_sintetico`) y `contrato/python/` (lo crea el change 2: paquete `contrato_tablero` con el validador). Se evita un solo proyecto raíz porque la skill debe poder instalarse sola en la PC de un tutor sin arrastrar herramientas del repositorio.
4. **Diseño `src/` y mypy estricto.** `skill/src/relevamiento/`, pruebas en `skill/tests/`. El `pyproject.toml` usa `hatchling` como backend (sin compilación, soporta `force-include` que necesita el change 2 para empaquetar el JSON Schema).
5. **Guardia en Python estándar, no un hook de terceros** (gitleaks, detect-secrets). Motivo: las reglas son específicas del proyecto (emails solo `example.*`, carpeta `salidas/`, tokens de Moodle de 32 hexadecimales) y debe correr en la PC del autor y en CI sin descargar binarios. Alternativa: gitleaks en CI además de la guardia; se evalúa después de la v1.
6. **Qué lista la guardia**: `git ls-files --cached --others --exclude-standard`, más una pasada sobre `git ls-files --cached` para detectar archivos prohibidos aunque estén ignorados (caso `git add -f`). Sin Git disponible (ZIP descargado) recorre el árbol aplicando los patrones de `.gitignore` más simples y avisa.
7. **Orden de reglas y lista de permitidos**: `herramientas/guardia_datos/permitidos.json` con `{ruta, regla, motivo}`. La guardia valida que la ruta exista y que haya motivo. Entrada inicial: el email del titular de la licencia en `THIRD_PARTY_NOTICES.md` si se incluyera (se prefiere no incluir emails y evitar la entrada).
8. **Salida de la guardia sin el valor completo**: muestra los primeros 6 caracteres y `…`. El log de CI de un repositorio público es público, así que imprimir el secreto detectado lo filtraría igual.
9. **CI en tres trabajos independientes** (`python`, `typescript`, `guardia-datos`) con `permissions: contents: read`, `concurrency` con cancelación por rama y acciones fijadas por versión mayor (`actions/checkout@v4`, `actions/setup-node@v4`, `actions/setup-python@v5`). Matriz de Python 3.11 y 3.14: 3.11 es el mínimo declarado, 3.14 es el de la PC del autor.
10. **`pages.yml` condicionado por `vars.PAGES_HABILITADO == 'true'`**, no por un cambio de código. Así el change 13 solo configura la variable y activa Pages desde la configuración del repositorio. Usa `actions/configure-pages`, `actions/upload-pages-artifact` y `actions/deploy-pages`, con `permissions: pages: write, id-token: write`.
11. **Vite con `base: './'`** y `HashRouter`: la URL de Pages es `https://<usuario>.github.io/tablero-coordinacion/` y las rutas relativas evitan fijar el nombre del repositorio en la compilación.
12. **Variables de entorno de la app**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (públicas por diseño). En CI de Pages vienen de variables del repositorio (`vars.*`), no de secretos, para dejar claro que no son secretas. El armazón no las lee todavía; el change 8 agrega `app/src/datos/cliente.ts`.
13. **Registro de rutas del tablero** (`app/src/nucleo/rutas.ts`): arreglo de `{ ruta, titulo, elemento, menu }`. Cada vista exporta su entrada y el registro la importa. Con eso los changes 8 a 12 solo agregan una línea al registro, que es el único punto de conflicto de fusión entre ellos.
14. **Scripts de verificación**: en la raíz, `npm run lint|typecheck|test|build` agregan los espacios de trabajo (`npm run <x> --workspaces --if-present`). Para Python, un script `herramientas/verificar.py` ejecuta, para cada proyecto Python existente, `ruff check`, `ruff format --check`, `mypy` y `pytest`, y es lo que documenta el README y lo que llama la CI; así local y CI no divergen.
15. **Licencia y avisos**: MIT con titular «Ramiro Hualpa» y año 2026. `THIRD_PARTY_NOTICES.md` trae desde ya la sección «Código portado» con `tup-campus-navigator` (MIT, Juan Ignacio Sarmiento), y una sección «Dependencias directas» que cada change completa al agregar dependencias. Una prueba de `herramientas/` verifica que el aviso exista.

### Interfaces que consumen los otros changes

- Raíz de paquetes npm: `@tablero/app`, `@tablero/contrato`, `@tablero/supabase`.
- Proyectos Python: `skill/` → `relevamiento`; `herramientas/` → `guardia_datos` (y `generador_sintetico`, change 2); `contrato/python/` → `contrato_tablero` (change 2).
- Carpeta de migraciones: `supabase/migrations/` (convención del CLI de Supabase). Carpeta de pruebas SQL: `supabase/pruebas/`. Seed: `supabase/seed/`.
- Script de verificación Python: `python herramientas/verificar.py` (desde `C:\Python Scripts\tablero-coordinacion`).

## Risks / Trade-offs

- [La guardia da falsos positivos con hashes o ids largos] → las reglas de token exigen prefijos conocidos o contexto (`token=`); el hash SHA-256 (64 hexadecimales) no coincide con la regla de 32 hexadecimales porque se exige límite de palabra; hay pruebas negativas.
- [Un secreto ya empujado queda en el historial] → la guardia corre también como hook `pre-commit` documentado; si algo se filtra, se rota la credencial (no se reescribe el historial como única defensa).
- [Matriz con Python 3.14 puede fallar por una dependencia sin soporte] → es el entorno real del autor, se prefiere enterarse en CI; si una dependencia futura no lo soporta, se documenta y se acota la matriz con un motivo escrito.
- [Un solo `package-lock.json` hace que el tablero y las pruebas de SQL compartan versiones] → aceptable: son pocas dependencias y se evitan duplicados.
- [`pages.yml` inactivo puede oxidarse] → el trabajo se ejecuta igual en `workflow_dispatch` con compilación sin despliegue, para probarlo sin habilitar Pages.

## Supuestos

- Node 22 LTS y npm ≥ 10 están disponibles en la PC del autor y en los runners.
- El repositorio se llamará `tablero-coordinacion` y Pages se servirá bajo ese subdirectorio.
- Titular y año de la licencia MIT: Ramiro Hualpa, 2026 (a confirmar al publicar).
- ESLint con configuración plana y `typescript-eslint`; sin Prettier en la v1 (el formato lo cubren `.editorconfig` y ESLint).
- `hatchling` como backend de construcción de Python.
- No se activa Dependabot ni CodeQL en la v1.
- El hook `pre-commit` es opcional: se documenta pero no se instala automáticamente.
