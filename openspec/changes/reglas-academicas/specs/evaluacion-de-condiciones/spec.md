## ADDED Requirements

### Requirement: Evaluador puro y sin dependencias
El evaluador SHALL vivir en `app/src/reglas/` como TypeScript sin dependencias de ejecución, sin acceso a red, reloj, azar ni DOM, y exportar `validarReglas`, `evaluar` y `evaluarVarios`. La misma entrada MUST producir siempre la misma salida. El evaluador recibe las reglas, el catálogo de actividades del dictado y los resultados de un alumno indexados por `clave`; no consulta la base.

#### Scenario: Determinismo
- **WHEN** se evalúa dos veces la misma entrada
- **THEN** las dos evaluaciones son idénticas en profundidad

#### Scenario: Paquete sin dependencias
- **WHEN** se inspeccionan los imports de `app/src/reglas/` excluyendo las pruebas
- **THEN** ninguno apunta a un paquete de `node_modules`

### Requirement: Qué es aprobada
`aprobada: clave` SHALL ser verdadero solo si la actividad es incluida, el resultado tiene `correccion = corregida` y: si la actividad tiene `aprobacion_etiquetas`, el `nota_texto` normalizado (minúsculas, sin acentos, espacios colapsados) está entre las etiquetas normalizadas; si no, `nota` es mayor o igual a `aprobacion_min` (en los mismos puntos que `nota`). Una actividad con ambos criterios usa las etiquetas.

#### Scenario: Escala por texto
- **WHEN** `tp_u1` tiene `aprobacion_etiquetas: ["Aprobado"]` y el resultado es `nota_texto: "aprobado "` corregida
- **THEN** `aprobada: tp_u1` es verdadero

#### Scenario: Numérica en el límite
- **WHEN** `tp_u6` tiene `aprobacion_min: 60` y la nota es 60
- **THEN** `aprobada: tp_u6` es verdadero
- **AND** con nota 59,99 es falso

#### Scenario: Nota presente pero sin corregir
- **WHEN** el resultado tiene `nota: 90` y `correccion: pendiente`
- **THEN** `aprobada` es falso con motivo `pendiente_de_correccion`

### Requirement: Qué son entregada y desaprobada
`entregada: clave` SHALL ser verdadero cuando `entrega = entregada` (un `borrador` no cuenta). `desaprobada: clave` SHALL ser verdadero cuando `correccion = corregida` y la actividad no cumple el criterio de `aprobada`. Ambos exigen actividad incluida.

#### Scenario: Borrador
- **WHEN** el resultado tiene `entrega: borrador`
- **THEN** `entregada` es falso con motivo `borrador`

#### Scenario: Corregida bajo el mínimo
- **WHEN** `tpi` tiene `aprobacion_min: 60` y el alumno sacó 45 corregido
- **THEN** `desaprobada: tpi` es verdadero y `aprobada: tpi` es falso

### Requirement: nota_min como porcentaje
`nota_min: [clave, p]` SHALL ser verdadero cuando `correccion = corregida`, `nota` no es nula y `nota / nota_max * 100 >= p`, con comparación inclusiva y tolerancia de 1e-9. `p` se expresa siempre como porcentaje de `nota_max`, aunque `nota_max` no sea 100. No está definido sobre actividades con `aprobacion_etiquetas`: su `nota` es la posición en la escala, no un puntaje.

#### Scenario: Máximo distinto de 100
- **WHEN** `p1` tiene `nota_max: 10`, la nota es 6 y la regla es `{"nota_min":["p1",60]}`
- **THEN** el resultado es verdadero

#### Scenario: Sin nota
- **WHEN** el alumno no tiene resultado para `p1`
- **THEN** `nota_min` es falso con motivo `sin_nota`

### Requirement: Resultados faltantes
Un resultado ausente para una actividad incluida SHALL tratarse como `entrega: sin_entrega`, `correccion: no_aplica`, sin nota. Los átomos `aprobada`, `entregada`, `desaprobada` y `nota_min` MUST evaluar falso en ese caso, con motivo `sin_entrega` o `sin_nota`. `no` invierte el valor booleano sin más; las reglas que usan `no` sobre una nota que puede faltar MUST protegerse con `entregada` o `desaprobada`.

#### Scenario: Alumno sin ningún resultado
- **WHEN** el alumno no tiene resultados y la regla es `{"todas":[{"aprobada":"tp_u1"},{"aprobada":"tp_u2"}]}`
- **THEN** el resultado es falso y `faltan` contiene `tp_u1` y `tp_u2` con motivo `sin_entrega`

