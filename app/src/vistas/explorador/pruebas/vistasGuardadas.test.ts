// @vitest-environment node
/**
 * Vistas guardadas contra PGlite con las migraciones reales (RLS del change 3): ciclo completo, vista ajena
 * de solo lectura y duplicación, enlace a una vista fuera del alcance y lo que se guarda en la fila.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { como } from '../../../../../supabase/pruebas/arnes';
import type { Db } from '../../../../../supabase/pruebas/arnes';
import { crearBaseDePrueba } from '../../../../../supabase/pruebas/fixture';
import { usuarioDe } from '../../../../../supabase/pruebas/matriz';
import type { VistaGuardada } from '../../../datos/tipos';
import { configVacia } from '../pivot/config';
import type { ConfigPivot } from '../pivot/config';
import { PLANTILLAS } from '../pivot/plantillas';
import { validarDefinicion } from '../pivot/esquema';
import {
  crearAdministracion,
  leerVistaPorId,
  leerVistas,
  nombreDeCopia,
  separarVistas,
  vistaConNombre,
} from '../vistas-guardadas/consultas';
import { crearClienteVistasPglite } from './clienteVistasPglite';

let db: Db;

beforeAll(async () => {
  db = await crearBaseDePrueba();
}, 180_000);

afterAll(async () => {
  await db.close();
});

const tutor = (): string => usuarioDe('tutor');
const coordinacion = (): string => usuarioDe('coordinacionCarrera');
const admin = (): string => usuarioDe('admin');

function plantilla(): ConfigPivot {
  const p = PLANTILLAS[0];
  if (p === undefined) throw new Error('Faltan las plantillas');
  return p.config();
}

describe('vistas guardadas contra la RLS real', () => {
  it('ciclo completo: guardar, compartir, ver, duplicar, dejar de compartir y borrar', async () => {
    await como(db, tutor(), async (c) => {
      const cliente = crearClienteVistasPglite(c, tutor());
      const actuar = (usuario: string) => {
        cliente.como(usuario);
        return crearAdministracion(cliente, usuario, () => undefined);
      };
      const listaDe = async (usuario: string) => {
        cliente.como(usuario);
        return separarVistas(await leerVistas(cliente), usuario);
      };

      // 1. La persona guarda una vista privada con su nombre.
      const creada = await actuar(tutor()).crear({ nombre: 'Entregas por tipo y semana', definicion: plantilla(), compartida: false });
      expect(creada.usuario_id).toBe(tutor());
      expect(creada.compartida).toBe(false);
      expect((await listaDe(tutor())).propias.map((v) => v.nombre)).toContain('Entregas por tipo y semana');
      // Nadie más la ve mientras no se comparta (ni siquiera administración).
      for (const otro of [coordinacion(), admin()]) {
        const { propias, compartidas } = await listaDe(otro);
        expect([...propias, ...compartidas].map((v) => v.id)).not.toContain(creada.id);
      }

      // 2. Al compartirla, las demás personas con perfil activo la ven en «Compartidas conmigo».
      const compartida = await actuar(tutor()).compartir(creada.id, true);
      expect(compartida.compartida).toBe(true);
      for (const otro of [coordinacion(), admin()]) {
        expect((await listaDe(otro)).compartidas.map((v) => v.id)).toContain(creada.id);
      }

      // 3. Solo la propietaria la modifica o la borra: ni administración (la fila queda igual).
      await expect(actuar(admin()).reemplazar(creada.id, configVacia('alumnos'))).rejects.toThrow(/no es tuya/);
      await expect(actuar(admin()).renombrar(creada.id, 'Robada')).rejects.toThrow(/no es tuya/);
      await expect(actuar(admin()).compartir(creada.id, false)).rejects.toThrow(/no es tuya/);
      await expect(actuar(coordinacion()).borrar(creada.id)).rejects.toThrow(/no es tuya/);
      cliente.como(tutor());
      const intacta = await leerVistaPorId(cliente, creada.id);
      expect(intacta?.nombre).toBe('Entregas por tipo y semana');
      expect((intacta?.definicion as ConfigPivot).fuente).toBe('resultados');

      // 4. Cualquiera puede duplicarla a sus vistas (la copia es suya y privada).
      const copias = (await listaDe(coordinacion())).propias;
      const nombre = nombreDeCopia(copias, coordinacion(), creada.nombre);
      const copia = await actuar(coordinacion()).duplicar(compartida, nombre);
      expect(copia.usuario_id).toBe(coordinacion());
      expect(copia.compartida).toBe(false);
      expect(copia.nombre).toBe('Entregas por tipo y semana (copia)');
      expect(copia.definicion).toEqual(creada.definicion);
      // La copia se puede editar.
      expect((await actuar(coordinacion()).renombrar(copia.id, 'Mi versión')).nombre).toBe('Mi versión');

      // 5. Dejar de compartir la saca de las listas ajenas en la próxima consulta; la copia queda.
      await actuar(tutor()).compartir(creada.id, false);
      expect((await listaDe(coordinacion())).compartidas.map((v) => v.id)).not.toContain(creada.id);
      expect((await listaDe(coordinacion())).propias.map((v) => v.id)).toContain(copia.id);

      // 6. Enlace a una vista fuera del alcance: no se distingue «no existe» de «no es tuya».
      cliente.como(admin());
      expect(await leerVistaPorId(cliente, creada.id)).toBeNull();
      expect(await leerVistaPorId(cliente, '00000000-0000-4000-8000-000000000000')).toBeNull();
      expect(await leerVistaPorId(cliente, 'no-es-un-identificador')).toBeNull();

      // 7. La propietaria la borra; los enlaces dejan de encontrarla.
      await actuar(tutor()).borrar(creada.id);
      cliente.como(tutor());
      expect(await leerVistaPorId(cliente, creada.id)).toBeNull();
      await expect(actuar(tutor()).borrar(creada.id)).rejects.toThrow();
    });
  }, 60_000);

  it('reemplazar la definición conserva el nombre y deja la definición nueva', async () => {
    await como(db, tutor(), async (c) => {
      const cliente = crearClienteVistasPglite(c, tutor());
      const adm = crearAdministracion(cliente, tutor(), () => undefined);
      const v = await adm.crear({ nombre: 'Versión 1', definicion: plantilla(), compartida: false });
      const nueva: ConfigPivot = { ...plantilla(), filas: ['materia'], columnas: [] };
      const r = await adm.reemplazar(v.id, nueva);
      expect(r.nombre).toBe('Versión 1');
      expect(r.definicion).toEqual(nueva);
    });
  }, 60_000);

  it('perfil sin alcances puede guardar; quien no tiene perfil activo, no', async () => {
    await como(db, usuarioDe('lecturaSinAlcances'), async (c) => {
      const cliente = crearClienteVistasPglite(c, usuarioDe('lecturaSinAlcances'));
      const adm = crearAdministracion(cliente, usuarioDe('lecturaSinAlcances'), () => undefined);
      const v = await adm.crear({ nombre: 'Mía', definicion: plantilla(), compartida: false });
      expect(v.nombre).toBe('Mía');
    });
    for (const rol of ['sinPerfil', 'inactivo'] as const) {
      await como(db, usuarioDe(rol), async (c) => {
        const cliente = crearClienteVistasPglite(c, usuarioDe(rol));
        const adm = crearAdministracion(cliente, usuarioDe(rol), () => undefined);
        await expect(adm.crear({ nombre: 'No debería', definicion: plantilla(), compartida: false })).rejects.toThrow();
      });
    }
  }, 60_000);

  it('el nombre repetido se detecta entre las vistas propias (la base no lo garantiza)', async () => {
    await como(db, tutor(), async (c) => {
      const cliente = crearClienteVistasPglite(c, tutor());
      const adm = crearAdministracion(cliente, tutor(), () => undefined);
      const v = await adm.crear({ nombre: 'Entregas por tipo', definicion: plantilla(), compartida: false });
      const todas: VistaGuardada[] = await leerVistas(cliente);
      expect(vistaConNombre(todas, tutor(), '  entregas POR tipo ')?.id).toBe(v.id);
      expect(vistaConNombre(todas, tutor(), 'entregas por tipo', v.id)).toBeUndefined();
      expect(vistaConNombre(todas, coordinacion(), 'Entregas por tipo')).toBeUndefined();
    });
  }, 60_000);

  it('lo guardado es solo la configuración: sin datos de alumnos ni resultados calculados', async () => {
    await como(db, tutor(), async (c) => {
      const cliente = crearClienteVistasPglite(c, tutor());
      const adm = crearAdministracion(cliente, tutor(), () => undefined);
      const v = await adm.crear({ nombre: 'Solo configuración', definicion: plantilla(), compartida: true });
      const claves = Object.keys(v.definicion as Record<string, unknown>).sort();
      expect(claves).toEqual(Object.keys(configVacia()).sort());
      const texto = JSON.stringify(v.definicion);
      expect(texto).not.toMatch(/apellido|nombres|moodle_user_id|alumno_id|inscripcion_id|\b8000\d\d\b/i);
      // Lo que se lee se vuelve a validar sin avisos.
      const validada = validarDefinicion(v.definicion);
      expect(validada.ok).toBe(true);
      if (validada.ok) expect(validada.avisos).toEqual([]);
    });
  }, 60_000);
});
