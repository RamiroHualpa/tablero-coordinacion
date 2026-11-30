## 1. Lenguaje y esquema

- [x] 1.1 Escribir `contrato/reglas/reglas.schema.json` (draft 2020-12): documento, condición, nodo con un solo operador, `nota_final`, `estado_final`, sin propiedades extra
- [x] 1.2 Definir los tipos TypeScript en `app/src/reglas/tipos.ts` a partir del esquema (`ActividadCatalogo`, `Resultado`, `Reglas`, `Evaluacion`, `Hallazgo`, `Faltante`)
- [x] 1.3 Implementar `validar.ts` con todos los códigos: `version_no_soportada`, `nodo_invalido`, `operador_desconocido`, `rango_invalido`, `id_duplicado`, `condicion_inexistente`, `ciclo_de_condiciones`, `clave_desconocida`, `sin_criterio_de_aprobacion`, `nota_min_sobre_escala`, `pesos_no_suman_uno`, `estado_final_invalido` y el aviso `condicion_vacia`
- [x] 1.4 Pruebas: documento mínimo, propiedad desconocida, dos operadores en un nodo, `al_menos` fuera de rango, ciclo con su cadena, referencia hacia adelante, `desaprobada` aceptada

## 2. Evaluación de condiciones

- [x] 2.1 `normalizar.ts`: texto de etiquetas, porcentaje con tolerancia 1e-9
- [x] 2.2 `podar.ts`: poda de actividades no incluidas con las identidades de `todas`, `alguna`, `al_menos` y `no`, raíz descartada
- [x] 2.3 `evaluar.ts`: átomos `aprobada`, `entregada`, `desaprobada`, `nota_min`, `cantidad_aprobadas`; lógicos; `condicion` con memoización; resultado ausente como sin entrega
- [x] 2.4 `explicar.ts`: `faltan` y `texto` para cada operador según el diseño
- [x] 2.5 `evaluarVarios` con validación y poda una sola vez y opción `tolerante`
- [x] 2.6 Pruebas: límites inclusivos, escala por texto, borrador, pendiente con nota presente, `no` sobre faltante, actividad excluida en cada operador, textos de explicación, determinismo, ausencia de imports externos y rendimiento de 5 000 alumnos

## 3. Nota final y estado

- [x] 3.1 `nota_final.ts`: ponderada con normalización a porcentaje, `promedio`, `sobre`, `faltantes` (`invalida` y `cero`)
- [x] 3.2 Redondeo `ninguno`, `medio_arriba`, `arriba`, `abajo` con limpieza de coma flotante
- [x] 3.3 `estado_final` con comodín y validación de su posición
- [x] 3.4 Pruebas: 6,5 a 7, 6,499999999999999 a 7, 6,49 a 6, máximos distintos, faltantes en ambos modos, estado con y sin comodín

## 4. Plantillas

- [x] 4.1 `contrato/reglas/plantillas/prog1-mendoza.json` con reglas y `catalogo_sugerido`
- [x] 4.2 `contrato/reglas/plantillas/prog2-tupad.json`
- [x] 4.3 `contrato/reglas/plantillas/prog3-rivadavia.json`
- [x] 4.4 `contrato/reglas/plantillas/prog4-tupad.json`
- [x] 4.5 Prueba que valida cada plantilla contra el esquema y con `validarReglas` (cero errores)

## 5. Vectores y corredor

- [x] 5.1 Vectores de operadores: `operadores-logicos`, `operadores-de-actividad`, `faltantes-y-no-incluidas`, `explicaciones`
- [x] 5.2 Vectores de `nota-final`, `estado-final` y `validacion-estatica` (un caso por cada código de error)
- [x] 5.3 Vectores de las cuatro plantillas con todos los escenarios de la spec, incluidos los vacíos de la norma de Prog IV
- [x] 5.4 `app/src/reglas/vectores.test.ts`: un test por caso, falla con archivo y caso, rechaza archivos sin casos y casos sin `esperado`
- [x] 5.5 Prueba de cobertura: cada operador del esquema aparece en los vectores y cada código de error aparece en algún `errores`
- [x] 5.6 Verificar que la guardia de datos personales del change 1 pasa sobre `contrato/reglas/`
- [x] 5.7 Ejecutar la suite completa con `npm test` desde `app/` (sin instalar ningún servicio)
