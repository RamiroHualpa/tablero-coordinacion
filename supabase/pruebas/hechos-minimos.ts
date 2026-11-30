/**
 * Hechos y gestión mínimos para que las pruebas de lectura tengan qué contar. Se insertan con
 * privilegios de dueño; la ingesta real se prueba en el change 4.
 *
 * Hechos: dos comisiones del mismo dictado (Programación III, sede A, comisiones 1 y 2), tres
 * alumnos por comisión (uno cursa en ambas), tres actividades.
 */

import { createHash } from 'node:crypto';

import { ids, uuidDeterminista, type Cliente } from './arnes';
import { CARRERA_AJENA, type Catalogo } from './catalogo';

export const MATERIA_HECHOS = 'PROG3';
export const CAMPUS_HECHOS = 'sede-a';

/** Cantidades de filas que deja `cargarHechosMinimos`. */
export const CANTIDADES_HECHOS = {
  alumno: 5,
  inscripcion: 6,
  snapshot: 2,
  resultado: 18,
  resultado_historial: 1,
  estado_alumno: 6,
} as const;

/** Cantidades de filas que deja `cargarGestionMinima`. */
export const CANTIDADES_GESTION = {
  indicador_comision: 2,
  indicador_dictado: 1,
  indicador_carrera: 2,
  alerta: 5,
  bitacora: 3,
  vista_guardada: 3,
} as const;

function hashDe(texto: string): string {
  return createHash('sha256').update(texto).digest('hex');
}

/** Moodle user id de los alumnos de prueba (el tercero cursa en las dos comisiones). */
const ALUMNOS: readonly number[] = [800001, 800002, 800003, 800004, 800005];
const TUTOR_A = 'tutor.a3c1@example.edu';
const TUTOR_B = 'tutor.a3c2@example.edu';

export async function cargarHechosMinimos(db: Cliente, catalogo: Catalogo): Promise<void> {
  const dictado = catalogo.dictados.find(
    (d) => d.materia_codigo === MATERIA_HECHOS && d.campus_alias === CAMPUS_HECHOS,
  );
  if (dictado === undefined) throw new Error('El catálogo no tiene el dictado de los hechos mínimos');
  const dictadoId = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
  const actividades = dictado.actividades.slice(0, 3).map((a) => ids.actividad(MATERIA_HECHOS, CAMPUS_HECHOS, a.cmid));
  const comisiones = [
    { id: ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1), alumnos: [0, 1, 2], tutor: TUTOR_A },
    { id: ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2), alumnos: [2, 3, 4], tutor: TUTOR_B },
  ];

  for (const [i, moodleUserId] of ALUMNOS.entries()) {
    await db.query(
      'INSERT INTO public.alumno (id, campus_id, moodle_user_id, apellido, nombres) VALUES ($1, $2, $3, $4, $5)',
      [
        ids.alumno(CAMPUS_HECHOS, moodleUserId),
        ids.campus(CAMPUS_HECHOS),
        moodleUserId,
        `Alumno${String(i + 1)}-Prueba`,
        `Nombre${String(i + 1)}`,
      ],
    );
  }

  for (const comision of comisiones) {
    const snapshotId = uuidDeterminista(`snapshot/${comision.id}`);
    await db.query(
      `INSERT INTO public.snapshot (id, dictado_id, comision_id, fecha_corte, modo, subido_por, version_contrato, herramienta, hash, resumen, estado)
       VALUES ($1, $2, $3, $4, 'tutor', $5, '1.0.0', 'relevamiento-seguimiento 1.0.0', $6, '{"alumnos": 3}'::jsonb, 'aplicado')`,
      [snapshotId, dictadoId, comision.id, '2026-11-20T10:00:00-03:00', ids.usuario(comision.tutor), hashDe(comision.id)],
    );
    for (const indice of comision.alumnos) {
      const moodleUserId = ALUMNOS[indice];
      if (moodleUserId === undefined) throw new Error('Índice de alumno fuera de rango');
      const inscripcionId = uuidDeterminista(`inscripcion/${comision.id}/${String(moodleUserId)}`);
      await db.query(
        'INSERT INTO public.inscripcion (id, alumno_id, comision_id, primera_vez_visto, ultima_vez_visto) VALUES ($1, $2, $3, $4, $4)',
        [inscripcionId, ids.alumno(CAMPUS_HECHOS, moodleUserId), comision.id, '2026-11-20T10:00:00-03:00'],
      );
      await db.query(
        `INSERT INTO public.estado_alumno
           (id, snapshot_id, inscripcion_id, comision_id, fecha_corte, activo_en_moodle,
            acceso_materia, ultimo_acceso_materia, acceso_campus, ultimo_acceso_campus, entregadas)
         VALUES ($1, $2, $3, $4, $5, true, 'registrado', $5, 'registrado', $5, 3)`,
        [uuidDeterminista(`estado/${inscripcionId}`), snapshotId, inscripcionId, comision.id, '2026-11-20T10:00:00-03:00'],
      );
      for (const actividadId of actividades) {
        await db.query(
          `INSERT INTO public.resultado
             (id, inscripcion_id, actividad_id, comision_id, entrega, entregada_en, correccion, nota, nota_texto, calificada_en, snapshot_id, vigente_desde)
           VALUES ($1, $2, $3, $4, 'entregada', $5, 'corregida', 70, '70,00', $5, $6, $5)`,
          [
            uuidDeterminista(`resultado/${inscripcionId}/${actividadId}`),
            inscripcionId,
            actividadId,
            comision.id,
            '2026-11-18T10:00:00-03:00',
            snapshotId,
          ],
        );
      }
    }
  }

  // Un cambio de estado previo en la primera inscripción de la comisión 1.
  const [primera] = comisiones;
  const alumno1 = ALUMNOS[0];
  const actividad1 = actividades[0];
  if (primera === undefined || alumno1 === undefined || actividad1 === undefined) throw new Error('Datos incompletos');
  const inscripcion1 = uuidDeterminista(`inscripcion/${primera.id}/${String(alumno1)}`);
  await db.query(
    `INSERT INTO public.resultado_historial
       (id, resultado_id, inscripcion_id, actividad_id, comision_id, entrega, correccion, vigente_desde, vigente_hasta, reemplazado_por_snapshot_id)
     VALUES ($1, $2, $3, $4, $5, 'borrador', 'pendiente', '2026-11-10T10:00:00-03:00', '2026-11-18T10:00:00-03:00', $6)`,
    [
      uuidDeterminista(`historial/${inscripcion1}/${actividad1}`),
      uuidDeterminista(`resultado/${inscripcion1}/${actividad1}`),
      inscripcion1,
      actividad1,
      primera.id,
      uuidDeterminista(`snapshot/${primera.id}`),
    ],
  );
}

