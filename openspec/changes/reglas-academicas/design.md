# Diseño: reglas-academicas

## Contexto

La sección 7 de `docs/arquitectura.md` fija el esquema general (`condiciones`, `nota_final`, `estado_final`) y los operadores v1. Este diseño decide dónde vive cada pieza, cómo se evalúa exactamente y cómo quedan expresadas las cuatro materias reales.

## Decisiones

### 1. Dónde vive cada cosa

| Pieza | Carpeta | Motivo |
|---|---|---|
| JSON Schema del lenguaje, plantillas y vectores | `contrato/reglas/` | Son contrato: no dependen de ningún lenguaje y los puede leer cualquier validador futuro (Python, SQL) |
| Evaluador TypeScript | `app/src/reglas/` | Una sola cadena de herramientas (vite, vitest, tsc) y el tablero lo importa directo. Se mantiene sin importar nada de React ni de Supabase, de modo que moverlo a un paquete aparte sea mover una carpeta |
| Corredor de vectores | `app/src/reglas/vectores.test.ts` | Lee `../../../contrato/reglas/vectores/` |

```
contrato/reglas/
├─ reglas.schema.json
├─ plantillas/ prog1-mendoza.json  prog2-tupad.json  prog3-rivadavia.json  prog4-tupad.json
└─ vectores/   operadores-logicos.json  operadores-de-actividad.json  faltantes-y-no-incluidas.json
               explicaciones.json  nota-final.json  estado-final.json  validacion-estatica.json
               prog1-mendoza.json  prog2-tupad.json  prog3-rivadavia.json  prog4-tupad.json
app/src/reglas/
├─ tipos.ts        ActividadCatalogo, Resultado, Reglas, Evaluacion, Hallazgo, Faltante
├─ normalizar.ts   texto de etiquetas (minúsculas, sin acentos, espacios colapsados), porcentaje, redondeo
├─ validar.ts      validarReglas
├─ podar.ts        poda de actividades no incluidas
├─ preparar.ts     prepararReglas: validación, poda y tablas de consulta (una sola vez por lote)
├─ evaluar.ts      evaluar, evaluarVarios, evaluarPreparadas
├─ explicar.ts     faltan y texto en español
├─ nota_final.ts   ponderada, promedio, redondeo, estado_final
├─ index.ts
└─ pruebas/soporte.ts   lectura de plantillas y vectores y notación abreviada (solo pruebas)
```

### 2. Tipos de entrada

```ts
type ActividadCatalogo = {
  clave: string; tipo: 'tp'|'parcial'|'recuperatorio'|'tpi'|'cierre_unidad'|'cuestionario'|'otro';
  incluida: boolean; obligatoria: boolean;
  nota_max: number | null;              // puntos; en escalas, la cantidad de valores
  aprobacion_min: number | null;        // en los mismos puntos que `nota`
  aprobacion_etiquetas: string[] | null; // texto de escala que aprueba
  titulo?: string;
};
type Resultado = { entrega: 'entregada'|'borrador'|'sin_entrega'|'no_aplica';
                   correccion: 'corregida'|'pendiente'|'no_aplica';
                   nota: number | null; nota_texto: string | null };
type Entrada = Record<string /* clave */, Resultado | undefined>;
```

El mapeo `cmid → clave` lo hace quien llama (la capa de datos del tablero); el evaluador nunca ve `cmid` ni datos personales.

### 3. Semántica, en una tabla