#### Scenario: no sobre un faltante
- **WHEN** falta el resultado de `cuestionario` y la regla es `{"no":{"nota_min":["cuestionario",40]}}`
- **THEN** el resultado es verdadero (por eso la plantilla la protege con `entregada`)

### Requirement: Actividades no incluidas
Antes de evaluar, el evaluador SHALL podar los nodos que se refieren a actividades con `incluida = false`: se descartan de `todas`, `alguna` y `al_menos` (sin cambiar `n`); un `no` cuyo operando se descartó también se descarta; una lista vacía en `todas` es verdadera, en `alguna` es falsa y en `al_menos` es falsa. Una condición cuya raíz se descartó MUST evaluar verdadera con `texto: "Sin requisitos vigentes"`. `cantidad_aprobadas` cuenta solo actividades incluidas.

#### Scenario: Se excluye una actividad de la lista
- **WHEN** la regla exige `tp1..tp5` y `tp5` queda con `incluida = false`
- **THEN** el alumno con `tp1..tp4` aprobados cumple

#### Scenario: Raíz descartada
- **WHEN** la única actividad de una condición se excluye
- **THEN** la condición es verdadera con `texto: "Sin requisitos vigentes"` y `validarReglas` avisa `condicion_vacia`

### Requirement: Semántica de al_menos y cantidad_aprobadas
`al_menos: [n, lista]` SHALL ser verdadero cuando al menos `n` elementos de la lista son verdaderos. `cantidad_aprobadas: {tipo, min}` SHALL contar las actividades incluidas del catálogo de ese `tipo` para las que `aprobada` es verdadero y ser verdadero cuando el conteo es mayor o igual a `min`.

#### Scenario: Cinco de seis TP
- **WHEN** hay 6 actividades `tp` incluidas, 5 aprobadas, y la regla es `{"cantidad_aprobadas":{"tipo":"tp","min":5}}`
- **THEN** el resultado es verdadero
- **AND** con `min: 6` es falso

### Requirement: Explicación de por qué una condición es falsa
`evaluar` SHALL devolver, por condición, `{cumple, faltan, texto}`. `faltan` es la lista de `{clave, motivo}` que explican el falso, con motivos `sin_entrega`, `borrador`, `pendiente_de_correccion`, `sin_nota`, `nota_insuficiente`, `sin_criterio` o `condicion_no_cumplida`. `texto` es una frase en español, por ejemplo «Le falta: tp_u4 (sin entrega), tp_u5 (pendiente de corrección)».

#### Scenario: Faltan dos TP
- **WHEN** `habilitado` exige `tp_u1..tp_u5` y al alumno le falta `tp_u4` sin entregar y `tp_u5` sin corregir
- **THEN** `texto` es «Le falta: tp_u4 (sin entrega), tp_u5 (pendiente de corrección)»

#### Scenario: alguna falsa
- **WHEN** `alguna` tiene operandos `oral1` y `oral2` y ninguno aprobó
- **THEN** `texto` es «Le falta al menos una de: oral1 (sin entrega), oral2 (sin entrega)»

#### Scenario: cantidad_aprobadas falsa
- **WHEN** el alumno aprobó 5 de los 8 `tp` exigidos
- **THEN** `texto` es «Tiene 5 de 8 tp aprobados; le faltan 3»

#### Scenario: no falsa
- **WHEN** `no: {condicion: tpi_aprobado}` es falsa porque `tpi_aprobado` se cumple
- **THEN** `texto` es «Se cumple «TPI aprobado» y no debía cumplirse»

#### Scenario: Condición verdadera
- **WHEN** la condición se cumple
- **THEN** `cumple` es verdadero, `faltan` está vacío y `texto` es «Cumple»

### Requirement: Evaluación por lotes
`evaluarVarios(reglas, catalogo, alumnos)` SHALL evaluar muchos alumnos validando y podando las reglas una sola vez. Evaluar 5 000 alumnos con 10 condiciones y 30 actividades MUST completar en menos de 500 ms en la máquina de desarrollo, para que el simulador responda al instante.

#### Scenario: Comisión grande
- **WHEN** se evalúan 5 000 alumnos sintéticos
- **THEN** la prueba de rendimiento termina en menos de 500 ms

### Requirement: Rechazo de reglas inválidas al evaluar
`evaluar` SHALL lanzar `ReglasInvalidas` con los hallazgos de error cuando `validarReglas` devuelve algún hallazgo de nivel error, salvo que se llame con la opción `tolerante: true`, en cuyo caso los átomos con clave desconocida evalúan falso con motivo `sin_criterio`.

#### Scenario: Reglas con clave desconocida
- **WHEN** se evalúa con una regla que usa `tp_u99` inexistente
- **THEN** se lanza `ReglasInvalidas` con el hallazgo `clave_desconocida`
