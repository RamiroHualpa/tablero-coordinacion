import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { crearCacheIdb } from '../datos/cache-idb';
import { crearCacheEnMemoria, crearClienteControlable, crearDemo, vistaDePrueba } from '../pruebas/ayudas';
import { verificarAccesibilidad } from '../pruebas/axe';
import { Aplicacion } from './Aplicacion';
import { arrancar } from './arranque';
import { descubrirVistas } from './registro';
import type { VistaRegistrada } from './registro';

function vistas(...definiciones: ReturnType<typeof vistaDePrueba>[]): VistaRegistrada[] {
  return descubrirVistas(Object.fromEntries(definiciones.map((d) => [`/src/vistas/${d.id}/index.ts`, { default: d }])));
}

const VISTA_MATERIA = vistaDePrueba({ id: 'materia', ruta: '/materia/:dictadoId', titulo: 'Materia' });
const VISTA_PANORAMA = vistaDePrueba({ id: 'panorama', ruta: '/', titulo: 'Panorama', orden: 10 });

afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

async function ingresar(email = 'ana@example.edu', clave = 'clave-de-prueba') {
  fireEvent.change(await screen.findByLabelText(/Email/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: clave } });
  fireEvent.click(screen.getByRole('button', { name: 'Ingresar' }));
}

describe('acceso y sesión', () => {
  it('un enlace compartido sin sesión pasa por el acceso y vuelve a la misma ruta con sus filtros', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.location.hash = '#/materia/abc?periodo=2026-2C&tipo=tp';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_MATERIA, VISTA_PANORAMA)} />);
    expect(await screen.findByRole('heading', { name: 'Ingresar' })).toBeInTheDocument();
    expect(window.location.hash).toContain('/acceso?volver=');
    await ingresar();
    expect(await screen.findByText('Contenido de Materia')).toBeInTheDocument();
    expect(window.location.hash).toBe('#/materia/abc?periodo=2026-2C&tipo=tp');
  });

  it('sin enlace previo, ingresar lleva a la vista de inicio', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.location.hash = '#/';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    await ingresar();
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
  });

  it('credenciales inválidas: mensaje único y el formulario conserva el email', async () => {
    const { cliente, entorno } = crearClienteControlable();
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    await ingresar('ana@example.edu', 'mala');
    expect(await screen.findByText('Email o contraseña incorrectos')).toBeInTheDocument();
    expect(screen.getByLabelText(/Email/)).toHaveValue('ana@example.edu');
  });

  it('no hay registro: ni enlace, ni ruta, y el texto dice que las cuentas las da la coordinación', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.location.hash = '#/registro';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByRole('heading', { name: 'Ingresar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /regist|crear cuenta/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Las cuentas las da la coordinación/)).toBeInTheDocument();
    await verificarAccesibilidad(document.body);
  });

  it('usuario autenticado sin perfil: acceso pendiente y ninguna consulta de datos', async () => {
    const { cliente, entorno } = crearClienteControlable({
      conSesion: true,
      alterarSeed: (seed) => {
        seed.tablas.perfil = seed.tablas.perfil.filter((p) => p.user_id !== seed.perfiles_demo[0]?.user_id);
      },
    });
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText(/Tu usuario todavía no tiene un perfil asignado, pedíselo a la coordinación/)).toBeInTheDocument();
    expect(cliente.llamadas.filter((t) => t !== 'perfil')).toEqual([]);
    expect(screen.queryByText('Contenido de Panorama')).not.toBeInTheDocument();
  });

  it('perfil inactivo: acceso pendiente sin datos', async () => {
    const { cliente, entorno } = crearClienteControlable({
      conSesion: true,
      alterarSeed: (seed) => {
        const perfil = seed.tablas.perfil.find((p) => p.user_id === seed.perfiles_demo[0]?.user_id);
        if (perfil !== undefined) perfil.activo = false;
      },
    });
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByRole('heading', { name: 'Acceso pendiente' })).toBeInTheDocument();
    expect(cliente.llamadas.filter((t) => t !== 'perfil')).toEqual([]);
  });

  it('un perfil desactivado durante la sesión cierra la sesión y muestra el acceso pendiente', async () => {
    const { cliente, entorno } = crearClienteControlable({ conSesion: true });
    const cache = crearCacheEnMemoria();
    render(
      <Aplicacion
        arranque={{ tipo: 'listo', cliente, entorno, cache }}
        vistas={vistas(VISTA_PANORAMA)}
        intervaloPerfilMs={30}
      />,
    );
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    await act(async () => {
      await cliente.base.from('perfil').update({ activo: false }).eq('user_id', cliente.base.perfilActual().userId);
    });
    expect(await screen.findByRole('heading', { name: 'Acceso pendiente' })).toBeInTheDocument();
    expect(cliente.espias.cerrarSesion).toHaveBeenCalled();
    expect(cache.purgas).toContain(cliente.base.perfilActual().userId);
  });
});

