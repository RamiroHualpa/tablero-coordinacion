# Bitácora de decisiones

## ADDED Requirements

### Requirement: Línea de tiempo por ámbito
La pestaña Bitácora SHALL listar las entradas de `bitacora` del alcance en orden cronológico inverso, agrupadas por día, con ámbito (carrera, dictado o comisión), fecha, autor, texto y alerta vinculada si la hay, y SHALL permitir filtrar por ámbito, rango de fechas, autor, «solo con alerta» y texto libre.

#### Scenario: Filtro por materia
- **WHEN** se selecciona la materia PROG1 en los filtros globales
- **THEN** la línea de tiempo muestra las entradas de la carrera, del dictado de PROG1 y de sus comisiones

#### Scenario: Buscar texto
- **WHEN** se escribe «parcial» en el buscador
- **THEN** quedan las entradas cuyo texto lo contiene, sin distinguir mayúsculas ni acentos

#### Scenario: Entradas automáticas
- **WHEN** hay entradas generadas por el tablero por cambios de reglas, umbrales, alcances, estados de alertas o asignaciones (filas con `automatica` verdadera)
- **THEN** se muestran con la etiqueta «Automática» y pueden ocultarse con un interruptor

### Requirement: Alta de una decisión
Un usuario con rol de gestión SHALL poder agregar una entrada eligiendo el ámbito dentro de su alcance, escribiendo el texto (obligatorio, hasta 2000 caracteres, texto plano) y vinculando opcionalmente una alerta; el autor y la fecha SHALL asignarse al guardar y no ser editables.

#### Scenario: Registrar una decisión
- **WHEN** la coordinación escribe «Se fija el 2.º parcial de Prog I para el 12/12 con 5 TP exigidos» en el ámbito dictado de PROG1
- **THEN** la entrada aparece al tope de la línea de tiempo con su autor y la hora

#### Scenario: Ámbito fuera del alcance
- **WHEN** el selector de ámbito se despliega
- **THEN** solo ofrece carreras, dictados y comisiones dentro del alcance del usuario

#### Scenario: Texto vacío
- **WHEN** se intenta guardar sin texto
- **THEN** el botón está deshabilitado

### Requirement: Registro de solo agregado
La bitácora SHALL ser de solo agregado: la interfaz SHALL NOT ofrecer editar ni borrar entradas, y una corrección SHALL hacerse con una entrada nueva que referencie a la anterior.

#### Scenario: Corregir un error
- **WHEN** el autor encuentra un error en una entrada
- **THEN** usa «Agregar corrección», que crea una entrada nueva con el texto «Corrige la entrada del <fecha>: …» enlazada a la original

### Requirement: Bitácora en el contexto de una alerta
La entrada vinculada a una alerta SHALL aparecer también en el historial de esa alerta, y el alta de una entrada desde el detalle de una alerta SHALL preseleccionar su ámbito y su vínculo.

#### Scenario: Decisión desde una alerta
- **WHEN** desde el detalle de una alerta se pulsa «Registrar decisión» y se guarda el texto
- **THEN** la entrada queda con el ámbito de la alerta, vinculada a ella, y se ve tanto en la bitácora como en el historial de la alerta

### Requirement: Lectura según rol
Los roles `tutor` y `lectura` SHALL ver las entradas de su alcance sin formulario de alta.

#### Scenario: Tutor
- **WHEN** un tutor abre la Bitácora
- **THEN** ve las entradas que afectan a su comisión y no ve el botón «Nueva entrada»
