import { Alert, Anchor, Badge, Button, Group, MultiSelect, Select, Stack, Table, Tabs, Text, TextInput, Title } from '@mantine/core';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useCatalogo } from '../../../datos/consultas';
import type { Catalogo } from '../../../datos/consultas';
import { useDetalleDictado } from '../../../datos/consultas';
import type { Actividad } from '../../../datos/tipos';
import { useFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio, formatearPorcentaje, ModalConfirmar } from '../../../ui';
import { Aviso } from '../componentes/Aviso';
import type { MensajeDeAviso } from '../componentes/Aviso';
import { SelectorDeDictado } from '../componentes/SelectorDeDictado';
import { useActividadesDelDictado, useCantidadDeRelevamientos, useDictadoLeido } from '../datos/consultas';
import { aDictadoLeido, guardarCampoDeDictado } from '../datos/dictado';
import { opcionesDeDictado } from '../datos/etiquetas';
import type { CampoDeDictado, DictadoLeido, ResultadoDeGuardado } from '../datos/dictado';
import { useEscritura } from '../datos/useEscritura';
import { diferenciasLineaALinea, hayDiferencias } from '../validacion/diferencias';
import type { LineaDeDiferencia } from '../validacion/diferencias';
import { PLANTILLAS, plantillaPorId } from '../validacion/plantillas';
import {
  formatearTexto,
  probarReglas,
  reglasDeTexto,
  resumenDeCambioReglas,
  textoDeReglas,
  validarTextoDeReglas,
} from '../validacion/reglas';
import type { ResultadoDePrueba } from '../validacion/reglas';
import {
  CAMPOS_UMBRALES,
  clavesDesconocidas,
  formDesdeUmbrales,
  formPorDefecto,
  resumenDeCambioUmbrales,
  TIPOS_CADENCIA_POSIBLES,
  umbralesDesdeForm,
  validarFormUmbrales,
} from '../validacion/umbrales';
import type { ValoresFormUmbrales } from '../validacion/umbrales';

const EditorJson = lazy(() => import('../componentes/EditorJson'));

export default function ReglasPagina() {
  const catalogo = useCatalogo();
  if (catalogo.isPending) return <Cargando etiqueta="Cargando el catálogo" lineas={4} />;
  if (catalogo.isError) {
    return (
      <EstadoError
        error={catalogo.error}
        alReintentar={() => {
          void catalogo.refetch();
        }}
      />
    );
  }
  if (catalogo.data.dictados.length === 0) {
    return <EstadoVacio titulo="No hay dictados en tu alcance" descripcion="Cuando haya un dictado vas a poder editar sus reglas y umbrales." />;
  }
  return <ElegirDictado catalogo={catalogo.data} />;
}

