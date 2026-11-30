# Tablero de coordinación — Arquitectura v1

Documento rector del proyecto. Las specs de OpenSpec (`openspec/changes/*`) lo desarrollan en detalle; si una spec lo contradice, manda la decisión más reciente registrada en la sección «Decisiones».

## 1. Propósito

Dar a la coordinación de una carrera (primero la Tecnicatura Universitaria en Programación, TUP) una vista continua, rápida y filtrable del estado de todas sus materias y comisiones, para decidir con datos: fechas de exámenes comunes, cantidad de trabajos prácticos exigidos, cambios de condiciones de regularidad o promoción, intervenciones ante deserción.

Dos piezas:

1. **Skill de relevamiento** (`relevamiento-seguimiento`): la corre cada tutor sobre su comisión, cada profesor sobre su materia o la coordinación sobre todo el campus. Lee Moodle por su API REST, arma un *snapshot* con el formato del contrato, lo valida y lo sube.
2. **Tablero de coordinación**: aplicación web estilo Power BI, publicada en GitHub Pages, con usuario y contraseña. Lee los datos de la base y permite filtrar, comparar, simular reglas, ver alertas y registrar decisiones.

Debe crecer: más carreras, más sedes o campus, más fuentes (tutor socrático N4, Active-IA, planillas de turnos) y nuevos indicadores, sin rehacer la base.

## 2. Decisiones (29/11/2026)

| Tema | Decisión | Motivo |
|---|---|---|
| Datos y login | **Supabase**: PostgreSQL + Auth (email y contraseña) + Row Level Security | Relacional, gratis, permisos por fila, API REST lista para un front estático |
| Repositorio | **Público** en GitHub (`RamiroHualpa/tablero-coordinacion`) | Pages gratis. El repo nunca contiene datos reales ni secretos |
| Publicación | GitHub Pages (SPA estática con `HashRouter`) | Sin servidor propio |
| Moodle | Habrá un usuario de coordinación con acceso a todos los cursos | Habilita el modo «coordinación completa»; el modo tutor sigue existiendo |
| Ingesta | Función RPC de PostgreSQL `ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb)` (ver `docs/ingesta.md`) llamada con el JWT del usuario | Sin Edge Functions (no hay Deno ni Docker en la PC); se prueba entera con PGlite |
| Cálculo de condiciones académicas | En el navegador, con un motor de reglas declarativo | Simulación instantánea («¿y si pedimos 5 TP en vez de 6?») |
| Cálculo de deserción y alertas | En SQL, al terminar cada ingesta | Las alertas existen aunque nadie abra el tablero |
| Pruebas de base de datos | PGlite (PostgreSQL en WASM, paquete npm) | No se instalan PostgreSQL ni Docker en la PC |
| Idioma | Identificadores, docs y specs en español; nombres técnicos en inglés | Convención de los proyectos del usuario |

## 3. Vista general

```
 Moodle TUPaD (tup.sied)      Moodle FRM (campustest)       (futuro: N4, Active-IA, Sheets)
          │  REST (token mobile)        │
          └──────────────┬──────────────┘
                         ▼
      Skill relevamiento-seguimiento  (Python, corre en la PC del tutor o de coordinación)
        descubrir → relevar → mapear al contrato → validar (JSON Schema) → guardar local → subir
                         │  HTTPS + JWT del usuario (Supabase Auth)
                         ▼
      Supabase ── RPC ingestar_snapshot ──► tablas normalizadas + serie histórica
                    └─► recálculo de indicadores y alertas (SQL)
                         │  PostgREST + RLS (cada uno ve solo su alcance)
                         ▼
      Tablero (React, GitHub Pages)  ── motor de reglas y de consulta en el navegador
```

## 4. Contrato de datos: snapshot `seguimiento.snapshot` v1

- Un snapshot = **un dictado** (una materia en un periodo y un campus) y **una o más comisiones** a una **fecha de corte**. La skill sube un snapshot por comisión (cargas chicas, reintentos baratos, mismo formato en modo tutor y coordinación).
- JSON validado por JSON Schema (draft 2020-12) publicado en `contrato/`. Versionado semántico: un cambio menor solo agrega campos opcionales; uno mayor convive con el anterior durante un periodo (la RPC acepta ambos).
- La skill informa **hechos**, nunca condiciones derivadas (regular, promocionado, en riesgo): eso lo calcula el sistema, para que la regla sea una sola.
- Minimización de datos personales: id de usuario de Moodle, apellido y nombres. **Sin email ni DNI** en v1 (el contacto se hace por el campus). Fechas en ISO 8601 con zona.
- Idempotencia: `hash` SHA-256 del JSON canónico sin el bloque `generado`. Si ya existe, la carga es un no-op.

