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
