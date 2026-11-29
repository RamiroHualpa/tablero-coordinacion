# Modo demo

## ADDED Requirements

### Requirement: Activación explícita del modo demo
El modo demo SHALL activarse solo con la variable de build `VITE_MODO=demo` (script `npm run dev:demo` y `npm run build:demo`). Un build sin ese valor SHALL exigir `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` y, si faltan, SHALL mostrar «Configuración incompleta» sin caer en modo demo.

#### Scenario: Build demo
- **WHEN** se construye con `VITE_MODO=demo`
- **THEN** la aplicación no incluye ni inicializa el cliente de Supabase, no pide login y muestra una franja permanente «Modo demostración · datos sintéticos»

#### Scenario: Build real sin variables
- **WHEN** se ejecuta un build real sin las variables de Supabase
- **THEN** la aplicación muestra la pantalla de configuración incompleta y no usa datos de ejemplo

#### Scenario: Demo no activable en tiempo de ejecución
- **WHEN** alguien agrega `?demo=1` a la URL de un build real
- **THEN** no cambia nada

### Requirement: Seed sintético en memoria
El cliente demo SHALL cargar bajo demanda `app/public/demo/seed.json`, un conjunto sintético reducido (3 materias, 4 comisiones por materia, unos 20 alumnos por comisión, hasta 12 actividades y 10 semanas de serie) con la forma de las tablas del modelo de datos, y SHALL contener únicamente datos ficticios con emails `@example.edu` o ninguno.

#### Scenario: Datos coherentes
- **WHEN** se abre el Panorama en demo
- **THEN** existen comisiones por encima del 15 % de deserción, comisiones desactualizadas y alertas abiertas, para que todos los estados de la interfaz sean visibles

#### Scenario: Guardia de datos personales
- **WHEN** corre la guardia de CI sobre `seed.json`
- **THEN** no encuentra emails fuera de `example.*` ni nombres que no provengan del generador sintético

#### Scenario: Escrituras en demo
- **WHEN** una vista de otro change inserta o actualiza una fila en modo demo
- **THEN** el cambio vive en memoria durante la sesión, se pierde al recargar y la franja lo recuerda

### Requirement: Perfiles de ejemplo en demo
En modo demo SHALL existir un selector «Ver como» con tres perfiles (admin, coordinación de carrera, tutor de una comisión) y el cliente demo SHALL aplicar el filtrado por alcance equivalente al de RLS.

#### Scenario: Ver como tutor
- **WHEN** se elige el perfil de tutor
- **THEN** solo se ven los datos de su comisión y las vistas con roles restringidos desaparecen del menú

### Requirement: Publicación del demo
El build demo SHALL poder publicarse bajo una subruta (`/demo/`) con su propio `base`, sin compartir caché de IndexedDB ni almacenamiento con el build real.

#### Scenario: Aislamiento
- **WHEN** el mismo navegador abre el sitio real y el demo
- **THEN** los nombres de base de IndexedDB y de almacenamiento local llevan el prefijo `demo-` en el demo y no se mezclan
