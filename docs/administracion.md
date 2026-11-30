# Administración

La vista **Administración** (`app/src/vistas/administracion/`) es donde la coordinación le da significado académico a los hechos que trae la skill: qué actividad es «TP 1», cuáles son obligatorias, con cuánta nota se aprueban, qué reglas definen «habilitado» o «promociona», a partir de qué porcentaje se avisa una deserción y quién puede ver qué. Todo se escribe con el cliente y la sesión de quien está conectado (nunca con una clave de servicio): la autoridad es RLS (change 3) y la interfaz solo la refleja. Si la base rechaza una operación, la pantalla muestra «Tu usuario no tiene permiso para esta operación» y no queda ningún cambio local.

## Quién entra y qué puede hacer

La vista figura en el menú (orden 90) para `admin` y `coordinacion_carrera`. La ruta es `#/administracion/<página>` y tiene cuatro páginas:

| Página | Ruta | Quién la ve | Quién escribe |
|---|---|---|---|
| Catálogo | `#/administracion/catalogo` | `admin`, `coordinacion_carrera` | Carrera, campus y periodo: solo `admin`. Materia, dictado y comisión: capacidad `catalogo_escribir` dentro de las carreras de su alcance |
| Actividades | `#/administracion/actividades` | ídem | Capacidad `catalogo_escribir` con alcance sobre el dictado |
| Reglas y umbrales | `#/administracion/reglas` | ídem | Capacidad `catalogo_escribir` con alcance sobre el dictado |
| Usuarios | `#/administracion/usuarios` | solo `admin` (`usuarios_administrar`) | Solo `admin` |

Quien no tiene la capacidad ve los datos en solo lectura o, en Usuarios, «No tenés acceso a esta sección». La interfaz oculta lo que el rol no puede hacer, pero toda operación se envía igual y la base decide.

Cada vez que se guardan reglas, umbrales, clasificación o alcances, la vista inserta una entrada en `bitacora` (con `automatica = true`, a nombre de quien la hizo) en el ámbito del dictado o del nodo del alcance. El texto es un resumen corto, nunca el JSON completo. Los cambios de rol de un perfil no van a la bitácora (no tienen ámbito); quedan en los registros de Supabase.

## Flujo de invitación: dar de alta a un tutor

Registro cerrado: nadie se crea una cuenta solo. El alta tiene cuatro pasos y los dos primeros se hacen en el panel de Supabase.

1. **Invitar.** En el panel de Supabase: **Authentication → Users → Invite user**, con el email de la persona. Supabase le envía un correo con un enlace.
2. **La persona fija su contraseña.** Abre el enlace del correo, elige una contraseña y queda con una cuenta de autenticación, pero todavía sin perfil: si ingresa al tablero ve la pantalla de acceso pendiente.
3. **Asignarle perfil en el tablero** (como administrador, página **Usuarios**).
   - Lo normal: la persona aparece en **Invitados sin perfil** (lista que arma la función `usuarios_sin_perfil()`, solo para administradores; es la única pantalla que muestra un email y no se guarda en ninguna tabla). Se pulsa **Asignar perfil**, se completa nombre, rol y estado y se crea el perfil.
   - Alternativa manual: copiar el UUID de la persona desde **Authentication → Users**, pegarlo en **Alta manual por identificador** y continuar. Si el UUID no existe en Authentication, la base lo rechaza con «Ese identificador no existe en Authentication; revisá que la persona haya sido invitada».
4. **Darle alcances.** Un perfil sin alcances no ve ningún dato («Este usuario no verá datos hasta que le agregues un alcance»). En **Alcances** se agrega uno por carrera, dictado o comisión eligiendo el nodo en un selector con búsqueda. El resumen muestra el alcance efectivo («1 comisión de 1 dictado»). Para un tutor lo habitual es un alcance de **comisión**.

**Verificación del resultado** (así se comprueba que el alta quedó bien): pedirle a la persona que ingrese al tablero. Tiene que ver solo su comisión en Panorama, Materia y Comisión; no tiene que ver Administración en el menú ni datos de otras comisiones. Si no ve nada, falta el alcance; si ve de más, revisar que no tenga un alcance de dictado o de carrera.

Avisos que da la pantalla al agregar un alcance (se puede cancelar o seguir):

- **Repetido**: la persona ya tiene ese alcance (la base lo rechaza).
- **Redundante**: ya lo cubre otro alcance de la misma persona (por ejemplo una comisión dentro de un dictado que ya tiene).
- **Más amplio que el rol**: por ejemplo, un tutor con alcance de carrera verá todos los datos de la carrera.

### Cambiar rol, dar de baja

