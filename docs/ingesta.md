# Ingesta de snapshots

Guía de la RPC `ingestar_snapshot`: el único camino por el que los datos de Moodle entran a la base. Las specs están en `openspec/changes/ingesta-de-snapshots/`; el modelo de datos y los permisos, en [`base-de-datos.md`](base-de-datos.md); el formato del documento, en [`contrato/README.md`](../contrato/README.md).

## Qué hace

Ningún usuario del tablero escribe `alumno`, `inscripcion`, `resultado`, `resultado_historial`, `estado_alumno` ni `snapshot` (change 3). La skill de relevamiento llama a una función de PostgreSQL con el JWT de quien sube y la función:

1. comprueba identidad, perfil activo, capacidad `ingestar` y tamaño;
2. valida contrato, versión, forma mínima y fecha de corte;
3. resuelve campus, dictado y comisiones, y verifica que el usuario tenga alcance sobre **todas** las comisiones del documento;
4. serializa las cargas de una misma comisión, reconoce las repetidas y rechaza las obsoletas y los padrones truncados;
5. escribe todo en una sola transacción (alumnos, inscripciones, resultados, historial de cambios, serie por snapshot) o no escribe nada;
6. deja registro de la carga y avisa al cálculo de indicadores (change 7).

## Firma

```sql
public.ingestar_snapshot(p_snapshot jsonb, p_opciones jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  -- EXECUTE solo para `authenticated`; `anon` y PUBLIC no pueden ejecutarla.
```

Opciones reconocidas (cualquier otra clave se ignora):

| Opción | Valor | Efecto |
|---|---|---|
| `permitir_padron_reducido` | `true` | Aplica una carga que trae menos de la mitad de los alumnos activos (ver `PADRON_REDUCIDO`). Cualquier otro valor no la habilita. |

### Cómo se llama

Con `supabase-js` (el JWT del usuario va en la sesión; la clave `anon` es solo la clave pública del proyecto):

<!-- ejemplo:llamada-supabase-js:inicio -->
```ts
const { data, error } = await supabase.rpc('ingestar_snapshot', { p_snapshot: snapshot });
// `data` es siempre el objeto de respuesta (ver más abajo); `error` solo ante fallos de red o de PostgREST.
// Para confirmar un padrón reducido: { p_snapshot: snapshot, p_opciones: { permitir_padron_reducido: true } }
```
<!-- ejemplo:llamada-supabase-js:fin -->

Con HTTP directo (lo que hace la skill de Python):

```
POST {SUPABASE_URL}/rest/v1/rpc/ingestar_snapshot
apikey: {clave anon}
Authorization: Bearer {JWT del usuario}
Content-Type: application/json

{"p_snapshot": { ...documento seguimiento.snapshot... }}
```

Los argumentos van **por nombre**, en un cuerpo `{"p_snapshot": ...}`; no se usa `Prefer: params=single-object` (con una función de dos parámetros nombrados PostgREST no lo admite). Un documento por comisión es lo recomendado: cargas chicas y reintentos baratos.

## Respuesta

La función responde siempre HTTP 200 con un objeto JSON. Los errores de dominio **no** son excepciones SQL: son un objeto con `ok` falso (así el rechazo puede quedar registrado y su forma no depende de la versión de PostgREST). `version_rpc` vale 1 y sube solo si cambia la forma de la respuesta.

### Carga aceptada

<!-- ejemplo:respuesta-ok:inicio -->
```json
{
  "ok": true,
  "version_rpc": 1,
  "duplicado": false,
  "snapshots": [
    {
      "snapshot_id": "00000000-0000-4000-8000-000000000001",
      "comision_id": "00000000-0000-4000-8000-000000000002",
      "moodle_group_id": 9101,
      "duplicado": false,
      "resumen": {
        "alumnos": { "total": 5, "nuevos": 5, "bajas_nuevas": 1, "reincorporados": 0 },
        "resultados": { "total": 15, "nuevos": 15, "cambiados": 0, "sin_cambios": 0 },
        "actividades": { "total": 3, "nuevas": 3, "actualizadas": 0, "sin_clasificar": 3 },
        "docentes": 2,
        "comision_nueva": false,
        "avisos": [],
        "duracion_ms": 0
      }
    }
  ],
  "avisos": []
}
```
<!-- ejemplo:respuesta-ok:fin -->