| Operador | Verdadero cuando | Motivo del falso |
|---|---|---|
| `aprobada: c` | incluida ∧ corregida ∧ (si hay etiquetas: texto normalizado ∈ etiquetas; si no: `nota ≥ aprobacion_min`) | `sin_entrega`, `borrador`, `pendiente_de_correccion`, `sin_nota`, `nota_insuficiente`, `sin_criterio` |
| `entregada: c` | incluida ∧ `entrega = entregada` | `sin_entrega`, `borrador` |
| `desaprobada: c` | incluida ∧ corregida ∧ no cumple el criterio de `aprobada` | el que corresponda a por qué no está desaprobada (sin corregir, o aprobada) |
| `nota_min: [c, p]` | incluida ∧ corregida ∧ sin etiquetas ∧ `nota/nota_max·100 ≥ p` | `sin_nota`, `pendiente_de_correccion`, `nota_insuficiente` |
| `cantidad_aprobadas: {tipo, min}` | `#{a incluida, tipo, aprobada} ≥ min` | conteo y faltantes |
| `al_menos: [n, L]` | al menos `n` elementos de `L` verdaderos | los de `L` que fallan |
| `todas` / `alguna` / `no` | lógica clásica | unión de faltantes / de todos los operandos / `condicion_no_cumplida` |
| `condicion: id` | resultado de esa condición (memoizado) | los de esa condición |

Por qué `aprobacion_min` en puntos y `nota_min` en porcentaje: `aprobacion_min` es una propiedad de la actividad que coordinación copia de lo que ve en Moodle (puntos); `nota_min` es un umbral escrito en una regla, que debe sobrevivir a que el aula pase de /10 a /100. Los dos conviven y la tabla anterior lo hace explícito en cada mensaje de error.

### 4. Faltantes, no incluidas y tres valores

Bivaluado: el evaluador responde «hoy cumple / hoy no cumple» y explica el porqué con motivos. Un alumno con el TPI sin corregir no cumple «TPI aprobado» y la explicación dice `pendiente_de_correccion`; la vista puede mostrarlo como «a la espera» sin que el motor tenga un tercer valor. La alternativa trivalente (verdadero, falso, indeterminado) obligaría a definir `no` e `al_menos` sobre «indeterminado» y complica los vectores; se difiere si aparece una necesidad real (por ejemplo, proyecciones de la planificación).

Consecuencia: `no` invierte el booleano. `no nota_min(c, 40)` es verdadero si falta la nota. Las plantillas lo evitan protegiendo la condición con `entregada` (ver `extraordinaria` en Prog IV) o usando `desaprobada`, que exige corrección. `desaprobada` es el único operador nuevo; surge de dos reglas reales (RTPI de Prog I y «oral incorrecta» de Prog IV) que no se pueden escribir bien con `no aprobada`.

Actividades no incluidas: se podan del árbol antes de evaluar (ver spec). Es la forma natural de que el simulador responda «¿y si no pedimos TP5?» cambiando `incluida`, sin editar la regla. `n` de `al_menos` no se reduce para no relajar la exigencia sin que nadie lo decida; si queda inalcanzable, `validarReglas` lo avisa.

### 5. Explicación

`explicar.ts` recorre el árbol por condición y arma `faltan` (hojas que explican el falso) y `texto`. Reglas de redacción:

- `todas`: une los faltantes de los operandos falsos → «Le falta: a (motivo), b (motivo)».
- `alguna`: «Le falta al menos una de: a (motivo), b (motivo)».
- `al_menos`: «Le faltan k de: …», con `k = n − verdaderos`.
- `cantidad_aprobadas`: «Tiene x de y tipo aprobados; le faltan z».
- `no`: «Se cumple «<nombre de la condición>» y no debía cumplirse».
- Verdadera: «Cumple». Raíz podada: «Sin requisitos vigentes».
- Las claves se muestran como `clave`; si el catálogo trae `titulo`, la interfaz puede reemplazarlas. El texto nunca incluye nombres de personas.

### 6. Nota final

`valor = Σ peso_i · pct_i / 100 · sobre`. `pct` de una actividad = `nota / nota_max · 100`. El resultado intermedio se limpia con `Math.round(x · 1e9) / 1e9` antes de redondear, y `medio_arriba` usa `Math.floor(x + 0.5 + 1e-9)`; así 6,499999999999999 sube a 7 y 6,49 no. `ninguno` devuelve el valor limpio a 6 decimales (la vista decide cuántos mostrar). Los componentes con `aprobacion_etiquetas` están prohibidos: en el contrato la `nota` de una escala es una posición, no un puntaje, y las escalas del campus pueden estar invertidas.

