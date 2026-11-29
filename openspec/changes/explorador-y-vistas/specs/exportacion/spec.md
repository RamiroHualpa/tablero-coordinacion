# Exportación

## ADDED Requirements

### Requirement: Exportar a CSV
El Explorador SHALL exportar la tabla tal como se ve (filas, columnas, totales y orden actuales) a CSV con codificación UTF-8 con marca de orden de bytes, y SHALL ofrecer el formato regional (separador `;`, decimal `,`, por defecto) y el estándar (separador `,`, decimal `.`).

#### Scenario: Abrir en Excel regional
- **WHEN** se exporta con el formato regional
- **THEN** Excel en configuración regional argentina abre el archivo con las columnas separadas y los acentos correctos

#### Scenario: Inyección de fórmulas
- **WHEN** una etiqueta empieza con `=`, `+`, `-` o `@`
- **THEN** el valor exportado se antepone con una comilla simple para que no se interprete como fórmula

#### Scenario: Nombre del archivo
- **WHEN** se descarga
- **THEN** el archivo se llama `explorador_<nombre-de-la-vista>_<AAAA-MM-DD>.csv`, sin caracteres no válidos

### Requirement: Exportar a XLSX
El Explorador SHALL exportar a XLSX un libro con la hoja «Tabla» (valores numéricos con su formato y totales), la hoja «Filtros» (fuente, filtros globales y de la tabla, selección aplicada, medidas, fecha y hora de la exportación y de los cortes de datos incluidos) y la hoja «Notas» (descripción del alcance del usuario, comisiones excluidas por datos desactualizados y filas descartadas por nulos).

#### Scenario: Libro con tres hojas
- **WHEN** se exporta a XLSX
- **THEN** el libro abre sin errores con las tres hojas, los porcentajes con formato de porcentaje y las columnas con ancho legible

#### Scenario: Valores numéricos
- **WHEN** se abre la hoja «Tabla»
- **THEN** los números son numéricos y no texto

### Requirement: Respeto del alcance y de los datos personales
La exportación SHALL contener únicamente filas que el usuario puede ver por RLS y SHALL NOT incluir identificadores ni nombres de alumnos o docentes; la hoja «Notas» SHALL describir el alcance en palabras (por ejemplo «Comisiones de PROG1 2026-2C: 3 de 12»).

#### Scenario: Tutor con una comisión
- **WHEN** un tutor exporta una tabla por comisión
- **THEN** el archivo contiene solo su comisión y la hoja «Notas» lo aclara

#### Scenario: Prueba de no filtración
- **WHEN** la prueba automática exporta con el perfil de tutor del seed
- **THEN** ningún valor del archivo pertenece a otra comisión ni contiene apellidos del seed

### Requirement: Límites y avisos
La exportación SHALL avisar cuando haya datos parciales (dictados con carga incompleta o comisiones desactualizadas) y SHALL rechazar exportaciones de más de 100 000 celdas de tabla con un mensaje que sugiere acotar los filtros.

#### Scenario: Carga incompleta
- **WHEN** un dictado quedó con la carga incompleta
- **THEN** el diálogo de exportación advierte que los números pueden estar incompletos y deja continuar

#### Scenario: Tabla enorme
- **WHEN** la tabla supera las 100 000 celdas
- **THEN** la exportación se rechaza y se sugiere agregar filtros

### Requirement: Exportar sin bloquear la interfaz
La exportación SHALL generarse en el navegador sin enviar los datos a ningún servidor y SHALL mostrar un indicador de progreso si tarda más de un segundo.

#### Scenario: Sin red
- **WHEN** se exporta con los datos ya cargados
- **THEN** la descarga se genera localmente sin peticiones de red
