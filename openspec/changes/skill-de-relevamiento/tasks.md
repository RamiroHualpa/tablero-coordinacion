## 1. Paquete y configuración

- [x] 1.1 Crear `skill/pyproject.toml` (Python ≥ 3.11; `httpx`, `tzdata`, validador del contrato; dev: `pytest`, `pytest-asyncio`) y `relevamiento/__main__.py` con `argparse` y los seis subcomandos vacíos
- [x] 1.2 `config.py`: lectura del `.env` (ruta por defecto `~/.relevamiento/.env`, `RELEVAMIENTO_ENV`, `RELEVAMIENTO_HOME`), campus `tupad` y `frm`, rechazo de un `.env` dentro de un repositorio git, `repr` sin secretos
- [x] 1.3 `comandos/configurar.py`: entrada oculta, escritura con permisos de solo lectura, `--verificar` (token por campus y login de Supabase, solo «OK» o motivo), negativa sin terminal interactiva
- [x] 1.4 Agregar `salidas/`, `.env` y `.relevamiento/` al `.gitignore` del repositorio
- [x] 1.5 Pruebas: configuración, secretos ausentes de `repr` y de la salida, `.env` dentro de un repo, `configurar` sin terminal

## 2. Cliente Moodle

- [x] 2.1 `moodle/cliente.py`: emisión de token, `_flatten`, llamada REST, errores `MoodleWSError` y `FuncionNoPermitida`
- [x] 2.2 Reemisión única con contador de generación y lock; reintentos de red con espera exponencial; semáforo 6 (`RELEVAMIENTO_CONCURRENCIA`)
- [x] 2.3 Lista cerrada `FUNCIONES_DE_LECTURA` y registro sin secretos
- [x] 2.4 Servidor simulado para pruebas con `httpx.MockTransport`: respuestas por función, inyección de fallos, medición de solicitudes en vuelo
- [x] 2.5 Pruebas: aplanado de parámetros, token vencido (una y seis llamadas), 503 seguido de 200, excepción de negocio sin reintento, tope de 6, función no permitida, ausencia de token en los registros

## 3. Descubrimiento

- [x] 3.1 `moodle/grupos.py` portado (con leyenda MIT): `clasificar`, `etiqueta`, `regional_de`, `numero`
- [x] 3.2 `moodle/padron.py` portado: alumnos y docentes, lectura activa y completa, relojes de acceso con tres estados (`registrado`, `nunca`, `sin_dato`), `elegir_tutor` y variante de modo tutor
- [x] 3.3 `moodle/titulos.py` portado: `leer` y `semana_prefijo` para sugerencias
- [x] 3.4 `comandos/descubrir.py`: cursos, comisiones, `grupos_ignorados`, actividades con sugerencias y cruce con el catálogo
- [x] 3.5 Fixtures sintéticas: grupos de Prog («A26 C1-06»), de PyE («Comisión 7»), regionales, auxiliares y sufijos; padrones con docente de cátedra, comisión sin docente y alumno suspendido
- [x] 3.6 Pruebas: clasificación (incluidos los casos anclados y «r-córdoba»), tutor por alcance, empate por rol con aviso, matriculado sin roles, `sin_dato` vs `nunca`, títulos `U{n}S{m}`, `S5-` y `integrador`

## 4. Mapeo al contrato

