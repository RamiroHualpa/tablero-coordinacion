# Spec Delta

## Purpose

Establece cómo evoluciona el contrato sin romper a quien ya lo usa, para que skills de distintas versiones y una misma base puedan convivir durante un periodo de transición.

## ADDED Requirements

### Requirement: Versión semántica en el documento
Todo snapshot SHALL declarar `version` con la forma `MAYOR.MENOR.PARCHE`, y el esquema de cada versión mayor SHALL aceptar únicamente documentos de esa mayor.

#### Scenario: Versión mayor distinta
- **WHEN** un documento declara `version` `2.0.0` y el receptor solo soporta la mayor 1
- **THEN** el resultado es inválido con el código `VERSION_NO_SOPORTADA` y el mensaje lista las versiones soportadas

#### Scenario: Versión mal formada
- **WHEN** `version` vale `1.0`
- **THEN** el resultado es inválido con el código `VERSION_NO_SOPORTADA`

### Requirement: Qué cambia en cada incremento
Un cambio de PARCHE SHALL ser solo de documentación o de mensajes del esquema; un cambio de MENOR SHALL limitarse a agregar propiedades opcionales; cualquier otro cambio, incluidos nuevos valores de enumeraciones, propiedades obligatorias nuevas, restricciones más estrictas o cambios de significado, SHALL incrementar la MAYOR.

#### Scenario: Nuevo valor de enumeración
- **WHEN** se propone agregar `scorm` a `modulo`
- **THEN** el cambio requiere una versión mayor nueva

#### Scenario: Campo opcional nuevo
- **WHEN** se agrega la propiedad opcional `grupo_etiqueta` a una comisión
- **THEN** el cambio es una versión menor y los documentos 1.0.x siguen siendo válidos

### Requirement: Aceptación por parte del receptor
Un receptor SHALL aceptar los documentos de las mayores que soporta con MENOR menor o igual a la máxima que conoce, y SHALL rechazar con `VERSION_NO_SOPORTADA` un documento con una MENOR superior a la que conoce.

#### Scenario: Skill nueva, base vieja
- **WHEN** una skill envía `1.1.0` a un receptor que conoce hasta `1.0.x`
- **THEN** el receptor rechaza el documento con `VERSION_NO_SOPORTADA` y el mensaje indica la versión máxima conocida

#### Scenario: Skill vieja, base nueva
- **WHEN** una skill envía `1.0.0` a un receptor que conoce hasta `1.2.x`
- **THEN** el receptor lo acepta

### Requirement: Convivencia de versiones mayores
Cuando exista una versión mayor nueva, el receptor SHALL aceptar la anterior y la nueva durante al menos un periodo académico completo, y el cambio SHALL registrarse en `contrato/CHANGELOG.md` con fecha de inicio y de retiro de la mayor anterior.

#### Scenario: Transición de v1 a v2
- **WHEN** se publica `seguimiento.snapshot.v2.schema.json`
- **THEN** conviven los dos archivos de esquema, el validador elige el esquema por la mayor declarada y ambas mayores pasan sus corpus de ejemplos

### Requirement: Registro de cambios
`contrato/CHANGELOG.md` SHALL registrar cada versión publicada con fecha, tipo de cambio y efecto sobre emisores y receptores, y el esquema SHALL declarar su versión exacta en `x-version-esquema`.

#### Scenario: Cambio sin entrada
- **WHEN** cambia el contenido del esquema y no cambia `x-version-esquema` ni el CHANGELOG
- **THEN** una prueba falla al comparar la huella del esquema con la registrada para esa versión
