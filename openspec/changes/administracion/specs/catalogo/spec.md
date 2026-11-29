# Catálogo

## ADDED Requirements

### Requirement: Mantenimiento del catálogo según capacidad
La vista Administración SHALL permitir crear y editar `carrera`, `campus`, `periodo`, `materia`, `dictado` y `comision`, mostrando cada entidad en una tabla con búsqueda y formulario lateral, y SHALL ofrecer la edición de cada entidad solo al rol que la base autoriza: `carrera`, `campus` y `periodo` únicamente a `admin`; `materia`, `dictado` y `comision` a quienes tienen la capacidad `catalogo_escribir` (`admin` y `coordinacion_carrera`) dentro de las carreras de su alcance.

#### Scenario: Alta de una materia
- **WHEN** una coordinadora de carrera completa carrera, código `PROG1`, nombre y año del plan y guarda
- **THEN** la materia aparece en la tabla y en los filtros globales sin recargar la página

#### Scenario: Periodo por coordinación de carrera
- **WHEN** un usuario `coordinacion_carrera` abre la sección de periodos
- **THEN** los ve en modo lectura, sin botón de alta ni edición

#### Scenario: Rol sin permiso
- **WHEN** un usuario con rol `tutor` abre Administración
- **THEN** la vista no figura en su menú y la ruta directa muestra «No tenés acceso a esta vista»

#### Scenario: Rechazo de la base
- **WHEN** la base rechaza una escritura por RLS aunque la interfaz la permitió
- **THEN** se muestra «Tu usuario no tiene permiso para esta operación» y no queda ningún cambio local

### Requirement: Validaciones del catálogo
El formulario SHALL validar antes de enviar: códigos únicos y en mayúsculas sin espacios; `periodo.codigo` con formato `AAAA-NC` (por ejemplo `2026-2C`) y `fin` posterior a `inicio`; dictado único por (materia, periodo, campus) además de la unicidad de la base por (campus, `moodle_course_id`); `moodle_course_id` y `moodle_group_id` enteros positivos; URL de campus con `https`.

#### Scenario: Código duplicado
- **WHEN** se intenta crear otra materia `PROG1` en la misma carrera
- **THEN** el formulario marca el campo con «Ya existe una materia con ese código» y no envía nada

#### Scenario: Dictado repetido
- **WHEN** se crea un dictado con la misma materia, periodo y campus de uno existente
- **THEN** se rechaza con un mensaje que enlaza al dictado existente

#### Scenario: Id de Moodle en uso
- **WHEN** se carga un `moodle_group_id` ya usado por otra comisión del mismo dictado
- **THEN** se rechaza con un mensaje que nombra esa comisión

### Requirement: Cierre en lugar de borrado
El sistema SHALL cerrar dictados y comisiones (`estado = cerrado` y `cerrada`) y reabrirlos, y SHALL NOT ofrecer el borrado de ninguna entidad del catálogo, porque los hechos referencian al catálogo y la base no borra en cascada.

#### Scenario: Cerrar un dictado
- **WHEN** se cierra un dictado y se confirma
- **THEN** deja de figurar en los filtros por defecto, conserva todos sus datos y puede reabrirse

#### Scenario: Entidad sin uso
- **WHEN** se creó una materia por error
- **THEN** la interfaz no ofrece borrarla y la guía explica que se corrige renombrándola o se pide el borrado manual al administrador de la base

### Requirement: Alta de un dictado con plantilla de reglas
Al crear un dictado, el formulario SHALL ofrecer partir de una plantilla de reglas del change 6 (`contrato/reglas/plantillas/`), copiando su contenido a `dictado.reglas` sin vínculo posterior con la plantilla, o dejar las reglas vacías, y SHALL informar que las actividades llegan con el primer relevamiento y deben clasificarse.

#### Scenario: Dictado desde plantilla
- **WHEN** se crea un dictado de Prog II eligiendo la plantilla `prog2-tupad`
- **THEN** el dictado queda con las reglas copiadas y con los umbrales por defecto

#### Scenario: Comisión no catalogada en la skill
- **WHEN** la skill informó «comisión no catalogada: M25 C4-16»
- **THEN** la guía de la vista indica dar de alta esa comisión con su `moodle_group_id` para que el próximo relevamiento la incluya