Estructura (resumen; el JSON Schema es la fuente de verdad):

```json
{
  "contrato": "seguimiento.snapshot",
  "version": "1.0.0",
  "generado": { "en": "2026-11-29T10:00:00-03:00", "herramienta": "relevamiento-seguimiento 1.0.0", "modo": "tutor" },
  "fecha_corte": "2026-11-29T10:00:00-03:00",
  "campus": { "alias": "tupad", "url": "https://tup.sied.utn.edu.ar" },
  "dictado": { "moodle_course_id": 57, "nombre_curso": "Programación IV", "materia_codigo": "PROG4", "periodo": "2026-2C" },
  "actividades": [
    { "cmid": 1147, "modulo": "assign", "titulo": "TP U1", "seccion": "Unidad 1", "vence": "2026-09-01T23:59:00-03:00",
      "nota_max": 100, "escala": null, "visible": true }
  ],
  "comisiones": [
    { "moodle_group_id": 7822, "nombre": "M25 C4-03",
      "docentes": [ { "moodle_user_id": 501, "nombre": "Apellido, Nombre", "rol": "tutor" } ],
      "alumnos": [
        { "moodle_user_id": 9001, "apellido": "Pérez", "nombres": "Ana", "activo_en_moodle": true,
          "acceso_materia": "registrado", "ultimo_acceso_materia": "2026-11-27T21:10:00-03:00",
          "acceso_campus": "registrado", "ultimo_acceso_campus": "2026-11-28T08:00:00-03:00",
          "resultados": [
            { "cmid": 1147, "entrega": "entregada", "entregada_en": "2026-08-30T20:00:00-03:00",
              "correccion": "corregida", "nota": 80, "nota_texto": "80,00", "calificada_en": "2026-09-03T10:00:00-03:00" }
          ] }
      ] }
  ]
}
```

Enumeraciones: `entrega` ∈ {`entregada`, `borrador`, `sin_entrega`, `no_aplica`}; `correccion` ∈ {`corregida`, `pendiente`, `no_aplica`}; `modulo` ∈ {`assign`, `quiz`, `forum`, `lesson`, `workshop`, `otro`}; `modo` ∈ {`tutor`, `materia`, `coordinacion`}; `acceso_materia` y `acceso_campus` ∈ {`registrado`, `nunca`, `sin_dato`}.

Accesos: `registrado` = Moodle informó un último acceso (la fecha va en `ultimo_acceso_materia` / `ultimo_acceso_campus`); `nunca` = Moodle informó que nunca accedió (marca 0); `sin_dato` = no se pudo saber (campo ausente o sin permiso). La fecha solo se informa con `registrado` y es `null` en los otros dos casos (regla de coherencia `ACCESO_INCOHERENTE`). Un alumno `sin_dato` nunca se cuenta como activo ni como inactivo por sus accesos.

## 5. Modelo de datos (Supabase)

Esquema `public` (nombres en español, `snake_case`, PK `uuid`, `creado_en`/`actualizado_en`):

**Catálogo** (lo administra coordinación; la skill puede proponer altas):
- `carrera` (codigo `TUP`, nombre) · `campus` (alias, url, sede) · `periodo` (codigo `2026-2C`, nombre, inicio, fin)
- `materia` (carrera, codigo `PROG1`, nombre, año del plan)
- `dictado` (materia, periodo, campus, `moodle_course_id`, `reglas jsonb`, `umbrales jsonb`, estado)
- `comision` (dictado, `moodle_group_id`, nombre, estado) · `docente_comision` (comision, nombre, `moodle_user_id`, rol)
- `actividad` (dictado, `cmid`, módulo, título, sección, vence, nota_max, escala, **clave** semántica `tp_u1`, **tipo** académico `tp|parcial|recuperatorio|tpi|cierre_unidad|cuestionario|otro`, `obligatoria`, `aprobacion_min`, `aprobacion_etiquetas` (etiquetas de escala que cuentan como aprobado), `incluida`)

