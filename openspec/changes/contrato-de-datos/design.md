# Design: contrato-de-datos

## Context

La sección 4 de `docs/arquitectura.md` describe el snapshot en resumen y dice que el JSON Schema es la fuente de verdad. Este change escribe ese esquema y todo lo que lo rodea. Se ejecuta sobre la base del change 1 (monorepo, CI, guardia). Los consumidores del contrato son: la RPC de ingesta (SQL, change 4), la skill (Python, change 5), el motor de reglas y el tablero (TypeScript). Ver `proposal.md` para el motivo.

## Goals / Non-Goals

**Goals:**
- Un esquema estricto que haga imposible, por construcción, enviar email, DNI o condiciones derivadas.
- Que Python y TypeScript den el mismo veredicto y los mismos códigos de error sobre los mismos archivos.
- Hash de idempotencia idéntico en ambos lenguajes, con vectores que lo prueben.
- Datos sintéticos reproducibles con perfiles de verdad conocida.

**Non-Goals:**
- Validar el contrato dentro de PostgreSQL con el esquema completo: la RPC hace una validación mínima (change 4); la validación completa ocurre del lado del cliente. Ver decisión 7.
- Definir el contrato de otras fuentes.

## Decisiones

### Rutas y paquetes (estables, las usan los otros changes)

| Qué | Dónde |
|---|---|
| Esquema v1 | `contrato/schema/seguimiento.snapshot.v1.schema.json` (`$id`: `urn:tablero-coordinacion:seguimiento.snapshot:1`) |
| Catálogo de códigos | `contrato/codigos.json` (`{codigo, fase, descripcion}`) |
| Ejemplos | `contrato/ejemplos/validos/*.json`, `contrato/ejemplos/invalidos/*.json`, manifiesto `contrato/ejemplos/casos.json` |
| Datos sintéticos versionados | `contrato/ejemplos/sinteticos/{catalogo.json, perfiles.json, manifiesto.json, cortes/AAAA-MM-DD/<comision>.json, serie/…}` |
| Vectores del hash | `contrato/vectores/hash.json` |
| Validador TS | `contrato/src/` → paquete `@tablero/contrato` (`validar`, `canonizar`, `calcularHash`, `VERSIONES_SOPORTADAS`, tipos) |
| Validador Python | `contrato/python/src/contrato_tablero/` → paquete `contrato_tablero` (`validar`, `validar_texto`, `canonizar`, `calcular_hash`, `VERSIONES_SOPORTADAS`) |
| Generador | `herramientas/generador_sintetico/` → `python -m generador_sintetico --semilla 20261129 --perfil chico|volumen --cortes N --salida <ruta>` |

### Forma del snapshot v1 (resumen normativo; el esquema manda)

```
raíz: contrato="seguimiento.snapshot", version="1.M.P", generado{en, herramienta, modo, hash},
      fecha_corte, campus{alias, url}, dictado{moodle_course_id, nombre_curso, materia_codigo, periodo, carrera_codigo?},
      actividades[ {cmid, modulo, titulo, seccion|null, vence|null, nota_max|null, escala|null, visible} ],
      comisiones[ {moodle_group_id, nombre, docentes[{moodle_user_id, nombre, rol}],
                   alumnos[ {moodle_user_id, apellido, nombres, activo_en_moodle,
                             acceso_materia ∈ {registrado,nunca,sin_dato}, ultimo_acceso_materia|null,
                             acceso_campus ∈ {registrado,nunca,sin_dato}, ultimo_acceso_campus|null,
                             resultados[ {cmid, entrega, entregada_en|null, correccion, nota|null, nota_texto|null, calificada_en|null} ],
                             extensiones? } ] } ],
      extensiones?
```