function ElegirDictado({ catalogo }: { catalogo: Catalogo }) {
  const [parametros, setParametros] = useSearchParams();
  const filtros = useFiltros();
  const inicial = useMemo(() => {
    const pedido = parametros.get('dictado');
    if (pedido !== null && catalogo.dictadoPorId.has(pedido)) return pedido;
    const filtrado = catalogo.dictados.find((d) => filtros.dictadoIds.has(d.id) && d.estado === 'activo') ?? catalogo.dictados.find((d) => d.estado === 'activo');
    return (filtrado ?? catalogo.dictados[0])?.id ?? null;
    // Solo importa el valor al montar; después manda la elección del usuario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [dictadoId, setDictadoId] = useState<string | null>(inicial);
  const cambiar = (id: string | null): void => {
    setDictadoId(id);
    const siguientes = new URLSearchParams(parametros);
    if (id === null) siguientes.delete('dictado');
    else siguientes.set('dictado', id);
    setParametros(siguientes, { replace: true });
  };
  return (
    <Stack gap="md">
      <Stack gap={4}>
        <Title order={2} size="h3">
          Reglas y umbrales
        </Title>
        <Text size="sm" c="dimmed">
          Las reglas definen qué significa «habilitado» o «promociona»; los umbrales fijan cuándo se avisa una deserción, una demora o un dato viejo.
        </Text>
      </Stack>
      <SelectorDeDictado catalogo={catalogo} valor={dictadoId} alCambiar={cambiar} />
      {dictadoId !== null && <CargarDictado key={dictadoId} catalogo={catalogo} dictadoId={dictadoId} />}
    </Stack>
  );
}

function CargarDictado({ catalogo, dictadoId }: { catalogo: Catalogo; dictadoId: string }) {
  const dictado = useDictadoLeido(dictadoId);
  const actividades = useActividadesDelDictado(dictadoId);
  if (dictado.isPending || actividades.isPending) return <Cargando etiqueta="Cargando el dictado" lineas={5} />;
  if (dictado.isError || actividades.isError) {
    return (
      <EstadoError
        error={dictado.error ?? actividades.error}
        alReintentar={() => {
          void dictado.refetch();
          void actividades.refetch();
        }}
      />
    );
  }
  if (dictado.data === null) return <EstadoError permiso />;
  return <EditorDelDictado catalogo={catalogo} dictadoId={dictadoId} inicial={aDictadoLeido(dictado.data)} actividades={actividades.data} />;
}

// --- Diferencias -------------------------------------------------------------------------------

function Diferencias({ lineas, etiqueta }: { lineas: readonly LineaDeDiferencia[]; etiqueta: string }) {
  if (!hayDiferencias(lineas)) return <Text size="sm" c="dimmed">Sin diferencias.</Text>;
  return (
    <pre
      aria-label={etiqueta}
      style={{ margin: 0, maxHeight: 260, overflow: 'auto', fontSize: 12, border: '1px solid var(--mantine-color-default-border)', padding: 8 }}
    >
      {lineas.map((l, i) => (
        <div
          key={`${String(i)}-${l.tipo}`}
          style={{
            background: l.tipo === 'agrega' ? 'var(--mantine-color-green-light)' : l.tipo === 'quita' ? 'var(--mantine-color-red-light)' : undefined,
          }}
        >
          <span aria-hidden="true">{l.tipo === 'agrega' ? '+ ' : l.tipo === 'quita' ? '− ' : '  '}</span>
          {l.tipo === 'agrega' && <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>agregada: </span>}
          {l.tipo === 'quita' && <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>quitada: </span>}
          {l.texto}
        </div>
      ))}
    </pre>
  );
}

// --- Editor del dictado -------------------------------------------------------------------------

interface PropsEditor {
  catalogo: Catalogo;
  dictadoId: string;
  inicial: DictadoLeido;
  actividades: Actividad[];
}

function EditorDelDictado({ catalogo, dictadoId, inicial, actividades }: PropsEditor) {
  const { puede } = useSesion();
  const ctx = useEscritura();
  const puedeEscribir = puede('catalogo_escribir');
  const dictado = catalogo.dictadoPorId.get(dictadoId);

  const [base, setBase] = useState<DictadoLeido>(inicial);
  const [texto, setTexto] = useState(() => textoDeReglas(inicial.reglas));
  const [form, setForm] = useState<ValoresFormUmbrales>(() => formDesdeUmbrales(inicial.umbrales));
  const [tocadas, setTocadas] = useState<ReadonlySet<string>>(new Set());
  const [restaurado, setRestaurado] = useState(false);
  const [mensaje, setMensaje] = useState<MensajeDeAviso | null>(null);
  const [conflicto, setConflicto] = useState<{ campo: CampoDeDictado; actual: DictadoLeido } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aCargar, setACargar] = useState<string | null>(null);
  const [aRestaurar, setARestaurar] = useState(false);
  const [plantilla, setPlantilla] = useState<string | null>(null);
  const [irALinea, setIrALinea] = useState<{ linea: number; pedido: number } | null>(null);
  const [pestana, setPestana] = useState<string>('reglas');

  const validacion = useMemo(() => validarTextoDeReglas(texto, actividades), [texto, actividades]);
  const textoGuardado = textoDeReglas(base.reglas);
  const cambioReglas = texto !== textoGuardado;
  const erroresUmbrales = useMemo(() => validarFormUmbrales(form), [form]);
  const desconocidas = clavesDesconocidas(base.umbrales);
  const umbralesNuevos = useMemo(() => {
    const actuales = restaurado ? Object.fromEntries(desconocidas.map((k) => [k, base.umbrales[k]])) : base.umbrales;
    return umbralesDesdeForm(form, actuales, tocadas);
  }, [form, base.umbrales, tocadas, restaurado, desconocidas]);
  const cambioUmbrales = JSON.stringify(umbralesNuevos) !== JSON.stringify(base.umbrales);

  const marcas = useMemo(() => validacion.problemas.map((p) => ({ linea: p.linea, mensaje: `${p.codigo}: ${p.mensaje}`, nivel: p.nivel })), [validacion.problemas]);

  const sinRelevamientos = useCantidadDeRelevamientos(dictadoId);
  const hayDatos = (sinRelevamientos.data ?? 0) > 0;

  const resolverGuardado = async (campo: CampoDeDictado, resultado: ResultadoDeGuardado, resumen: string): Promise<void> => {
    if (resultado.ok) {
      setBase(resultado.actual);
      setConflicto(null);
      const registro = await ctx.bitacora('dictado', dictadoId, resumen);
      ctx.invalidarCatalogo();
      const nota = registro.ok ? '' : ` Pero no se pudo registrar la entrada de bitácora: ${registro.mensaje}`;
      setMensaje({
        tipo: registro.ok ? 'ok' : 'aviso',
        texto: campo === 'reglas' ? `Reglas guardadas.${nota}` : `Umbrales guardados. Las alertas y los indicadores se recalculan en la próxima ingesta.${nota}`,
      });
    } else if (resultado.tipo === 'conflicto') {
      setConflicto({ campo, actual: resultado.actual });
      setMensaje(null);
    } else {
      setMensaje({ tipo: 'error', texto: resultado.mensaje });
    }
  };

  const guardarReglas = async (): Promise<void> => {
    if (validacion.hayErrores) return;
    setGuardando(true);
    const nuevas = reglasDeTexto(texto);
    const resultado = await guardarCampoDeDictado(ctx.cliente, base, 'reglas', nuevas);
    await resolverGuardado('reglas', resultado, resumenDeCambioReglas(base.reglas, nuevas));
    setGuardando(false);
  };

  const guardarUmbrales = async (): Promise<void> => {
    if (Object.keys(erroresUmbrales).length > 0) return;
    setGuardando(true);
    const resultado = await guardarCampoDeDictado(ctx.cliente, base, 'umbrales', umbralesNuevos);
    if (resultado.ok) {
      setRestaurado(false);
      setTocadas(new Set());
    }
    await resolverGuardado('umbrales', resultado, resumenDeCambioUmbrales(base.umbrales, umbralesNuevos));
    setGuardando(false);
  };

  const recargar = (actual: DictadoLeido): void => {
    setBase(actual);
    setTexto(textoDeReglas(actual.reglas));
    setForm(formDesdeUmbrales(actual.umbrales));
    setTocadas(new Set());
    setRestaurado(false);
    setConflicto(null);
    setMensaje({ tipo: 'info', texto: 'Se cargó la versión más reciente del dictado. Tus cambios sin guardar se descartaron.' });
  };

  const cargarPlantilla = (id: string): void => {
    const p = plantillaPorId(id);
    if (p === undefined) return;
    setTexto(textoDeReglas(p.reglas));
    setACargar(null);
    setMensaje({ tipo: 'info', texto: `Se cargó la plantilla «${p.nombre}» en el editor. No se guarda hasta que pulses «Guardar reglas».` });
  };

  return (
    <Stack gap="md">
      {dictado?.estado === 'cerrado' && (
        <Alert color="gray" role="status">
          Este dictado está cerrado. Podés editar sus reglas igual, pero ya no figura en los filtros por defecto.
        </Alert>
      )}
      {!puedeEscribir && (
        <Alert color="gray" variant="light" role="note">
          Tu rol puede ver las reglas y los umbrales pero no modificarlos.
        </Alert>
      )}
      <Aviso
        mensaje={mensaje}
        alCerrar={() => {
          setMensaje(null);
        }}
      />
      {conflicto !== null && (
        <Alert color="orange" title="Otra persona guardó cambios mientras editabas" role="alert">
          <Stack gap="xs">
            <Text size="sm">
              {`Se rechazó el guardado de ${conflicto.campo === 'reglas' ? 'las reglas' : 'los umbrales'} para no pisar el cambio ajeno. Tu versión sigue en pantalla hasta que recargues.`}
            </Text>
            <Text size="sm" fw={600}>
              Diferencias (versión actual → tu versión)
            </Text>
            <Diferencias
              etiqueta="Diferencias con la versión actual"
              lineas={
                conflicto.campo === 'reglas'
                  ? diferenciasLineaALinea(textoDeReglas(conflicto.actual.reglas), texto)
                  : diferenciasLineaALinea(JSON.stringify(conflicto.actual.umbrales, null, 2), JSON.stringify(umbralesNuevos, null, 2))
              }
            />
            <Group>
              <Button
                color="orange"
                onClick={() => {
                  recargar(conflicto.actual);
                }}
              >
                Recargar la versión actual
              </Button>
            </Group>
          </Stack>
        </Alert>
      )}

      <CopiarDeOtroDictado
        catalogo={catalogo}
        dictadoId={dictadoId}
        textoActual={texto}
        umbralesActuales={umbralesNuevos}
        puedeEscribir={puedeEscribir}
        alAplicar={(reglas, umbrales) => {
          setTexto(textoDeReglas(reglas));
          setForm(formDesdeUmbrales(umbrales));
          setTocadas(new Set(Object.keys(umbrales)));
          setRestaurado(false);
          setMensaje({ tipo: 'info', texto: 'Se copiaron las reglas y los umbrales al editor. No se guardan hasta que pulses «Guardar».' });
        }}
      />

      <Tabs value={pestana} onChange={(v) => { setPestana(v ?? 'reglas'); }} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="reglas">Reglas</Tabs.Tab>
          <Tabs.Tab value="umbrales">Umbrales</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="reglas" pt="md">
          <Stack gap="sm">
            {puedeEscribir && (
              <Group align="flex-end" gap="xs">
                <Select
                  label="Partir de una plantilla"
                  placeholder="Elegí una plantilla"
                  data={PLANTILLAS.map((p) => ({ value: p.id, label: p.nombre }))}
                  value={plantilla}
                  onChange={setPlantilla}
                  clearable
                  w={300}
                />
                <Button
                  variant="light"
                  disabled={plantilla === null}
                  onClick={() => {
                    if (plantilla === null) return;
                    if (texto.trim() === '') cargarPlantilla(plantilla);
                    else setACargar(plantilla);
                  }}
                >
                  Cargar plantilla
                </Button>
              </Group>
            )}
            {plantilla !== null && <Text size="xs" c="dimmed">{plantillaPorId(plantilla)?.descripcion ?? ''}</Text>}

            {texto.trim() === '' && (
              <Alert color="blue" variant="light" title="Este dictado no tiene reglas todavía" role="status">
                Sin reglas, las vistas no calculan condiciones como «habilitado» o «promociona». Cargá una plantilla de arriba como punto de partida o escribí el JSON a mano.
              </Alert>
            )}

            <Suspense fallback={<Cargando etiqueta="Cargando el editor" lineas={6} />}>
              <EditorJson
                valor={texto}
                alCambiar={setTexto}
                marcas={marcas}
                soloLectura={!puedeEscribir}
                etiqueta="Reglas del dictado (JSON)"
                irALinea={irALinea}
              />
            </Suspense>

            <Group>
              {puedeEscribir && (
                <>
                  <Button
                    loading={guardando}
                    disabled={validacion.hayErrores || !cambioReglas}
                    onClick={() => {
                      void guardarReglas();
                    }}
                  >
                    Guardar reglas
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => {
                      const formateado = formatearTexto(texto);
                      if (formateado !== null) setTexto(formateado);
                    }}
                    disabled={!validacion.jsonValido}
                  >
                    Dar formato
                  </Button>
                  <Button
                    variant="default"
                    disabled={!cambioReglas}
                    onClick={() => {
                      setTexto(textoGuardado);
                    }}
                  >
                    Descartar cambios
                  </Button>
                </>
              )}
            </Group>
            {puedeEscribir && validacion.hayErrores && (
              <Text size="xs" c="red">
                Hay errores: corregilos para poder guardar. Los avisos no impiden guardar.
              </Text>
            )}

            <PanelDeProblemas
              problemas={validacion.problemas}
              dictadoId={dictadoId}
              alIrALinea={(linea) => {
                setIrALinea((previo) => ({ linea, pedido: (previo?.pedido ?? 0) + 1 }));
              }}
            />

            <Probar
              dictadoId={dictadoId}
              actividades={actividades}
              catalogo={catalogo}
              texto={texto}
              reglasGuardadas={base.reglas}
              habilitado={hayDatos && validacion.jsonValido && !validacion.hayErrores}
              hayDatos={hayDatos}
              cargandoDatos={sinRelevamientos.isPending}
            />
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="umbrales" pt="md">
          <Stack gap="sm">
            {desconocidas.length > 0 && (
              <Alert color="yellow" role="status">
                {`El dictado tiene umbrales que este formulario no conoce y se conservan sin tocar: ${desconocidas.join(', ')}.`}
              </Alert>
            )}
            {(['Actividad y riesgo', 'Inactividad', 'Deserción', 'Frescura y corrección', 'Entregas', 'Saturación', 'Cadencia'] as const).map((grupo) => (
              <Stack key={grupo} gap="xs">
                <Text fw={600}>{grupo}</Text>
                <Group align="flex-start" gap="md">
                  {CAMPOS_UMBRALES.filter((c) => c.grupo === grupo).map((campo) => {
                    const valor = form[campo.clave];
                    const error = erroresUmbrales[campo.clave];
                    const porDefecto = Array.isArray(campo.porDefecto) ? campo.porDefecto.join(', ') : String(campo.porDefecto);
                    const descripcion = `${campo.ayuda} Valor por defecto: ${porDefecto}.`;
                    if (campo.tipo === 'tipos') {
                      return (
                        <MultiSelect
                          key={campo.clave}
                          label={campo.etiqueta}
                          description={descripcion}
                          data={[...TIPOS_CADENCIA_POSIBLES]}
                          value={Array.isArray(valor) ? valor : []}
                          error={error}
                          disabled={!puedeEscribir}
                          w={300}
                          onChange={(v) => {
                            setForm((f) => ({ ...f, [campo.clave]: v }));
                            setTocadas((t) => new Set(t).add(campo.clave));
                          }}
                        />
                      );
                    }
                    return (
                      <TextInput
                        key={campo.clave}
                        label={campo.etiqueta}
                        description={descripcion}
                        value={typeof valor === 'string' ? valor : ''}
                        error={error}
                        disabled={!puedeEscribir}
                        w={300}
                        inputMode="decimal"
                        onChange={(e) => {
                          const nuevo = e.currentTarget.value;
                          setForm((f) => ({ ...f, [campo.clave]: nuevo }));
                          setTocadas((t) => new Set(t).add(campo.clave));
                        }}
                      />
                    );
                  })}
                </Group>
              </Stack>
            ))}
            {puedeEscribir && (
              <Group>
                <Button
                  loading={guardando}
                  disabled={Object.keys(erroresUmbrales).length > 0 || !cambioUmbrales}
                  onClick={() => {
                    void guardarUmbrales();
                  }}
                >
                  Guardar umbrales
                </Button>
                <Button
                  variant="light"
                  onClick={() => {
                    setARestaurar(true);
                  }}
                >
                  Restaurar valores por defecto
                </Button>
              </Group>
            )}
            <Text size="xs" c="dimmed">
              Las alertas y los indicadores se recalculan en la próxima ingesta: no hay botón de recálculo.
            </Text>
          </Stack>
        </Tabs.Panel>
      </Tabs>

      <ModalConfirmar
        abierto={aCargar !== null}
        titulo="Reemplazar el contenido del editor"
        mensaje="El editor ya tiene texto: al cargar la plantilla se reemplaza. Podés descartar el cambio sin guardar."
        etiquetaConfirmar="Reemplazar"
        alConfirmar={() => {
          if (aCargar !== null) cargarPlantilla(aCargar);
        }}
        alCancelar={() => {
          setACargar(null);
        }}
      />
      <ModalConfirmar
        abierto={aRestaurar}
        titulo="Restaurar valores por defecto"
        mensaje="Todos los campos vuelven a los valores por defecto de la arquitectura. No se guarda hasta que pulses «Guardar umbrales»."
        etiquetaConfirmar="Restaurar"
        peligro
        alConfirmar={() => {
          setForm(formPorDefecto());
          setTocadas(new Set());
          setRestaurado(true);
          setARestaurar(false);
        }}
        alCancelar={() => {
          setARestaurar(false);
        }}
      />
    </Stack>
  );
}

