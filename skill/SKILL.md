---
name: relevamiento-seguimiento
description: Relevar el seguimiento de comisiones desde el campus Moodle y subirlo al tablero de coordinación. Usala cuando pidan relevar el campus, actualizar el tablero, subir el seguimiento de una comisión, relevar un curso o todos los cursos, ver el estado de las cargas, descubrir qué cursos o comisiones ve el usuario en Moodle, o validar los snapshots guardados. Cubre los modos tutor, materia (profesores) y coordinación. Solo lee Moodle; nunca escribe notas, mensajes ni foros.
---

# Relevamiento de seguimiento

Esta skill lee el campus Moodle por la API REST oficial (token mobile), arma un archivo JSON por comisión con el contrato `seguimiento.snapshot` v1, lo valida, lo guarda en una carpeta local y lo sube a Supabase para que el tablero lo muestre. **Informa hechos** (entregas, correcciones, notas, accesos); las condiciones («regular», «en riesgo») las calcula el tablero.

## Cómo se ejecuta

Los comandos se ejecutan con `python -m relevamiento <comando>` **desde la carpeta `skill/` del repositorio** (en la PC del autor, bajo `C:\Python Scripts`), con el Python donde se instaló el paquete (`pip install -e skill`). No se ejecutan desde la carpeta de skills de Claude Code.

| Comando | Qué hace |
|---|---|
| `configurar [--verificar]` | Crea el archivo de credenciales por entrada oculta; con `--verificar` prueba el token de cada campus y el login de Supabase |
| `descubrir [--curso N]` | Lista los cursos, comisiones y actividades que el usuario ve en Moodle y si están en el catálogo |
| `relevar [--comision X \| --curso N \| --todo] [--subir] [--sin-red]` | Lee Moodle y guarda un snapshot por comisión |
| `validar [archivos] [--dia AAAA-MM-DD] [--pendientes]` | Valida snapshots guardados contra el contrato |
| `subir [archivos] [--dia AAAA-MM-DD]` | Sube a Supabase lo que quedó pendiente |
| `estado [--sin-red]` | Muestra por comisión la fecha del último snapshot guardado y del último aceptado |

Todos aceptan `--campus tupad|frm` y `--json`. Códigos de salida: 0 correcto; 1 uso o configuración; 2 error de Moodle o de red; 3 snapshot inválido; 4 subida con rechazos.

## Primer uso

1. Si no existe el archivo de credenciales (`~/.relevamiento/.env`), **indicale al usuario que ejecute `python -m relevamiento configurar` en su propia terminal** y esperá su confirmación. No le pidas contraseñas en la conversación y no las pegues en ningún comando: `configurar` usa entrada oculta y se niega a correr sin terminal.
2. Pedile que ejecute `python -m relevamiento configurar --verificar`. Debe ver «token OK» por campus y «supabase: login OK».
3. El usuario no configura qué cursos ni actividades relevar: eso lo define coordinación en el catálogo del tablero. Si `descubrir` marca un curso como «no está en el catálogo», que pida a coordinación que lo cree.

## Flujo de una carga

Seguí siempre este orden:

1. **`estado`**: ver qué comisiones están desactualizadas y si hay archivos pendientes de subir.
2. **`relevar`** con el alcance que corresponda al perfil:
   - **Tutor**: `relevar` sin opciones (todas sus comisiones) o `relevar --comision <group_id o nombre>`. Modo `tutor`.
   - **Profesor o coordinación de materia**: `relevar --curso <course_id>`. Modo `materia`.
   - **Coordinación de carrera o administración**: `relevar --todo`. Modo `coordinacion`. Se puede programar con el programador de tareas del sistema.
   Sin opciones, el alcance sale del rol del perfil en Supabase. Con `--sin-red` se usa la copia local del catálogo.
3. **Revisar el informe de corrida** (pantalla e `informe.json`): comisiones relevadas y fallidas, comisiones sin docente, grupos ignorados, comisiones y actividades sin catalogar, recuentos de entregas y pendientes de corrección, y los avisos. Resumí los avisos al usuario en lenguaje llano y **preguntale si sube antes de ejecutar `subir`**.
4. **`validar`** si hubo avisos o dudas, y después **`subir`** (o `relevar --subir` cuando el usuario ya aprobó). Un archivo que no valida no se sube.

Si no hay conexión, los snapshots quedan guardados en `~/.relevamiento/salidas/AAAA-MM-DD/` y se suben después con `subir`. Reintentar el mismo archivo es seguro: la base lo reconoce como duplicado.

## Cómo leer los avisos

- *comisión no catalogada / actividad sin catalogar*: existe en el aula y no en el catálogo; no se releva hasta que coordinación la cargue.
- *comisión sin docente asignado*: es un hallazgo del aula, no una falla.
- *columna de nota doble*, *escala incompleta*, *estado de corrección ausente*, *calificadas sin nota*: reglas del campus; el informe dice el `cmid` o el `group_id` afectado.
- *acceso a la materia sin dato*: Moodle no informó el último acceso de algunos alumnos; no se interpreta como «nunca entró».
- Una comisión fallida (por ejemplo, sin permiso sobre el calificador) no frena a las demás; el código de salida es 2.

## Prohibiciones

- **No leer ni mostrar el contenido del `.env`.** Si el usuario pide verlo, negate y decile dónde está el archivo para que lo abra él.
- **No pegar nombres de alumnos ni de docentes en la conversación.** Los comandos imprimen recuentos, fechas, `cmid` y `group_id`; si hace falta mirar un archivo guardado, trabajá con agregados.
- **No escribir en Moodle** (notas, mensajes, foros, matrículas). El cliente rechaza cualquier función que no sea de lectura.
- **No subir un snapshot que no pasó `validar`.**
- No intentar saltarse el alcance de Supabase ni usar claves distintas de la `anon`.
- No incluir correos, DNI ni otros datos personales en ningún archivo.

## Más detalle

El contrato y la arquitectura están en `docs/arquitectura.md` (secciones 4 y 8) y el esquema en `contrato/schema/`. Las reglas del campus que la skill respeta (grupos que no son comisiones, `-1` = sin calificar, escalas invertidas leídas por texto, dos relojes de acceso) están en los specs del change `skill-de-relevamiento`.
