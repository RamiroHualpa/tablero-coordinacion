# Reglas académicas

Lenguaje declarativo que calcula, en el navegador, las condiciones de cursada de un dictado (habilitado al parcial, regular, promocionado), la nota final y el estado final. Esta carpeta es **contrato**: no depende de ningún lenguaje. El evaluador de referencia está en TypeScript (`app/src/reglas/`) y los vectores dejan la semántica lista para portarlo.

| Qué | Dónde |
|---|---|
| JSON Schema del documento de reglas (draft 2020-12) | `reglas.schema.json` |
| Plantillas de Prog I a IV | `plantillas/` |
| Vectores de prueba | `vectores/` |
| Evaluador TypeScript | `../../app/src/reglas/` |

## El documento

El documento se guarda en `dictado.reglas` (jsonb):

```json
{
  "version": 1,
  "condiciones": [
    { "id": "habilitado_p2", "nombre": "Habilitado al 2.º parcial",
      "si": { "todas": [ { "aprobada": "tp_u1" }, { "aprobada": "tp_u2" } ] } }
  ],
  "nota_final": { "ponderada": [ [ { "promedio": ["p1", "p2"] }, 0.4 ], [ "tpi", 0.6 ] ],
                  "sobre": 10, "redondeo": "medio_arriba", "faltantes": "invalida" },
  "estado_final": [ ["habilitado_p2", "Habilitado"], ["*", "En curso"] ]
}
```

Operadores (cada nodo tiene exactamente uno):

| Operador | Verdadero cuando |
|---|---|
| `todas: [expr…]` / `alguna: [expr…]` | todas / alguna de las expresiones |
| `al_menos: [n, [expr…]]` | al menos `n` de la lista |
| `no: expr` | la expresión es falsa (bivaluado: un faltante cuenta como falso) |
| `aprobada: clave` | actividad incluida, corregida y que cumple `aprobacion_etiquetas` (texto) o `aprobacion_min` (puntos) |
| `desaprobada: clave` | corregida y que no cumple el criterio de `aprobada` (distinto de «todavía no aprobó») |
| `entregada: clave` | `entrega = entregada` (un borrador no cuenta) |
| `nota_min: [clave, %]` | corregida y `nota / nota_max * 100 >= %`; no vale para escalas de texto |
| `cantidad_aprobadas: {tipo, min}` | al menos `min` actividades incluidas de ese `tipo` aprobadas |
| `condicion: id` | la otra condición se cumple (el orden en el documento no importa; sin ciclos) |

Las actividades se nombran por su `clave` semántica del catálogo (`tp_u1`, `tpi`), nunca por `cmid`. Una actividad con `incluida = false` se poda del árbol antes de evaluar. Un resultado ausente equivale a `sin_entrega`.

## Plantillas

Cada plantilla es `{id, nombre, descripcion, catalogo_sugerido, reglas}`. Se **copian** a `dictado.reglas` al crear un dictado: cambiar una plantilla no altera dictados existentes. `catalogo_sugerido` es orientativo (claves, tipo, obligatoriedad, escala y criterio de aprobación de cada actividad). Los casos que la norma de cada materia no define están nombrados en las propias reglas (condiciones `a_definir_…` y `tpi_sin_entregar`) para que coordinación los vea y los edite.

## Vectores

Cada archivo de `vectores/` tiene `descripcion`, un `catalogo` (o una `plantilla`, que aporta su `catalogo_sugerido` y sus `reglas`), `reglas` (opcional si hay plantilla) y `casos`. Un caso puede traer sus propias `reglas` o `catalogo`, y `catalogo_cambios` (campos que se pisan por clave, por ejemplo `{"tp5": {"incluida": false}}`).

`esperado` verifica solo las claves presentes:

| Clave | Contenido |
|---|---|
| `condiciones` | `{id: true/false}` |
| `faltan` | `{id: [{clave, motivo}]}` |
| `texto` | `{id: "frase en español"}` |
| `nota_final` | número o `null` |
| `nota_final_faltan` | `[{clave, motivo}]` |
| `estado_final` | etiqueta o `null` |
| `errores` / `avisos` | códigos de `validarReglas` por nivel, sin importar el orden |

Notación abreviada (la expanden los corredores; los datos reales usan el `resultado` completo del contrato):

- Actividad: se omiten `tipo` (`tp`), `incluida` (`true`), `obligatoria` (`true`), `nota_max`, `aprobacion_min` y `aprobacion_etiquetas` (`null`).
- Resultado: un número es una nota corregida; `"sin_entrega"`, `"borrador"` y `"pendiente"` son esas situaciones; cualquier otro texto es una etiqueta de escala corregida; un objeto parcial completa lo que falta con `entrega: entregada`, `correccion: corregida` y `nota`/`nota_texto` nulos.
- `tolerante: true` en un caso evalúa en modo tolerante (claves desconocidas dan falso con motivo `sin_criterio`).

Los vectores no contienen datos de personas: los resultados se identifican solo por `clave`.