- `snapshots` tiene un elemento por comisión del documento, en el orden del documento.
- `duplicado` de la raíz es verdadero solo si **todas** las comisiones lo son. Una comisión ya aplicada devuelve su `snapshot_id` y su resumen originales, sin escribir nada.
- `resumen.alumnos`: `total` del documento; `nuevos` son inscripciones nuevas en la comisión; `bajas_nuevas` cuenta suspendidos y ausentes que pasaron a baja en esta carga; `reincorporados`, los que volvieron a estar activos.
- `resumen.resultados`: `sin_cambios` es `total − nuevos − cambiados`.
- `resumen.actividades`: `nuevas` y `actualizadas` se informan en la primera comisión escrita del documento (las demás traen 0); `total` es el del documento y `sin_clasificar` cuenta las actividades del dictado que coordinación todavía no clasificó.
- `duracion_ms` es el tiempo de la escritura de esa comisión (sin contar la validación).
- `avisos` de la raíz reúne los de todas las comisiones aplicadas; cada aviso tiene `codigo` y `mensaje` y puede traer datos de apoyo (nunca valores personales).

### Carga repetida

<!-- ejemplo:respuesta-duplicado:inicio -->
```json
{
  "ok": true,
  "version_rpc": 1,
  "duplicado": true,
  "snapshots": [
    {
      "snapshot_id": "00000000-0000-4000-8000-000000000001",
      "comision_id": "00000000-0000-4000-8000-000000000002",
      "moodle_group_id": 9101,
      "duplicado": true,
      "resumen": {
        "alumnos": { "total": 5, "nuevos": 5, "bajas_nuevas": 1, "reincorporados": 0 },
        "resultados": { "total": 15, "nuevos": 15, "cambiados": 0, "sin_cambios": 0 },
        "actividades": { "total": 3, "nuevas": 3, "actualizadas": 0, "sin_clasificar": 3 },
        "docentes": 2,
        "comision_nueva": false,
        "avisos": [],
        "duracion_ms": 0
      }
    }
  ],
  "avisos": []
}
```
<!-- ejemplo:respuesta-duplicado:fin -->

### Rechazo

<!-- ejemplo:respuesta-error-forma:inicio -->
```json
{
  "ok": false,
  "version_rpc": 1,
  "codigo": "FORMA_INVALIDA",
  "mensaje": "El documento no tiene la forma esperada.",
  "detalles": [
    { "ruta": "/comisiones/0/alumnos/1/resultados/0", "problema": "RESULTADO_ACTIVIDAD_INEXISTENTE" }
  ]
}
```
<!-- ejemplo:respuesta-error-forma:fin -->

<!-- ejemplo:respuesta-error-obsoleto:inicio -->
```json
{
  "ok": false,
  "version_rpc": 1,
  "codigo": "SNAPSHOT_OBSOLETO",
  "mensaje": "El documento es anterior o igual al último snapshot aplicado de una comisión.",
  "detalles": { "ultima_fecha_corte": "2026-11-20T13:00:00Z" }
}
```
<!-- ejemplo:respuesta-error-obsoleto:fin -->

`codigo` es estable (un código publicado no cambia de significado); `mensaje` es para personas y puede cambiar. `detalles` es `null` si no hay, un objeto con claves fijas según el código, o un arreglo de hasta 20 `{ruta, problema}` en `FORMA_INVALIDA`. Quien consume la respuesta decide por `ok`, `duplicado` y `codigo`, nunca por el texto del mensaje.

## Códigos de error

