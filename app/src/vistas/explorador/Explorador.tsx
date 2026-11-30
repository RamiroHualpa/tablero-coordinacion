import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Group, Menu, Modal, NativeSelect, Paper, Progress, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useCatalogo, useFrescura } from '../../datos/consultas';
import { useAhora } from '../../datos/entorno';
import type { VistaGuardada } from '../../datos/tipos';
import { useFiltros, useSeleccionCruzada } from '../../filtros';
import { useBusqueda } from '../../filtros/useBusqueda';
import { filtrosDesdeParametros, parametrosConFiltros } from '../../filtros/useFiltros';
import { codificarValor, decodificarValor, leerParametros } from '../../filtros/serializar';
import { parametrosConSeleccion } from '../../filtros/useSeleccionCruzada';
import { useSesion } from '../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio, formatearEntero, useAnunciar } from '../../ui';
import type { ModificadoresClic } from '../../ui';
import { Panel } from '../_lectura/Panel';
import { DialogoExportar } from './componentes/DialogoExportar';
import { DialogoGuardar } from './componentes/DialogoGuardar';
import { GraficoDerivado } from './componentes/GraficoDerivado';
import type { OrigenSeleccion } from './componentes/GraficoDerivado';
import { OpcionesDeTabla } from './componentes/OpcionesDeTabla';
import { PanelFiltros } from './componentes/PanelFiltros';
import { SelectorDeVistas } from './componentes/SelectorDeVistas';
import { TablaDinamica } from './componentes/TablaDinamica';
import { ZonasDeCampos } from './componentes/ZonasDeCampos';
import { nombreDeArchivo } from './exportacion/csv';
import type { DatosDocumentacion } from './exportacion/documentacion';
import { pieDeGrafico } from './exportacion/documentacion';
import { campoDe, dimensionesDe } from './fuentes/campos';
import { ETIQUETA_FUENTE, FUENTES } from './fuentes/tipos';
import type { IdFuente } from './fuentes/tipos';
import { useFuente } from './fuentes/useFuente';
import { calcularPivot, claveDeColumnaOrden, crearConjuntoDeFuente } from './pivot/calcular';
import type { ColumnaCalculada, FilaCalculada } from './pivot/calcular';
import { FILAS_ADVERTENCIA, LIMITE_FILAS, LIMITE_FILTROS } from './pivot/config';
import type { ConfigPivot, FiltroConfig, GlobalesGuardados } from './pivot/config';
import { validarDefinicion } from './pivot/esquema';
import { capturarGlobales, filtrosGlobalesResueltos, periodoVigente, predicadosGlobales } from './pivot/globales';
import { cambiarFuente, colocarCampo } from './pivot/operaciones';
import { PLANTILLAS } from './pivot/plantillas';
import { codificarConfig } from './pivot/url';
import { clavesVistas, useVistaGuardada } from './vistas-guardadas/consultas';
import { useApertura } from './vistas-guardadas/useApertura';
import type { Apertura } from './vistas-guardadas/useApertura';

/** Parámetros de la URL que mandan sobre la configuración inicial. */
function useParametros(): { vistaId: string | null; enlace: string | null; modificar: ReturnType<typeof useBusqueda>['modificar'] } {
  const { search, modificar } = useBusqueda();
  return useMemo(() => {
    const p = leerParametros(search);
    const v = p.get('v');
    const c = p.get('c');
    return { vistaId: v === undefined || v === '' ? null : decodificarValor(v), enlace: c === undefined || c === '' ? null : decodificarValor(c), modificar };
  }, [search, modificar]);
}

/**
 * Explorador: tabla dinámica libre con gráfico asociado, vistas guardadas y exportación. La configuración
 * inicial sale de la URL (`?v=` una vista guardada, `?c=` una configuración sin guardar); al cambiar de una a
 * otra el contenido se vuelve a montar con la configuración nueva.
 */