- [x] 4.1 `moodle/estructura.py`: `core_course_get_contents` + `mod_assign_get_assignments` → `actividades` (`cmid`, módulo, sección, visible, vence, `nota_max`, `escala`)
- [x] 4.2 `moodle/entregas.py` portado: lotes de 10 tareas, `submitted` vs `new`/`draft`, `gradingstatus`, valor `-1`, nota sin entrega
- [x] 4.3 `moodle/calificador.py` portado: `grade_items` por comisión, `limpiar_nota`, columna 0 en cmid con varias columnas, exclusión del total del curso
- [x] 4.4 `mapeo.py`: snapshot por comisión con matriz completa (datos reales de actividades incluidas, `no_aplica` en las demás), escalas por texto con `escala.valores` observados, fechas ISO con `-03:00`, notas a 4 decimales, texto NFC, roles de docente `tutor`/`profesor`/`otro`, orden determinista, sin datos personales extra
- [x] 4.4b `moodle/escalas.py`: parejas (posición, texto) observadas y caché `escalas.json` por campus y `scaleid`; `Valor N` + aviso para posiciones no observadas
- [x] 4.4d Mapear `acceso_materia` y `acceso_campus` (0 → `nunca`; campo ausente o sin permiso → `sin_dato`; fecha solo con `registrado`); verificar que la salida no produce `ACCESO_INCOHERENTE`
- [x] 4.4c Escribir `generado.hash` con `contrato_tablero.calcular_hash` y negarse a emitir una comisión cuyo padrón no trae `lastcourseaccess` para nadie
- [x] 4.5 Informe de corrida: avisos de mapeo (columna doble, escala sin texto, `gradingstatus` ausente, tipo ilegible, sin catalogar, calificadas sin nota)
- [x] 4.6 Pruebas: un caso por cada escenario de la spec `mapeo-al-contrato`, hash estable entre dos armados, y salida validada con `contrato_tablero.validar` (sin `MATRIZ_INCOMPLETA`, `RESULTADO_INCOHERENTE`, `NUMERO_NO_SOPORTADO` ni `HASH_NO_COINCIDE`)

## 5. Captura, validación y subida

- [x] 5.1 `catalogo.py`: lectura del catálogo por PostgREST con el JWT, caché `catalogo.json` sin datos personales
- [x] 5.2 `validacion.py`: adaptador a `contrato_tablero.validar` más el control propio de correos y DNI, errores por código y ruta JSON sin valores
- [x] 5.3 `salidas.py`: carpeta del día, nombre de archivo, archivo inmutable, `registro.jsonl`, `informe.json`
- [x] 5.4 `supabase.py`: login por contraseña, renovación única ante 401, `rpc/ingestar_snapshot` con el parámetro nombrado `p_snapshot`, reintentos solo para red y 5xx
- [x] 5.5 `comandos/validar.py`, `comandos/subir.py`, `comandos/estado.py` con códigos de salida 0 a 4
- [x] 5.6 Pruebas con transporte simulado de Supabase: login, 401 con renovación, nuevo, duplicado, rechazo por alcance, 502 transitorio, modo sin conexión y subida posterior, `estado` con pendientes, ausencia de nombres en la salida

## 6. Comandos de relevamiento y modos

- [x] 6.1 `comandos/relevar.py`: `--comision`, `--curso`, `--todo` excluyentes, modo derivado, alcance por rol cuando no hay opciones, `--subir`, `--sin-red`
- [x] 6.2 Orquestación por dictado: lectura por lotes, comisiones fallidas aisladas, informe y códigos de salida
- [x] 6.3 Prueba de rendimiento con servidor simulado (15 comisiones, 25 alumnos, 30 tareas, 50 ms de latencia): máximo de 57 llamadas y menos de 10 s
- [x] 6.4 Pruebas de modos: tutor sin opciones, banderas excluyentes, comisión por nombre dentro de un curso, comisión no catalogada, falla de una comisión sin abortar las otras

## 7. SKILL.md, licencias y cierre

- [x] 7.1 `skill/SKILL.md` en español: descripción de activación, flujo por perfil, primer uso con `configurar` en la terminal del usuario, prohibiciones (leer `.env`, nombres en la conversación, escribir en Moodle, subir sin validar)
- [x] 7.2 `THIRD_PARTY_NOTICES.md` con el texto MIT completo de `tup-campus-navigator` y leyenda en cada módulo portado
- [x] 7.3 Prueba en CI que recorre `skill/relevamiento/` y exige la leyenda en los módulos portados y el texto de licencia en el aviso
- [x] 7.4 Revisión de que ninguna fixture contiene datos reales (correos solo `@example.edu`, nombres inventados) y que la guardia del change 1 pasa
- [x] 7.5 Ejecutar la batería completa con `pytest` desde `C:\Python Scripts\tablero-coordinacion\skill`