| Código | Cuándo | `detalles` | Qué hacer quien sube |
|---|---|---|---|
| `NO_AUTENTICADO` | no hay identidad (JWT ausente o vencido) | `null` | Volver a iniciar sesión. |
| `SIN_PERFIL` | el usuario no tiene perfil activo | `null` | Pedir a la administración que cree o reactive el perfil. |
| `SIN_PERMISO` | su rol no tiene la capacidad `ingestar` (rol `lectura`) | `null` | Usar una cuenta con rol de carga. |
| `SNAPSHOT_DEMASIADO_GRANDE` | el documento supera 5 MiB | `{bytes, maximo}` | Subir una comisión por llamada. |
| `CONTRATO_DESCONOCIDO` | `contrato` no es `seguimiento.snapshot` | `null` | Revisar qué archivo se está subiendo. |
| `VERSION_NO_SOPORTADA` | versión mal formada, mayor no soportada o menor mayor que la conocida | `{soportadas: ["1.0"]}` | Actualizar la skill o la base según corresponda. |
| `FORMA_INVALIDA` | falta una propiedad, tipo o enumeración equivocados, duplicados, referencias inexistentes, fechas inexistentes | hasta 20 `{ruta, problema}` | Validar con `contrato_tablero` antes de subir y corregir lo que indican las rutas. |
| `FECHA_CORTE_FUTURA` | `fecha_corte` supera en más de 10 minutos la hora de la base | `{maximo}` | Revisar el reloj de la PC que relevó. |
| `CAMPUS_NO_REGISTRADO` | el alias del campus no existe | `null` | Pedir a coordinación que registre el campus. |
| `DICTADO_NO_REGISTRADO` | el curso de Moodle no está registrado como dictado | `null` | Pedir a coordinación que registre el dictado. |
| `DICTADO_INCONSISTENTE` | materia, periodo o carrera no coinciden con el dictado registrado | `{campo}` (`materia_codigo`, `periodo` o `carrera_codigo`) | Revisar a qué curso apunta la configuración de la skill. |
| `DICTADO_CERRADO` | el dictado está cerrado | `null` | Pedir a coordinación que lo reabra si corresponde. |
| `SIN_ALCANCE` | alguna comisión del documento está fuera del alcance del usuario | `null` (no revela identificadores) | Subir solo las comisiones propias o pedir el alcance a la administración. |
| `COMISION_NO_REGISTRADA` | grupo nuevo y el usuario no tiene alcance sobre el dictado | `{moodle_group_id}` | Pedir a coordinación que la registre o que haga la primera carga. |
| `SNAPSHOT_OBSOLETO` | `fecha_corte` menor o igual a la del último snapshot aplicado y contenido distinto | `{ultima_fecha_corte}` | No reintentar: volver a relevar para generar un corte nuevo. |
| `PADRON_REDUCIDO` | los alumnos activos del documento son menos de la mitad de las inscripciones activas (con 10 o más) | `{activos_antes, activos_ahora}` | Revisar el relevamiento (fallo parcial de Moodle); si el cambio es real, repetir con `permitir_padron_reducido`. |
| `ERROR_INTERNO` | excepción no prevista; no se aplicó nada | `{sqlstate}` | Reintentar (es seguro); si persiste, informar el SQLSTATE. |

Orden de las verificaciones: identidad, perfil y capacidad; tamaño; contrato y versión; forma; fecha de corte; campus y dictado (existencia, consistencia, estado); alcance y resolución de comisiones; bloqueo por comisión; idempotencia; orden; padrón; escritura. Los pasos hasta el alcance no dejan rastro. Los rechazos por `SNAPSHOT_OBSOLETO`, `PADRON_REDUCIDO` y `ERROR_INTERNO` dejan una fila de `snapshot` con estado `rechazado` por cada comisión **ya registrada** del documento (con los códigos, las rutas y las cantidades en `errores`, sin datos personales).

### Problemas de `FORMA_INVALIDA`

`problema` es una de: `FALTANTE`, `TIPO_INCORRECTO`, `FUERA_DE_ENUMERACION`, `FORMATO_INVALIDO` (hash), `TEXTO_VACIO` (títulos, nombres y alias vacíos o de espacios), `ARREGLO_VACIO` (sin comisiones), `FECHA_INVALIDA` (formato o calendario), `ACCESO_INCOHERENTE`, `ACTIVIDAD_DUPLICADA`, `COMISION_DUPLICADA`, `DOCENTE_DUPLICADO`, `ALUMNO_DUPLICADO`, `RESULTADO_DUPLICADO` y `RESULTADO_ACTIVIDAD_INEXISTENTE`. Los de coherencia comparten nombre con los códigos del contrato (`contrato/codigos.json`). La base solo valida lo que protege su integridad; el resto (notas fuera de rango, hash, normalización de textos, propiedades desconocidas) lo valida la skill antes de subir. Las rutas y los problemas nunca repiten valores del documento.