**Hechos** (los escribe solo la ingesta):
- `alumno` (campus, `moodle_user_id`, apellido, nombres) — único por (campus, moodle_user_id)
- `inscripcion` (alumno, comision, estado `activa|baja`, primera_vez_visto, ultima_vez_visto)
- `resultado` (inscripcion, actividad, entrega, entregada_en, correccion, nota, nota_texto, calificada_en, snapshot_id) — estado vigente, uno por (inscripcion, actividad)
- `resultado_historial` — fila agregada solo cuando cambia algo (auditoría de evolución)
- `estado_alumno` (snapshot, inscripcion, acceso_materia, ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus, entregadas, vencidas_sin_entregar, dias_sin_abrir, `clasificacion` `activo|en_riesgo|inactivo|baja`, `motivos`) — **serie temporal** para tendencias; la clasificación la calcula y guarda el cálculo de indicadores (change 7) y las vistas la leen sin recalcularla
- `snapshot` (dictado, comision, fecha_corte, modo, subido_por, version_contrato, herramienta, hash, resumen jsonb, estado)

**Indicadores y gestión**:
- vista materializada o tabla `indicador_comision` (comision, fecha, matriculados, activos, en_riesgo, inactivos, tasa_desercion, entregas_al_dia, correccion_pendiente, espera_max_dias, frescura_horas)
- `alerta` (tipo, nivel `aviso|critica`, ámbito comision/dictado/carrera, valor, umbral, estado `abierta|en_revision|resuelta|descartada`, responsable, abierta_en, cerrada_en)
- `bitacora` (ámbito, fecha, texto, autor, alerta opcional, `automatica`) — decisiones de coordinación; `automatica` marca las entradas que genera el tablero
- `vista_guardada` (usuario, nombre, definicion jsonb, compartida)

**Acceso**:
- `perfil` (user_id de `auth.users`, nombre, rol `admin|coordinacion_carrera|coordinacion_materia|tutor|lectura`, activo)
- `alcance` (user_id, tipo `carrera|dictado|comision`, ref_id) — un usuario puede tener varios
- RLS en todas las tablas: se ve una fila si algún alcance del usuario la cubre (carrera ⊃ dictado ⊃ comisión). `admin` ve todo. Escritura de catálogo solo admin y coordinación de carrera; hechos solo por la RPC (`security definer`).
- Registro cerrado: sin auto-registro; el admin invita desde el panel de Supabase y asigna rol y alcance desde el tablero.

Volumen esperado: ~6 materias × ~20 comisiones × ~25 alumnos × ~30 actividades ≈ 90 000 resultados vigentes por periodo, y ~3 000 filas de serie por día de relevamiento. Entra cómodo en el plan gratuito (500 MB).

## 6. Indicadores, deserción y alertas

Definiciones por defecto, **configurables por dictado** en `umbrales`:

- **Alumno activo**: abrió la materia en los últimos 14 días o entregó algo en los últimos 14 días.
- **Alumno en riesgo** (criterio heredado de tup-campus-navigator): 2 o más actividades vencidas seguidas sin entregar, o entra al campus pero hace más de 7 días que no abre la materia, o más de 14 días sin abrir la materia con algo pendiente.
- **Alumno inactivo (deserción probable)**: más de 21 días sin abrir la materia **y** sin entregas en las 2 últimas actividades vencidas, o nunca abrió la materia pasadas 3 semanas del inicio. «Nunca» solo vale si Moodle lo informó (`acceso_materia = nunca`); con `sin_dato` el alumno queda aparte: no cuenta como activo ni como inactivo por sus accesos.
- **Clasificación guardada**: cada fila de `estado_alumno` guarda `clasificacion` (`baja` > `inactivo` > `en_riesgo` > `activo`, sin valor si no cumple ninguna condición o está sin dato) y sus `motivos`; el cálculo es único, en SQL (change 7).
- **Tasa de deserción** de una comisión = (inactivos + bajas) / matriculados al inicio del dictado.
- **Alertas**: deserción ≥ 10 % → aviso; **≥ 15 % → crítica** (umbral pedido por coordinación). También: comisión sin datos frescos (> 7 días), corrección demorada (espera máxima > 10 días), actividad con entrega < 50 % a 3 días del vencimiento, saturación (todo el padrón en riesgo = probable actividad sin fecha de entrega).
- Las alertas se abren y cierran solas al recalcular; el estado de gestión (`en_revision`, responsable, notas) lo maneja coordinación y no se pisa.
- Sin rankings ni puntajes de personas (tutores ni alumnos): el tablero muestra hechos por comisión y nombra al docente a cargo solo como dato de contacto.

## 7. Motor de reglas académicas

Cada dictado guarda sus condiciones en `reglas jsonb` con un lenguaje declarativo chico, evaluado en TypeScript en el navegador y probado con vectores en `contrato/reglas/vectores/`:

```json
{
  "version": 1,
  "condiciones": [
    { "id": "habilitado_p2", "nombre": "Habilitado al 2.º parcial",
      "si": { "todas": [ { "aprobada": "tp_u1" }, { "aprobada": "tp_u2" }, { "aprobada": "tp_u3" } ] } },
    { "id": "promocion", "nombre": "Promociona",
      "si": { "todas": [ { "nota_min": ["p1", 60] }, { "nota_min": ["p2", 60] }, { "aprobada": "tpi" } ] } }
  ],
  "nota_final": { "ponderada": [ ["tpi", 0.6], ["p1", 0.2], ["p2", 0.2] ], "redondeo": "medio_arriba" },
  "estado_final": [ ["promocion", "Promocionado"], ["regular", "Regular"], ["*", "Libre"] ]
}
```

Operadores v1: `todas`, `alguna`, `al_menos: [n, [...]]`, `no`, `aprobada`, `entregada`, `nota_min`, `cantidad_aprobadas: {tipo, min}`, `condicion` (reusar otra). Plantillas iniciales a partir de las reglas reales ya usadas: Prog I Mendoza, Prog II TUPaD, Prog III Rivadavia, Prog IV TUPaD.

El **simulador** clona las reglas, cambia parámetros y muestra el delta por comisión (cuántos más quedan habilitados o promocionan) sin guardar nada.

## 8. Skill de relevamiento

- Paquete Python `relevamiento` (en `skill/`) + `SKILL.md` para Claude Code. Corre desde `C:\Python Scripts` (restricción de la PC del autor) y en cualquier PC con Python ≥ 3.11.
- Comandos: `configurar`, `descubrir` (cursos, grupos y actividades visibles para el usuario), `relevar --comision | --curso | --todo`, `validar`, `subir`, `estado`.
- **Rápido**: no recorre alumno por alumno. Por curso hace pocas llamadas: `core_enrol_get_enrolled_users` (padrón con accesos), `core_group_get_course_groups`, `core_course_get_contents`, `mod_assign_get_assignments`, `mod_assign_get_submissions` y `mod_assign_get_grades` (en lote) y `gradereport_user_get_grade_items` una vez por grupo. Concurrencia acotada (6) y reintentos. Objetivo: un curso de 15 comisiones en menos de 1 minuto; el campus completo en pocos minutos.
- Reutiliza el conocimiento de `tup-campus-navigator` (MIT, Juan Ignacio Sarmiento): token mobile (`login/token.php`), reconocimiento de comisiones por nombre de grupo, escalas invertidas, `-1` = sin nota, `status == submitted`. El código portado conserva su aviso de copyright en `THIRD_PARTY_NOTICES.md`.
- Modos: **tutor** (solo sus grupos), **materia** (todas las comisiones de un curso), **coordinación** (todos los cursos de los dictados configurados). El modo lo determina lo que Moodle deja ver al usuario y lo que el alcance de Supabase le permite subir.
- La configuración de qué cursos y actividades relevar sale del propio tablero (catálogo en Supabase): el tutor no configura nada más que sus credenciales.
- Siempre guarda una copia local del snapshot (`salidas/AAAA-MM-DD/`) antes de subir; si no hay conexión, se sube después con `subir`.
- Credenciales: Moodle y Supabase en un `.env` local fuera del repo. Nunca se imprimen.

## 9. Tablero

- React + TypeScript + Vite, Mantine (componentes), Apache ECharts (gráficos), TanStack Query (datos y caché), supabase-js, `HashRouter`. Exportación a CSV y XLSX.
- **Filtros globales** persistentes en la URL: carrera, campus/sede, periodo, materia, comisión, docente, tipo de actividad, rango de fechas. Toda vista compartida por link reproduce los mismos filtros.
- Vistas:
  1. **Panorama de carrera**: KPIs, mapa de calor materia × comisión (deserción, entregas al día), tendencia semanal, alertas abiertas, frescura de datos.
  2. **Materia (dictado)**: comparativa de comisiones, curva de entregas por actividad, demora de corrección, avance del curso.
  3. **Comisión**: padrón con estado, matriz alumno × actividad, condiciones calculadas.
  4. **Alumno**: ficha con todas sus materias en el campus.
  5. **Planificación de evaluaciones**: para una materia y una fecha candidata, % de alumnos que estarían habilitados por comisión según los TP exigidos y el ritmo actual de entregas; tabla «cuántos TP pedir» → % habilitados.
  6. **Reglas y simulador**.
  7. **Explorador**: tabla dinámica libre (filas, columnas, medida, filtros), vistas guardadas propias o compartidas.
  8. **Alertas y bitácora**: gestión de alertas y registro de decisiones.
  9. **Cargas**: historial de snapshots, cobertura por comisión, errores de validación.
  10. **Administración**: catálogo (clasificar actividades, claves, obligatoriedad), reglas, umbrales, usuarios y alcances.