### 7. Las cuatro plantillas

Claves usadas: `tp_uN` (TP de la unidad N), `cierre_uN`, `tp1..tp5` (Prog III), `p1`, `p2`, `tpi`, `cuestionario`, `oral1`, `oral2`.

**Prog I Mendoza**

```json
{ "version": 1,
  "condiciones": [
    { "id": "cierres_obligatorios", "nombre": "Cierres U1-U5 y U9 aprobados",
      "si": { "todas": [ {"aprobada":"cierre_u1"}, {"aprobada":"cierre_u2"}, {"aprobada":"cierre_u3"},
                         {"aprobada":"cierre_u4"}, {"aprobada":"cierre_u5"}, {"aprobada":"cierre_u9"} ] } },
    { "id": "tpi_aprobado", "nombre": "TPI aprobado", "si": { "aprobada": "tpi" } },
    { "id": "cumple_obligatorios", "nombre": "Cumple los obligatorios",
      "si": { "todas": [ {"condicion":"cierres_obligatorios"}, {"condicion":"tpi_aprobado"} ] } },
    { "id": "va_a_rtpi", "nombre": "Desaprobó el TPI: va al RTPI", "si": { "desaprobada": "tpi" } },
    { "id": "tpi_sin_entregar", "nombre": "TPI sin entregar (a definir por coordinación: ¿también va al RTPI?)",
      "si": { "no": { "entregada": "tpi" } } } ],
  "estado_final": [ ["cumple_obligatorios","Cumple obligatorios"], ["va_a_rtpi","Va al RTPI"], ["*","En curso"] ] }
```

**Prog II TUPaD**

```json
{ "version": 1,
  "condiciones": [
    { "id": "habilitado_2p", "nombre": "Habilitado al 2.º parcial",
      "si": { "todas": [ {"aprobada":"tp_u1"}, {"aprobada":"tp_u2"}, {"aprobada":"tp_u3"}, {"aprobada":"tp_u4"},
                         {"aprobada":"tp_u5"}, {"aprobada":"tp_u6"}, {"aprobada":"tp_u7"}, {"aprobada":"tp_u8"} ] } },
    { "id": "habilitado_recuperatorio", "nombre": "Habilitado al recuperatorio", "si": { "condicion": "habilitado_2p" } },
    { "id": "promocion", "nombre": "Promociona",
      "si": { "todas": [ {"nota_min":["p1",60]}, {"nota_min":["p2",60]}, {"nota_min":["tpi",60]} ] } } ],
  "nota_final": { "ponderada": [ [ {"promedio":["p1","p2"]}, 0.4 ], ["tpi", 0.6] ],
                  "sobre": 10, "redondeo": "ninguno", "faltantes": "invalida" },
  "estado_final": [ ["promocion","Promocionado"], ["*","No promociona"] ] }
```

**Prog III**

```json
{ "version": 1,
  "condiciones": [
    { "id": "habilitado_p2", "nombre": "Habilitado al P2",
      "si": { "todas": [ {"aprobada":"tp1"}, {"aprobada":"tp2"}, {"aprobada":"tp3"} ] } },
    { "id": "habilitado_tpi", "nombre": "Habilitado al TPI",
      "si": { "todas": [ {"aprobada":"tp1"}, {"aprobada":"tp2"}, {"aprobada":"tp3"}, {"aprobada":"tp4"},
                         {"aprobada":"p1"}, {"aprobada":"p2"} ] } } ],
  "nota_final": { "ponderada": [ ["tpi",0.6], ["p1",0.2], ["p2",0.2] ],
                  "sobre": 10, "redondeo": "medio_arriba", "faltantes": "invalida" },
  "estado_final": [ ["habilitado_tpi","Habilitado al TPI"], ["habilitado_p2","Habilitado al P2"], ["*","En curso"] ] }
```

