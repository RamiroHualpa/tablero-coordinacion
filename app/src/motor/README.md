# Motor local

Filtrado, agrupación y medidas sobre filas ya cargadas. TypeScript puro, sin React ni dependencias. Base de las vistas y de la tabla dinámica (change 12).

```ts
import { crearConjunto } from '../motor';

const r = crearConjunto(resultados)                       // filas: objetos planos
  .filtrar([{ dimension: 'materia', en: ['Prog 1'] }, (f) => f.vencida]) // Y lógico
  .agrupar({
    por: ['comision', 'tipo_actividad'],                  // una o más dimensiones
    medidas: [
      { tipo: 'conteo' },                                 // → valores.conteo
      { tipo: 'promedio', campo: 'nota' },                // → valores.promedio_nota
      { tipo: 'porcentaje', donde: (f) => f.entregada, nombre: 'entregas' },
      { nombre: 'tasa', reducir: (filas) => filas.filter((f) => f.entregada).length / filas.length },
    ],
  });

r.filas;       // [{ clave: { comision: 'C1', tipo_actividad: 'tp' }, valores: { conteo: 12, ... }, filas: 12 }]
r.descartadas; // { promedio_nota: 3, ... } filas con valor nulo o no numérico, por medida
```

## API

- `crearConjunto(filas, { dimensiones? })` → `Conjunto`. `dimensiones` define columnas derivadas `{ nombre: (fila) => valor }`.
- `Conjunto.filtrar(predicados)` → otro `Conjunto` (inmutable, encadenable). Un predicado es `(fila) => boolean` o `{ dimension, en: [...] }` (más rápido: compara enteros).
- `Conjunto.agrupar({ por, medidas })` → `{ filas, descartadas, filasEntrada }`.
- `Conjunto.tamano`, `.filas()`, `.categorias(dimension)` (valores distintos del conjunto actual, ordenados).

## Medidas

| tipo | resultado |
|---|---|
| `conteo` | filas del grupo; con `campo`, valores no nulos |
| `suma`, `promedio`, `mediana`, `minimo`, `maximo` | sobre `campo` numérico (obligatorio) |
| `porcentaje` | 0-100 sobre el grupo padre: el grupo con la última dimensión de `por` quitada (con una sola dimensión, el total). Sin `campo` usa filas; con `campo`, la suma |
| `{ nombre, reducir(filas) }` | lo que devuelva `reducir` (número o `null`) |

`donde` filtra las filas de esa medida, tanto en el grupo como en su padre. `nombre` es opcional (por defecto `tipo` o `tipo_campo`) y no puede repetirse.

## Reglas

- Solo existen los grupos con al menos una fila; no se inventan combinaciones vacías. Salen ordenados por categoría (números, textos, booleanos; `null` al final).
- Un valor de dimensión nulo o ausente forma su propio grupo (`clave: null`).
- Valores del `campo` nulos, ausentes, NaN, infinitos o no numéricos se descartan y se cuentan en `descartadas[medida]`.
- Sin valores válidos: `null` (sin dato), salvo `conteo`, que da 0. `porcentaje` con padre en 0 también da `null`.
- `por: []` devuelve siempre un único grupo con el total, aun con el conjunto vacío.
- Las dimensiones se indexan (un entero por categoría) la primera vez que se usan y se comparten con los conjuntos que salen de `filtrar`.

Rendimiento: 15 000 filas filtradas y agrupadas en pocos milisegundos (la prueba exige < 100 ms).