- **Rol y nombre:** página Usuarios → **Editar**. Cambiar el rol o desactivar pide confirmación.
- **Baja:** se desactiva el perfil (`activo = false`). En su próxima consulta la persona deja de ver datos y el tablero cierra su sesión al detectarlo. Los alcances pueden quedar o quitarse con **Quitar** (cada alta o baja de alcance deja su entrada en la bitácora). Si además se quiere eliminar la cuenta de autenticación, se hace a mano en Supabase (Authentication → Users).
- **Guardas:** nadie puede cambiar su propio rol ni desactivarse (otro administrador debe hacerlo) y no se puede dejar al sistema sin un administrador activo: la interfaz lo anticipa y la base lo refuerza con un disparador («El sistema debe conservar al menos un administrador activo»).

## Catálogo

Una tabla con filtro por columna y un formulario lateral por entidad: carreras, campus, periodos, materias, dictados y comisiones. Qué campos se pueden editar después del alta lo fijan los permisos de columna de la base (carrera: código y nombre; materia: código, nombre y año; comisión: nombre y estado; dictado: solo estado; campus y periodo: todo).

Validaciones antes de enviar: códigos en mayúsculas, sin espacios y únicos; `periodo.codigo` con formato `AAAA-NC` (por ejemplo `2026-2C`) y `fin` posterior a `inicio`; dictado único por materia, periodo y campus (el mensaje enlaza al existente) y por campus y curso de Moodle; `moodle_course_id` y `moodle_group_id` enteros positivos, y el grupo no repetido dentro del dictado (el mensaje nombra la comisión que ya lo usa); URL del campus con `https`.

- **Nada se borra.** Los hechos referencian al catálogo y la base no borra en cascada. Los dictados y las comisiones se **cierran** y se **reabren** (con confirmación) y conservan todos sus datos. Si se creó algo por error, se corrige cambiando su nombre o código; si hace falta borrarlo, se pide a quien administra la base.
- **Alta de un dictado con plantilla.** El formulario ofrece partir de una plantilla de reglas (Prog I Mendoza, Prog II TUPaD, Prog III Rivadavia, Prog IV TUPaD, copiadas de `contrato/reglas/plantillas/`) o dejar las reglas vacías. Se copian sin vínculo posterior; los umbrales quedan en sus valores por defecto. Las actividades llegan con el primer relevamiento y hay que clasificarlas.
- **Comisión «no catalogada».** Si la skill informó «comisión no catalogada: M25 C4-16», se da de alta en Comisiones con su `moodle_group_id` (se puede pegar el aviso y se completa el nombre) para que el próximo relevamiento la incluya.

## Clasificación de actividades

Las actividades las crea la ingesta; la vista nunca crea ni borra. Se elige un dictado y la tabla lista sus actividades por vencimiento, con el contador «N sin clasificar» (`clasificada = false`). Guardar cualquier clasificación pone `clasificada = true`, de modo que «excluida a propósito» y «todavía sin revisar» se distinguen.

- **Edición de una fila:** `clave`, `tipo`, `obligatoria`, `aprobacion_min`, etiquetas de aprobación (solo si la actividad tiene escala) e `incluida`. La clave cumple `^[a-z][a-z0-9_]*$` y es única dentro del dictado; si otra actividad ya la usa, el mensaje la nombra. Antes de cambiar o quitar una clave que usan las reglas, la pantalla muestra qué condición la usa («La condición habilitado_p2 usa tp1») y pide confirmación; las reglas quedarán con un aviso `clave_desconocida` hasta corregirlas.
- **Edición masiva:** casillas (con Mayús para un rango) y **Seleccionar filtradas**; un mismo valor de `tipo`, `obligatoria`, `aprobacion_min` o `incluida` para todas, con vista previa («12 actividades cambiarán de tipo»). Es **una sola sentencia** `update … in (ids)`: se aplica completa o no se aplica.
- **Sugerencias de clave:** salen del título sin acentos ni mayúsculas: «TP U1» → `tp_u1`; «TP 2» → `tp_2`; «Parcial 1» → `p1`; «Recuperatorio parcial 1» → `rec_p1`; «Trabajo integrador» → `tpi`. Lo que no coincide queda sin sugerencia y nunca se aplica solo. **Aceptar sugerencias** asigna las que no chocan con otra clave y deja señaladas las que sí.
- **Copiar de otro dictado** de la misma materia: empareja por clave y, si no hay, por título normalizado, con vista previa (pareja exacta, dudosas que hay que elegir y sin pareja). Solo completa las actividades sin clasificar.
- **Fila por fila con compensación.** La base solo permite actualizar actividades de a una cuando cada una lleva valores distintos (aceptar sugerencias, copiar). Si una falla, se restauran las ya aplicadas a sus valores previos y se informa cuál falló y por qué; si alguna no se pudo restaurar, se informa exactamente cuáles quedaron distintas.
- Una actividad `incluida = false` queda fuera de gráficos, porcentajes, planificación y reglas, y se ve atenuada con la etiqueta «excluida» (o «sin clasificar» si todavía no se revisó).

