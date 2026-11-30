# Contrato de datos `seguimiento.snapshot`

El snapshot es lo único que se dicen entre sí la skill de relevamiento (Python), la base de datos (SQL) y el tablero (TypeScript). Esta carpeta lo convierte en un contrato ejecutable con **una sola fuente de verdad: el JSON Schema**.

| Qué | Dónde |
|---|---|
| Esquema v1 (JSON Schema 2020-12) | `schema/seguimiento.snapshot.v1.schema.json` |
| Huellas del esquema por versión | `schema/huellas.json` |
| Catálogo de códigos de error | `codigos.json` |
| Registro de cambios | `CHANGELOG.md` |
| Ejemplos válidos e inválidos y su manifiesto | `ejemplos/validos/`, `ejemplos/invalidos/`, `ejemplos/casos.json` |
| Vectores del hash canónico | `vectores/hash.json` |
| Validador y tipos TypeScript (`@tablero/contrato`) | `src/` |
| Validador Python (`contrato_tablero`) | `python/` |
| Datos sintéticos (conjunto `chico` versionado) | `ejemplos/sinteticos/` |
| Generador de datos sintéticos | `../herramientas/generador_sintetico/` |
| Reglas académicas: esquema, plantillas de Prog I a IV y vectores | `reglas/` (ver `reglas/README.md`) |

## Qué es un snapshot

Un snapshot describe **un dictado** (una materia en un periodo y un campus) y **una o más comisiones** a una **fecha de corte**. La skill informa **hechos**; las condiciones (regular, promocionado, en riesgo, inactivo) las calcula el sistema.

Ejemplo mínimo (es `ejemplos/validos/minimo.json`; una prueba verifica que sea válido):

<!-- ejemplo-minimo:inicio -->
```json
{
  "contrato": "seguimiento.snapshot",
  "version": "1.0.0",
  "generado": {
    "en": "2026-11-20T10:00:05-03:00",
    "herramienta": "ejemplos-contrato 1.0.0",
    "modo": "tutor",
    "hash": "930eb98e722490738082e85566353c190f1b71dc77ad574449f69d98e8086869"
  },
  "fecha_corte": "2026-11-20T10:00:00-03:00",
  "campus": {
    "alias": "sede-a",
    "url": "https://campus-a.example.edu"
  },
  "dictado": {
    "moodle_course_id": 9001,
    "nombre_curso": "Programación I (ejemplo)",
    "materia_codigo": "PROG1",
    "periodo": "2026-2C"
  },
  "actividades": [
    {
      "cmid": 90001,
      "modulo": "assign",
      "titulo": "TP 1: Variables",
      "seccion": "Unidad 1",
      "vence": "2026-09-01T23:59:00-03:00",
      "nota_max": 100,
      "escala": null,
      "visible": true
    }
  ],
  "comisiones": [
    {
      "moodle_group_id": 9101,
      "nombre": "Comisión ejemplo 1",
      "docentes": [],
      "alumnos": []
    }
  ]
}
```
<!-- ejemplo-minimo:fin -->

## Campos

- **Raíz**: `contrato` (siempre `seguimiento.snapshot`), `version`, `generado`, `fecha_corte`, `campus`, `dictado`, `actividades`, `comisiones` y, opcional, `extensiones`.
- **`generado`**: `en` (fecha y hora), `herramienta`, `modo` (`tutor`, `materia` o `coordinacion`) y `hash` (ver más abajo).
- **`campus`**: `alias` y `url`. **`dictado`**: `moodle_course_id`, `nombre_curso`, `materia_codigo`, `periodo` y `carrera_codigo` (opcional).
- **`actividades`** (hasta 500): `cmid`, `modulo` (`assign`, `quiz`, `forum`, `lesson`, `workshop`, `otro`), `titulo`, `seccion`, `vence`, `nota_max`, `escala` y `visible`.
- **`comisiones`** (de 1 a 100): `moodle_group_id`, `nombre`, `docentes` (`moodle_user_id`, `nombre`, `rol`) y `alumnos` (hasta 1500).
- **Alumno**: `moodle_user_id`, `apellido`, `nombres`, `activo_en_moodle`, `acceso_materia` y `acceso_campus` (`registrado`, `nunca` o `sin_dato`), `ultimo_acceso_materia`, `ultimo_acceso_campus`, `resultados` y, opcional, `extensiones`.
- **Resultado**: `cmid`, `entrega` (`entregada`, `borrador`, `sin_entrega`, `no_aplica`), `entregada_en`, `correccion` (`corregida`, `pendiente`, `no_aplica`), `nota`, `nota_texto` y `calificada_en`.

Reglas generales:

