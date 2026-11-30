# Avisos de terceros

Este proyecto es MIT (ver `LICENSE`). Acá se listan el código portado de otros proyectos y las dependencias directas, con sus licencias.

## Código portado

### tup-campus-navigator

- Autor y titular: Juan Ignacio Sarmiento.
- Licencia: MIT.
- Uso previsto: la skill `relevamiento-seguimiento` (change 5) porta de este proyecto la emisión de token mobile, el reconocimiento de comisiones por nombre de grupo, el manejo de escalas y la lectura de entregas y notas. Cada archivo portado conserva su aviso de origen.
- Estado: todavía no se portó código; el aviso queda registrado desde el change 1.

Texto de la licencia MIT de ese proyecto: el mismo de `LICENSE`, con el titular indicado arriba.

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