## Reglas y umbrales por dictado

### Reglas

Un editor de JSON (CodeMirror) con resaltado, numeración de líneas, **Dar formato** y un panel de problemas con salto a la línea. **Guardar reglas** valida en tres capas, sin reimplementar el lenguaje:

1. JSON bien formado (si no lo está, marca la línea y la columna y no corre las demás).
2. JSON Schema `contrato/reglas/reglas.schema.json` con `ajv`.
3. `validarReglas(reglas, catálogo)` del motor (change 6), con el catálogo de actividades del dictado.

Cada hallazgo muestra su nivel (error o aviso), su código, la ruta y la línea. El botón queda deshabilitado mientras haya errores; los avisos permiten guardar. Códigos principales: `operador_desconocido`, `clave_desconocida` (con enlace a la clasificación), `ciclo_de_condiciones` (con la cadena de ids), `pesos_no_suman_uno`, `id_duplicado`, `condicion_inexistente`, `estado_final_invalido`. Un texto en blanco guarda `{}` (sin reglas).

- **Plantillas:** se eligen y se cargan en el editor sin guardar (si ya hay texto pide confirmar el reemplazo).
- **Copiar de otro dictado** de la misma materia: muestra las diferencias línea a línea de reglas y de umbrales y, al aplicar, las carga en el editor y el formulario **sin guardar**.
- **Probar:** evalúa las reglas del editor (guardadas o no) con los datos ya relevados del dictado, en el navegador, y muestra una tabla comisión × condición (cantidad y porcentaje de alumnos activos que la cumplen) con las reglas guardadas al lado. No escribe nada y solo muestra cantidades, nunca nombres de alumnos. Si el dictado no tiene relevamientos, el botón queda deshabilitado («Este dictado no tiene datos todavía»).
- **Concurrencia:** el guardado hace `update … where id = ? and actualizado_en = ?`. Si otra persona guardó antes, se rechaza, se muestran las diferencias y se ofrece recargar la versión actual; tu texto sigue en pantalla hasta que recargues y el cambio ajeno nunca se pisa.

### Umbrales

Un formulario generado desde una lista declarativa (`validacion/umbrales.ts`) con las claves y los valores por defecto de `umbrales_por_defecto()` (una prueba los compara con la base): días de actividad, riesgo e inactividad, ventana de matrícula inicial, deserción (aviso y crítica), frescura, demora de corrección, entregas bajas, saturación y tipos de actividad de la cadencia. Cada campo muestra su valor por defecto. Validaciones: porcentajes entre 0 y 1, días y cantidades enteros positivos, `crítica ≥ aviso` (en entregas bajas al revés: la crítica no puede superar al aviso). Se guardan las claves que el dictado ya tenía, las que se tocaron y las que difieren del valor por defecto; las claves desconocidas se conservan intactas. **Restaurar valores por defecto** (con confirmación) vuelve los campos a sus defaults y no guarda hasta pulsar **Guardar umbrales**.

Los cambios de umbrales o de clasificación se reflejan en las alertas y los indicadores en la **próxima ingesta**: la v1 no tiene botón de recálculo.

## Modo demo y pruebas

- En el modo demostración las escrituras viven en memoria durante la sesión y se pierden al recargar. La lista de invitados usa dos invitadas ficticias (`@example.edu`) que registra `datos/rpcDemo.ts` (equivalente en memoria de `usuarios_sin_perfil()`); desaparecen de la lista al asignarles un perfil.
- Las pruebas están en `app/src/vistas/administracion/pruebas/`: lógica pura (sugeridor, validaciones, reglas, umbrales, usuarios), páginas contra el cliente demo (con el seed sintético) y `base.test.ts`, que ejecuta las escrituras como cada rol contra PGlite con las migraciones reales (RLS de catálogo y usuarios, último administrador, concurrencia, compensación por fila, umbrales por defecto contra la base). Se corren con `npx vitest run src/vistas/administracion` desde `app/`.

## Limitaciones conocidas de la v1

- No hay constructor visual de reglas: el cambio de parámetros sin tocar JSON lo cubre el simulador.
- Las actividades no se crean ni se borran desde la vista: llegan por la ingesta.
- No hay una función de la base para clasificar actividades en lote con valores distintos por fila (la v1 usa compensación); si el volumen lo justifica se pide `clasificar_actividades(jsonb)` al change 3.
- Las altas no piden la fila de vuelta (`RETURNING`): las políticas de lectura del catálogo usan funciones `STABLE` que no ven la fila que se inserta en la misma sentencia, y la base rechazaría el alta de una carrera, un dictado o una comisión. La vista recarga el catálogo después de escribir.