- **Toda propiedad anulable es obligatoria**, con `null` explícito: no hay diferencia entre «no informado» y «nulo».
- **Fechas** ISO 8601 con zona (`Z` o `±hh:mm`). Se imponen con un patrón y no con `format: date-time`, para que Python y TypeScript decidan igual; la existencia real de la fecha la revisa la coherencia (`FECHA_INVALIDA`).
- **Escalas**: con `escala`, `nota_max` es la cantidad de valores y `nota` es la posición (desde 1) del valor elegido; `nota_texto` lleva la etiqueta.
- **Accesos con tres estados**: `registrado` (el campus informó un último acceso: la fecha va en `ultimo_acceso_*`), `nunca` (informó que nunca accedió) y `sin_dato` (no se pudo saber). La fecha solo existe con `registrado` y es `null` en los otros dos casos. Un alumno `sin_dato` nunca se cuenta como activo ni como inactivo por sus accesos.
- **Matriz alumno × actividad completa**: cada alumno tiene exactamente un resultado por actividad. Un resultado ausente nunca significa «sin entrega» (eso es `entrega: "sin_entrega"`); significa documento inválido (`MATRIZ_INCOMPLETA`). Una actividad que no corresponde a un alumno se informa con `entrega` y `correccion` en `no_aplica`.
- **Extensiones**: `extensiones` (en la raíz y en cada alumno) es el único lugar con contenido libre: claves `^[a-z][a-z0-9_]{1,31}$` cuyos valores son objetos. En v1 el receptor las ignora (no las guarda), pero entran en el hash.

## Privacidad por construcción

Todos los objetos del esquema tienen `additionalProperties: false` salvo `extensiones`. Por eso `email`, `dni`, `telefono` o una condición derivada (`regular`, `en_riesgo`…) son **rechazados** por el esquema. El contacto con el alumno se hace por el campus. Los ejemplos y los datos sintéticos usan solo ids de rangos reservados y dominios `example.edu`.

## Validación

La validación corre en tres fases, siempre en este orden, y devuelve **todos** los errores de la fase en que se detiene, como `{codigo, ruta, mensaje}` (`ruta` es un JSON Pointer):

1. **Versión**: `VERSION_NO_SOPORTADA` si `version` está mal formada, es de otra mayor o tiene una menor superior a la que conoce el receptor (hoy: `1.0.x`).
2. **Esquema**: errores con código `ESQUEMA` (con la palabra clave incumplida).
3. **Coherencia**: las reglas que el esquema no puede expresar (claves únicas, matriz completa, coherencia de resultados y accesos, notas y escalas, fechas, números y textos, hash y tamaños). Solo corre si no hubo errores de esquema.

Además, el tamaño es una guarda de costo: si el JSON canónico supera 5 MiB se informa solo `SNAPSHOT_DEMASIADO_GRANDE` y no se analiza el resto (un documento así se rechaza igual y no vale la pena recorrerlo). Los 21 códigos están en [`codigos.json`](codigos.json), con su fase y descripción; un código publicado no cambia de significado ni se elimina dentro de la misma mayor.

Python y TypeScript dan **el mismo veredicto y los mismos códigos** sobre el mismo corpus (`ejemplos/casos.json`); los mensajes y el orden de los errores pueden diferir, por eso la conformidad se define sobre `valido`, el conjunto de códigos y las rutas esperadas.

```python
from contrato_tablero import validar_texto

resultado = validar_texto(texto_json)
if not resultado.valido:
    for error in resultado.errores:
        print(error.codigo, error.ruta, error.mensaje)
```

```ts
import { validarTexto } from '@tablero/contrato';

const resultado = await validarTexto(textoJson);
if (!resultado.valido) console.log(resultado.errores);
```

## Hash canónico (idempotencia)

`generado.hash` es el **SHA-256** (hexadecimal minúscula) de la codificación UTF-8 del **JSON canónico RFC 8785 (JCS)** del documento **sin la propiedad `generado`**. Cubre `extensiones`, `version` y `fecha_corte`. Sirve de clave de idempotencia (reenviar el mismo snapshot da el mismo hash), no de autenticidad.

Para que Python y TypeScript coincidan, el contrato acota lo que podría divergir: números con valor absoluto ≤ 10⁹ y a lo sumo 4 decimales (`NUMERO_NO_SOPORTADO`), textos en forma NFC y sin sustitutos sueltos ni caracteres de control (`TEXTO_NO_NORMALIZADO`). Las claves se ordenan por unidades de código UTF-16; `80.0` se escribe `80`; `-0` se escribe `0`. Los vectores de `vectores/hash.json` (escritos a mano) los ejecutan ambos lenguajes.

El cliente calcula el hash y lo declara; los validadores lo verifican (`HASH_NO_COINCIDE`). El servidor no lo recalcula: lo usa como clave y su alcance se limita a la comisión del emisor.

## Versionado

Versión semántica `MAYOR.MENOR.PARCHE` en el campo `version`; el esquema declara la suya en `x-version-esquema`. Un archivo de esquema por versión mayor (`seguimiento.snapshot.v1.schema.json`), y el validador elige por la mayor declarada.

- **PARCHE**: solo documentación o mensajes.
- **MENOR**: solo agrega propiedades opcionales.
- **MAYOR**: todo lo demás, incluidos nuevos valores de enumeraciones y restricciones más estrictas.

