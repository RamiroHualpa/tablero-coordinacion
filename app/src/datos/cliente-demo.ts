/**
 * Cliente demo: implementa `ClienteDatos` sobre arreglos en memoria cargados del seed sintético, con el
 * filtrado por alcance equivalente al de RLS. Las escrituras viven solo en memoria durante la sesión.
 * Solo lo importa el arranque del build demo (`VITE_MODO=demo`): el build real no lo incluye.
 */

import type { ClienteAuth, ClienteDatos, Consulta, ErrorDatos, EventoAuth, RespuestaDatos, SesionAuth } from './cliente';
import { crearConsultaDemo } from './demo/consulta';
import { calcularAlcanzados, puedeEscribir, puedeLeer } from './demo/rls';
import { obtenerRpcDemo } from './rpc-demo';
import type { NombreTabla, PerfilVisible, TablasDatos } from './tipos';

type Tablas = { [N in NombreTabla]: TablasDatos[N][] };

export interface PerfilDemo {
  clave: string;
  userId: string;
  etiqueta: string;
  email: string;
}

export interface SeedDemo {
  meta: { version: number; generado_por: string; semilla: number; referencia: string; descripcion: string };
  usuarios: { id: string; email: string; nombre: string }[];
  perfiles_demo: { clave: string; user_id: string; etiqueta: string }[];
  tablas: Tablas;
}

export interface ClienteDemo extends ClienteDatos {
  readonly modo: 'demo';
  readonly perfilesDemo: readonly PerfilDemo[];
  readonly referencia: Date;
  perfilActual: () => PerfilDemo;
  /** Cambia el perfil de ejemplo (selector «Ver como»). Avisa a los suscriptores de `auth.alCambiar`. */
  verComo: (clave: string) => void;
  /** `true` si alguna vista escribió en memoria durante la sesión. */
  hayEscrituras: () => boolean;
  /** Suscripción a escrituras en memoria (para refrescar la franja de demostración). */
  alEscribir: (cb: () => void) => () => void;
}

const NO_EN_DEMO: ErrorDatos = {
  message: 'No disponible en el modo demostración',
  code: null,
  esRed: false,
};

export function crearClienteDemo(seed: SeedDemo, perfilInicial = 'admin'): ClienteDemo {
  const tablas = structuredClone(seed.tablas);
  const perfilesDemo: PerfilDemo[] = seed.perfiles_demo.map((p) => ({
    clave: p.clave,
    userId: p.user_id,
    etiqueta: p.etiqueta,
    email: seed.usuarios.find((u) => u.id === p.user_id)?.email ?? 'demo@example.edu',
  }));
  const inicial = perfilesDemo.find((p) => p.clave === perfilInicial) ?? perfilesDemo[0];
  if (inicial === undefined) throw new Error('El seed demo no trae perfiles de ejemplo');
  let actual: PerfilDemo = inicial;
  let escribio = false;
  const oyentesAuth = new Set<(evento: EventoAuth, sesion: SesionAuth | null) => void>();
  const oyentesEscritura = new Set<() => void>();

  const sesionActual = (): SesionAuth => ({ usuario: { id: actual.userId, email: actual.email } });

  const auth: ClienteAuth = {
    obtenerSesion: () => Promise.resolve(sesionActual()),
    ingresar: () => Promise.resolve({ error: NO_EN_DEMO }),
    cerrarSesion: () => Promise.resolve(),
    pedirRecuperacion: () => Promise.resolve({ error: NO_EN_DEMO }),
    intercambiarCodigo: () => Promise.resolve({ error: NO_EN_DEMO }),
    cambiarClave: () => Promise.resolve({ error: NO_EN_DEMO }),
    alCambiar: (cb) => {
      oyentesAuth.add(cb);
      return () => {
        oyentesAuth.delete(cb);
      };
    },
  };

  function perfilesDelAlcance(): PerfilVisible[] {
    const a = calcularAlcanzados(tablas, actual.userId);
    if (!a.activo) return [];
    const dictadoCarrera = new Map(
      tablas.dictado.map((d) => [d.id, tablas.materia.find((m) => m.id === d.materia_id)?.carrera_id]),
    );
    const misComisiones = tablas.comision.filter((c) => a.comisiones.has(c.id));
    return tablas.perfil
      .filter((p) => {
        if (a.admin || p.user_id === actual.userId || p.rol === 'admin') return true;
        return tablas.alcance
          .filter((al) => al.user_id === p.user_id)
          .some((al) =>
            misComisiones.some(
              (c) =>
                (al.tipo === 'comision' && c.id === al.ref_id) ||
                (al.tipo === 'dictado' && c.dictado_id === al.ref_id) ||
                (al.tipo === 'carrera' && dictadoCarrera.get(c.dictado_id) === al.ref_id),
            ),
          );
      })
      .map((p) => ({ user_id: p.user_id, nombre: p.nombre, rol: p.rol }));
  }

  const cliente: ClienteDemo = {
    modo: 'demo',
    perfilesDemo,
    referencia: new Date(seed.meta.referencia),
    auth,
    from: <N extends NombreTabla>(tabla: N): Consulta<TablasDatos[N]> => {
      if (!(tabla in tablas)) throw new Error(`El cliente demo no conoce la tabla ${tabla}`);
      const almacen = (): Record<string, unknown>[] => tablas[tabla] as unknown as Record<string, unknown>[];
      return crearConsultaDemo<TablasDatos[N]>({
        tabla,
        almacen,
        puedeLeer: (fila) => puedeLeer(tabla, fila, calcularAlcanzados(tablas, actual.userId), actual.userId),
        visibles: () => {
          const alcanzados = calcularAlcanzados(tablas, actual.userId);
          return almacen().filter((fila) => puedeLeer(tabla, fila, alcanzados, actual.userId));
        },
        puedeEscribir: (fila) => puedeEscribir(tabla, calcularAlcanzados(tablas, actual.userId), fila, actual.userId),
        tieneId: tabla !== 'perfil' && tabla !== 'rol_capacidad',
        alMutar: () => {
          escribio = true;
          oyentesEscritura.forEach((cb) => {
            cb();
          });
        },
      });
    },
    rpc: <T>(nombre: string, argumentos: Record<string, unknown> = {}): PromiseLike<RespuestaDatos<T>> => {
      let datos: unknown;
      if (nombre === 'perfiles_del_alcance') {
        datos = perfilesDelAlcance();
      } else {
        const manejador = obtenerRpcDemo(nombre);
        if (manejador === undefined) {
          return Promise.resolve({
            data: null,
            error: { message: `La función ${nombre} no está disponible en el modo demostración`, code: 'PGRST202', esRed: false },
            count: null,
          });
        }
        datos = manejador(argumentos, {
          usuarioId: actual.userId,
          tabla: (n) => tablas[n],
        });
        escribio = true;
        oyentesEscritura.forEach((cb) => {
          cb();
        });
      }
      return Promise.resolve({ data: structuredClone(datos) as T, error: null, count: null });
    },
    perfilActual: () => actual,
    verComo: (clave) => {
      const nuevo = perfilesDemo.find((p) => p.clave === clave);
      if (nuevo === undefined || nuevo.clave === actual.clave) return;
      actual = nuevo;
      oyentesAuth.forEach((cb) => {
        cb('ingreso', sesionActual());
      });
    },
    hayEscrituras: () => escribio,
    alEscribir: (cb) => {
      oyentesEscritura.add(cb);
      return () => {
        oyentesEscritura.delete(cb);
      };
    },
  };
  return cliente;
}