export default function Explorador() {
  const { vistaId, enlace } = useParametros();
  const navegar = useNavigate();
  const apertura = useApertura(vistaId, enlace);
  if (apertura.estado === 'cargando') return <Cargando etiqueta="Abriendo la vista" lineas={5} />;
  if (apertura.estado === 'no_encontrada') {
    return (
      <EstadoVacio
        titulo="No encontramos esa vista"
        descripcion="El enlace no corresponde a ninguna vista a la que puedas acceder."
        accion={{
          etiqueta: 'Abrir el explorador',
          alClic: () => {
            void navegar('/explorador');
          },
        }}
      />
    );
  }
  if (apertura.estado === 'error') {
    return (
      <Stack gap="md">
        <Alert color="red" role="alert" title="No se pudo abrir la vista">
          {apertura.mensaje}
        </Alert>
        <Button
          variant="light"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => {
            void navegar('/explorador');
          }}
        >
          Empezar una tabla nueva
        </Button>
      </Stack>
    );
  }
  return <ContenidoDelExplorador key={vistaId ?? (enlace === null ? 'nuevo' : `c:${enlace}`)} apertura={apertura} vistaId={vistaId} hayEnlace={enlace !== null} />;
}

function ContenidoDelExplorador({ apertura, vistaId, hayEnlace }: { apertura: Extract<Apertura, { estado: 'lista' }>; vistaId: string | null; hayEnlace: boolean }) {
  const sesion = useSesion();
  const filtros = useFiltros();
  const catalogo = useCatalogo();
  const ahora = useAhora();
  const seleccion = useSeleccionCruzada('explorador');
  const frescura = useFrescura(filtros);
  const { modificar } = useBusqueda();
  const queryClient = useQueryClient();
  const anunciar = useAnunciar();

  const [config, setConfig] = useState<ConfigPivot>(apertura.config);
  const [avisosApertura, setAvisosApertura] = useState<string[]>(apertura.avisos);
  const [aviso, setAviso] = useState<string | null>(null);
  const [origen, setOrigen] = useState<OrigenSeleccion>('tabla');
  const [dialogo, setDialogo] = useState<'guardar' | 'vistas' | 'exportar' | null>(null);
  const [perforando, setPerforando] = useState<FilaCalculada | null>(null);
  const [mensajeEnlace, setMensajeEnlace] = useState<string | null>(null);

  const cfg = useDeferredValue(config);
  const vistaActual = useVistaGuardada(vistaId);
  const vista: VistaGuardada | null = vistaActual.data ?? apertura.vista;
  const esPropia = vista !== null && vista.usuario_id === sesion.usuario.id;

  const estado = useFuente(cfg.fuente);
  const vigente = catalogo.data === undefined ? null : periodoVigente(catalogo.data, ahora);

  // --- Filtros globales guardados con la vista: se aplican una vez, cuando el catálogo ya está ---------------
  const globalesDeApertura = apertura.config.globales;
  const aplicados = useRef(false);
  useEffect(() => {
    if (aplicados.current || globalesDeApertura === null || catalogo.data === undefined) return;
    aplicados.current = true;
    const resueltos = filtrosGlobalesResueltos(globalesDeApertura, vigente);
    modificar((actuales) => {
      const conFiltros = parametrosConFiltros(actuales, { ...filtrosDesdeParametros(actuales), ...resueltos });
      return parametrosConSeleccion(conFiltros, globalesDeApertura.seleccion);
    });
  }, [globalesDeApertura, catalogo.data, vigente, modificar]);

  // --- Cálculo ---------------------------------------------------------------------------------------------
  const conjunto = useMemo(() => (estado.fuente === null ? null : crearConjuntoDeFuente(estado.fuente.filas)), [estado.fuente]);
  const extra = useMemo(
    () => predicadosGlobales(cfg.fuente, { tipos: filtros.tipos, desde: filtros.desde, hasta: filtros.hasta }),
    [cfg.fuente, filtros.tipos, filtros.desde, filtros.hasta],
  );
  const resultado = useMemo(() => (conjunto === null ? null : calcularPivot(conjunto, cfg, { extra, periodoActual: vigente })), [conjunto, cfg, extra, vigente]);

  // --- Cambios de la configuración -----------------------------------------------------------------------------
  const avisar = useCallback(
    (texto: string | null) => {
      setAviso(texto);
      if (texto !== null) anunciar(texto);
    },
    [anunciar],
  );
  const cambiar = useCallback((nueva: ConfigPivot) => {
    setConfig(nueva);
  }, []);

  const elegirFuente = (id: IdFuente): void => {
    const r = cambiarFuente(config, id);
    avisar(r.aviso);
    cambiar(r.config);
  };

  const seleccionar = useCallback(
    (dimensiones: readonly string[], valores: readonly string[], mod: ModificadoresClic, desde: OrigenSeleccion = 'tabla') => {
      setOrigen(desde);
      const actual = seleccion.seleccion;
      const todas = dimensiones.every((d, i) => (actual[d] ?? []).includes(valores[i] ?? ''));
      dimensiones.forEach((d, i) => {
        const valor = valores[i] ?? '';
        const yaEsta = (actual[d] ?? []).includes(valor);
        // Si todo ya estaba elegido se quita; si no, se suma lo que falta (sin pisar lo ya elegido).
        if (todas || !yaEsta) seleccion.alternar(d, valor, { sumar: mod.sumar || i > 0 });
      });
    },
    [seleccion],
  );

  const alternarGrupo = (ruta: readonly string[]): void => {
    const clave = ruta.join('\u0001');
    const esta = config.colapsados.some((c) => c.join('\u0001') === clave);
    cambiar({ ...config, colapsados: esta ? config.colapsados.filter((c) => c.join('\u0001') !== clave) : [...config.colapsados, [...ruta]] });
  };

  const ordenarPor = (c: ColumnaCalculada): void => {
    const clave = claveDeColumnaOrden(c);
    const mismo = config.orden.por === 'valor' && config.orden.medida === c.medida && config.orden.columna === clave;
    if (mismo && config.orden.direccion === 'asc') cambiar({ ...config, orden: { ...config.orden, por: 'etiqueta' } });
    else cambiar({ ...config, orden: { por: 'valor', medida: c.medida, columna: clave, direccion: mismo ? 'asc' : 'desc' } });
  };

  const perforar = (fila: FilaCalculada): void => {
    if (config.filas.length >= LIMITE_FILAS) {
      avisar(`Las filas ya tienen ${String(LIMITE_FILAS)} dimensiones, que es el máximo: quitá una para perforar «${fila.etiqueta}».`);
      return;
    }
    setPerforando(fila);
  };

  const confirmarPerforar = (campoNuevo: string): void => {
    const fila = perforando;
    setPerforando(null);
    if (fila === null) return;
    const colocado = colocarCampo(config, campoNuevo, 'filas');
    if (colocado.aviso !== null) {
      avisar(colocado.aviso);
      return;
    }
    // Se limita la tabla a la fila perforada (un filtro por cada nivel de su ruta).
    let filtrosNuevos = [...colocado.config.filtros];
    config.filas.slice(0, fila.ruta.length).forEach((campo, i) => {
      const valor = fila.ruta[i] ?? '';
      const previo = filtrosNuevos.find((f) => f.campo === campo);
      const nuevo: FiltroConfig = { campo, tipo: 'valores', valores: [valor] };
      filtrosNuevos = previo === undefined ? [...filtrosNuevos, nuevo] : filtrosNuevos.map((f) => (f.campo === campo ? nuevo : f));
    });
    if (filtrosNuevos.length > LIMITE_FILTROS) {
      avisar(`Hay un máximo de ${String(LIMITE_FILTROS)} filtros: quitá alguno para perforar.`);
      return;
    }
    avisar(null);
    cambiar({ ...colocado.config, filtros: filtrosNuevos });
  };

  const usarPlantilla = (id: string): void => {
    const plantilla = PLANTILLAS.find((p) => p.id === id);
    if (plantilla === undefined) return;
    avisar(null);
    setAvisosApertura([]);
    cambiar(plantilla.config());
  };

  // --- Vistas guardadas -------------------------------------------------------------------------------------------
  const abrirVista = useCallback(
    (id: string) => {
      modificar((actuales) => {
        const nuevos = new Map(actuales);
        nuevos.set('v', codificarValor(id));
        nuevos.delete('c');
        return nuevos;
      });
    },
    [modificar],
  );
  const alGuardada = (guardada: VistaGuardada): void => {
    queryClient.setQueryData(clavesVistas.una(guardada.id), guardada);
    const validada = validarDefinicion(guardada.definicion);
    if (guardada.id === vista?.id && validada.ok) setConfig(validada.config);
    abrirVista(guardada.id);
  };
  const guardadaValidada = useMemo(() => (vista === null ? null : validarDefinicion(vista.definicion)), [vista]);
  const modificada = vista !== null && guardadaValidada?.ok === true && JSON.stringify(guardadaValidada.config) !== JSON.stringify(config);

  const capturar = (periodoRelativo: boolean): GlobalesGuardados =>
    capturarGlobales(filtros.valores, seleccion.seleccion, { periodoRelativo, vigente });
  const periodoEsVigente = vigente !== null && filtros.valores.periodo.length === 1 && filtros.valores.periodo[0] === vigente;

  // --- Enlace ---------------------------------------------------------------------------------------------------------
  const codificada = useQuery({
    queryKey: ['tablero', 'explorador', 'codificada', JSON.stringify(config)],
    staleTime: Infinity,
    queryFn: () => codificarConfig(config),
  });
  const necesitaGuardar = vista === null || modificada ? codificada.data?.cabe === false : false;
  const base = `${window.location.origin}${window.location.pathname}#/explorador`;

  async function copiarEnlace(): Promise<void> {
    let url: string;
    if (vista !== null && !modificada) url = `${base}?v=${codificarValor(vista.id)}`;
    else {
      const r = await codificarConfig(config);
      if (!r.cabe) {
        setDialogo('guardar');
        return;
      }
      const filtrosUrl = filtros.busquedaDeFiltros.replace(/^\?/, '');
      url = `${base}?${filtrosUrl === '' ? '' : `${filtrosUrl}&`}c=${r.valor}`;
    }
    try {
      await navigator.clipboard.writeText(url);
      setMensajeEnlace('Enlace copiado al portapapeles.');
    } catch {
      setMensajeEnlace(`No se pudo copiar solo: ${url}`);
    }
  }

  // --- Exportación -----------------------------------------------------------------------------------------------------
  const nombreVista = vista?.nombre ?? 'sin-guardar';
  const globalesDoc = useMemo(
    () => ({
      ...capturarGlobales(filtros.valores, {}, { periodoRelativo: false, vigente }).filtros,
      comision: filtros.valores.comision,
      docente: filtros.valores.docente,
    }),
    [filtros.valores, vigente],
  );
  const documentacion: DatosDocumentacion | null = useMemo(() => {
    if (resultado === null) return null;
    return {
      config: cfg,
      nombreVista,
      catalogo: catalogo.data,
      globales: globalesDoc,
      seleccion: seleccion.seleccion,
      comisionIds: filtros.comisionIds,
      comisionesConDatos: estado.fuente?.comisionesConDatos ?? new Set<string>(),
      cortes: estado.fuente?.cortes ?? [],
      desactualizadas: frescura.desactualizadas.map((d) => ({ nombre: d.nombre, ultimoCorte: d.ultimoCorte })),
      cargaIncompleta: estado.estado === 'incompleto' || estado.estado === 'cargando',
      excluidos: resultado.medidas.map((m) => ({ medida: m.etiqueta, campo: m.campo ?? '', cantidad: m.excluidos })),
      rol: sesion.perfil.rol,
      ahora,
      vigente,
    };
  }, [resultado, cfg, nombreVista, catalogo.data, globalesDoc, seleccion.seleccion, filtros.comisionIds, estado.fuente, estado.estado, frescura.desactualizadas, sesion.perfil.rol, ahora, vigente]);

  // --- Pantalla ---------------------------------------------------------------------------------------------------------
  const sinArmar = cfg.filas.length === 0 && cfg.columnas.length === 0;
  const soloLectura = vista !== null && !esPropia;
  const dimensionesLibres = dimensionesDe(cfg.fuente).filter((c) => !cfg.filas.includes(c.id) && !cfg.columnas.includes(c.id));

  const encabezado = (
    <Group justify="space-between" align="flex-start" wrap="wrap">
      <Stack gap={2}>
        <Title order={2}>Explorador</Title>
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {vista === null ? (hayEnlace ? 'Configuración abierta desde un enlace (sin guardar)' : 'Tabla sin guardar') : `Vista: ${vista.nombre}`}
          </Text>
          {vista !== null && !esPropia && (
            <Badge size="sm" variant="light" color="gray">
              De otra persona · solo lectura
            </Badge>
          )}
          {vista !== null && esPropia && vista.compartida && (
            <Badge size="sm" variant="light" color="teal">
              Compartida
            </Badge>
          )}
          {modificada && (
            <Badge size="sm" variant="light" color="orange">
              Con cambios sin guardar
            </Badge>
          )}
        </Group>
      </Stack>
      <Group gap="xs" wrap="wrap">
        <Button
          size="xs"
          variant="default"
          onClick={() => {
            setDialogo('vistas');
          }}
        >
          Vistas guardadas
        </Button>
        <Button
          size="xs"
          onClick={() => {
            setDialogo('guardar');
          }}
        >
          {soloLectura ? 'Duplicar a mis vistas' : 'Guardar vista'}
        </Button>
        {necesitaGuardar ? (
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              setDialogo('guardar');
            }}
          >
            Guardar para compartir
          </Button>
        ) : (
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              void copiarEnlace();
            }}
          >
            Copiar enlace
          </Button>
        )}
        <Button
          size="xs"
          variant="light"
          disabled={resultado === null}
          onClick={() => {
            setDialogo('exportar');
          }}
        >
          Exportar
        </Button>
        <Menu position="bottom-end">
          <Menu.Target>
            <Button size="xs" variant="default">
              Plantillas
            </Button>
          </Menu.Target>
          <Menu.Dropdown>
            {PLANTILLAS.map((p) => (
              <Menu.Item
                key={p.id}
                onClick={() => {
                  usarPlantilla(p.id);
                }}
              >
                {p.titulo}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      </Group>
    </Group>
  );

  const progreso = estado.estado === 'cargando' && estado.progreso !== null ? Math.round(estado.progreso * 100) : null;

  return (
    <Stack gap="md">
      {encabezado}
      {mensajeEnlace !== null && (
        <Alert color="blue" role="status" withCloseButton closeButtonLabel="Cerrar aviso" onClose={() => { setMensajeEnlace(null); }} py={6}>
          {mensajeEnlace}
        </Alert>
      )}
      {avisosApertura.length > 0 && (
        <Alert color="yellow" role="status" withCloseButton closeButtonLabel="Cerrar avisos" onClose={() => { setAvisosApertura([]); }} title="La vista se abrió con cambios">
          {avisosApertura.map((a) => (
            <Text key={a} size="sm">
              {a}
            </Text>
          ))}
        </Alert>
      )}
      {vista !== null && !esPropia && catalogo.data !== undefined && (
        <Alert color="blue" role="status" py={6}>
          Esta vista se calcula con los datos de tu alcance: si tu alcance es menor que el de quien la creó, vas a ver menos comisiones que ella o él.
        </Alert>
      )}
      {aviso !== null && (
        <Alert color="orange" role="status" py={6} withCloseButton closeButtonLabel="Cerrar aviso" onClose={() => { setAviso(null); }}>
          {aviso}
        </Alert>
      )}

      <SimpleGrid cols={{ base: 1, lg: 3 }} spacing="md" style={{ alignItems: 'start' }}>
        <Stack gap="sm" style={{ gridColumn: 'span 1' }}>
          <Paper withBorder p="sm">
            <NativeSelect
              label="Fuente de datos"
              data={FUENTES.map((f) => ({ value: f, label: ETIQUETA_FUENTE[f] }))}
              value={cfg.fuente}
              onChange={(e) => {
                elegirFuente(e.currentTarget.value as IdFuente);
              }}
            />
          </Paper>
          <ZonasDeCampos config={config} alCambiar={cambiar} alAvisar={avisar} />
        </Stack>
        <Stack gap="md" style={{ gridColumn: 'span 2', minWidth: 0 }}>
          <OpcionesDeTabla config={config} resultado={resultado} alCambiar={cambiar} />
          <PanelFiltros config={config} fuente={estado.fuente} vigente={vigente} alCambiar={cambiar} />

          {estado.estado === 'esperando' && (
            <Alert color="orange" role="alert" title="Son muchos datos">
              <Stack gap="xs">
                <Text size="sm">
                  {`Con estos filtros hay unas ${formatearEntero(estado.estimadas)} filas (más de ${formatearEntero(FILAS_ADVERTENCIA)}). Cargarlas puede tardar y usar mucha memoria. Podés restringir por periodo o por materia con los filtros del encabezado.`}
                </Text>
                <Group gap="xs">
                  {vigente !== null && !(filtros.valores.periodo.length === 1 && filtros.valores.periodo[0] === vigente) && (
                    <Button
                      size="xs"
                      onClick={() => {
                        filtros.set({ periodo: [vigente] });
                      }}
                    >
                      Limitar al periodo vigente
                    </Button>
                  )}
                  <Button size="xs" variant="default" onClick={estado.continuar}>
                    Cargar todo de todos modos
                  </Button>
                </Group>
              </Stack>
            </Alert>
          )}
          {estado.estado === 'cargando' && (
            <Stack gap={4} role="status" aria-label="Cargando datos">
              <Progress value={progreso ?? 100} animated={progreso === null} aria-label="Progreso de la carga" />
              <Text size="xs" c="dimmed">
                {progreso === null
                  ? 'Cargando los datos…'
                  : `Cargando los datos: ${String(progreso)} % (${formatearEntero(estado.recibidas)} filas). La tabla se actualiza al llegar el resto.`}
              </Text>
            </Stack>
          )}
          {estado.estado === 'incompleto' && (
            <Alert color="yellow" role="alert" title="La carga quedó incompleta">
              <Group gap="xs">
                <Text size="sm">{estado.error ?? 'Una parte de los datos no llegó: los números pueden estar incompletos.'}</Text>
                <Button size="xs" variant="light" onClick={estado.reintentar}>
                  Reintentar
                </Button>
              </Group>
            </Alert>
          )}
          {estado.estado === 'error' && (
            <EstadoError error={estado.error === null ? undefined : new Error(estado.error)} alReintentar={estado.reintentar} />
          )}

          {sinArmar && (
            <Paper withBorder p="md" component="section" aria-label="Plantillas de inicio">
              <Stack gap="xs">
                <Text fw={600}>Empezá desde una plantilla</Text>
                <Text size="sm" c="dimmed">
                  O armá la tabla eligiendo campos para las filas, las columnas y las medidas. Después podés guardarla y compartirla.
                </Text>
                <Group gap="xs" wrap="wrap">
                  {PLANTILLAS.map((p) => (
                    <Button
                      key={p.id}
                      variant="light"
                      size="xs"
                      onClick={() => {
                        usarPlantilla(p.id);
                      }}
                      title={p.descripcion}
                    >
                      {p.titulo}
                    </Button>
                  ))}
                </Group>
              </Stack>
            </Paper>
          )}

          <Panel
            titulo="Tabla dinámica"
            descripcion={`${ETIQUETA_FUENTE[cfg.fuente]}${resultado === null ? '' : ` · ${formatearEntero(resultado.filasEntrada)} filas`}`}
          >
            {resultado === null ? (
              <Cargando etiqueta="Preparando la tabla" lineas={4} />
            ) : resultado.filasEntrada === 0 ? (
              <EstadoVacio
                titulo="No hay datos con esta configuración"
                descripcion="Los filtros globales, los de la tabla o tu alcance no dejan ninguna fila."
                causas={[
                  ...cfg.filtros.map((f) => `Filtro de la tabla: ${campoDe(cfg.fuente, f.campo)?.etiqueta ?? f.campo}`),
                  ...(filtros.hayFiltros ? ['Hay filtros globales activos en el encabezado'] : []),
                ]}
              />
            ) : (
              <TablaDinamica
                resultado={resultado}
                config={cfg}
                seleccion={seleccion.seleccion}
                alSeleccionar={(d, v, m) => {
                  seleccionar(d, v, m, 'tabla');
                }}
                alAlternarGrupo={alternarGrupo}
                alPerforar={perforar}
                alOrdenar={ordenarPor}
              />
            )}
          </Panel>

          {resultado !== null && resultado.filasEntrada > 0 && (
            <Panel titulo="Gráfico asociado" descripcion="Se arma con la misma configuración; un clic filtra la tabla y la tabla filtra el gráfico.">
              <GraficoDerivado
                resultado={resultado}
                config={cfg}
                seleccion={seleccion.seleccion}
                origen={origen}
                alSeleccionar={seleccionar}
                alCambiar={(grafico) => {
                  cambiar({ ...config, grafico });
                }}
                pie={pieDeGrafico({ config: cfg, globales: globalesDoc, seleccion: seleccion.seleccion, cortes: estado.fuente?.cortes ?? [], catalogo: catalogo.data, vigente })}
                nombreArchivo={nombreDeArchivo(nombreVista, 'png', ahora)}
              />
            </Panel>
          )}
        </Stack>
      </SimpleGrid>

      <Modal
        opened={perforando !== null}
        onClose={() => {
          setPerforando(null);
        }}
        title={`Perforar «${perforando?.etiqueta ?? ''}»`}
       
      >
        <Stack gap="xs">
          <Text size="sm">Elegí la dimensión que se agrega a las filas. La tabla se limita a esta fila.</Text>
          {dimensionesLibres.length === 0 ? (
            <Text size="sm" c="dimmed">
              Ya usaste todas las dimensiones de esta fuente.
            </Text>
          ) : (
            <Group gap="xs">
              {dimensionesLibres.map((c) => (
                <Button
                  key={c.id}
                  size="xs"
                  variant="light"
                  onClick={() => {
                    confirmarPerforar(c.id);
                  }}
                >
                  {c.etiqueta}
                </Button>
              ))}
            </Group>
          )}
        </Stack>
      </Modal>

      <SelectorDeVistas
        abierto={dialogo === 'vistas'}
        alCerrar={() => {
          setDialogo(null);
        }}
        usuarioId={sesion.usuario.id}
        vistaActualId={vista?.id ?? null}
        alAbrir={abrirVista}
      />
      {dialogo === 'guardar' && (
        <DialogoGuardar
          abierto
          alCerrar={() => {
            setDialogo(null);
          }}
          config={config}
          usuarioId={sesion.usuario.id}
          vista={vista}
          capturarGlobales={capturar}
          periodoEsVigente={periodoEsVigente}
          alGuardada={alGuardada}
        />
      )}
      {dialogo === 'exportar' && resultado !== null && documentacion !== null && (
        <DialogoExportar
          abierto
          alCerrar={() => {
            setDialogo(null);
          }}
          resultado={resultado}
          config={cfg}
          documentacion={documentacion}
        />
      )}
    </Stack>
  );
}