// --- Panel de problemas -----------------------------------------------------------------------

function PanelDeProblemas({
  problemas,
  dictadoId,
  alIrALinea,
}: {
  problemas: ReturnType<typeof validarTextoDeReglas>['problemas'];
  dictadoId: string;
  alIrALinea: (linea: number) => void;
}) {
  if (problemas.length === 0) {
    return (
      <Text size="sm" c="dimmed" role="status">
        Sin problemas: las reglas son válidas.
      </Text>
    );
  }
  const errores = problemas.filter((p) => p.nivel === 'error').length;
  return (
    <Stack gap="xs" role="region" aria-label="Problemas de las reglas">
      <Text fw={600}>{`${String(errores)} errores y ${String(problemas.length - errores)} avisos`}</Text>
      <Table withTableBorder>
        <Table.Tbody>
          {problemas.map((p, i) => (
            <Table.Tr key={`${p.codigo}-${p.ruta}-${String(i)}`}>
              <Table.Td w={90}>
                <Badge color={p.nivel === 'error' ? 'red' : 'yellow'} variant="light">
                  {p.nivel === 'error' ? '■ Error' : '▲ Aviso'}
                </Badge>
              </Table.Td>
              <Table.Td>
                <Text size="sm">
                  <b>{p.codigo}</b> · {p.mensaje}
                </Text>
                {p.ruta !== '' && <Text size="xs" c="dimmed">{p.ruta}</Text>}
                {p.clave !== null && (
                  <Anchor component={Link} to={`/administracion/actividades?dictado=${dictadoId}`} size="xs">
                    Ir a la clasificación de actividades
                  </Anchor>
                )}
              </Table.Td>
              <Table.Td w={120}>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  onClick={() => {
                    alIrALinea(p.linea);
                  }}
                >
                  {`Línea ${String(p.linea)}`}
                </Button>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
}

// --- Probar -----------------------------------------------------------------------------------

function Probar({
  dictadoId,
  actividades,
  catalogo,
  texto,
  reglasGuardadas,
  habilitado,
  hayDatos,
  cargandoDatos,
}: {
  dictadoId: string;
  actividades: readonly Actividad[];
  catalogo: Catalogo;
  texto: string;
  reglasGuardadas: unknown;
  habilitado: boolean;
  hayDatos: boolean;
  cargandoDatos: boolean;
}) {
  const [probado, setProbado] = useState<string | null>(null);
  const detalle = useDetalleDictado(probado === null ? null : dictadoId);
  const resultados = useMemo(() => {
    if (probado === null || detalle.estado !== 'completo') return null;
    const nombre = (id: string): string => catalogo.comisionPorId.get(id)?.nombre ?? 'Comisión';
    const sobre = { inscripciones: detalle.filas.inscripciones, resultados: detalle.filas.resultados };
    const nuevas: ResultadoDePrueba = probarReglas(reglasDeTexto(probado), actividades, sobre, nombre);
    const guardadas: ResultadoDePrueba = probarReglas(reglasGuardadas, actividades, sobre, nombre);
    return { nuevas, guardadas };
  }, [probado, detalle.estado, detalle.filas, actividades, catalogo, reglasGuardadas]);

  const celda = (r: ResultadoDePrueba, comisionId: string, condicionId: string): string => {
    if (r.estado !== 'ok') return '—';
    const fila = comisionId === '' ? r.total : r.filas.find((f) => f.comisionId === comisionId);
    const c = fila?.porCondicion[condicionId];
    return c === undefined ? '—' : `${String(c.cumplen)} (${formatearPorcentaje(c.fraccion, { escala: 'fraccion', decimales: 0 })})`;
  };

  return (
    <Stack gap="xs">
      <Group>
        <Button
          variant="light"
          disabled={!habilitado}
          onClick={() => {
            setProbado(texto);
          }}
        >
          Probar con los datos del dictado
        </Button>
        {!hayDatos && !cargandoDatos && <Text size="sm" c="dimmed">Este dictado no tiene datos todavía.</Text>}
        {hayDatos && !habilitado && <Text size="sm" c="dimmed">Corregí los errores para poder probar.</Text>}
        <Text size="xs" c="dimmed">No escribe nada: evalúa en tu navegador y muestra solo cantidades por comisión.</Text>
      </Group>
      {probado !== null && detalle.estado !== 'completo' && detalle.estado !== 'error' && detalle.estado !== 'incompleto' && <Cargando etiqueta="Evaluando las reglas" />}
      {probado !== null && (detalle.estado === 'error' || detalle.estado === 'incompleto') && (
        <EstadoError error={detalle.error} alReintentar={detalle.reintentar} />
      )}
      {resultados !== null && resultados.nuevas.estado === 'ok' && (
        <Table withTableBorder aria-label="Alumnos que cumplen cada condición, por comisión">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Comisión</Table.Th>
              <Table.Th>Alumnos activos</Table.Th>
              {resultados.nuevas.condiciones.map((c) => (
                <Table.Th key={c.id}>{c.nombre}</Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {[...resultados.nuevas.filas, resultados.nuevas.total].map((fila) => (
              <Table.Tr key={fila.comisionId === '' ? 'total' : fila.comisionId}>
                <Table.Td>{fila.nombre}</Table.Td>
                <Table.Td>{fila.alumnos}</Table.Td>
                {resultados.nuevas.estado === 'ok' &&
                  resultados.nuevas.condiciones.map((c) => (
                    <Table.Td key={c.id}>
                      <div>{`Con estas reglas: ${celda(resultados.nuevas, fila.comisionId, c.id)}`}</div>
                      <Text size="xs" c="dimmed">{`Guardadas: ${celda(resultados.guardadas, fila.comisionId, c.id)}`}</Text>
                    </Table.Td>
                  ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      {resultados !== null && resultados.nuevas.estado === 'sin_reglas' && <Text size="sm">Sin reglas que probar.</Text>}
      {resultados !== null && resultados.nuevas.estado === 'invalidas' && (
        <Alert color="red" role="alert">Las reglas tienen errores: no se pueden probar.</Alert>
      )}
    </Stack>
  );
}

// --- Copiar de otro dictado -------------------------------------------------------------------

function CopiarDeOtroDictado({
  catalogo,
  dictadoId,
  textoActual,
  umbralesActuales,
  puedeEscribir,
  alAplicar,
}: {
  catalogo: Catalogo;
  dictadoId: string;
  textoActual: string;
  umbralesActuales: Record<string, unknown>;
  puedeEscribir: boolean;
  alAplicar: (reglas: unknown, umbrales: Record<string, unknown>) => void;
}) {
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  const hermanos = useMemo(
    () => opcionesDeDictado(catalogo, dictadoId).filter((o) => catalogo.dictadoPorId.get(o.value)?.materia_id === dictado?.materia_id),
    [catalogo, dictadoId, dictado?.materia_id],
  );
  const [origenId, setOrigenId] = useState<string | null>(null);
  const origen = useDictadoLeido(origenId);
  if (!puedeEscribir || hermanos.length === 0) return null;
  const leido = origen.data === undefined || origen.data === null ? null : aDictadoLeido(origen.data);
  return (
    <Stack gap="xs" p="sm" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 4 }}>
      <Text fw={600}>Copiar de otro dictado de la misma materia</Text>
      <Select label="Dictado de origen" placeholder="Elegí un dictado" data={hermanos} value={origenId} onChange={setOrigenId} searchable clearable w={320} />
      {origenId !== null && origen.isPending && <Cargando etiqueta="Cargando el dictado de origen" />}
      {leido !== null && (
        <>
          <Text size="sm" fw={600}>Reglas (actuales → origen)</Text>
          <Diferencias etiqueta="Diferencias de reglas" lineas={diferenciasLineaALinea(textoActual, textoDeReglas(leido.reglas))} />
          <Text size="sm" fw={600}>Umbrales (actuales → origen)</Text>
          <Diferencias
            etiqueta="Diferencias de umbrales"
            lineas={diferenciasLineaALinea(JSON.stringify(umbralesActuales, null, 2), JSON.stringify(leido.umbrales, null, 2))}
          />
          <Group>
            <Button
              variant="light"
              onClick={() => {
                alAplicar(leido.reglas, leido.umbrales);
              }}
            >
              Aplicar al editor (sin guardar)
            </Button>
          </Group>
        </>
      )}
    </Stack>
  );
}
