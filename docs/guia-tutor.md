# Guía del tutor: relevar tu comisión y subirla al tablero

Versión del sistema: 0.1.0

Esta guía es para tutores y profesores. No hace falta saber programar: son unos pocos comandos que se copian y pegan. Al terminar vas a poder **leer el campus de tu comisión, revisar un resumen y subirlo al tablero** de coordinación, y comprobar que tu comisión figura con la fecha del último relevamiento.

## Qué hace (y qué no hace) la herramienta

- Lee el campus Moodle con tu usuario, **solo en modo lectura**. No escribe notas, mensajes, foros ni matrículas, y no lee mensajes ni el contenido de las entregas.
- Arma un archivo por comisión con **hechos**: quién entregó qué, qué está corregido, qué nota tiene, cuándo entró al campus. No decide quién está «en riesgo»: eso lo calcula el tablero con reglas únicas para todos.
- Lo valida y lo sube. Lo que sube se ve en el tablero según el alcance de cada persona: un tutor ve su comisión; la coordinación ve más.

## Qué datos se suben

| Se sube | No se sube |
|---|---|
| Identificador de Moodle, apellido y nombres del alumno | Correo electrónico |
| Si está activo en el campus y fechas del último acceso a la materia y al campus | DNI, teléfono, domicilio |
| Por cada actividad: título, vencimiento, estado de entrega, fecha de entrega, estado de corrección, nota y fecha de calificación | Mensajes, foros, comentarios de corrección |
| Nombre, rol e identificador de Moodle de los docentes de la comisión | El contenido de las entregas |

**Para qué sirven:** calcular entregas al día, correcciones demoradas, estados de actividad y alertas de deserción por comisión, para que la coordinación decida con datos. **Quién los ve:** solo quien tiene perfil en el tablero y alcance sobre esa comisión; el tablero no tiene rankings de personas.

**Dos archivos que nunca se comparten ni se suben a ningún repositorio:**

- Tu archivo de credenciales: `.env` dentro de la carpeta `.relevamiento` de tu usuario (en Windows, `C:\Users\<tu usuario>\.relevamiento\.env`).
- Las carpetas `salidas/` con los archivos relevados: contienen datos de alumnos.

## Qué necesitás