### Avisos (la carga se aplicó)

| Código | Significado |
|---|---|
| `MATRIZ_INCOMPLETA` | El documento no informa todos los resultados (`cantidad` faltantes); los no informados conservan el valor guardado. |
| `INDICADORES_NO_ACTUALIZADOS` | La carga quedó aplicada pero falló el recálculo de indicadores o la evaluación de frescura (`funcion`, `sqlstate`). Se corrige con el siguiente corte aplicado. |

## Idempotencia, orden y concurrencia

- **Repetir es seguro.** Si ya hay un snapshot `aplicado` de la comisión con el mismo `generado.hash`, no se escribe nada y se informa el existente con `duplicado` verdadero. Solo cuentan los snapshots aplicados: un documento rechazado antes se procesa al reenviarlo. La base usa el hash que declara el documento (no lo recalcula); la skill lo verifica antes de subir.
- **Una carga vieja no pisa una nueva.** `SNAPSHOT_OBSOLETO` si la `fecha_corte` no es posterior a la del último aplicado de la comisión. Reenviar un corte viejo que sí se aplicó es un duplicado, no un obsoleto.
- **Serialización.** Antes de leer el estado de cada comisión la función toma un bloqueo asesor de transacción (`pg_advisory_xact_lock`) con la clave del dictado y el grupo de Moodle, en orden de grupo. Dos subidas simultáneas de la misma comisión se ejecutan una después de la otra; de comisiones distintas, no se bloquean.
- **Todo o nada.** Todas las comisiones de un documento se escriben en una subtransacción. Si una falla, no queda nada de ninguna y la respuesta es `ERROR_INTERNO` con el SQLSTATE (nunca el mensaje de PostgreSQL, que podría traer valores).

## Qué escribe

| Tabla | Qué |
|---|---|
| `actividad` | Las actividades nuevas, **sin clasificar** (`clasificada` y `incluida` falsos, `tipo` `otro`, `obligatoria` falso, sin clave). Los datos de origen (`modulo`, `titulo`, `seccion`, `vence`, `nota_max`, `escala`, `visible`) se actualizan solo si quien carga tiene alcance sobre el dictado completo; un tutor agrega actividades pero no cambia las existentes. Nunca toca la clasificación. |
| `comision`, `docente_comision` | Una comisión nueva (estado `activa`) solo si el usuario tiene alcance sobre el dictado; los docentes del documento reemplazan a los guardados. |
| `alumno` | Alta por campus y `moodle_user_id`; actualiza apellido y nombres. Nunca se guardan correo ni documento. |
| `inscripcion` | `activa` para los activos (limpia la baja si volvieron), `baja` con motivo `suspendido_en_moodle` si vienen con `activo_en_moodle` falso y `ausente_del_snapshot` si ya no figuran. `baja_en` se fija solo la primera vez. No se borra nada. |
| `resultado` | Un resultado vigente por inscripción y actividad; solo se actualiza el que cambió. Los no informados no se tocan. |
| `resultado_historial` | El **estado anterior** de cada resultado que cambia (con `vigente_desde` y `vigente_hasta`). La primera carga no genera historial. La línea de tiempo completa es el historial más la fila vigente. |
| `estado_alumno` | Una fila por alumno del documento y snapshot: accesos tal como vienen (`registrado`, `nunca`, `sin_dato`), `entregadas`, `vencidas_sin_entregar` (solo actividades **incluidas**) y `dias_sin_abrir`. `clasificacion` y `motivos` quedan nulos: los completa el cálculo de indicadores. |
| `snapshot` | Una fila `aplicado` por comisión con el resumen, o `rechazado` con `errores`. |

El bloque `extensiones` y cualquier propiedad que el contrato no defina se ignoran. La función no escribe condiciones académicas ni estados de riesgo o deserción.

## Flujo de clasificación de actividades

Las actividades que la skill descubre nacen **sin clasificar y excluidas** de los indicadores. Los resultados de todas se guardan igual, así que clasificar después recalcula todo con los datos ya cargados, sin volver a relevar. El tablero parte «vacío» de indicadores hasta que alguien clasifica:

