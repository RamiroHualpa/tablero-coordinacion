# Change 9: administracion

## Por qué

Los hechos los trae la skill, pero el significado académico lo pone la coordinación: qué actividad es «TP 1», cuáles son obligatorias, con cuánta nota se aprueban, qué reglas definen «habilitado» o «promociona», a partir de qué porcentaje se avisa una deserción y quién puede ver qué. Sin una pantalla para esto, todo eso se haría con SQL a mano en el panel de Supabase, y el motor de reglas, los indicadores y la planificación no tendrían con qué trabajar.

## Qué cambia

- **Catálogo**: alta, edición y cierre de carreras, campus, periodos, materias, dictados y comisiones (cada una según la capacidad que la base exige), con validaciones y alta de dictado desde una plantilla de reglas.
- **Clasificación de actividades**: tabla de las actividades descubiertas de un dictado con `clave`, `tipo`, `obligatoria`, `aprobacion_min` e `incluida`, con edición masiva, sugerencia de claves a partir del título y copia de la clasificación de otro dictado.
- **Reglas y umbrales por dictado**: editor de `reglas` con validación contra el JSON Schema del lenguaje (change 6) y validación semántica contra las claves del dictado, vista previa con alumnos reales, plantillas de Prog I a IV; formulario de `umbrales` con rangos y valores por defecto.
- **Usuarios y alcances** (solo admin): alta de perfil para usuarios invitados desde Supabase, asignación de rol, estado y alcances (carrera, dictado o comisión), con guardas contra dejar el sistema sin administrador. Se documenta el flujo de invitación.
- Todo respeta RLS: la interfaz oculta lo que el rol no puede hacer y muestra el rechazo de la base como un mensaje claro si igual ocurre.
- Cada modificación de reglas, umbrales, clasificación y alcances deja una entrada en `bitacora` del ámbito correspondiente.

## Impacto

- **Depende de**: change 3 (tablas, capacidades, RLS, `perfil`, `alcance`), change 8 (layout, registro de vistas, `ClienteDatos`, `useCatalogo`, `useDetalleDictado`, `TablaDatos` y estados compartidos). Usa el JSON Schema y el evaluador del change 6 y los nombres de umbrales del change 7.
- **Lo usan**: change 6 (las reglas que se editan acá son las que evalúa), change 7 (leen los `umbrales`), changes 10 y 11 (usan las claves y tipos de actividad que se clasifican acá).
- **Carpetas que toca**: solo `app/src/vistas/administracion/` (index, páginas `catalogo`, `actividades`, `reglas`, `usuarios`, sus consultas en `datos/` y sus pruebas) y `docs/administracion.md`. No edita `nucleo/`, `datos/`, `filtros/`, `motor/` ni `ui/` del change 8. Agrega a `app/package.json` solo `ajv` y `@uiw/react-codemirror`.
- **Menú**: `orden` 90-99.

## Fuera de alcance

- Crear, borrar o desactivar cuentas de `auth.users`, restablecer contraseñas, enviar invitaciones: se hace en el panel de Supabase (se documenta el paso a paso, no se automatiza; requeriría `service_role`).
- Editor visual de reglas con bloques arrastrables: la v1 edita JSON con ayudas.
- Borrado de catálogo (se cierra; los hechos referencian al catálogo).
- Edición manual de hechos (`resultado`, `inscripcion`, `alumno`): solo los escribe la ingesta.
- Recalcular indicadores y alertas desde la pantalla: se recalculan en la próxima ingesta (change 7).
- Importación masiva del catálogo desde planillas.