Un receptor acepta las mayores que soporta con menor menor o igual a la máxima que conoce, y rechaza una menor superior (`VERSION_NO_SOPORTADA`): así nunca descarta en silencio campos que no conoce. Cuando exista una mayor nueva, el receptor acepta la anterior y la nueva durante al menos un periodo académico, y el `CHANGELOG.md` registra las fechas de inicio y de retiro. Cambiar el esquema sin subir `x-version-esquema` hace fallar una prueba que compara su huella con `schema/huellas.json`.

## Corpus de ejemplos

`ejemplos/casos.json` lista cada archivo con `valido`, `codigos` (conjunto esperado) y `rutas` (JSON Pointers que deben aparecer entre los errores). Hay 7 ejemplos válidos y al menos un inválido por cada código del catálogo; cada inválido difiere de un válido en **un solo defecto** y trae el hash recalculado, salvo el de `HASH_NO_COINCIDE`. El caso `snapshot_demasiado_grande` no tiene archivo (pesaría más de 5 MiB): lo arma cada prueba en memoria con la receta del manifiesto.

Los archivos los produce `herramientas/generador_sintetico/construir_ejemplos.py`; una prueba verifica que regenerarlos da los mismos bytes.

```bash
python herramientas/generador_sintetico/construir_ejemplos.py            # reescribe contrato/ejemplos/
python herramientas/generador_sintetico/construir_ejemplos.py --verificar  # falla si difieren
```

## Tipos

- **TypeScript**: `src/tipos.generado.ts` se genera del esquema con `npm run generar -w contrato` (está versionado, y la CI falla si regenerar produce diferencias).
- **Python**: `contrato_tablero.tipos` tiene `TypedDict` escritos a mano; una prueba compara sus claves con las propiedades del esquema.

## Datos sintéticos

`ejemplos/sinteticos/` es el conjunto **`chico`** de una carrera ficticia completa (2 campus, Programación I a IV, 19 comisiones, 12 a 16 alumnos por comisión y 14 actividades semanales), producido por `herramientas/generador_sintetico`. Sirve de insumo para probar la base, los indicadores y el tablero sin tocar información personal. Es determinista: la misma semilla da los mismos bytes en cualquier PC con Python 3.11 o superior.

```bash
# Desde la raíz del repositorio (con `python -m pip install -e herramientas[dev] -e contrato/python`).
python -m generador_sintetico --salida contrato/ejemplos/sinteticos             # reescribe el conjunto chico
python -m generador_sintetico --salida contrato/ejemplos/sinteticos --verificar # falla si difiere del disco
python -m generador_sintetico --perfil volumen --cortes 4 --salida <carpeta>    # 20 comisiones de 25 alumnos y 30 actividades; no se versiona
```

Opciones: `--semilla` (por defecto `20261129`), `--perfil chico|volumen` (por defecto `chico`), `--cortes N` (cortes semanales consecutivos que terminan en el corte final, por defecto 1; cada corte parte del anterior: una entrega hecha no desaparece) y `--salida` (carpeta que debe estar vacía o ser una salida anterior del generador).

Contenido de la salida:

- `cortes/AAAA-MM-DD/<comision>.json`: un snapshot por comisión y por corte. En el conjunto `chico` hay un solo corte (2026-11-20) con las 19 comisiones, y `serie/AAAA-MM-DD/<comision>.json` agrega una serie de 4 cortes semanales de `sede-a-prog1-c1`.
- `catalogo.json`: carrera, campus, periodo, materias, dictados (con el tipo y la obligatoriedad de cada actividad), comisiones, docentes y usuarios ficticios del tablero (`@example.edu`) con su rol y alcance.
- `perfiles.json`: la **verdad de referencia** de cada alumno (`al_dia`, `atrasado`, `en_riesgo`, `abandono` o `baja`). Nunca viaja dentro de un snapshot: el esquema lo rechazaría.
- `manifiesto.json`: SHA-256, tamaño y cantidades de cada archivo.

Los snapshots no tienen emails y llevan `generado.herramienta` = `generador-sintetico <versión>`; los ids caen en rangos reservados (alumnos desde 500000, docentes desde 900000, cursos desde 9000, grupos desde 90000, `cmid` desde 700000). Los nombres salen de listas inventadas que no corresponden a personas reales.

Una prueba de Python regenera el conjunto `chico` y lo compara byte a byte con la carpeta versionada, y otra de TypeScript (`src/sinteticos.test.ts`) verifica que `@tablero/contrato` acepta el 100 % de sus snapshots. Esta carpeta no forma parte de `ejemplos/casos.json`.

## Desarrollo

```bash
npm test -w contrato                                   # TypeScript
python -m pip install -e "contrato/python[dev]"        # una vez
python herramientas/verificar.py                       # ruff, mypy estricto y pytest de todo Python
```

Las dependencias nuevas de este contrato son `jsonschema` (Python), `ajv` y `json-schema-to-typescript` (TypeScript, solo desarrollo); sus licencias están en `THIRD_PARTY_NOTICES.md`.
