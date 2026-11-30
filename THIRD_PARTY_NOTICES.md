# Avisos de terceros

Este proyecto es MIT (ver `LICENSE`). Acá se listan el código portado de otros proyectos y las dependencias directas, con sus licencias.

## Código portado

### tup-campus-navigator

- Autor y titular: Juan Ignacio Sarmiento.
- Licencia: MIT.
- Uso: la skill `relevamiento-seguimiento` (`skill/`) porta de este proyecto el aplanado de parámetros y la emisión del token mobile, el reconocimiento de comisiones por nombre de grupo, la elección del tutor por alcance, los dos relojes de acceso, la lectura de entregas y calificaciones (`submitted`, `gradingstatus`, `-1` = sin calificar), el calificador por comisión (columna `itemnumber` 0, limpieza del HTML de `gradeformatted`) y las sugerencias de unidad y semana a partir del título.
- Archivos portados (cada uno lleva en su encabezado la leyenda «Adaptado de tup-campus-navigator (MIT, © 2026 Juan Ignacio Sarmiento). Ver THIRD_PARTY_NOTICES.md»): `skill/src/relevamiento/moodle/cliente.py`, `grupos.py`, `padron.py`, `entregas.py`, `calificador.py` y `titulos.py`.
- No se importa ni se depende de `tup-campus-navigator` en tiempo de ejecución, y no se copió ninguna configuración, token, identificador de usuario ni dato de ese proyecto.

Texto completo de la licencia MIT de ese proyecto:

```text
MIT License

Copyright (c) 2026 Juan Ignacio Sarmiento

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Dependencias directas

Cada change completa esta tabla al agregar una dependencia directa. Las versiones exactas están en `package-lock.json` y en los `pyproject.toml`.

| Paquete | Ecosistema | Licencia | Uso |
|---|---|---|---|
| react, react-dom | npm | MIT | Interfaz del tablero |
| react-router-dom | npm | MIT | Enrutado por hash |
| @mantine/core, @mantine/hooks | npm | MIT | Componentes del tablero |
| vite, @vitejs/plugin-react | npm | MIT | Compilación del tablero |
| vitest, jsdom, @testing-library/* | npm | MIT | Pruebas de TypeScript |
| typescript | npm | Apache-2.0 | Tipado estricto |
| eslint, typescript-eslint | npm | MIT | Lint de TypeScript |
| ruff | pip | MIT | Lint y formato de Python |
| mypy | pip | MIT | Tipos de Python |
| pytest | pip | MIT | Pruebas de Python |
| hatchling | pip | MIT | Empaquetado de Python |
| jsonschema | pip | MIT | Validación del esquema del contrato en Python (`contrato_tablero`) |
| httpx | pip | BSD-3-Clause | Cliente HTTP asíncrono de la skill (Moodle y Supabase) y transporte simulado en las pruebas |
| tzdata | pip | Apache-2.0 | Base de zonas horarias (America/Argentina/Buenos_Aires) para las fechas de la skill |
| ajv | npm | MIT | Validación del esquema del contrato en TypeScript (`@tablero/contrato`) |
| json-schema-to-typescript | npm | MIT | Generación de los tipos TypeScript del contrato (solo desarrollo) |
| @electric-sql/pglite | npm | Apache-2.0 | PostgreSQL en WebAssembly para probar migraciones, funciones y RLS sin instalar servicios (solo desarrollo, `@tablero/supabase`) |

### Licencias de las dependencias del contrato

Las tres dependencias que suma el change `contrato-de-datos` se distribuyen con la licencia MIT:

- **jsonschema** — Copyright (c) 2013 Julian Berman. <https://github.com/python-jsonschema/jsonschema>
- **ajv** — Copyright (c) 2015-2017 Evgeny Poberezkin. <https://github.com/ajv-validator/ajv>
- **json-schema-to-typescript** — Copyright 2022 Boris Cherny. <https://github.com/bcherny/json-schema-to-typescript>

Texto de la licencia MIT (el mismo de cada uno de los tres proyectos, con su titular): permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: the above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. The Software is provided "as is", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose and noninfringement.

### Licencia de PGlite

**@electric-sql/pglite** (<https://github.com/electric-sql/pglite>, <https://pglite.dev>) se distribuye con la licencia Apache-2.0, cuyo texto completo está en el archivo `LICENSE` del paquete (`node_modules/@electric-sql/pglite/LICENSE`) y en <https://www.apache.org/licenses/LICENSE-2.0>. Se usa como dependencia de desarrollo sin modificarla y no se redistribuye con el tablero.