describe('recuperación de contraseña (PKCE)', () => {
  it('pedir el correo llama a resetPasswordForEmail con la raíz publicada y muestra siempre el mismo mensaje', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.location.hash = '#/olvide';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    fireEvent.change(await screen.findByLabelText(/Email/), { target: { value: 'nadie@example.edu' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar enlace' }));
    expect(await screen.findByText(/Si el email corresponde a una cuenta/)).toBeInTheDocument();
    expect(cliente.espias.pedirRecuperacion).toHaveBeenCalledWith('nadie@example.edu');
  });

  it('el retorno con ?code= intercambia el código una vez, limpia la URL y abre «Nueva contraseña»', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.history.replaceState(null, '', '/?code=codigo-unico-1#/');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByRole('heading', { name: 'Nueva contraseña' })).toBeInTheDocument();
    expect(cliente.espias.intercambiarCodigo).toHaveBeenCalledTimes(1);
    expect(cliente.espias.intercambiarCodigo).toHaveBeenCalledWith('codigo-unico-1');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#/');
  });

  it('elegir la contraseña nueva entra al tablero', async () => {
    const { cliente, entorno } = crearClienteControlable();
    window.history.replaceState(null, '', '/?code=codigo-unico-2#/');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    fireEvent.change(await screen.findByLabelText(/Contraseña nueva/), { target: { value: 'una-clave-larga' } });
    fireEvent.change(screen.getByLabelText(/Repetí la contraseña/), { target: { value: 'una-clave-larga' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    expect(cliente.espias.cambiarClave).toHaveBeenCalledWith('una-clave-larga');
  });

  it('un código vencido muestra el error con «Pedir otro correo»', async () => {
    const { cliente, entorno } = crearClienteControlable({ codigoValido: false });
    window.history.replaceState(null, '', '/?code=vencido#/');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByRole('button', { name: 'Pedir otro correo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pedir otro correo' }));
    expect(await screen.findByRole('heading', { name: 'Recuperar contraseña' })).toBeInTheDocument();
  });
});

describe('cierre de sesión y cambio de usuario', () => {
  it('cerrar sesión vacía TanStack Query y la caché de IndexedDB del usuario y vuelve al acceso', async () => {
    const { cliente, entorno } = crearClienteControlable({ conSesion: true });
    const cache = crearCacheEnMemoria();
    const usuario = cliente.base.perfilActual().userId;
    cache.entradas.set(`${usuario}|d|corte|todas`, { alumnos: [], inscripciones: [], actividades: [], resultados: [], estados: [] });
    cache.entradas.set('otro-usuario|d|corte|todas', { alumnos: [], inscripciones: [], actividades: [], resultados: [], estados: [] });
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Menú de usuario/ }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Ingresar' })).toBeInTheDocument();
    expect(cliente.espias.cerrarSesion).toHaveBeenCalled();
    expect(cache.purgas).toContain(usuario);
    expect([...cache.entradas.keys()]).toEqual(['otro-usuario|d|corte|todas']);
  });

  it('la caché de IndexedDB guarda por usuario y no se lee entre usuarios ni se mezcla con el demo', async () => {
    // `auto` instala indexedDB y todas las clases IDB* que necesita la biblioteca `idb`.
    const rutaAuto = 'fake-indexeddb/auto';
    await import(/* @vite-ignore */ rutaAuto);
    const filas = { alumnos: [], inscripciones: [], actividades: [], resultados: [], estados: [] };
    const real = crearCacheIdb('');
    const demo = crearCacheIdb('demo-');
    await real.guardar('u1', 'd1', 'c1', 'todas', filas);
    await demo.guardar('u1', 'd1', 'c1', 'todas', filas);
    expect(await real.leer('u2', 'd1', 'c1', 'todas')).toBeNull();
    expect(await real.leer('u1', 'd1', 'c1', 'todas')).not.toBeNull();
    await real.purgarUsuario('u1');
    expect(await real.leer('u1', 'd1', 'c1', 'todas')).toBeNull();
    expect(await demo.leer('u1', 'd1', 'c1', 'todas')).not.toBeNull();
    const nombres = (await indexedDB.databases()).map((d) => d.name);
    expect(nombres).toEqual(expect.arrayContaining(['tablero-cache', 'demo-tablero-cache']));
  });

  it('al cambiar de usuario en el mismo navegador se purga lo del anterior', async () => {
    const { cliente, entorno } = crearDemo('admin');
    const cache = crearCacheEnMemoria();
    const anterior = cliente.perfilActual().userId;
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    await act(async () => {
      cliente.verComo('tutor');
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(cache.purgas).toContain(anterior);
    });
  });
});

describe('layout y registro de vistas', () => {
  it('muestra solo las vistas que el rol puede ver, ordenadas, y la ruta directa dice «No tenés acceso»', async () => {
    const { cliente, entorno } = crearDemo('tutor');
    window.location.hash = '#/admin';
    render(
      <Aplicacion
        arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }}
        vistas={vistas(
          vistaDePrueba({ id: 'panorama', ruta: '/', titulo: 'Panorama', orden: 10 }),
          vistaDePrueba({ id: 'admin', ruta: '/admin', titulo: 'Administración', orden: 90, roles: ['admin', 'coordinacion_carrera'] }),
          vistaDePrueba({ id: 'cargas', ruta: '/cargas', titulo: 'Cargas', orden: 15 }),
        )}
      />,
    );
    expect(await screen.findByText('No tenés acceso a esta vista.')).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'Vistas' });
    const entradas = Array.from(menu.querySelectorAll('a')).map((a) => a.textContent);
    expect(entradas).toEqual(['Panorama', 'Cargas']);
  });

  it('el menú conserva los filtros globales y descarta las selecciones x.*', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/?periodo=2026-2C&x.comision=abc';
    render(
      <Aplicacion
        arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }}
        vistas={vistas(VISTA_PANORAMA, vistaDePrueba({ id: 'cargas', ruta: '/cargas', titulo: 'Cargas', orden: 15 }))}
      />,
    );
    const enlace = await screen.findByRole('link', { name: 'Cargas' });
    expect(enlace).toHaveAttribute('href', '#/cargas?periodo=2026-2C');
  });

  it('la insignia aparece junto a la entrada y en el encabezado con la barra colapsada', async () => {
    const { cliente, entorno } = crearDemo('admin');
    const Insignia = () => <span data-testid="insignia">3</span>;
    render(
      <Aplicacion
        arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }}
        vistas={vistas(vistaDePrueba({ id: 'alertas', ruta: '/', titulo: 'Alertas', insignia: Insignia }))}
      />,
    );
    expect(await screen.findAllByTestId('insignia')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar u ocultar la barra lateral' }));
    expect((await screen.findAllByTestId('insignia')).length).toBeGreaterThanOrEqual(2);
  });

  it('una ruta desconocida muestra el 404 con enlace al Panorama', async () => {
    const { cliente, entorno } = crearDemo('admin');
    window.location.hash = '#/no-existe';
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByRole('heading', { name: 'No encontrada' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver al Panorama' })).toHaveAttribute('href', '#/');
  });

  it('un perfil con alcance vacío ve «No tenés comisiones asignadas todavía»', async () => {
    const { cliente, entorno } = crearClienteControlable({
      conSesion: true,
      perfil: 'tutor',
      alterarSeed: (seed) => {
        const tutor = seed.perfiles_demo.find((p) => p.clave === 'tutor');
        seed.tablas.alcance = seed.tablas.alcance.filter((a) => a.user_id !== tutor?.user_id);
      },
    });
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('No tenés comisiones asignadas todavía')).toBeInTheDocument();
    expect(screen.queryByText('Contenido de Panorama')).not.toBeInTheDocument();
  });

  it('tiene enlace «Saltar al contenido» y el contenido principal enfocable', async () => {
    const { cliente, entorno } = crearDemo('admin');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    const salto = screen.getByRole('link', { name: 'Saltar al contenido' });
    fireEvent.click(salto);
    expect(document.getElementById('contenido-principal')).toHaveFocus();
  });

  it('el layout cumple las reglas automáticas de accesibilidad', async () => {
    const { cliente, entorno } = crearDemo('admin');
    const { container } = render(
      <Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />,
    );
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    await verificarAccesibilidad(container);
  });
});

