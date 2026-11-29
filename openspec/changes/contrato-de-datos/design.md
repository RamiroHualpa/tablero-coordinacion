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
