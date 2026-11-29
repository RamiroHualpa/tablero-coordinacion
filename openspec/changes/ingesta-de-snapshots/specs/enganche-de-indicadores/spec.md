# Spec Delta

## Purpose

Conecta la ingesta con el cálculo de indicadores y alertas sin acoplar los dos changes: la ingesta avisa que hay datos nuevos y el cálculo corre en la misma transacción cuando está disponible.

## ADDED Requirements

### Requirement: Recálculo tras cada comisión
Al terminar de escribir los hechos y la serie de una comisión aplicada, la función SHALL invocar `public.recalcular_indicadores(p_comision uuid, p_ahora timestamptz)` y después `public.evaluar_frescura(p_ahora timestamptz)` si existen, dentro de la misma transacción de la carga y de un sub-bloque con captura de excepción.

#### Scenario: Función disponible
- **WHEN** existe `recalcular_indicadores` y se aplica una carga
- **THEN** `recalcular_indicadores` se invoca una vez por comisión aplicada, después de que existan las filas de `estado_alumno` de ese snapshot, y `evaluar_frescura` corre a continuación

#### Scenario: Función inexistente
- **WHEN** el change 7 todavía no está instalado
- **THEN** la carga se aplica normalmente y no se informa error ni aviso

#### Scenario: Carga repetida
- **WHEN** un snapshot se reconoce como duplicado
- **THEN** no se invoca `recalcular_indicadores`

### Requirement: Falla del recálculo no pierde la carga
Si `recalcular_indicadores` o `evaluar_frescura` fallan, la función SHALL conservar los hechos ya escritos, SHALL registrar el aviso `INDICADORES_NO_ACTUALIZADOS` con el SQLSTATE en `snapshot.resumen.avisos` y en la respuesta, y SHALL NOT elevar error.

#### Scenario: Recálculo con error
- **WHEN** `recalcular_indicadores` lanza una excepción
- **THEN** la respuesta tiene `ok` verdadero, `avisos` contiene `INDICADORES_NO_ACTUALIZADOS`, el resumen del snapshot registra el fallo y los hechos y el snapshot quedan guardados

#### Scenario: Falla de la frescura
- **WHEN** `evaluar_frescura` lanza una excepción después de un recálculo correcto
- **THEN** la carga queda aplicada, los indicadores de la comisión quedan calculados y el aviso queda en el resumen

### Requirement: Contrato con el cálculo de indicadores
La función de recálculo SHALL poder leer, para la comisión indicada, el último snapshot aplicado, sus filas de `estado_alumno`, los resultados vigentes, las actividades incluidas y las inscripciones, y SHALL ser idempotente para una misma comisión y datos.

#### Scenario: Recálculo repetido
- **WHEN** `recalcular_indicadores` se ejecuta dos veces seguidas sobre los mismos datos
- **THEN** deja el mismo estado en `indicador_comision` y `alerta`