**Prog IV TUPaD**

```json
{ "version": 1,
  "condiciones": [
    { "id": "habilitado_2p", "nombre": "Habilitado al 2.º parcial",
      "si": { "todas": [ {"aprobada":"tp_u1"}, {"aprobada":"tp_u2"}, {"aprobada":"tp_u3"}, {"aprobada":"tp_u4"},
                         {"aprobada":"tp_u5"}, {"nota_min":["tp_u6",60]} ] } },
    { "id": "promocion", "nombre": "Promociona",
      "si": { "todas": [ {"nota_min":["cuestionario",60]}, {"aprobada":"oral1"}, {"aprobada":"oral2"}, {"aprobada":"tpi"} ] } },
    { "id": "regular_con_oral_incorrecta", "nombre": "60 % o más con una oral incorrecta",
      "si": { "todas": [ {"nota_min":["cuestionario",60]}, {"alguna":[ {"desaprobada":"oral1"}, {"desaprobada":"oral2"} ]} ] } },
    { "id": "regular_40_a_59", "nombre": "40 a 59 % con las dos orales correctas",
      "si": { "todas": [ {"nota_min":["cuestionario",40]}, {"no":{"nota_min":["cuestionario",60]}},
                         {"aprobada":"oral1"}, {"aprobada":"oral2"} ] } },
    { "id": "regular", "nombre": "Regular",
      "si": { "alguna": [ {"condicion":"regular_con_oral_incorrecta"}, {"condicion":"regular_40_a_59"} ] } },
    { "id": "extraordinaria", "nombre": "Extraordinaria",
      "si": { "todas": [ {"entregada":"cuestionario"},
                         {"alguna":[ {"no":{"nota_min":["cuestionario",40]}},
                                     {"todas":[ {"desaprobada":"oral1"}, {"desaprobada":"oral2"} ]} ]} ] } },
    { "id": "a_definir_una_oral_correcta", "nombre": "A definir por coordinación: 40 a 59 % con una sola oral correcta",
      "si": { "todas": [ {"nota_min":["cuestionario",40]}, {"no":{"nota_min":["cuestionario",60]}},
                         {"alguna":[ {"aprobada":"oral1"}, {"aprobada":"oral2"} ]},
                         {"no":{"todas":[ {"aprobada":"oral1"}, {"aprobada":"oral2"} ]}} ] } },
    { "id": "a_definir_tpi_desaprobado",
      "nombre": "A definir por coordinación: 60 % o más con las dos orales correctas y el TPI desaprobado",
      "si": { "todas": [ {"nota_min":["cuestionario",60]}, {"aprobada":"oral1"}, {"aprobada":"oral2"},
                         {"desaprobada":"tpi"} ] } },
    { "id": "a_definir_por_coordinacion", "nombre": "Caso que la norma no contempla (a definir por coordinación)",
      "si": { "alguna": [ {"condicion":"a_definir_una_oral_correcta"}, {"condicion":"a_definir_tpi_desaprobado"} ] } } ],
  "estado_final": [ ["promocion","Promocionado"], ["extraordinaria","Extraordinaria"], ["regular","Regular"],
                    ["a_definir_por_coordinacion","Sin definir"], ["*","Sin definir"] ] }
```

`catalogo_sugerido` de cada plantilla:

| Plantilla | Actividades | Criterio de aprobación sugerido |
|---|---|---|
| Prog I | `cierre_u1..u5`, `cierre_u9` (tipo `cierre_unidad`, obligatoria); `tpi` (obligatoria) | cierres: `aprobacion_etiquetas: ["aprobado"]`; `tpi`: `nota_max 100`, `aprobacion_min 60` |
| Prog II | `tp_u1..u8` (`tp`), `p1`, `p2` (`parcial`), `tpi` | TP: etiquetas `["aprobado"]`; parciales y TPI: `nota_max 100`, `aprobacion_min 60` |
| Prog III | `tp1..tp4` (obligatorias), `tp5` (`obligatoria: false`), `p1`, `p2`, `tpi` | TP: etiquetas; parciales y TPI: `nota_max 10`, `aprobacion_min 6` |
| Prog IV | `tp_u1..u5` (escala; `nota_max` = cantidad de valores), `tp_u6` (`nota_max 100`), `cuestionario`, `oral1`, `oral2` (tipo `otro`), `tpi` | U1-U5: `["aprobado","satisfactorio","supera lo esperado"]`; U6 `aprobacion_min 60`; orales `["correcta"]`; TPI `aprobacion_min 60` |