1. Después de la primera carga, `resumen.actividades.sin_clasificar` indica cuántas faltan (la vista de cargas del change 8 y la de administración del change 9 lo muestran).
2. Coordinación asigna a cada actividad su `clave` (por ejemplo `tp_u1`), su `tipo`, si es `obligatoria`, la nota mínima o las etiquetas de aprobación, y la marca como `incluida`; al guardar queda `clasificada`. Esas son las únicas columnas de `actividad` que los roles de gestión pueden actualizar (change 3).
3. La reclasificación no cambia los hechos: los indicadores se recalculan desde los resultados guardados (change 7). `estado_alumno` conserva como foto histórica lo que valía al momento de cada corte.

## Límites y rendimiento

- Hasta 5 MiB por documento (`SNAPSHOT_DEMASIADO_GRANDE`) y unos 40 000 resultados por llamada. Por eso la skill sube una comisión por llamada.
- En Supabase, `statement_timeout` es de 8 s para `authenticated`: la RPC está medida para quedar muy por debajo (objetivo del servidor: 25 alumnos por 30 actividades en menos de 300 ms; 500 por 100 en menos de 5 s). Si una carga excediera el límite, el reintento es seguro por idempotencia.
- Una comisión de 500 alumnos por 100 actividades con la matriz completa pesa más de 5 MiB y la RPC pública la rechaza por tamaño (el contrato también la declara inválida); la prueba de ese volumen ejecuta directamente la función de procesamiento interna. En PGlite (PostgreSQL en WebAssembly, varias veces más lento que un servidor) se miden 25×30 en unos 0,3 s, 250×100 por la RPC en unos 2 s y 500×100 en unos 4 s.

## Pruebas

Las pruebas corren con PGlite, sin servicios (`npm test -w supabase`; ver [`base-de-datos.md`](base-de-datos.md)). Cubren cada requisito de las specs con las funciones de alcance y los roles del change 3, todos los ejemplos del contrato (`contrato/ejemplos/`), la serie sintética de cuatro cortes, la atomicidad con una falla inyectada, el enganche con funciones falsas y los tiempos. Las respuestas de este documento las comprueba `ingesta.documentacion.test.ts`, y la skill de Python interpreta los mismos bloques en `skill/tests/test_supabase.py`.

### Qué no se prueba sin un Supabase real

PGlite tiene una sola conexión: la simultaneidad real de dos sesiones, el `statement_timeout` y el comportamiento de PostgREST (por ejemplo, cómo llega `{"p_snapshot": ...}` a una función con un parámetro por omisión) se verifican en el chequeo manual de la guía de operación (change 13).

## Enganche con el cálculo de indicadores

Al terminar de escribir una comisión aplicada (nunca en un duplicado ni en un rechazo) la función invoca, si existen, `public.recalcular_indicadores(p_comision uuid, p_ahora timestamptz DEFAULT now())` y después `public.evaluar_frescura(p_ahora timestamptz DEFAULT now())`, cada una en su propio sub-bloque. Si alguna falla, la carga queda aplicada y se agrega un aviso `INDICADORES_NO_ACTUALIZADOS` con el SQLSTATE (nunca el mensaje) en `snapshot.resumen.avisos` y en la respuesta. Con el change 7 instalado son las funciones reales (ver [`indicadores.md`](indicadores.md)); sin ellas no pasa nada y no hay aviso. Las funciones de recálculo pueden asumir que el último snapshot aplicado de la comisión y sus filas de `estado_alumno` ya existen y deben ser idempotentes.

## Migraciones

| Archivo | Contenido |
|---|---|
| `20261202000100_ingesta_funciones_internas.sql` | `_ingesta_arr`, `_ingesta_a_entero`, `_ingesta_fecha_valida`, `_ingesta_ck`, `_ingesta_error` y `_ingesta_forma` (validación de la forma), sin `EXECUTE` para nadie del tablero |
| `20261202000200_ingestar_snapshot.sql` | `_ingesta_escribir_actividades`, `_ingesta_escribir_comision`, `_ingesta_enganche`, `_ingesta_rechazar`, `_ingesta_procesar` y la RPC pública `ingestar_snapshot` |
