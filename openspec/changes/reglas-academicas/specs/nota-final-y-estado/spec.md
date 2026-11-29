## ADDED Requirements

### Requirement: Nota final ponderada
`nota_final` SHALL tener la forma `{ponderada: [[componente, peso], ...], sobre?, redondeo?, faltantes?}`. Un componente es una `clave` de actividad o `{promedio: [clave, ...]}`. Los pesos MUST sumar 1 con tolerancia de 1e-9 (si no, `pesos_no_suman_uno`) y cada peso MUST estar entre 0 y 1. Cada componente se normaliza a porcentaje de su `nota_max`; el resultado es `suma(peso * porcentaje) / 100 * sobre`, con `sobre` por defecto 100.

#### Scenario: Prog III con máximos distintos
- **WHEN** `tpi` vale 80/100, `p1` 7/10 y `p2` 9/10 con pesos 0,6, 0,2 y 0,2 y `sobre: 10`
- **THEN** la nota final es 0,6 * 80 + 0,2 * 70 + 0,2 * 90 = 80 por ciento, es decir 8

#### Scenario: Pesos que no suman 1
- **WHEN** los pesos suman 0,9
- **THEN** `validarReglas` informa `pesos_no_suman_uno`

### Requirement: Promedio de actividades
`{promedio: [claves]}` SHALL ser la media aritmética de los porcentajes de las actividades listadas, cada una con su propio `nota_max`. Una lista vacía MUST rechazarse. Solo se admiten actividades con nota numérica; usar una actividad con `aprobacion_etiquetas` MUST informarse como `nota_min_sobre_escala`.

#### Scenario: Promedio de dos parciales
- **WHEN** `p1` vale 70/100 y `p2` 50/100
- **THEN** el componente `{promedio:["p1","p2"]}` vale 60

### Requirement: Componentes faltantes
Un componente cuya actividad no tiene nota corregida es faltante. Con `faltantes: "invalida"` (valor por defecto) la nota final MUST ser `null` y `faltan` MUST listar los componentes faltantes con su motivo; con `faltantes: "cero"` el componente cuenta 0. En un `promedio`, la falta de cualquier actividad convierte al componente completo en faltante.

#### Scenario: Sin TPI no hay nota final
- **WHEN** falta el resultado de `tpi` y `faltantes` es `invalida`
- **THEN** `nota_final.valor` es `null` y `faltan` contiene `tpi` con motivo `sin_nota`

#### Scenario: Faltante como cero
- **WHEN** `faltantes` es `cero` y falta `p2`
- **THEN** `p2` aporta 0 a la suma

### Requirement: Redondeo
`redondeo` SHALL ser `ninguno` (por defecto), `medio_arriba`, `arriba` o `abajo`. Los tres últimos redondean al entero de la escala `sobre`; `medio_arriba` sube desde la mitad exacta (6,5 pasa a 7; 6,49 pasa a 6) y MUST ser inmune al error de coma flotante (6,499999999999 por acumulación se trata como 6,5). Con `ninguno` el valor se informa limpio a 6 decimales.

#### Scenario: Medio hacia arriba
- **WHEN** la nota calculada es 6,5
- **THEN** con `medio_arriba` la nota final es 7

#### Scenario: Error de coma flotante
- **WHEN** la suma ponderada da 6,499999999999999
- **THEN** con `medio_arriba` la nota final es 7

#### Scenario: Hacia abajo
- **WHEN** la nota calculada es 6,9 y el redondeo es `abajo`
- **THEN** la nota final es 6

### Requirement: Estado final
`estado_final` SHALL ser una lista ordenada de pares `[id_de_condicion, etiqueta]` evaluada en orden; gana el primer par cuya condición se cumple. El id especial `"*"` siempre se cumple y MUST ser el último par. Si ningún par se cumple y no hay `"*"`, el estado final es `null`. Cada id MUST existir (`condicion_inexistente`) y `"*"` en otra posición MUST rechazarse (`estado_final_invalido`).

#### Scenario: Primer par que se cumple
- **WHEN** `promocion` y `regular` se cumplen y el orden es promoción, regular, `*`
- **THEN** el estado final es «Promocionado»

#### Scenario: Comodín en el medio
- **WHEN** `"*"` aparece antes de otro par
- **THEN** `validarReglas` informa `estado_final_invalido`

#### Scenario: Sin coincidencia ni comodín
- **WHEN** ninguna condición se cumple y no hay `"*"`
- **THEN** `estado_final.etiqueta` es `null`
