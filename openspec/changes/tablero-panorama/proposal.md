# Change 8: tablero-panorama

## Por qué

Las decisiones de coordinación (fecha de un parcial común, cuántos TP exigir, intervenir ante una deserción alta) hoy se toman mirando planillas armadas a mano comisión por comisión. El tablero tiene que dar, en una pantalla, el estado de toda la carrera y permitir bajar a una materia, una comisión o un alumno sin perder el contexto: clic en una barra y todo lo demás se filtra, como en Power BI.

Este change construye esa base: acceso, estructura de la aplicación, capa de datos rápida y las vistas de lectura. Es el change del que dependen los changes 9 a 12, que se implementan en paralelo sobre lo que acá queda como componentes compartidos.

## Qué cambia

- **Acceso**: login con Supabase Auth (email y contraseña), sin auto-registro, recuperación de contraseña, sesión persistente, pantalla de «usuario sin perfil activo», cierre de sesión que purga cachés.
- **Layout**: barra lateral con las vistas registradas, encabezado con filtros globales (carrera, campus/sede, periodo, materia, comisión, docente, tipo de actividad, rango de fechas) persistidos en la URL, chip de frescura de datos, menú de usuario, tema claro/oscuro.
- **Registro de vistas**: cada vista vive en `app/src/vistas/<vista>/` y se descubre sola; agregar una vista no obliga a editar archivos compartidos. Es lo que permite el trabajo en paralelo de los changes 9-12.
- **Capa de datos**: cliente único con dos implementaciones (supabase-js y demo en memoria), TanStack Query, carga del detalle de un dictado bajo demanda y paginada, caché en IndexedDB, motor local de filtrado y agrupación.
- **Filtros cruzados**: clic en una barra, celda o porción filtra el resto de la vista; la selección vive en la URL y se limpia con un clic.
- **Vistas**: Panorama de carrera, Materia (dictado), Comisión, Alumno y Cargas (sección 9 de la arquitectura).
- **Experiencia**: responsive, accesibilidad básica (teclado, contraste, alternativa en tabla para cada gráfico), estados vacíos y de error, indicador de frescura.
- **Modo demo**: build con el seed sintético y sin Supabase, para desarrollo y para la página pública de muestra.
- **Componentes compartidos** documentados como contrato para los changes 9-12 (`design.md`).

## Impacto

- **Depende de**: change 3 (tablas, RLS, perfiles y alcances, seed), change 6 (evaluador de reglas en TypeScript, para las condiciones calculadas en Comisión y Alumno). Se apoya en el esquema de datos de los changes 4 y 7 (`snapshot`, `indicador_comision`, `alerta`) en modo lectura.
- **Lo usan**: changes 9, 10, 11 y 12 (layout, registro de vistas, cliente de datos, motor local, filtros, componentes de UI) y el change 13 (variables de build y build demo).
- **Código nuevo**: `app/src/nucleo/`, `app/src/datos/`, `app/src/filtros/`, `app/src/motor/`, `app/src/ui/`, y las carpetas de vistas `panorama`, `materia`, `comision`, `alumno`, `cargas`.
- **Base de datos**: ninguna migración. Solo lecturas con las políticas RLS del change 3. Si hace falta una vista o índice para velocidad, se anota como pedido al change 3/7 y no se resuelve acá.
- **Dependencias npm**: react, react-router-dom, @mantine/core, @mantine/hooks, echarts, @tanstack/react-query, @supabase/supabase-js, idb, vitest, @testing-library/react.

## Fuera de alcance

- Edición de catálogo, clasificación de actividades, reglas y usuarios (change 9).
- Gestión de alertas, bitácora y su badge en el layout (change 10; acá solo se ofrece la ranura de insignia y el hook de lectura de alertas abiertas).
- Planificación de evaluaciones y simulador (change 11).
- Tabla dinámica libre, vistas guardadas y exportación (change 12).
- Publicación, guías y operación de Supabase (change 13).
- Rankings o puntajes de personas, ordenamientos «mejores/peores alumnos» o «mejores/peores tutores».
- Ingreso con proveedores externos (Google, Microsoft), autenticación de dos factores y login sin contraseña.
- Edición offline o escritura en modo sin conexión: el tablero es de lectura con conexión; la caché solo acelera.