Reglas que consumen los demás changes:
- `generado.hash` es **obligatorio** y está en `generado` porque ese bloque queda fuera del hash.
- Toda propiedad anulable es obligatoria con `null` explícito: evita distinguir «no informado» de «nulo».
- **Accesos con tres estados.** `acceso_materia` y `acceso_campus` (obligatorios, enumeración `registrado` | `nunca` | `sin_dato`) distinguen «el campus informó un acceso», «el campus informó que nunca abrió» y «no se pudo saber» (campo ausente o sin permiso). `ultimo_acceso_materia` y `ultimo_acceso_campus` se mantienen: llevan la fecha solo si el estado es `registrado` y son `null` en cualquier otro caso. La regla de coherencia `ACCESO_INCOHERENTE` lo verifica. Así los indicadores (change 7) no confunden un dato faltante con un alumno que nunca entró.
- La matriz alumno × actividad es **completa**. El change 4 puede asumir que no hay resultados faltantes: un resultado ausente nunca significa «sin entrega», significa que el documento es inválido.
- Con `escala`, `nota_max` = cantidad de valores y `nota` = posición (desde 1) del valor elegido; `nota_texto` lleva la etiqueta.
- `carrera_codigo` es opcional: sin él, el receptor resuelve la carrera desde el dictado ya registrado.
- En v1 el receptor **ignora** `extensiones` (no las guarda); entran en el hash.

### Decisiones técnicas

