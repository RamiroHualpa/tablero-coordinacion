# Vistas guardadas

## ADDED Requirements

### Requirement: Guardar una vista
El Explorador SHALL permitir guardar la configuración actual (fuente, filas, columnas, medidas, filtros, tipo de gráfico, orden, opciones de presentación) como una vista con nombre, escribiendo una fila en `vista_guardada` con el usuario, el nombre y la definición versionada (`definicion.version`); los filtros globales y las selecciones cruzadas actuales SHALL poder incluirse o no, a elección.

#### Scenario: Guardar
- **WHEN** el usuario escribe el nombre «Entregas por tipo y semana» y guarda
- **THEN** la vista aparece en «Mis vistas» y la URL pasa a llevar su identificador

#### Scenario: Nombre repetido
- **WHEN** ya existe una vista propia con ese nombre
- **THEN** se ofrece reemplazarla o elegir otro nombre

#### Scenario: Guardar sin filtros globales
- **WHEN** se desmarca «Incluir filtros globales»
- **THEN** la vista guardada no fija carrera, periodo ni materia y toma los filtros del encabezado al abrirse

### Requirement: Compartir con otras personas
Una vista SHALL poder marcarse como compartida (`compartida = true`) y las personas con perfil activo SHALL verla en «Compartidas conmigo» y abrirla, siempre con sus datos de acuerdo con su propio alcance; solo la persona propietaria (`usuario_id`) SHALL poder modificarla o borrarla, ni siquiera un `admin`, y los demás SHALL poder duplicarla a sus vistas.

#### Scenario: Abrir una vista compartida
- **WHEN** otra persona abre una vista compartida
- **THEN** ve la misma configuración calculada sobre los datos de su alcance y, si su alcance es menor, un aviso lo explica

#### Scenario: Editar una vista ajena
- **WHEN** alguien que no es el propietario intenta modificar la vista
- **THEN** los controles de guardar están deshabilitados y se ofrece «Duplicar a mis vistas»

#### Scenario: Dejar de compartir
- **WHEN** el propietario desmarca «Compartida»
- **THEN** la vista desaparece de las listas de los demás en su próxima consulta

### Requirement: Administrar vistas
El usuario SHALL poder renombrar, duplicar, reemplazar su definición y borrar sus vistas, con confirmación al borrar, y SHALL tener búsqueda por nombre en la lista.

#### Scenario: Borrar
- **WHEN** se borra una vista compartida propia y se confirma
- **THEN** deja de estar disponible para todos y los enlaces que la usaban muestran «Esta vista ya no existe»

### Requirement: Definiciones robustas ante cambios
Al abrir una vista, el Explorador SHALL validar su definición contra los campos disponibles; los campos desconocidos SHALL omitirse con un aviso que los lista, una `version` mayor que la soportada SHALL rechazarse con un mensaje, y las referencias a periodos SHALL poder expresarse de forma relativa (`@periodo_actual`).

#### Scenario: Campo que ya no existe
- **WHEN** una vista antigua usa un campo retirado
- **THEN** se abre sin ese campo y se muestra «Se omitió el campo X que ya no existe»

#### Scenario: Periodo relativo
- **WHEN** la vista fija `@periodo_actual`
- **THEN** al abrirse en el siguiente periodo muestra los datos del nuevo periodo vigente

### Requirement: Enlace a la vista y a una configuración sin guardar
El Explorador SHALL abrir una vista guardada con `#/explorador?v=<id>` y SHALL poder compartir una configuración sin guardar codificada en la URL (`c=`) cuando su tamaño sea menor a 1800 caracteres; si lo supera SHALL pedir guardarla.

#### Scenario: Enlace a vista inexistente
- **WHEN** se abre un enlace con un `v` que no está en el alcance de la persona
- **THEN** se muestra «No encontramos esa vista» sin indicar si existe

#### Scenario: Configuración grande
- **WHEN** la configuración codificada supera el límite
- **THEN** el botón «Copiar enlace» se reemplaza por «Guardar para compartir»

### Requirement: Sin datos en la definición
La definición guardada SHALL contener solo la configuración y SHALL NOT incluir datos de alumnos ni resultados calculados.

#### Scenario: Inspección de la fila
- **WHEN** se examina el JSON guardado en `vista_guardada.definicion`
- **THEN** contiene campos, filtros y opciones, y ningún valor de datos ni nombres de personas
