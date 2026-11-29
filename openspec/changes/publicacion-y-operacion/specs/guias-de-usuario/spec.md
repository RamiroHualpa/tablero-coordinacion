# Guías de usuario

## ADDED Requirements

### Requirement: Guía del tutor
`docs/guia-tutor.md` SHALL explicar a un tutor sin experiencia técnica cómo instalar y correr la skill de relevamiento: requisitos (Python 3.11 o superior), instalación, el `.env` en `~/.relevamiento/.env` fuera del repositorio con las claves de Moodle y de Supabase del change 5 (sin compartirlo ni subirlo), y los comandos `python -m relevamiento` `configurar`, `descubrir`, `relevar`, `validar`, `subir` y `estado`, con salidas esperadas.

#### Scenario: Primer relevamiento
- **WHEN** un tutor sigue la guía en su PC
- **THEN** logra relevar su comisión, ver el resumen, subir el snapshot y comprobar en el tablero que su comisión figura con la fecha del corte

#### Scenario: Sin conexión
- **WHEN** falla la conexión al subir
- **THEN** la guía indica que el snapshot quedó guardado en `salidas/AAAA-MM-DD/` y cómo subirlo después con `subir`

#### Scenario: Errores frecuentes
- **WHEN** el tutor encuentra un error de token, de permisos de Moodle o de validación
- **THEN** la guía lista cada mensaje habitual con su causa y su solución en lenguaje llano, incluido «comisión no catalogada» (pedir el alta a coordinación)

### Requirement: Privacidad en la guía del tutor
La guía del tutor SHALL explicar qué datos sube la skill (sin email ni DNI), a qué sirven, quién los ve (según el alcance) y que el archivo `.env` y las carpetas `salidas/` nunca se suben al repositorio ni se comparten.

#### Scenario: Pregunta sobre datos
- **WHEN** un tutor consulta qué se sube
- **THEN** la guía lo responde con la lista de campos del contrato y la aclaración de que no se leen mensajes ni contenido de entregas

### Requirement: Guía de coordinación
`docs/guia-coordinacion.md` SHALL explicar cómo usar el tablero para las decisiones habituales: leer el Panorama y los filtros cruzados, interpretar deserción, riesgo e indicadores, decidir la fecha de un parcial con Planificación, decidir cuántos TP exigir, evaluar un cambio de condición con el Simulador, gestionar alertas y bitácora, armar y compartir vistas con el Explorador y exportar, y administrar catálogo, reglas, umbrales y usuarios.

#### Scenario: Elegir la fecha de un parcial
- **WHEN** la coordinación sigue el ejemplo de la guía
- **THEN** llega a una tabla de habilitados por comisión para dos fechas candidatas y sabe registrar la decisión en la bitácora

#### Scenario: Alerta al 15 % de deserción
- **WHEN** aparece una alerta crítica de deserción
- **THEN** la guía muestra cómo abrirla en contexto, asignarla, anotar qué se hizo y cerrarla

### Requirement: Glosario y límites de interpretación
Las guías SHALL incluir un glosario (activo, en riesgo, inactivo, deserción, habilitado, frescura, corte, proyección) con la definición exacta usada por el sistema, y SHALL declarar que el tablero no evalúa personas: muestra hechos por comisión y sus números son insumos para decisiones, no calificaciones.

#### Scenario: Interpretar la proyección
- **WHEN** una persona lee el glosario sobre proyección
- **THEN** encuentra que es una estimación con supuestos visibles y un rango, no una predicción

### Requirement: Guías mantenidas junto al código
Cada guía SHALL llevar la versión del sistema para la que fue escrita y una prueba automática SHALL verificar que los comandos de la skill y los nombres de vistas citados en las guías existan en el código.

#### Scenario: Cambio de nombre
- **WHEN** una vista o un comando se renombra y la guía no se actualiza
- **THEN** la prueba de documentación falla indicando la referencia rota