1. **Esquema estricto y por mayor.** Un archivo por versión mayor; el validador elige por la mayor declarada. `additionalProperties: false` en todo salvo `extensiones`. Consecuencia buscada: un emisor con una MENOR más nueva que el receptor es rechazado (`VERSION_NO_SOPORTADA`) en vez de aceptar campos que el receptor descartaría en silencio. Alternativa descartada: esquema permisivo con campos desconocidos ignorados; dejaría pasar un campo `email` sin que nadie lo vea.
2. **Fechas con patrón, no con `format: date-time`.** Los formatos de `ajv-formats` y de `jsonschema` difieren (zona horaria opcional, segundos intercalares). Un patrón único (`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$`) se comporta igual en ambos y la existencia real de la fecha (mes 13, 31 de febrero) la revisa la fase de coherencia con `FECHA_INVALIDA`. Lo mismo con URL y alias: patrones, sin `format`.
3. **Dos fases de error.** Esquema (`ESQUEMA`, con `keyword` en el detalle) y coherencia (códigos propios). Los mensajes de `ajv` y de `jsonschema` difieren, por eso la conformidad se define sobre `valido`, el **conjunto de códigos** y las **rutas esperadas contenidas** entre las reportadas, nunca sobre el texto de los mensajes ni el orden.
4. **Matriz completa y sin derivados.** Preferida a un snapshot disperso porque vuelve inequívocas las bajas, los `no_aplica` y la deserción: en los resultados «sin dato» no existe (un resultado ausente invalida el documento). Los accesos son la única excepción deliberada: `acceso_materia` y `acceso_campus` admiten `sin_dato`, porque la API de Moodle puede no informarlos y hacerlos pasar por «nunca» generaría falsos inactivos. El costo (≈ 750 resultados por comisión de 25 × 30) es despreciable.
5. **Hash = SHA-256(JCS(documento − `generado`)).** JCS (RFC 8785) se implementa a mano en ambos lenguajes (≈ 40 líneas) en vez de depender de bibliotecas, porque el contrato restringe lo que las diferencias podrían tocar: los números se limitan a |n| ≤ 10⁹ con a lo sumo 4 decimales (`NUMERO_NO_SOPORTADO`), con lo que `repr(float)` de Python, convertido a formato ECMAScript (enteros sin `.0`), coincide con `JSON.stringify`; las cadenas se limitan a NFC sin sustitutos sueltos (`TEXTO_NO_NORMALIZADO`), con lo que `json.dumps(ensure_ascii=False)` y `JSON.stringify` escapan lo mismo; las claves se ordenan por UTF-16 (`key.encode('utf-16-be')` en Python, orden por defecto en JS). Los vectores `contrato/vectores/hash.json` cubren cada una de esas trampas.
6. **El cliente calcula el hash y lo declara en `generado.hash`; los validadores lo verifican.** El servidor no puede recalcular JCS sobre `jsonb` (PostgreSQL reordena claves y conserva `80.0` como `80.0`). Por eso la RPC (change 4) usa `generado.hash` como clave de idempotencia sin recalcularlo, y su alcance se limita a la comisión: un hash mal declarado solo puede afectar la carga de quien lo declara. El tablero recalcula el hash en el navegador solo para mostrarlo en «Cargas».
7. **Validación completa en el cliente, mínima en el servidor.** La skill valida antes de subir (`contrato_tablero`) y la RPC revalida solo lo que protege la integridad de la base (change 4). Se evita portar JSON Schema a PL/pgSQL. El corpus de ejemplos, que usa también el change 4, evita que ambas validaciones diverjan sin que nadie lo vea.
8. **Corpus único con manifiesto.** `casos.json` lo leen las pruebas de Python, las de TypeScript y las del change 4. Los inválidos salen de un script de construcción (`herramientas/generador_sintetico/construir_ejemplos.py`) que parte de un válido, aplica una mutación y **recalcula el hash**; así cada inválido tiene un solo defecto. El script y los archivos se versionan y una prueba verifica que regenerar produce lo mismo.
9. **Tipos.** TypeScript: `json-schema-to-typescript` → `contrato/src/tipos.generado.ts`, versionado, con verificación en CI (`npm run generar -w contrato && git diff --exit-code`). Python: `TypedDict` escritos a mano en `contrato_tablero/tipos.py` más una prueba que compara sus claves con las propiedades del esquema. Se prefiere esto a generar Python con `datamodel-code-generator` para no sumar un generador y mantener los tipos livianos para mypy estricto.
10. **Empaquetado del esquema en Python.** `hatchling` con `force-include` copia `contrato/schema/` dentro de la rueda al construir; en desarrollo (`pip install -e`) el paquete lee la carpeta del repositorio mediante un enlace de ruta calculado, y una prueba compara ambas lecturas. No hay segundo archivo editable.
11. **Versionado.** `x-version-esquema` en el esquema; una prueba guarda la huella SHA-256 del esquema por versión en `contrato/schema/huellas.json`: cambiar el esquema sin subir versión y sin CHANGELOG falla. MENOR = solo agrega propiedades opcionales; nuevos valores de enumeración = MAYOR (los receptores cierran las enumeraciones).
12. **Generador determinista.** Solo `random.Random(seed).random()` (documentado como estable entre versiones) más derivación de subsemillas por `sha256(f"{semilla}/{clave}")`; sin `choice`, `shuffle` ni `sample`, cuyas implementaciones cambiaron entre versiones de Python. Cada comisión, alumno y actividad usa su subsemilla, así que agregar una comisión no altera las demás.
13. **Cortes semanales encadenados.** Cada alumno recibe en el corte 0 un perfil y una «trayectoria» (probabilidad de entregar por actividad, desfase, hábito de ingreso); los cortes siguientes avanzan la fecha y revelan lo que ya ocurrió antes del corte. Una transición `al_dia` → `en_riesgo` se logra con un parámetro de «giro» por alumno. Resultado: series reales para probar historial, tendencias y deserción.
14. **Verdad de referencia fuera del contrato.** `perfiles.json` mapea `(campus_alias, moodle_user_id)` → perfil y corte de vigencia. Lo usa el change 7 para verificar que la deserción calculada por SQL coincide con la sembrada, y no viaja en ningún snapshot.
15. **Campus y dominios ficticios.** Alias `sede-a` y `sede-b`, URL `https://campus-a.example.edu` y `https://campus-b.example.edu`. Rangos de ids reservados para que nunca colisionen con ids reales por error de copiado.
16. **Catálogo sintético con usuarios del tablero.** `catalogo.json` incluye usuarios ficticios (`admin@example.edu`, `coord.tup@example.edu`, `coord.materia.prog3@example.edu`, `tutor.a3c1@example.edu`, etc.) con rol y alcance, que el change 3 usa para sus pruebas de acceso y el change 4 para las de alcance de ingesta.

### Catálogo de códigos (`contrato/codigos.json`)

Fase versión: `VERSION_NO_SOPORTADA`. Fase entrada: `JSON_INVALIDO`. Fase esquema: `ESQUEMA`. Fase coherencia: `ACTIVIDAD_DUPLICADA`, `COMISION_DUPLICADA`, `ALUMNO_DUPLICADO`, `DOCENTE_DUPLICADO`, `RESULTADO_DUPLICADO`, `RESULTADO_ACTIVIDAD_INEXISTENTE`, `MATRIZ_INCOMPLETA`, `RESULTADO_INCOHERENTE`, `NOTA_FUERA_DE_RANGO`, `ESCALA_INCOHERENTE`, `FECHA_INVALIDA`, `FECHA_POSTERIOR_AL_CORTE`, `ACCESO_INCOHERENTE`, `NUMERO_NO_SOPORTADO`, `TEXTO_NO_NORMALIZADO`, `HASH_NO_COINCIDE`, `SNAPSHOT_DEMASIADO_GRANDE`, `EXTENSIONES_DEMASIADO_GRANDES`.

