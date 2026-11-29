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

## Ajustes durante la implementación

- **TypeScript 6.0.3 y no 7.x.** La última estable de `typescript` es 7.0.2, pero `typescript-eslint` 8.74.0 declara el rango `>=4.8.4 <6.1.0`. Se fijó `typescript@6.0.3` (última 6.0.x) para mantener ESLint con reglas que usan tipos. Se revisa cuando `typescript-eslint` soporte 7.
- **Versiones fijadas con número exacto** (sin `^`) en los `package.json` y los `pyproject.toml`: Vite 8.4.0, React 19.3.1, Mantine 9.8.3, react-router-dom 7.18.7, Vitest 5.1.2, ESLint 10.16.0, ruff 0.17.6, mypy 2.4.1, pytest 9.2.0, hatchling 1.33.0. `@types/node` va en 22.x para coincidir con el mínimo de Node declarado.
- **`herramientas/` con diseño plano.** El paquete es `herramientas/guardia_datos/` (sin `src/`), como ya suponían la decisión 7 (`herramientas/guardia_datos/permitidos.json`) y el change 2 (`herramientas/generador_sintetico/`). Las pruebas están en `herramientas/tests/`. La decisión 4 (diseño `src/`) rige solo para `skill/`.
- **`python herramientas/guardia_datos`** funciona sin instalar nada: `__main__.py` agrega la carpeta padre a `sys.path` cuando se ejecuta como directorio. Es lo que usan la CI y el hook `pre-commit`.
- **Guardia sin Git**: el recorrido de respaldo respeta los patrones simples de `.gitignore` también para los archivos prohibidos (un ZIP con una carpeta `salidas/` local no falla); el caso `git add -f` solo se puede detectar con Git, donde sí se verifica.
- **Regla `asignacion-secreta` acotada** para no dar falsos positivos en la documentación: solo nombres en mayúsculas que contengan `SERVICE_ROLE`, `PASSWORD`, `SECRET` o `TOKEN`, con separador `=` o `:` y un valor literal (entre comillas o de 8 o más caracteres sin puntos ni paréntesis). Se ignoran los marcadores (`<...>`, `${...}`, `{{...}}`, `xxx`).
- **Registro de rutas** en `app/src/nucleo/rutas.ts` con `{ ruta, titulo, elemento, menu }`, tal como lo pide este design. El design del change 8 prevé `nucleo/registro.ts` con `DefinicionDeVista` (carga diferida, íconos, roles): el change 8 reemplaza `rutas.ts` por ese registro; mientras tanto el armazón solo tiene la ruta raíz.
- **`@tablero/supabase` sin script `typecheck`**: todavía no tiene fuentes de TypeScript. `lint` y `test` usan `--no-error-on-unmatched-pattern` y `--passWithNoTests`.
- **`npm run build -w app`** ejecuta `tsc --noEmit` antes de `vite build`, para que la compilación falle por errores de tipos.
- **Esquema de color**: `MantineProvider` con `defaultColorScheme="auto"` y un selector claro/oscuro/sistema en `componentes/SelectorEsquema.tsx`.
- **`.gitattributes`** con `* text=auto eol=lf` (no estaba previsto): evita los avisos LF/CRLF en Windows.
- **Tareas 6.1 a 6.3 sin marcar.** Los workflows están escritos y revisados a mano (YAML válido, rutas y comandos idénticos a los locales), pero `actionlint` no estaba disponible y la verificación pedida exige ejecutarlos en GitHub (rama de prueba, CI en verde, commit con email no `example.*`).