### 8. Vacíos de las normas que las plantillas dejan a la vista

- **Prog IV, cuestionario de 40 a 59 % con una sola oral correcta**, y **cuestionario de 60 % o más con las dos orales correctas y el TPI desaprobado**: la norma que se pasó no los clasifica. La plantilla no inventa una respuesta: los deja en «Sin definir» y los hace visibles con tres condiciones editables (`a_definir_una_oral_correcta`, `a_definir_tpi_desaprobado` y su unión `a_definir_por_coordinacion`, que el estado final mapea a «Sin definir» antes del comodín). Cuando coordinación decida, alcanza con cambiar la etiqueta de ese par o mover las condiciones por encima de «Regular»; los vectores fijan hoy «Sin definir». Un TPI sin entregar o sin corregir con las dos orales correctas todavía no es un caso a definir (queda «Sin definir» por el comodín).
- **Prog I, TPI sin entregar**: «quien no lo aprueba va al RTPI» se modeló con `desaprobada`; quien no entregó queda «En curso» hasta que el docente lo corrija o coordinación defina una fecha de cierre (v1 no evalúa fechas). La condición `tpi_sin_entregar` deja el caso a la vista sin cambiar el estado. Si la intención es que un TPI no entregado también vaya al RTPI, la condición pasa a `{"no":{"condicion":"tpi_aprobado"}}` y el estado «En curso» pierde sentido después de la fecha de entrega.
- **Prog II, recuperatorio**: la nota final usa `promedio(p1, p2)`; que el recuperatorio reemplace al 2.º parcial no está expresado (haría falta `mejor_de`). Hasta entonces, coordinación carga la nota del recuperatorio en la actividad `p2` o espera la v1.1.

## Riesgos

- Que coordinación escriba umbrales ambiguos (`aprobacion_min` en porcentaje por error). Mitigación: el editor del change 9 muestra la unidad y `validarReglas` compara contra `nota_max` (un `aprobacion_min` mayor que `nota_max` es un hallazgo).
- Divergencia entre el esquema y el evaluador: la prueba que compara los operadores del esquema con los de los vectores y con los del evaluador la detecta.

## Supuestos

- **Catálogo (change 3)**: `actividad.aprobacion_etiquetas text[]` (nulo por defecto) lo define el change 3, que también la incluye en las columnas actualizables por coordinación; el change 9 ofrece su edición. `aprobacion_min` se interpreta en puntos de Moodle. El evaluador solo depende de la forma `ActividadCatalogo`.
- **Contrato (change 2)**: se usan las enumeraciones `entrega` y `correccion` tal como están. En una escala, `nota` es la posición (desde 1) y `nota_texto` la etiqueta; por eso el criterio de aprobación de una escala se escribe por texto. Un cuestionario o foro con nota se informa `entregada` y `corregida` (lo hace la skill).
- **Orales de Prog IV**: se asumen cargadas como actividades con escala de texto «Correcta»/«Incorrecta». Si son numéricas, las etiquetas se reemplazan por `aprobacion_min`.
- **Cierres de Prog I**: «obligatorios» se interpreta como aprobados (no solo entregados). Cambiar `aprobada` por `entregada` en la plantilla basta si la intención es otra.
- **Escalas de las notas de Prog II y III**: sobre 10 para la nota final; los máximos de cada actividad se ajustan en el catálogo.
- **Prog II**: «parciales y TPI ≥ 60 %» se leyó como cada uno por separado (no el promedio). Sin estados finales explícitos en la norma, se usa «Promocionado» y «No promociona».
- **Prog III**: no hay estado de promoción en la norma recibida; el estado final solo informa la habilitación.
- **Un solo evaluador**: no se hace un evaluador SQL; las condiciones no se persisten.
- **Idioma de los motivos**: los códigos de motivo son identificadores en español (`sin_entrega`); la traducción a frases vive en `explicar.ts`.