El change 4 reutiliza los códigos `VERSION_NO_SOPORTADA` y `SNAPSHOT_DEMASIADO_GRANDE` con el mismo significado y agrega los suyos (de base de datos) sin pisar estos.

## Risks / Trade-offs

- [Las implementaciones de JCS divergen en un caso raro] → restricciones de rango en números y NFC en textos reducen el espacio; vectores compartidos; el test de conformidad compara hashes de todos los ejemplos.
- [`additionalProperties: false` obliga a actualizar a las skills en cada MENOR] → es deliberado (privacidad y claridad); la skill informa la versión máxima soportada por el receptor cuando recibe `VERSION_NO_SOPORTADA`.
- [Matriz completa agranda el JSON] → 5 MiB de tope sobra para una comisión; la skill sube un snapshot por comisión.
- [Dos validadores significan dos puntos de mantenimiento] → el corpus compartido convierte cualquier divergencia en una prueba roja.
- [Los datos sintéticos pueden parecerse a personas reales] → nombres combinados de listas ficticias, marca explícita de sintético, dominios `example.edu` y guardia de datos personales en CI.

## Supuestos

- `jsonschema` (Python) y `ajv` (TypeScript) en sus últimas versiones estables que soporten draft 2020-12; `ajv/dist/2020` en TypeScript.
- El corte de 300 segundos para fechas «posteriores al corte» tolera relojes desfasados entre la PC del tutor y los servidores de Moodle.
- Topes de tamaño (5 MiB total, 256 KiB de extensiones, 1500 alumnos por comisión, 500 actividades) son estimaciones holgadas respecto del volumen esperado; se ajustan con un cambio MENOR si hiciera falta, ya que relajar un tope no invalida documentos existentes.
- La carrera sintética usa nombres genéricos de materias (Programación I a IV) porque son datos públicos del plan de estudios; no se incluyen datos de personas reales.
- Alumnos en dos materias: ≈ 30 % (parámetro del generador, no del contrato).
- La fecha de corte del conjunto `chico` versionado es 2026-11-20T10:00:00-03:00 y la serie usa los cuatro viernes anteriores y ese mismo corte.

### Supuestos agregados al implementar los grupos 1 a 5