describe('modo demo', () => {
  it('el build demo no pide login, muestra la franja permanente y el selector «Ver como»', async () => {
    const { cliente, entorno } = crearDemo('admin');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    expect(screen.getByText(/Modo demostración · datos sintéticos/)).toBeInTheDocument();
    expect(screen.getAllByLabelText('Ver como').length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'Ingresar' })).not.toBeInTheDocument();
  });

  it('«Ver como» tutor deja solo su comisión y oculta las vistas restringidas', async () => {
    const { cliente, entorno } = crearDemo('admin');
    render(
      <Aplicacion
        arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }}
        vistas={vistas(VISTA_PANORAMA, vistaDePrueba({ id: 'admin', ruta: '/admin', titulo: 'Administración', orden: 90, roles: ['admin'] }))}
      />,
    );
    expect(await screen.findByRole('link', { name: 'Administración' })).toBeInTheDocument();
    await act(async () => {
      cliente.verComo('tutor');
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument();
    });
    const comisiones = await cliente.from('comision').select('*');
    expect(comisiones.data).toHaveLength(1);
  });

  it('las escrituras viven en memoria y la franja lo recuerda', async () => {
    const { cliente, entorno } = crearDemo('admin');
    render(<Aplicacion arranque={{ tipo: 'listo', cliente, entorno, cache: crearCacheEnMemoria() }} vistas={vistas(VISTA_PANORAMA)} />);
    expect(await screen.findByText('Contenido de Panorama')).toBeInTheDocument();
    expect(screen.queryByText(/se pierden al recargar/)).not.toBeInTheDocument();
    const comision = (await cliente.from('comision').select('id').limit(1)).data?.[0];
    await act(async () => {
      await cliente
        .from('bitacora')
        .insert({ ambito: 'comision', ambito_id: comision?.id ?? '', texto: 'prueba', autor_id: cliente.perfilActual().userId });
    });
    expect(await screen.findByText(/se pierden al recargar/)).toBeInTheDocument();
    const recargado = crearDemo('admin');
    expect((await recargado.cliente.from('bitacora').select('*')).data).toHaveLength(3);
    expect((await cliente.from('bitacora').select('*')).data).toHaveLength(4);
  });

  it('el esquema de color se recuerda con el prefijo demo- solo en el build demo', async () => {
    const { prefijoDeAlmacenamiento } = await import('./prefijo');
    expect(prefijoDeAlmacenamiento()).toBe('');
    vi.stubEnv('VITE_MODO', 'demo');
    expect(prefijoDeAlmacenamiento()).toBe('demo-');
  });

  it('VITE_MODO=demo en el arranque elige el cliente demo con prefijo demo- y reloj fijo', async () => {
    vi.stubEnv('VITE_MODO', 'demo');
    const resultado = await arrancar();
    expect(resultado.tipo).toBe('listo');
    if (resultado.tipo !== 'listo') return;
    expect(resultado.cliente.modo).toBe('demo');
    expect(resultado.entorno.prefijo).toBe('demo-');
    expect(resultado.entorno.ahora().toISOString()).toBe(resultado.entorno.ahora().toISOString());
  });

  it('sin VITE_MODO ni variables de Supabase el arranque queda incompleto (no cae en demo)', async () => {
    vi.stubEnv('VITE_MODO', '');
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const resultado = await arrancar();
    expect(resultado).toEqual({ tipo: 'incompleto', faltantes: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'] });
  });
});