Decisiones de implementación no previstas arriba:

- **Motivos de cada átomo**: en `aprobada` y `desaprobada`, si el resultado no está corregido, manda `sin_entrega`, luego `borrador`, luego `pendiente_de_correccion` y por último `sin_nota`. En `nota_min`, un resultado ausente, sin entrega o en borrador es `sin_nota` (así lo pide la spec) y solo `correccion = pendiente` da `pendiente_de_correccion`. `desaprobada` falsa porque la actividad está aprobada informa `condicion_no_cumplida`. Un corregido sin nota (que el contrato no admite) cuenta como desaprobado.
- **`nota_min` sobre una actividad sin `nota_max`** (o con `nota_max` 0) evalúa falso con motivo `sin_criterio`; no tiene código de validación propio.
- **Listas que se vacían por la poda**: una condición cuya raíz se descartó, o es una lista raíz vacía de `todas`, es verdadera con «Sin requisitos vigentes»; una `alguna` o `al_menos` raíz vacía es falsa con «No hay alternativas vigentes». Una lista anidada que se vació conserva la identidad de su operador (`todas` verdadera, `alguna` falsa). Un `al_menos` con menos operandos vigentes que `n` es falso con «Quedan menos alternativas vigentes que las exigidas».
- **Hallazgos adicionales** (avisos, no impiden evaluar): `al_menos_inalcanzable` (tras la poda quedan menos operandos que `n`, lo que el diseño pedía avisar) y `aprobacion_min_mayor_que_nota_max` (el riesgo de un mínimo escrito en porcentaje). Los errores estructurales de un documento (propiedad desconocida, id mal formado) usan `nodo_invalido`; un tipo de actividad desconocido en `cantidad_aprobadas` usa `rango_invalido`.
- **Modo `tolerante`**: solo deja pasar `clave_desconocida`, `sin_criterio_de_aprobacion` y `nota_min_sobre_escala`; cualquier otro error sigue lanzando `ReglasInvalidas`.
- **Nota final con actividad excluida o sin criterio**: un componente cuya actividad tiene `incluida = false` o es una escala de texto cuenta como faltante con motivo `sin_criterio` (la nota final no se recalcula con los pesos que quedan: eso lo tendría que decidir coordinación). Con `faltantes: "cero"` los faltantes aportan 0 pero se listan en `faltan`. En un `promedio` incompleto, `faltan` lista las actividades que faltan, no el componente.
- **`extraordinaria` de Prog IV con el cuestionario sin corregir**: `entregada` es verdadera y `nota_min` falsa, así que un cuestionario entregado pero pendiente de corrección figuraría como extraordinaria. Se asume que el cuestionario del campus se corrige solo (la skill lo informa `entregada` y `corregida`); si no fuera así, la condición necesita un operador «corregida».
- **Escalas de las plantillas**: las escalas de texto de cierres y TP de Prog I a III se sugieren con `nota_max 2` y las de TP de Prog IV con `nota_max 4`; el valor no interviene en ninguna regla y se corrige en el catálogo real.
- **Esquema**: `clave` es cualquier texto no vacío y `id` de condición sigue `^[a-z][a-z0-9_]*$`. La prueba del esquema vive en `contrato/src/reglas.test.ts` porque `ajv` es dependencia de `@tablero/contrato` y no de la app.
- **Rendimiento**: `normalizarTexto` guarda una memoria acotada (2 000 entradas) de textos normalizados; es solo un acelerador y no cambia ningún resultado.
