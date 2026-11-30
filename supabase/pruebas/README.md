# Pruebas de SQL

Pruebas de las migraciones de `supabase/migrations/` con PGlite (PostgreSQL en WebAssembly, paquete npm), sin servicios ni red. Cómo está armado el arnés, cómo correrlo y cómo agregar una tabla con su RLS: [`docs/base-de-datos.md`](../../docs/base-de-datos.md).

```bash
npm test -w supabase     # desde la raíz del repositorio (las pruebas de tiempo, *rendimiento.test.ts, corren solas al final)
```

| Archivo | Qué prueba |
|---|---|
| `00-canario.test.ts` | que `como` corre sujeto a RLS (primera prueba de la suite) |
| `arnes.test.ts` | el esquema `auth` de reemplazo, `crearBase`, `como`, el catálogo determinista y los hechos mínimos |
| `esquema.test.ts` | unicidades, dominios, valores por defecto, claves foráneas, índices y migraciones reproducibles |
| `funciones-de-alcance.test.ts` | roles, capacidades, cobertura y visibilidad, seguridad de las 14 funciones, `perfiles_del_alcance()` y `usuarios_sin_perfil()` |
| `rls-lectura.test.ts` | filas visibles por rol y tabla (`matriz.ts`), `anon` sin acceso y aislamiento por comisión |
| `rls-escritura.test.ts` | escritura de catálogo, permisos de columna, hechos solo por funciones definidoras, `alerta`, `bitacora` y `vista_guardada` |
| `registro-cerrado.test.ts` | sin autoservicio de perfiles, sin perfil no se ve nada, administración de usuarios y `config.toml` |
| `auditoria-de-tablas.test.ts` | RLS en todas las tablas, vistas con `security_invoker`, convenciones y privilegios exactos |
| `rendimiento.test.ts` | los índices con 90 000 resultados |
| `ping.test.ts` | `ping()` del keepalive (change 13): la ejecuta `anon`, no lee tablas, SECURITY DEFINER con search_path fijo y es la única función que `anon` puede ejecutar |
| `ingesta.recepcion.test.ts` | ayudantes de prueba, validación mínima (`_ingesta_forma`) y puerta de entrada de la RPC (identidad, perfil, capacidad, tamaño, contrato, versión, fecha de corte) |
| `ingesta.catalogo.test.ts` | campus y dictado registrados, alcance todo o nada, comisiones nuevas, actividades sin clasificar, docentes y contenido no previsto |
| `ingesta.idempotencia.test.ts` | cargas repetidas, obsoletas, padrones truncados y serialización por comisión |
| `ingesta.hechos.test.ts` | serie sintética de cuatro cortes, bajas y reincorporaciones, historial, `estado_alumno` y atomicidad con una falla inyectada |
| `ingesta.registro.test.ts` | registro de cargas y rechazos, visibilidad por rol, índice del último snapshot y enganche con funciones falsas del change 7 (que reemplazan a las reales dentro de la prueba) |
| `ingesta.conformidad.test.ts` | todos los ejemplos válidos e inválidos del contrato y el todo o nada entre comisiones |
| `ingesta.documentacion.test.ts` | que las respuestas de `docs/ingesta.md` son las de la RPC |
| `ingesta.rendimiento.test.ts` | 25 × 30, 250 × 100 por la RPC y 500 × 100 por la función interna (tiempos en la salida) |
| `indicadores.umbrales.test.ts` | valores por defecto, combinación por dictado, validación y CHECK de `dictado.umbrales`, migraciones `20261203` aplicadas dos veces y sobre el esquema del change 3 |
| `indicadores.clasificacion.test.ts` | activo, en riesgo, inactivo y sin dato de acceso: un caso por condición y por borde, `clasificacion` única y hechos sin cambios |
| `indicadores.calculo.test.ts` | `indicador_comision`, deserción con base inicial, entregas al día, corrección, frescura, agregados ponderados e idempotencia |
| `indicadores.alertas.test.ts` | tipos y niveles de alerta con umbrales exactos, ciclo de vida, cierre automático, escalamiento, recurrencia y detalle sin datos personales |
| `indicadores.gestion.test.ts` | `gestionar_alerta` y `gestionar_alertas`: permisos, alcance, transiciones, responsable, bitácora, atomicidad y lote |
| `indicadores.rls.test.ts` | quién ejecuta el cálculo, lectura de `indicador_dictado` e `indicador_carrera` por alcance, `umbrales_efectivos` y `recalcular_dictado` |
| `indicadores.integracion.test.ts` | punta a punta con `ingestar_snapshot`: conjunto sintético `chico`, serie de cuatro cortes y enganche de la RPC |
| `indicadores.rendimiento.test.ts` | comisión de 40 × 40 en menos de 1 s, dictado de 20 comisiones y `evaluar_frescura` (tiempos en la salida) |

Módulos de apoyo: `arnes.ts`, `catalogo.ts`, `ingesta.ts` (catálogo por documento, escalado, hash, llamada a la RPC), `indicadores.ts` (`construirComision`: comisión, alumnos y resultados con fechas relativas al corte), `hechos-minimos.ts`, `fixture.ts`, `matriz.ts`, `auditoria.ts` y `stub_auth.sql` (este vive acá, fuera de las migraciones, a propósito).