/** Indicadores, alertas, bitácora y vistas guardadas de prueba (requiere la carrera ajena). */
export async function cargarGestionMinima(db: Cliente): Promise<void> {
  const carreraTup = ids.carrera('TUP');
  const dictado = ids.dictado(MATERIA_HECHOS, CAMPUS_HECHOS);
  const comisionA = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 1);
  const comisionB = ids.comision(MATERIA_HECHOS, CAMPUS_HECHOS, 2);
  const coordinador = ids.usuario('coord.tup@example.edu');

  for (const comision of [comisionA, comisionB]) {
    await db.query(
      `INSERT INTO public.indicador_comision
         (id, comision_id, fecha, snapshot_id, matriculados, activos, en_riesgo, inactivos, bajas, tasa_desercion)
       VALUES ($1, $2, '2026-11-20', $3, 3, 2, 1, 0, 0, 0)`,
      [uuidDeterminista(`indicador/${comision}`), comision, uuidDeterminista(`snapshot/${comision}`)],
    );
  }

  await db.query(
    `INSERT INTO public.indicador_dictado (id, dictado_id, fecha, matriculados, activos, en_riesgo, inactivos, bajas, comisiones_con_datos, comisiones_totales)
     VALUES ($1, $2, '2026-11-20', 6, 4, 2, 0, 0, 2, 2)`,
    [uuidDeterminista(`indicador-dictado/${dictado}`), dictado],
  );
  for (const carrera of [carreraTup, ids.carrera(CARRERA_AJENA.codigo)]) {
    await db.query(
      `INSERT INTO public.indicador_carrera (id, carrera_id, fecha, matriculados, activos, en_riesgo, inactivos, bajas, comisiones_con_datos, comisiones_totales)
       VALUES ($1, $2, '2026-11-20', 6, 4, 2, 0, 0, 2, 2)`,
      [uuidDeterminista(`indicador-carrera/${carrera}`), carrera],
    );
  }

  const alertas: { ambito: string; ambitoId: string }[] = [
    { ambito: 'comision', ambitoId: comisionA },
    { ambito: 'comision', ambitoId: comisionB },
    { ambito: 'dictado', ambitoId: dictado },
    { ambito: 'carrera', ambitoId: carreraTup },
    { ambito: 'carrera', ambitoId: ids.carrera(CARRERA_AJENA.codigo) },
  ];
  for (const alerta of alertas) {
    await db.query(
      `INSERT INTO public.alerta (id, clave, tipo, nivel, ambito, ambito_id, valor, umbral)
       VALUES ($1, $2, 'desercion', 'aviso', $3, $4, 12, 10)`,
      [uuidDeterminista(`alerta/${alerta.ambito}/${alerta.ambitoId}`), `desercion:${alerta.ambitoId}`, alerta.ambito, alerta.ambitoId],
    );
  }

  const notas: { ambito: string; ambitoId: string; texto: string }[] = [
    { ambito: 'comision', ambitoId: comisionA, texto: 'Nota de prueba de la comisión A' },
    { ambito: 'comision', ambitoId: comisionB, texto: 'Nota de prueba de la comisión B' },
    { ambito: 'carrera', ambitoId: carreraTup, texto: 'Nota de prueba de la carrera' },
  ];
  for (const nota of notas) {
    await db.query(
      `INSERT INTO public.bitacora (id, ambito, ambito_id, texto, autor_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [uuidDeterminista(`bitacora/${nota.ambito}/${nota.ambitoId}`), nota.ambito, nota.ambitoId, nota.texto, coordinador],
    );
  }

  const vistas: { nombre: string; usuario: string; compartida: boolean }[] = [
    { nombre: 'Vista privada de coordinación', usuario: coordinador, compartida: false },
    { nombre: 'Vista compartida de coordinación', usuario: coordinador, compartida: true },
    { nombre: 'Vista privada de un tutor', usuario: ids.usuario('tutor.a3c1@example.edu'), compartida: false },
  ];
  for (const vista of vistas) {
    await db.query(
      'INSERT INTO public.vista_guardada (id, usuario_id, nombre, compartida) VALUES ($1, $2, $3, $4)',
      [uuidDeterminista(`vista/${vista.nombre}`), vista.usuario, vista.nombre, vista.compartida],
    );
  }
}