1. **Python 3.11 o superior** instalado (<https://www.python.org/downloads/>). Para comprobarlo, abrí una terminal y escribí `python --version`.
2. Tu usuario y contraseña de **Moodle** (los mismos con que entrás al campus).
3. Tu usuario del **tablero** (correo y contraseña de la invitación que recibiste) con rol de tutor y tu comisión asignada. Si no lo tenés, pedilo a la coordinación.
4. Dos datos que te pasa coordinación: la **URL del proyecto** de Supabase y la **clave pública** (`anon`). Son públicas, pero se cargan una sola vez.

## Instalación (una sola vez)

1. Descargá el repositorio: en <https://github.com/RamiroHualpa/tablero-coordinacion> pulsá **Code → Download ZIP** y descomprimilo en una carpeta (por ejemplo `Documentos\tablero-coordinacion`). Si usás Git, podés clonarlo.
2. Abrí una terminal (PowerShell) en esa carpeta.
3. Creá un entorno de Python propio e instalá la herramienta:

   ```
   python -m venv .venv
   .venv\Scripts\Activate.ps1
   pip install -e contrato/python -e skill
   cd skill
   ```

   Si PowerShell no deja activar el entorno, usá `.venv\Scripts\activate.bat` desde el «Símbolo del sistema».

**Qué deberías ver:** el prompt de la terminal con `(.venv)` al comienzo y, al final de `pip`, «Successfully installed …». Cada vez que abras una terminal nueva para relevar, volvé a activar el entorno (`.venv\Scripts\Activate.ps1`) y entrá a la carpeta `skill`.

## Configurar tus credenciales (una sola vez)

Todos los comandos se escriben como `python -m relevamiento <comando>` y se ejecutan **desde la carpeta `skill`**.

```
python -m relevamiento configurar --verificar
```

El programa te pide, de a una, estas claves. **Lo que escribís no se ve en pantalla**; es normal.

| Clave | Qué es |
|---|---|
| `MOODLE_TUPAD_USUARIO` y `MOODLE_TUPAD_PASSWORD` | Tu usuario y contraseña del campus TUPaD |
| `MOODLE_FRM_USUARIO` y `MOODLE_FRM_PASSWORD` | Lo mismo para el campus de la FRM; dejá vacío el usuario de un campus que no uses |
| `SUPABASE_URL` | La URL del proyecto (te la da coordinación) |
| `SUPABASE_ANON_KEY` | La clave pública (te la da coordinación) |
| `SUPABASE_EMAIL` y `SUPABASE_PASSWORD` | Tu correo y contraseña del **tablero** |

Con `--verificar`, al final prueba cada acceso.

**Qué deberías ver:**

```
Archivo de credenciales guardado en C:\Users\<tu usuario>\.relevamiento\.env (solo lectura).
tupad: token OK
supabase: login OK
```

(Un campus que no usás aparece como «sin credenciales»; está bien.) Para cambiar un dato más adelante, volvé a ejecutar `configurar`: con Enter dejás el valor actual.

**No abras ni envíes ese archivo a nadie**, ni lo pegues en un chat o en un correo, ni lo muevas dentro de una carpeta de Git: la herramienta se niega a usarlo si está dentro de un repositorio.

## Cada relevamiento: paso a paso

**Frecuencia sugerida:** una vez por semana, antes de las reuniones de coordinación, y siempre que coordinación lo pida.

### Paso 1. Ver cómo estás

```
python -m relevamiento estado
```

**Qué deberías ver:** una línea por comisión con la fecha del último relevamiento guardado y del último aceptado, cuántas horas pasaron y «pendientes: N» (archivos guardados que todavía no se subieron). Si hay pendientes, la última línea te sugiere ejecutar `subir`.

### Paso 2. Relevar

```
python -m relevamiento relevar
```

Sin opciones releva **todas tus comisiones**. Para una sola: `python -m relevamiento relevar --comision <número o nombre del grupo>`. Los profesores de materia usan `--curso <número de curso>`, y la coordinación `--todo`.

**Qué deberías ver:** un resumen por comisión (alumnos, entregas, pendientes de corrección, avisos) y al final algo como:

```
3 snapshots guardados en C:\Users\<tu usuario>\.relevamiento\salidas\2026-11-30, pendientes de subir.
informe: C:\Users\<tu usuario>\.relevamiento\salidas\2026-11-30\informe.json
```

Puede tardar varios minutos si hay muchos alumnos. Nada se sube todavía.

### Paso 3. Leer los avisos

Revisá los avisos antes de subir. Los más comunes:

- **comisión no catalogada** o **actividad sin catalogar**: existe en el campus pero coordinación todavía no la dio de alta en el tablero. No se releva hasta entonces. Pediselo a coordinación.
- **comisión sin docente asignado**: es un dato del aula, no una falla tuya.
- **acceso a la materia sin dato**: Moodle no informó el último acceso de algunos alumnos. No significa que nunca hayan entrado.
- **columna de nota doble**, **escala incompleta**, **estado de corrección ausente**, **calificadas sin nota**: situaciones del calificador del campus; el informe nombra la actividad o el grupo afectado. Sirve avisar a quien arma el aula.

### Paso 4. Validar (si hubo avisos o dudas)

```
python -m relevamiento validar
```

**Qué deberías ver:** `OK` delante de cada archivo y «N archivos revisados, 0 inválidos.» Un archivo inválido no se sube; el comando indica el código del problema.

### Paso 5. Subir

```
python -m relevamiento subir
```

**Qué deberías ver:**

```
subidos: 3 nuevos, 0 duplicados; rechazados: 0; pendientes: 0; inválidos: 0
```

- «duplicados» no es un problema: ese archivo ya estaba subido (reintentar es seguro).
- Si preferís hacerlo en un solo paso, `python -m relevamiento relevar --subir` relee y sube. Hacelo recién cuando ya revisaste los avisos.

### Paso 6. Comprobarlo en el tablero

1. Entrá a `https://ramirohualpa.github.io/tablero-coordinacion/` con tu correo y contraseña.
2. En el menú, abrí la vista **Cargas**.

**Qué deberías ver:** tu comisión con el corte de hoy y la fecha del último relevamiento al día. En la vista **Comisión** aparece el padrón de tu comisión.

## Si no tenés conexión

- **Sin conexión al subir:** no pasa nada: los archivos quedaron guardados en `C:\Users\<tu usuario>\.relevamiento\salidas\AAAA-MM-DD\`. Cuando vuelva la conexión, ejecutá `python -m relevamiento subir` (sube solo lo pendiente).
- **Sin conexión a Moodle:** no se puede relevar; esperá a tener conexión.
- `--sin-red` significa «no consultes Supabase» (usa la copia local del catálogo): sirve para relevar y guardar sin subir. No se puede combinar con `--subir`.

## Errores frecuentes y qué hacer

| Mensaje que ves | Qué significa | Qué hacer |
|---|---|---|
| `No hay archivo de credenciales: ejecutá «python -m relevamiento configurar»…` | Todavía no configuraste | Ejecutá `configurar` en tu propia terminal |
| `El archivo de credenciales está dentro de un repositorio git y no se usa…` | El `.env` quedó dentro de una carpeta de Git | Dejalo en `.relevamiento` de tu usuario (no lo muevas) |
| `Falta la clave … en el archivo de credenciales.` | Salteaste un dato al configurar | Volvé a ejecutar `configurar` y completalo |
| `configurar necesita una terminal interactiva…` | Lo ejecutaste desde un lugar sin teclado (por ejemplo, un chat) | Ejecutalo en tu terminal |
| `tupad: token FALLÓ (…)` | Moodle rechazó tu usuario o contraseña, o el campus no responde | Probá entrar al campus con un navegador; si no podés, restablecé la contraseña de Moodle y repetí `configurar`; si podés, esperá y reintentá |
| `supabase: login FALLÓ (…)` | El correo o la contraseña del tablero no son correctos, o falta la invitación | Probá ingresar al sitio; si no podés, pediselo a coordinación |
| `FALLÓ el curso N (campus): …` | Falta un permiso en Moodle (por ejemplo, ver el calificador) o hubo un corte de red | Reintentá; si se repite, avisá a coordinación con el número de curso. Las demás comisiones siguen |
| **comisión no catalogada: …** | Tu comisión no está dada de alta en el tablero | Pedí a coordinación que la cree (con el nombre y el número de grupo del aviso) y volvé a relevar |
| `no está en el catálogo: pedí a coordinación que lo cree antes de relevar` | Lo mismo, pero para un curso (lo ves con `descubrir`) | Pedirlo a coordinación |
| `INVÁLIDO group_id N: …` | El archivo no cumple el formato | Ejecutá `validar` y enviá el código que muestra a coordinación; no se sube |
| `rechazado … SIN_ALCANCE` | Tu perfil no tiene esa comisión asignada | Pedir el alcance a coordinación |
| `rechazado … SIN_PERFIL` o `NO_AUTENTICADO` | Tu perfil no está activo o venció la sesión | Reintentar; si sigue, pedir a coordinación que lo revise |
| `rechazado … DICTADO_NO_REGISTRADO` | El curso no está dado de alta | Pedir el alta a coordinación |
| `rechazado … SNAPSHOT_OBSOLETO` | Ya hay una carga más nueva de esa comisión | No reintentes ese archivo: volvé a ejecutar `relevar` |
| `rechazado … PADRON_REDUCIDO` | Vinieron muchos menos alumnos que antes (puede ser un fallo parcial de Moodle) | Volvé a relevar. Si de verdad se fueron, consultá a coordinación antes de forzar la carga |
| `rechazado … FECHA_CORTE_FUTURA` | El reloj de tu PC está adelantado | Corregí la fecha y hora de la PC |
| `--subir no se puede combinar con --sin-red` | Pediste dos cosas incompatibles | Sacá una de las dos opciones |

**Códigos de salida** (por si alguien te pide el número que devolvió el comando): 0 correcto; 1 uso o configuración; 2 error de Moodle o de red; 3 archivo inválido; 4 subida con rechazos.

## Otros comandos útiles

- `python -m relevamiento descubrir`: lista los cursos y comisiones que ves en Moodle y si están en el catálogo del tablero. `descubrir --curso N` detalla un curso.
- `python -m relevamiento --version`: muestra la versión de la herramienta.
- Todos los comandos aceptan `--campus tupad` o `--campus frm` para limitarse a un campus.

## Qué no hacer

- No compartas ni subas tu `.env` ni las carpetas `salidas/`.
- No pegues nombres de alumnos en chats o correos al pedir ayuda: alcanza con el número de grupo o de curso y el código del mensaje.
- No uses una clave distinta de la pública del proyecto.
