## ADDED Requirements

### Requirement: Vectores en JSON independientes del lenguaje
Los vectores SHALL vivir en `contrato/reglas/vectores/*.json` y describir la semántica sin referirse a TypeScript. Cada archivo tiene `descripcion`, un `catalogo` (lista de actividades) o una `plantilla` (id de una plantilla), `reglas` (omitido cuando hay `plantilla`) y `casos`. Un caso tiene `nombre`, `resultados` (por `clave`) y `esperado`, donde solo se verifican las claves presentes: `condiciones`, `faltan`, `texto`, `nota_final`, `estado_final` y `errores` (códigos de `validarReglas`).

#### Scenario: Caso con esperado parcial
- **WHEN** un caso solo declara `esperado.condiciones`
- **THEN** el corredor verifica solo las condiciones y no la nota ni el estado

### Requirement: Corredor en la suite del tablero
`app/src/reglas/vectores.test.ts` SHALL leer todos los archivos de `contrato/reglas/vectores/`, ejecutar cada caso contra el evaluador y fallar con el nombre del archivo y del caso. Un archivo de vectores sin casos o un caso sin `esperado` MUST hacer fallar la suite.

#### Scenario: Caso sin esperado
- **WHEN** un caso no tiene `esperado`
- **THEN** la suite falla con el nombre del archivo y del caso

#### Scenario: Corrida completa
- **WHEN** se ejecuta vitest sobre el paquete de reglas
- **THEN** corre un test por cada caso de cada archivo

### Requirement: Cobertura mínima de los vectores
Los vectores SHALL cubrir como mínimo: cada operador con casos verdadero y falso; el límite inclusivo de `aprobacion_min` y `nota_min`; escala por texto con distinta capitalización; borrador, pendiente y sin resultado; actividad no incluida en `todas`, `alguna`, `al_menos` y `no`; raíz descartada; ciclo; redondeo en 6,5 y con error de coma flotante; faltantes en ambos modos; estado final con comodín; y cada escenario de las cuatro plantillas.

#### Scenario: Nuevo operador sin vectores
- **WHEN** un cambio agrega un operador al esquema y no agrega vectores
- **THEN** una prueba que compara los operadores del esquema con los cubiertos por los vectores falla

### Requirement: Vectores de validación estática
Los vectores SHALL incluir al menos un archivo con reglas inválidas y los códigos esperados de `validarReglas`: `version_no_soportada`, `nodo_invalido`, `operador_desconocido`, `rango_invalido`, `id_duplicado`, `condicion_inexistente`, `ciclo_de_condiciones`, `clave_desconocida`, `sin_criterio_de_aprobacion`, `nota_min_sobre_escala`, `pesos_no_suman_uno` y `estado_final_invalido`.

#### Scenario: Cada código tiene un caso
- **WHEN** se listan los códigos de error del evaluador
- **THEN** cada uno aparece en algún caso de `errores`

### Requirement: Datos sintéticos
Los vectores y las plantillas MUST NOT contener datos de personas: los resultados se identifican solo por `clave` y no incluyen nombres ni ids de Moodle.

#### Scenario: Guardia de datos personales
- **WHEN** CI ejecuta la guardia sobre `contrato/reglas/`
- **THEN** no encuentra correos, ids de usuario ni nombres