- Rendimiento: el panorama lee indicadores ya agregados; el detalle carga los hechos de un dictado bajo demanda (paginado) y los cachea en memoria e IndexedDB; filtrar y agrupar es local.

## 10. Estructura del repositorio

```
tablero-coordinacion/
├─ contrato/            JSON Schema del snapshot, ejemplos sintéticos, vectores de reglas
├─ skill/               paquete Python `relevamiento` + SKILL.md + pruebas
├─ supabase/            migraciones SQL, funciones, seed sintético, pruebas con PGlite
├─ app/                 tablero React
├─ herramientas/        generador de datos sintéticos, guardia de datos personales
├─ docs/                arquitectura, guías de tutor y coordinación, operación
├─ openspec/            changes y specs
└─ .github/workflows/   ci.yml, pages.yml, keepalive.yml
```

## 11. Seguridad y datos personales

- Ley 25.326 (Argentina): finalidad específica (seguimiento académico), minimización (sin email ni DNI), acceso por rol y alcance, sin datos reales en el repo.
- La clave `anon` de Supabase va en el front (es pública por diseño); la `service_role` nunca sale del panel de Supabase.
- CI con **guardia de datos personales**: falla si un archivo versionado tiene emails fuera de `example.*`, tokens, `.env` o JSON de `salidas/`.
- Fixtures y seed 100 % sintéticos, generados con semilla fija.
- RLS probado con pruebas automáticas por rol (un tutor no ve otra comisión; nadie sin perfil ve nada).

## 12. Operación

- Plan gratuito de Supabase: se pausa tras 7 días sin actividad → workflow `keepalive.yml` semanal y respaldo semanal (`pg_dump` en GitHub Actions a un artefacto cifrado o a Drive).
- Frecuencia sugerida de relevamiento: modo coordinación diario (programable) y modo tutor a demanda.
- El usuario crea la cuenta y el proyecto de Supabase; el repo trae las migraciones y una guía paso a paso.

## 13. Roadmap de changes

| N.º | Change | Qué deja funcionando | Depende de |
|---|---|---|---|
| 1 | `base-del-proyecto` | Monorepo, herramientas, CI, guardia de datos personales, armazón de app y skill | — |
| 2 | `contrato-de-datos` | JSON Schema v1, ejemplos, validadores Python y TS, generador de datos sintéticos | 1 |
| 3 | `base-de-datos-y-acceso` | Migraciones, roles, alcances, RLS, seed, pruebas con PGlite | 2 |
| 4 | `ingesta-de-snapshots` | RPC `ingestar_snapshot`, idempotencia, historial, serie, registro de cargas | 3 |
| 5 | `skill-de-relevamiento` | Paquete Python + SKILL.md: descubrir, relevar, validar, guardar y subir | 2 (4 para subir) |
| 6 | `reglas-academicas` | Lenguaje de reglas, evaluador TS, vectores, plantillas de Prog I-IV | 2 |
| 7 | `indicadores-y-alertas` | Cálculo SQL de indicadores, deserción y alertas tras cada ingesta | 4 |
| 8 | `tablero-panorama` | Login, filtros globales, panorama, materia, comisión, alumno, cargas | 3, 6 |
| 9 | `administracion` | Catálogo, clasificación de actividades, reglas, umbrales, usuarios y alcances | 3, 8 |
| 10 | `alertas-y-bitacora` | Gestión de alertas y decisiones en el tablero | 7, 8 |
| 11 | `planificacion-y-simulador` | Planificación de evaluaciones y simulador de condiciones | 6, 8 |
| 12 | `explorador-y-vistas` | Tabla dinámica, vistas guardadas, exportación | 8 |
| 13 | `publicacion-y-operacion` | Pages, guía de Supabase, keepalive, respaldo, guías de tutor y coordinación | todos |

Paralelismo: tras el 2, pueden avanzar en simultáneo **3→4→7** (base), **5** (skill) y **6** (reglas). Tras el 8, pueden ir en paralelo 9, 10, 11 y 12 si tocan carpetas distintas de `app/src/vistas/`.

## 14. Fuera de alcance v1

- Escribir en Moodle (notas, mensajes): la skill solo lee.
- Envío de alertas por correo (llega en v1.1 con `pg_cron` + Edge Function, cuando se pueda desplegar Deno en CI).
- Fuentes N4, Active-IA y planillas de turnos (el contrato deja `extensiones` para sumarlas).
- Predicción con modelos estadísticos de abandono (v2; la v1 usa reglas explícitas).