- **El tope de 5 MiB se evalúa antes del esquema y detiene la validación.** Una comisión de 1500 alumnos por 100 actividades tiene 150 000 resultados y unos 28 MiB canónicos: la spec le pide validarse en menos de 5 s, pero también la rechaza por tamaño. `jsonschema` cuesta unos 80 µs por resultado, así que recorrerlo entero llevaría más de 12 s. Por eso el orden efectivo es versión, tamaño, esquema y coherencia, y un documento por encima del tope devuelve solo `SNAPSHOT_DEMASIADO_GRANDE` (queda como guarda de costo, la fase del código en el catálogo sigue siendo `coherencia`). Python decide con la misma regla exacta que TypeScript; para no pagar la canonización de un documento enorme usa primero `json.dumps` (en C) como cota: la forma canónica nunca mide menos del 40 % de esa medida. El peor caso que sí se analiza (un documento justo por debajo de 5 MiB, unos 28 000 resultados) tarda unos 3 s en Python y menos de 1 s en TypeScript.
- **El tamaño se mide sobre la entrada del hash** (JSON canónico sin `generado`); `generado` ocupa menos de 300 bytes.
- **Con `NUMERO_NO_SOPORTADO` o `TEXTO_NO_NORMALIZADO` no se evalúan los tamaños de extensiones ni el hash**, porque con un sustituto suelto o un número no finito la forma canónica no está definida de manera idéntica en los dos lenguajes.
- **`validar` de TypeScript es asíncrona** (Web Crypto, para el SHA-256); la de Python es síncrona. `validarTexto` existe en ambos.
- **Fase de versión.** Un documento que no es un objeto JSON salta la fase de versión y falla en el esquema (`ESQUEMA` en la raíz); un objeto sin `version`, con `version` que no es texto o mal formada falla con `VERSION_NO_SOPORTADA` en `/version`. `VERSIONES_SOPORTADAS` es un mapa mayor → menor máxima conocida (hoy `{1: 0}`: acepta `1.0.x` y rechaza `1.1.0`).
- **`NOTA_FUERA_DE_RANGO` con escala**: la nota debe ser un entero entre 1 y la cantidad de valores (no solo «≤ nota_max»), porque la spec define la nota como posición contada desde 1. Con `nota_max` nulo solo se rechazan notas negativas.
- **Caracteres de control** son U+0000–U+001F y U+007F–U+009F; la tabulación y el salto de línea se admiten solo en el `titulo` de una actividad. Las claves de objetos libres (`extensiones`) también se revisan.
- **Números no finitos**: `type: number` los rechaza (como `ajv`; en Python se redefine el verificador de `number`), de modo que `1e999` es un error de esquema en el lugar donde se esperaba un número. Dentro de `extensiones` (sin tipos) se reportan como `NUMERO_NO_SOPORTADO`.
- **Patrones comunes a ambos motores**: se escriben con `[0-9]` y clases ASCII (`\d` de Python acepta dígitos arábigos) y el validador Python traduce el `$` final a `\Z` (en Python `$` también coincide antes de un salto de línea final; en ECMAScript no).
- **Fechas**: la existencia real (año 1 a 9999, sin segundo 60) y la comparación con tolerancia se calculan con aritmética entera propia, no con `datetime` ni `Date`, para que ambos lenguajes decidan igual en los bordes (exactamente 300 s no es error; 300 s más 1 µs sí).
- **Rutas de los errores de coherencia**: los duplicados apuntan al elemento repetido; `MATRIZ_INCOMPLETA`, `ACCESO_INCOHERENTE` y `ALUMNO_DUPLICADO` al alumno; los de un resultado, al resultado (y `NOTA_FUERA_DE_RANGO` a su `/nota`); `ESCALA_INCOHERENTE` a la actividad; los de tamaño, a la raíz (cadena vacía); `HASH_NO_COINCIDE` a `/generado/hash`. Los errores `ESQUEMA` llevan además `keyword`.
- **Corpus**: hay 7 ejemplos válidos (se sumó `fechas_limite`, que fija los bordes de fechas y zonas). `SNAPSHOT_DEMASIADO_GRANDE` no tiene archivo (pesaría más de 5 MiB): `casos.json` lo describe con `construccion` y cada prueba arma el documento en memoria con la misma receta. `EXTENSIONES_DEMASIADO_GRANDES` sí tiene archivo (unos 270 KB).
- **Esquema en Python**: para validar se usa una copia con los `$ref` locales inlinados (el esquema no es recursivo), que ahorra cerca de un tercio del tiempo; el esquema que se publica y se compara con la huella es el archivo original.
- **Empaquetado**: `hatchling` con `force-include = {"../schema" = "contrato_tablero/_esquemas"}`; en una instalación editable también copia esa carpeta a `site-packages`, pero el cargador la ignora porque el paquete se importa desde `src/` y busca `_esquemas/` junto a sí mismo (en desarrollo usa `contrato/schema/`). Una prueba construye la rueda y valida desde ella con el repositorio fuera de juego.
- **Tipos TypeScript**: `json-schema-to-typescript` conserva `minItems` como tuplas (`comisiones: [Comision, ...Comision[]]`); se dejó así por exactitud. El archivo generado empieza con `/* eslint-disable */`, así que el lint lo ignora sin tocar la configuración.
- **Dependencias de desarrollo**: `jsonschema` no trae tipos ni hay stubs; `mypy` lo ignora con un `override` solo para ese módulo. `hatchling` se pide en los extras `dev` de `contrato/python` para poder construir la rueda sin aislamiento en la prueba de empaquetado.
- **`herramientas/generador_sintetico/`** se crea ya con `construir_ejemplos.py` (tarea 5.1) y un `__init__.py` mínimo; el generador de snapshots (grupo 6) se agrega al mismo paquete.
- **Huellas**: `schema/huellas.json` mapea la versión del esquema al SHA-256 del archivo con fines de línea normalizados a LF.
- **Unicode**: `NFC` depende de la versión de la base de Unicode de cada runtime (Python 3.11 a 3.14, Node 22 a 26); los caracteres añadidos en versiones recientes podrían normalizar distinto. Es un riesgo aceptado: los ejemplos solo usan caracteres estables.

