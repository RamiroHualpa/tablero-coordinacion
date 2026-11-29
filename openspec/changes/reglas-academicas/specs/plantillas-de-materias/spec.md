## ADDED Requirements

### Requirement: Plantillas iniciales en el repositorio
El repositorio SHALL incluir en `contrato/reglas/plantillas/` cuatro plantillas, `prog1-mendoza.json`, `prog2-tupad.json`, `prog3-rivadavia.json` y `prog4-tupad.json`, con la forma `{id, nombre, descripcion, catalogo_sugerido, reglas}`. `reglas` MUST validar contra el esquema y `validarReglas` con su `catalogo_sugerido` MUST devolver cero errores. `catalogo_sugerido` lista `clave`, `tipo`, `obligatoria`, `nota_max` y criterio de aprobación de cada actividad.

#### Scenario: Plantilla válida
- **WHEN** CI carga cada plantilla
- **THEN** `reglas` valida contra `reglas.schema.json` y `validarReglas` no devuelve errores

### Requirement: Plantilla Prog I Mendoza
La plantilla SHALL exigir como obligatorios las actividades de cierre de las unidades 1 a 5 y 9 y el TPI. Cumple los obligatorios quien tiene los seis cierres y el TPI aprobados; va al RTPI quien desaprobó el TPI. Estados finales en orden: «Cumple obligatorios», «Va al RTPI», «En curso».

#### Scenario: Cierre U3 sin aprobar
- **WHEN** el alumno tiene todos los cierres aprobados salvo `cierre_u3` sin entregar
- **THEN** `cierres_obligatorios` es falso con «Le falta: cierre_u3 (sin entrega)»
- **AND** el estado final es «En curso»

#### Scenario: TPI desaprobado
- **WHEN** el alumno desaprobó el TPI
- **THEN** `va_a_rtpi` es verdadero y el estado final es «Va al RTPI»

### Requirement: Plantilla Prog II TUPaD
La plantilla SHALL habilitar a rendir el 2.º parcial y el recuperatorio con `tp_u1` a `tp_u8` aprobados. La promoción exige `p1`, `p2` y `tpi` con nota de al menos 60 %. La nota final es `0,4 * promedio(p1, p2) + 0,6 * tpi` sobre 10, y sin TPI la nota final es nula (no aprueba). Estados finales: «Promocionado» y «No promociona».

#### Scenario: Promoción con TPI justo
- **WHEN** `p1` vale 60, `p2` 70 y `tpi` 60, todos sobre 100
- **THEN** `promocion` es verdadera
- **AND** la nota final es 0,4 * 65 + 0,6 * 60 = 62 por ciento, es decir 6,2

#### Scenario: Sin TPI
- **WHEN** el alumno no tiene resultado de `tpi`
- **THEN** la nota final es `null` y el estado final es «No promociona»

### Requirement: Plantilla Prog III
La plantilla SHALL habilitar al P2 con `tp1`, `tp2` y `tp3` aprobados, y al TPI con `tp1` a `tp4`, `p1` y `p2` aprobados. `tp5` es opcional y no figura en ninguna condición. La nota final sobre 10 es `0,6 * tpi + 0,2 * p1 + 0,2 * p2` con redondeo `medio_arriba`. Estados finales: «Habilitado al TPI», «Habilitado al P2», «En curso».

#### Scenario: Habilitado al TPI sin TP5
- **WHEN** el alumno tiene `tp1..tp4`, `p1` y `p2` aprobados y no tiene `tp5`
- **THEN** `habilitado_tpi` es verdadera

#### Scenario: Redondeo en la mitad
- **WHEN** la nota ponderada da 6,5
- **THEN** la nota final es 7

### Requirement: Plantilla Prog IV TUPaD
La plantilla SHALL habilitar al 2.º parcial con `tp_u1` a `tp_u5` aprobados por escala y `tp_u6` con al menos 60 %. La promoción exige `cuestionario` con al menos 60 %, las dos orales correctas y `tpi` aprobado. Regular: cuestionario de 60 % o más con alguna oral incorrecta, o de 40 % a 59 % con las dos correctas. Extraordinaria: cuestionario rendido con menos de 40 % o las dos orales incorrectas. Orden de estados: «Promocionado», «Extraordinaria», «Regular», «Sin definir».

#### Scenario: Promoción
- **WHEN** el cuestionario es 75 %, las dos orales son «Correcta» y el TPI está aprobado
- **THEN** el estado final es «Promocionado»

#### Scenario: Regular por 40 a 59 con las dos correctas
- **WHEN** el cuestionario es 50 % y las dos orales son «Correcta»
- **THEN** el estado final es «Regular»

#### Scenario: Extraordinaria por las dos orales incorrectas
- **WHEN** el cuestionario es 80 % y las dos orales son «Incorrecta»
- **THEN** el estado final es «Extraordinaria» (gana sobre «Regular» por el orden)

#### Scenario: Cuestionario sin rendir
- **WHEN** el alumno no tiene resultado del cuestionario
- **THEN** `extraordinaria` es falsa y el estado final es «Sin definir»

#### Scenario: Caso no contemplado por la norma
- **WHEN** el cuestionario es 50 % y solo una oral es «Correcta»
- **THEN** el estado final es «Sin definir» y el diseño lo documenta como vacío de la norma

### Requirement: Las plantillas se copian, no se enlazan
Al crear un dictado, coordinación SHALL partir de una plantilla copiando su contenido a `dictado.reglas`; el cambio posterior de la plantilla MUST NOT alterar dictados existentes. `catalogo_sugerido` es solo orientativo: la asignación de claves a actividades reales se hace en el catálogo (change 9).

#### Scenario: Plantilla actualizada
- **WHEN** se corrige `prog3-rivadavia.json` en el repositorio
- **THEN** los dictados que ya la copiaron conservan sus reglas
