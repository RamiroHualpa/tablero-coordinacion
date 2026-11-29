# Simulador de condiciones

## ADDED Requirements

### Requirement: Clonado de reglas sin escritura
El Simulador SHALL clonar en memoria las `reglas` del dictado elegido y SHALL operar solo sobre la copia: nunca SHALL escribir en `dictado`, `actividad` ni en otra tabla salvo la entrada de bitácora que el usuario pida explícitamente.

#### Scenario: Cerrar sin guardar
- **WHEN** el usuario modifica parámetros y cierra la vista
- **THEN** no hay ningún cambio en la base y las reglas reales del dictado siguen iguales

#### Scenario: Dictado sin reglas
- **WHEN** el dictado no tiene reglas
- **THEN** se ofrece partir de una plantilla del change 6 como base de simulación y se aclara que no es la regla vigente

### Requirement: Parámetros editables
El Simulador SHALL extraer de las reglas los parámetros modificables y mostrarlos en un panel: umbrales de `nota_min`, cantidad `min` de `cantidad_aprobadas` y `al_menos`, pesos de `nota_final`, y la lista de claves de cada `todas` y `alguna` (agregar o quitar una clave), además de `aprobacion_min` e `incluida` por actividad como sustituciones simuladas. Cada parámetro SHALL mostrar su valor vigente y el simulado, y el cambio SHALL poder revertirse individualmente.

#### Scenario: Cambiar la cantidad de TP
- **WHEN** se cambia `cantidad_aprobadas.min` de 6 a 5 en la condición de habilitación
- **THEN** la condición pasa a «simulada», se recalcula y el panel de resultados muestra el delta

#### Scenario: Peso que no suma
- **WHEN** los pesos de `nota_final` dejan de sumar 1
- **THEN** se muestra un aviso, se bloquea el cálculo de nota final y las condiciones sin nota siguen calculándose

#### Scenario: Revertir
- **WHEN** se pulsa «Revertir» en un parámetro o «Revertir todo»
- **THEN** vuelve al valor vigente y el delta se actualiza

### Requirement: Delta por comisión
El Simulador SHALL evaluar las reglas vigentes y las simuladas con `evaluarVarios` del change 6 sobre el detalle del dictado y SHALL mostrar, por comisión y total, para cada condición: cantidad y porcentaje de alumnos que la cumplen en cada versión y la diferencia, y para `estado_final` la matriz de transición entre estados (por ejemplo de «Regular» a «Promocionado»). Los resultados SHALL mostrarse agregados, sin nombres de alumnos.

#### Scenario: Habilitan más alumnos
- **WHEN** el cambio simulado habilita a 14 alumnos más en total
- **THEN** la tabla muestra «+14 (+3,8 pp)» en el total y el desglose por comisión, con las celdas coloreadas según el signo

#### Scenario: Sin cambios
- **WHEN** el simulador está en la configuración vigente
- **THEN** todos los deltas son 0 y se indica «Sin diferencias con las reglas vigentes»

#### Scenario: Matriz de estados
- **WHEN** hay cambios en el estado final
- **THEN** se muestra una tabla de estado vigente por estado simulado con las cantidades de alumnos por celda

### Requirement: Respuesta inmediata
El recálculo SHALL ejecutarse en el navegador sobre los datos ya cargados y SHALL actualizar los resultados en menos de 300 ms para un dictado de 20 comisiones y 500 alumnos, sin peticiones de red.

#### Scenario: Mover un parámetro
- **WHEN** se cambia un número del panel
- **THEN** el delta se actualiza sin pedidos a la red

### Requirement: Proponer el cambio
El Simulador SHALL permitir, a los roles de gestión, «Proponer el cambio»: escribir un motivo obligatorio y registrar en `bitacora` (ámbito dictado) una entrada con el motivo, el resumen de parámetros cambiados (valor vigente → simulado) y el efecto agregado (deltas totales), sin modificar las reglas del dictado.

#### Scenario: Registrar una propuesta
- **WHEN** se cambia de 6 a 5 la cantidad de TP, se escribe el motivo «Deserción del 17 % en C4-03» y se pulsa «Proponer»
- **THEN** se crea la entrada de bitácora con ese contenido y la pantalla ofrece ir a Administración con las reglas simuladas copiadas

#### Scenario: Sin motivo
- **WHEN** el motivo está vacío
- **THEN** el botón de proponer está deshabilitado

### Requirement: Exportar las reglas simuladas
El Simulador SHALL permitir copiar al portapapeles y descargar el JSON de las reglas simuladas, validado contra el schema del change 6, y SHALL enlazar a la edición de reglas de Administración cuando el rol la tenga.

#### Scenario: Copiar reglas
- **WHEN** se pulsa «Copiar reglas simuladas»
- **THEN** el portapapeles recibe el JSON formateado que valida contra el schema

#### Scenario: Reglas simuladas inválidas
- **WHEN** la combinación de cambios produce reglas que no validan
- **THEN** se muestra el error y la copia queda deshabilitada

### Requirement: Rol sin gestión
Los roles `tutor` y `lectura` SHALL poder usar el simulador sobre sus datos en modo exploración, sin los botones de proponer ni de enlazar a Administración.

#### Scenario: Tutor explorando
- **WHEN** un tutor abre el simulador
- **THEN** puede cambiar parámetros y ver el delta de su comisión y no ve «Proponer el cambio»