### Supuestos agregados al implementar el grupo 6 (generador sintético)

- **Cortes del `chico`.** «Los cuatro viernes anteriores y ese mismo corte» se leyó como una serie de **4 cortes** (la spec pide 4): viernes 2026-10-30, 2026-11-06, 2026-11-13 y el corte 2026-11-20 de las 10:00. Se escribe en `serie/AAAA-MM-DD/<comision>.json` para la comisión `sede-a-prog1-c1`; `cortes/2026-11-20/` trae las 19 comisiones y su copia de `sede-a-prog1-c1` coincide con el último corte de la serie.
- **Tamaño del `chico`.** 2 campus × 4 materias con 3, 2, 3, 2 comisiones en la sede A y 2, 2, 2, 3 en la B (19 en total), 12 a 16 alumnos por comisión (tamaño determinado por la clave de la comisión) y 14 actividades semanales con 10 vencidas al corte. Con indentación de 2 espacios ocupa 1 773 675 bytes (1,69 MiB), por debajo de los 2 MiB. El `volumen` son 20 comisiones (3, 3, 2, 2 por campus) de 25 alumnos y 30 actividades (21 vencidas); con 4 cortes se genera en unos 10 s.
- **Un snapshot por comisión**, con `generado.modo` = `tutor` y `generado.en` = corte + 5 s. Los vencimientos son los jueves a las 23:59 (-03:00); los foros y los cuestionarios también vencen. `cmid` = 700000 + 1000 × (10 × campus + materia) + posición; grupo = 90000 + 100 × (10 × campus + materia) + número de comisión; curso = 9000 + 10 × campus + materia. Límites de los ids: hasta 4 campus, 5 materias, 99 comisiones por dictado y 99 alumnos por comisión.
- **Independencia al agregar una comisión.** Cada alumno se identifica por su posición (tipo, materia, número de comisión, lugar) y su `moodle_user_id` sale de esa posición con aritmética, no de un contador global ni de un hash (un hash podría colisionar). La cantidad de alumnos de una comisión depende solo de su clave. Por eso agregar una comisión no altera ningún snapshot existente; una prueba lo verifica en tres dictados.
- **Alumnos en dos materias.** El 34 % de la comisión número *n* de una materia (medido sobre el menor de los dos tamaños) cursa también la comisión número *n* de la materia vecina (Prog I con II, II con III, III con IV): es la misma persona, con el mismo `moodle_user_id`, perfil y acceso al campus. Esto se decide por las claves y no por la existencia de la comisión vecina, de modo que agregar la vecina no cambie lo ya generado. Resultado medido: 25 % (sede A) y 27 % (sede B) de las personas del `chico` y 34 % del `volumen` figuran en dos materias (la prueba acepta entre 20 y 40 %); en el `chico` hay comisiones 3 sin su vecina, lo que baja el porcentaje. `perfiles.json` solo lista las materias cuya comisión existe.
- **El perfil es de la persona**, no de la matrícula; las proporciones (55, 20, 15, 8 y 2 %) se sortean por persona, por lo que son aproximadas: en el `chico` salen 56 / 17 / 17 / 8 / 2 %. Los umbrales que la spec no fija, y que verifican las pruebas sobre el corte final, son: **`al_dia`** entregó todas las obligatorias vencidas y entró a la materia en los últimos 7 días; **`atrasado`**, falta exactamente 1 obligatoria vencida y entró en los últimos 14 días; **`en_riesgo`**, faltan 2 o más y su último acceso es de 8 a 21 días antes del corte; **`abandono`**, último acceso a más de 21 días y ninguna entrega en las dos últimas actividades vencidas; **`baja`**, `activo_en_moodle` falso. Son obligatorias los TP, los dos parciales y el trabajo integrador (el recuperatorio, los cuestionarios y los foros no lo son). Esas condiciones valen **al corte final**; en cortes anteriores el perfil de `perfiles.json` puede no cumplirse.
- **Accesos.** Cada alumno tiene sesiones de acceso hacia atrás desde su último acceso, y el último acceso a un corte es la última sesión anterior a él; por eso los accesos solo avanzan entre cortes. El acceso al campus es el máximo entre las sesiones propias del campus y las de todas sus materias. Estados: entre los `abandono` y los `baja`, el 35 % y el 50 % nunca entró a la materia (`nunca`, sin ninguna entrega); el 5 % de los alumnos que no son `al_dia` tiene `acceso_materia` = `sin_dato` y el 4 % de las personas tiene `acceso_campus` = `sin_dato`; quien nunca entró a ninguna materia tiene `acceso_campus` = `nunca` con probabilidad 0,6. Ningún `al_dia` tiene `sin_dato` en la materia, para que su condición se pueda verificar.
- **Giro de `al_dia` a `en_riesgo`.** La mitad de los `en_riesgo` se comporta como `al_dia` (entrega a tiempo, entra seguido) hasta que deja de entregar sus últimas 2 o 3 obligatorias; `perfiles.json` informa `giro` y `al_dia_hasta` (un instante: en todo corte anterior a esa fecha el alumno cumple la condición de `al_dia`). Con el `volumen` de 4 cortes hay transiciones reales; en el `chico` no se observa ninguna (las obligatorias están a dos semanas una de otra y la serie cubre solo las últimas tres).
- **Resultados.** Foros: `entregada` o `sin_entrega` con `correccion` = `no_aplica` y sin nota. Cuestionarios: nota de 0 a 10 de a 0,5, corregida a los minutos. TP, parciales y recuperatorio: nota entera de 0 a 100, corregida a los 1 a 10 días según la demora de la comisión (2, 4 o 7 días de promedio), de modo que cerca del corte hay entregas con corrección `pendiente`. El trabajo integrador usa la escala `Concepto` (Desaprobado, Aprobado, Destacado). Algunos alumnos tienen un `borrador` sin entregar y el recuperatorio es `no_aplica` para los `al_dia`. Las entregas pueden ser tardías (hasta unos 5 días) pero nunca posteriores al corte.
- **Cortes encadenados por revelación.** La trayectoria completa de cada alumno se decide con su subsemilla y cada corte solo revela lo ocurrido hasta su fecha, así que los cortes son coherentes sin guardar estado entre ellos y el corte final no cambia al pedir más cortes (una prueba lo verifica).
- **Emails.** «Ningún archivo generado contiene emails» se aplicó a los snapshots, `perfiles.json` y `manifiesto.json`; `catalogo.json` conserva los usuarios ficticios del tablero (decisión 16) con emails `@example.edu`, que la guardia de datos permite.
- **Catálogo.** Además de la spec, `catalogo.json` lista por dictado cada actividad con su `tipo` (`tp`, `parcial`, `recuperatorio`, `tpi`, `cuestionario` u `otro`) y `obligatoria`: es la clasificación que en la base hace el tablero (change 9) y la que usan las pruebas para evaluar los perfiles. Los usuarios llevan `rol` (los de la sección 5 de la arquitectura) y `alcances` (`carrera`, `dictado` o `comision`).
- **Salida.** El generador valida cada documento con `contrato_tablero` antes de escribirlo y falla si alguno es inválido. Solo escribe en una carpeta vacía o que ya tenga un `manifiesto.json` (una salida anterior) y reemplaza `cortes/`, `serie/` y los tres JSON de la raíz; no toca nada más. Todos los archivos son UTF-8 con LF, con las mismas marcas combinantes y sustitutos escapados que el corpus de ejemplos.
- **Compatibilidad.** El código usa solo sintaxis de Python 3.11. En esta PC solo existe Python 3.14, así que la corrida con 3.11 queda para la CI; la reproducibilidad entre versiones se apoya en `random.Random.random()`, aritmética de enteros y de `float` básica (sin funciones de `math`) y la zona fija -03:00.
