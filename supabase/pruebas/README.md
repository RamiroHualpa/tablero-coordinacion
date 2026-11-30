# Pruebas de SQL

Pruebas de las migraciones de `supabase/migrations/` con PGlite (PostgreSQL en WebAssembly, paquete npm), sin servicios ni red. Cómo está armado el arnés, cómo correrlo y cómo agregar una tabla con su RLS: [`docs/base-de-datos.md`](../../docs/base-de-datos.md).

```bash
npm test -w supabase     # desde la raíz del repositorio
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

Módulos de apoyo: `arnes.ts`, `catalogo.ts`, `hechos-minimos.ts`, `fixture.ts`, `matriz.ts`, `auditoria.ts` y `stub_auth.sql` (este vive acá, fuera de las migraciones, a propósito).
