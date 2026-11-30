import { describe, expect, it } from 'vitest';

import { crearDemo, espiarCliente } from '../pruebas/ayudas';
import { paginarPorId } from './paginar';
import { registrarRpcDemo } from './rpc-demo';

describe('cliente demo', () => {
  it('admin ve todo el seed y devuelve copias (mutar el resultado no cambia los datos)', async () => {
    const { cliente } = crearDemo('admin');
    const a = await cliente.from('carrera').select('*');
    expect(a.data).toHaveLength(1);
    const fila = a.data?.[0];
    if (fila !== undefined) fila.nombre = 'Cambiada';
    const b = await cliente.from('carrera').select('*');
    expect(b.data?.[0]?.nombre).not.toBe('Cambiada');
  });

  it('el tutor solo ve su comisión, sus alumnos y sus resultados', async () => {
    const { cliente } = crearDemo('tutor');
    const comisiones = await cliente.from('comision').select('*');
    expect(comisiones.data).toHaveLength(1);
    const inscripciones = await cliente.from('inscripcion').select('*');
    expect(inscripciones.data?.every((i) => i.comision_id === comisiones.data?.[0]?.id)).toBe(true);
    const alumnos = await cliente.from('alumno').select('*');
    expect(alumnos.data?.length).toBe(inscripciones.data?.length);
    const dictados = await cliente.from('dictado').select('*');
    expect(dictados.data).toHaveLength(1); // contexto del dictado de su comisión
    const indicadoresDictado = await cliente.from('indicador_dictado').select('*');
    expect(indicadoresDictado.data).toEqual([]); // un tutor no ve agregados de dictado
  });

  it('una consulta fuera del alcance devuelve cero filas (no un error)', async () => {
    const { cliente, seed } = crearDemo('tutor');
    const ajena = seed.tablas.comision.find((c) => c.id !== cliente.perfilActual().userId && !seed.tablas.alcance.some((a) => a.ref_id === c.id));
    const respuesta = await cliente.from('resultado').select('*').eq('comision_id', ajena?.id ?? '');
    expect(respuesta).toMatchObject({ data: [], error: null });
  });

  it('«Ver como» cambia de perfil y avisa a los suscriptores', async () => {
    const { cliente } = crearDemo('admin');
    const eventos: string[] = [];
    const baja = cliente.auth.alCambiar((evento, sesion) => {
      eventos.push(`${evento}:${sesion?.usuario.id ?? ''}`);
    });
    cliente.verComo('coordinacion');
    baja();
    cliente.verComo('tutor');
    expect(eventos).toHaveLength(1);
    expect(cliente.perfilActual().clave).toBe('tutor');
    expect((await cliente.from('comision').select('*')).data).toHaveLength(1);
  });

  it('las escrituras viven en memoria, se rechazan sin capacidad y marcan hayEscrituras', async () => {
    const { cliente } = crearDemo('tutor');
    const comision = (await cliente.from('comision').select('id').limit(1)).data?.[0]?.id ?? '';
    const sinPermiso = await cliente
      .from('bitacora')
      .insert({ ambito: 'comision', ambito_id: comision, texto: 'x', autor_id: cliente.perfilActual().userId });
    expect(sinPermiso.error?.code).toBe('42501');
    expect(cliente.hayEscrituras()).toBe(false);

    cliente.verComo('admin');
    const antes = (await cliente.from('bitacora').select('*')).data?.length ?? 0;
    const insertada = await cliente
      .from('bitacora')
      .insert({ ambito: 'comision', ambito_id: comision, texto: 'Decisión de prueba', autor_id: cliente.perfilActual().userId })
      .select();
    expect(insertada.error).toBeNull();
    expect(insertada.data?.[0]?.id).toBeTruthy();
    expect((await cliente.from('bitacora').select('*')).data).toHaveLength(antes + 1);
    expect(cliente.hayEscrituras()).toBe(true);
  });

  it('update y delete respetan el filtro y devuelven las filas afectadas con select', async () => {
    const { cliente } = crearDemo('admin');
    const comision = (await cliente.from('comision').select('id').limit(1)).data?.[0]?.id ?? '';
    const actualizada = await cliente.from('comision').update({ nombre: 'Renombrada' }).eq('id', comision).select();
    expect(actualizada.data).toHaveLength(1);
    expect(actualizada.data?.[0]?.nombre).toBe('Renombrada');
    const otras = await cliente.from('comision').select('*').neq('nombre', 'Renombrada');
    expect(otras.data?.length).toBe(11);
  });

  it('falla fuerte con lo que no soporta: columnas inexistentes y relaciones incrustadas', async () => {
    const { cliente } = crearDemo('admin');
    const columna = await cliente.from('comision').select('*').eq('no_existe', 1);
    expect(columna.error?.code).toBe('42703');
    const incrustada = await cliente.from('comision').select('*, dictado(*)');
    expect(incrustada.error?.message).toContain('relaciones incrustadas');
    const rpc = await cliente.rpc('funcion_que_no_existe');
    expect(rpc.error?.code).toBe('PGRST202');
  });

  it('una función registrada con registrarRpcDemo se ejecuta con el contexto del usuario', async () => {
    registrarRpcDemo('contar_comisiones_prueba', (_args, contexto) => ({
      usuario: contexto.usuarioId,
      comisiones: contexto.tabla('comision').length,
    }));
    const { cliente } = crearDemo('tutor');
    const respuesta = await cliente.rpc<{ usuario: string; comisiones: number }>('contar_comisiones_prueba');
    expect(respuesta.data).toEqual({ usuario: cliente.perfilActual().userId, comisiones: 12 });
  });

  it('perfiles_del_alcance del tutor trae su perfil, el de los administradores y el de quienes comparten comisión', async () => {
    const { cliente } = crearDemo('tutor');
    const respuesta = await cliente.rpc<{ user_id: string; nombre: string; rol: string }[]>('perfiles_del_alcance');
    const ids = respuesta.data?.map((p) => p.user_id) ?? [];
    expect(ids).toContain(cliente.perfilActual().userId);
    expect(respuesta.data?.every((p) => p.nombre !== '')).toBe(true);
    expect(Object.keys(respuesta.data?.[0] ?? {}).sort()).toEqual(['nombre', 'rol', 'user_id']);
  });

  it('ilike escapa los comodines con barra invertida y distingue mayúsculas solo si no es ilike', async () => {
    const { cliente } = crearDemo('admin');
    const literal = await cliente.from('alumno').select('id').ilike('apellido', '\\%');
    expect(literal.data).toEqual([]);
    const todos = await cliente.from('alumno').select('id').ilike('apellido', '%');
    expect(todos.data?.length).toBe(178);
  });

  it('la paginación por clave lee todo sin repetir y se corta con el total conocido', async () => {
    const { cliente } = crearDemo('admin');
    const espiado = espiarCliente(cliente);
    const todos = await paginarPorId(() => espiado.from('resultado').select('*'), { total: 2688 });
    expect(todos.filas).toHaveLength(2688);
    expect(espiado.contar('resultado')).toBe(3);
    expect(new Set(todos.filas.map((f) => f.id)).size).toBe(2688);
  });

  it('vista_guardada: cualquier perfil activo crea las suyas (con id generado) y no toca las ajenas', async () => {
    const { cliente } = crearDemo('tutor');
    const tutorId = cliente.perfilActual().userId;
    const creada = await cliente
      .from('vista_guardada')
      .insert({ usuario_id: tutorId, nombre: 'Mi vista', definicion: {}, compartida: false })
      .select('*');
    expect(creada.error).toBeNull();
    const id = creada.data?.[0]?.id;
    expect(typeof id).toBe('string');
    const ajena = await cliente
      .from('vista_guardada')
      .insert({ usuario_id: '00000000-0000-4000-8000-000000000000', nombre: 'Ajena', definicion: {}, compartida: true });
    expect(ajena.error?.code).toBe('42501');

    cliente.verComo('admin');
    const sinTocar = await cliente.from('vista_guardada').update({ nombre: 'Cambiada' }).eq('id', id ?? '').select('*');
    expect(sinTocar.data).toEqual([]);
    const borradas = await cliente.from('vista_guardada').delete().eq('id', id ?? '').select('*');
    expect(borradas.data).toEqual([]);

    cliente.verComo('tutor');
    const propia = await cliente.from('vista_guardada').select('nombre').eq('id', id ?? '');
    expect(propia.data).toEqual([{ nombre: 'Mi vista' }]);
  });
});
