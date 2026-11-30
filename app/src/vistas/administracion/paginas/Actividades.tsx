import { Alert, Badge, Button, Checkbox, Drawer, Group, Modal, MultiSelect, Select, SegmentedControl, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useCatalogo } from '../../../datos/consultas';
import type { Catalogo } from '../../../datos/consultas';
import type { Actividad } from '../../../datos/tipos';
import { useFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio, formatearFechaHora, TablaDatos } from '../../../ui';
import type { ColumnaTabla, ControlTabla } from '../../../ui';
import { Aviso } from '../componentes/Aviso';
import type { MensajeDeAviso } from '../componentes/Aviso';
import { SelectorDeDictado } from '../componentes/SelectorDeDictado';
import { aplicarCambioMasivo, aplicarPorFila, cambioPorFila, conflictosDeClaves, guardarClasificacion } from '../datos/clasificacion';
import type { CambioMasivo, ResultadoPorFila } from '../datos/clasificacion';
import { useActividadesDelDictado } from '../datos/consultas';
import { opcionesDeDictado } from '../datos/etiquetas';
import { useEscritura } from '../datos/useEscritura';
import type { ContextoDeEscritura } from '../datos/useEscritura';
import { clasificacionDe, etiquetasDeEscala, planearCopia, usosDeClave, validarClave } from '../validacion/clasificacion';
import type { Clasificacion } from '../validacion/clasificacion';
import { sugerirClave } from '../validacion/sugeridor';

const TIPOS: readonly { value: Actividad['tipo']; label: string }[] = [
  { value: 'tp', label: 'Trabajo práctico' },
  { value: 'parcial', label: 'Parcial' },
  { value: 'recuperatorio', label: 'Recuperatorio' },
  { value: 'tpi', label: 'Trabajo integrador' },
  { value: 'cierre_unidad', label: 'Cierre de unidad' },
  { value: 'cuestionario', label: 'Cuestionario' },
  { value: 'otro', label: 'Otro' },
];

type Vista = 'todas' | 'sin_clasificar' | 'excluidas';

function estadoDe(a: Actividad): 'sin clasificar' | 'excluida' | 'incluida' {
  if (!a.clasificada) return 'sin clasificar';
  return a.incluida ? 'incluida' : 'excluida';
}

/** Atenúa el contenido de una fila excluida o sin clasificar. */
function Atenuada({ actividad, children }: { actividad: Actividad; children: React.ReactNode }) {
  const atenuar = !actividad.incluida;
  return <span style={atenuar ? { opacity: 0.6 } : undefined}>{children}</span>;
}

function resumenDeFallo(r: Exclude<ResultadoPorFila, { estado: 'aplicado' }>): string {
  if (r.estado === 'revertido') {
    return `Falló «${r.fallo.titulo}»: ${r.fallo.mensaje}. Se restauraron ${String(r.restauradas)} actividades a su valor anterior y no cambió nada.`;
  }
  return `Falló «${r.fallo.titulo}»: ${r.fallo.mensaje}. No se pudieron restaurar: ${r.sinRestaurar.map((s) => `«${s.titulo}»`).join(', ')}. Volvé a cargar la página y revisá esas actividades.`;
}

export default function ActividadesPagina() {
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
    return <EstadoVacio titulo="No hay dictados en tu alcance" descripcion="Cuando haya un dictado cargado vas a poder clasificar sus actividades." />;
  }
  return <ContenidoDeActividades catalogo={catalogo.data} />;
}

function ContenidoDeActividades({ catalogo }: { catalogo: Catalogo }) {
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
  const cambiarDictado = (id: string | null): void => {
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
          Clasificación de actividades
        </Title>
        <Text size="sm" c="dimmed">
          Las actividades las crea la ingesta desde Moodle; acá se les da una clave, un tipo y los criterios de aprobación para que las reglas y las vistas las reconozcan.
        </Text>
      </Stack>
      <SelectorDeDictado catalogo={catalogo} valor={dictadoId} alCambiar={cambiarDictado} />
      {dictadoId !== null && <TablaDelDictado key={dictadoId} catalogo={catalogo} dictadoId={dictadoId} />}
    </Stack>
  );
}

function TablaDelDictado({ catalogo, dictadoId }: { catalogo: Catalogo; dictadoId: string }) {
  const consulta = useActividadesDelDictado(dictadoId);
  if (consulta.isPending) return <Cargando etiqueta="Cargando las actividades" lineas={5} />;
  if (consulta.isError) {
    return (
      <EstadoError
        error={consulta.error}
        alReintentar={() => {
          void consulta.refetch();
        }}
      />
    );
  }
  if (consulta.data.length === 0) {
    return (
      <EstadoVacio
        titulo="Este dictado todavía no tiene actividades"
        descripcion="Las actividades llegan con el primer relevamiento de la skill. Después vas a poder clasificarlas acá."
      />
    );
  }
  return <Clasificador catalogo={catalogo} dictadoId={dictadoId} actividades={consulta.data} />;
}

interface PropsClasificador {
  catalogo: Catalogo;
  dictadoId: string;
  actividades: Actividad[];
}

function Clasificador({ catalogo, dictadoId, actividades }: PropsClasificador) {
  const { puede } = useSesion();
  const ctx = useEscritura();
  const puedeEditar = puede('catalogo_escribir');
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  const [vista, setVista] = useState<Vista>('todas');
  const [modulo, setModulo] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const ultimoClic = useRef<string | null>(null);
  const control = useRef<ControlTabla<Actividad>>(null);
  const [mensaje, setMensaje] = useState<MensajeDeAviso | null>(null);
  const [editando, setEditando] = useState<Actividad | null>(null);
  const [masivo, setMasivo] = useState(false);
  const [sugiriendo, setSugiriendo] = useState(false);
  const [copiando, setCopiando] = useState(false);

  const sinClasificar = actividades.filter((a) => !a.clasificada).length;
  const sugerencias = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const a of actividades) {
      if (a.clave !== null) continue;
      const clave = sugerirClave(a.titulo);
      if (clave !== null) mapa.set(a.id, clave);
    }
    return mapa;
  }, [actividades]);

  const modulos = useMemo(() => [...new Set(actividades.map((a) => a.modulo))].sort(), [actividades]);
  const filas = useMemo(
    () =>
      actividades.filter((a) => {
        if (vista === 'sin_clasificar' && a.clasificada) return false;
        if (vista === 'excluidas' && (!a.clasificada || a.incluida)) return false;
        return modulo === null || a.modulo === modulo;
      }),
    [actividades, vista, modulo],
  );

  const alternarSeleccion = (a: Actividad, rango: boolean): void => {
    setSeleccion((previa) => {
      const siguiente = new Set(previa);
      const visibles = control.current?.obtenerFilas() ?? filas;
      const marcar = !previa.has(a.id);
      if (rango && ultimoClic.current !== null) {
        const desde = visibles.findIndex((f) => f.id === ultimoClic.current);
        const hasta = visibles.findIndex((f) => f.id === a.id);
        if (desde >= 0 && hasta >= 0) {
          for (const f of visibles.slice(Math.min(desde, hasta), Math.max(desde, hasta) + 1)) {
            if (marcar) siguiente.add(f.id);
            else siguiente.delete(f.id);
          }
          return siguiente;
        }
      }
      if (marcar) siguiente.add(a.id);
      else siguiente.delete(a.id);
      return siguiente;
    });
    ultimoClic.current = a.id;
  };

  const columnas = useMemo<ColumnaTabla<Actividad>[]>(() => {
    const cols: ColumnaTabla<Actividad>[] = [];
    if (puedeEditar) {
      cols.push({
        id: 'seleccion',
        titulo: 'Sel.',
        valor: (a) => (seleccion.has(a.id) ? 'sí' : 'no'),
        filtrable: false,
        ordenable: false,
        ancho: 60,
        render: (a) => (
          <Checkbox
            aria-label={`Seleccionar ${a.titulo}`}
            checked={seleccion.has(a.id)}
            onChange={() => undefined}
            onClick={(e) => {
              alternarSeleccion(a, e.shiftKey);
            }}
          />
        ),
      });
    }
    cols.push(
      { id: 'cmid', titulo: 'cmid', valor: (a) => a.cmid, tipo: 'numero', ancho: 80 },
      { id: 'modulo', titulo: 'Módulo', valor: (a) => a.modulo, ancho: 90 },
      { id: 'titulo', titulo: 'Título', valor: (a) => a.titulo, ancho: 240, render: (a) => <Atenuada actividad={a}>{a.titulo}</Atenuada> },
      { id: 'seccion', titulo: 'Sección', valor: (a) => a.seccion, ancho: 140 },
      { id: 'vence', titulo: 'Vence', valor: (a) => a.vence, tipo: 'fecha', formato: (v) => (typeof v === 'string' ? formatearFechaHora(v) : '—'), ancho: 140 },
      {
        id: 'clave',
        titulo: 'Clave',
        valor: (a) => a.clave,
        ancho: 130,
        render: (a) =>
          a.clave !== null ? (
            <Atenuada actividad={a}>{a.clave}</Atenuada>
          ) : sugerencias.has(a.id) ? (
            <Text size="xs" c="dimmed" fs="italic">{`sugerida: ${sugerencias.get(a.id) ?? ''}`}</Text>
          ) : (
            '—'
          ),
      },
      { id: 'tipo', titulo: 'Tipo', valor: (a) => a.tipo, ancho: 120, render: (a) => <Atenuada actividad={a}>{a.tipo}</Atenuada> },
      { id: 'obligatoria', titulo: 'Obligatoria', valor: (a) => (a.obligatoria ? 'sí' : 'no'), ancho: 100 },
      { id: 'aprobacion_min', titulo: 'Aprob. mín.', valor: (a) => a.aprobacion_min, tipo: 'numero', ancho: 100, formato: (v, a) => (v === null ? (a.aprobacion_etiquetas === null ? '—' : a.aprobacion_etiquetas.join(', ')) : String(v)) },
      { id: 'incluida', titulo: 'Incluida', valor: (a) => (a.incluida ? 'sí' : 'no'), ancho: 90 },
      {
        id: 'estado',
        titulo: 'Estado',
        valor: (a) => estadoDe(a),
        ancho: 120,
        render: (a) => {
          const estado = estadoDe(a);
          return (
            <Badge variant="light" color={estado === 'incluida' ? 'green' : estado === 'excluida' ? 'gray' : 'yellow'}>
              {estado}
            </Badge>
          );
        },
      },
    );
    if (puedeEditar) {
      cols.push({
        id: 'acciones',
        titulo: 'Acciones',
        valor: () => null,
        filtrable: false,
        ordenable: false,
        ancho: 90,
        render: (a) => (
          <Button
            size="compact-xs"
            variant="light"
            aria-label={`Editar ${a.titulo}`}
            onClick={() => {
              setEditando(a);
            }}
          >
            Editar
          </Button>
        ),
      });
    }
    return cols;
    // `alternarSeleccion` lee la selección más reciente por el estado funcional.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puedeEditar, seleccion, sugerencias]);

  const nombreDictado = dictado?.nombre_curso ?? 'dictado';
  const registrar = async (texto: string): Promise<string> => {
    const r = await ctx.bitacora('dictado', dictadoId, `Clasificación: ${texto}`);
    return r.ok ? '' : ` (la entrada de bitácora no se pudo registrar: ${r.mensaje})`;
  };
  const refrescar = (): void => {
    ctx.invalidarActividades(dictadoId);
  };

  return (
    <Stack gap="sm">
      <Aviso
        mensaje={mensaje}
        alCerrar={() => {
          setMensaje(null);
        }}
      />
      <Group justify="space-between" align="flex-end">
        <Group gap="xs">
          <Badge color={sinClasificar > 0 ? 'yellow' : 'green'} size="lg" variant="light">
            {sinClasificar === 0 ? 'Todo clasificado' : `${String(sinClasificar)} sin clasificar`}
          </Badge>
          <SegmentedControl
            aria-label="Mostrar actividades"
            value={vista}
            onChange={(v) => {
              setVista(v);
            }}
            data={[
              { value: 'todas', label: 'Todas' },
              { value: 'sin_clasificar', label: 'Sin clasificar' },
              { value: 'excluidas', label: 'Excluidas' },
            ]}
          />
          <Select
            aria-label="Módulo"
            placeholder="Todos los módulos"
            data={modulos}
            value={modulo}
            onChange={setModulo}
            clearable
            w={180}
          />
        </Group>
        {puedeEditar && (
          <Group gap="xs">
            <Button
              variant="light"
              disabled={sugerencias.size === 0}
              onClick={() => {
                setSugiriendo(true);
              }}
            >
              {`Aceptar sugerencias (${String(sugerencias.size)})`}
            </Button>
            <Button
              variant="light"
              onClick={() => {
                setCopiando(true);
              }}
            >
              Copiar clasificación de otro dictado
            </Button>
          </Group>
        )}
      </Group>
      {!puedeEditar && (
        <Alert color="gray" variant="light" role="note">
          Tu rol puede ver las actividades pero no clasificarlas.
        </Alert>
      )}
      {puedeEditar && (
        <Group gap="xs">
          <Button
            size="xs"
            variant="default"
            onClick={() => {
              setSeleccion(new Set((control.current?.obtenerFilas() ?? filas).map((a) => a.id)));
            }}
          >
            Seleccionar filtradas
          </Button>
          <Button
            size="xs"
            variant="default"
            disabled={seleccion.size === 0}
            onClick={() => {
              setSeleccion(new Set());
            }}
          >
            Quitar selección
          </Button>
          <Button
            size="xs"
            disabled={seleccion.size === 0}
            onClick={() => {
              setMasivo(true);
            }}
          >
            {`Editar ${String(seleccion.size)} seleccionadas`}
          </Button>
        </Group>
      )}
      <TablaDatos
        ref={control}
        etiqueta={`Actividades de ${nombreDictado}`}
        columnas={columnas}
        filas={filas}
        idFila={(a) => a.id}
        alto={420}
        vacio={<Text size="sm">Ninguna actividad coincide con el filtro.</Text>}
      />

      {editando !== null && (
        <EdicionDeActividad
          key={editando.id}
          actividad={editando}
          actividades={actividades}
          reglas={dictado?.reglas}
          sugerida={sugerencias.get(editando.id) ?? null}
          ctx={ctx}
          alCerrar={() => {
            setEditando(null);
          }}
          alGuardar={async (resumen) => {
            const nota = await registrar(resumen);
            refrescar();
            setEditando(null);
            setMensaje({ tipo: 'ok', texto: `Clasificación guardada.${nota}` });
          }}
        />
      )}

      {masivo && (
        <EdicionMasiva
          filas={actividades.filter((a) => seleccion.has(a.id))}
          alCerrar={() => {
            setMasivo(false);
          }}
          alAplicar={async (cambio, etiqueta) => {
            const ids = [...seleccion];
            const resultado = await aplicarCambioMasivo(ctx.cliente, ids, cambio);
            setMasivo(false);
            if (!resultado.ok) {
              setMensaje({ tipo: 'error', texto: `No se aplicó ningún cambio: ${resultado.mensaje}` });
              return;
            }
            const nota = await registrar(`${String(ids.length)} actividades cambiadas (${etiqueta})`);
            refrescar();
            setSeleccion(new Set());
            setMensaje({ tipo: 'ok', texto: `Se actualizaron ${String(ids.length)} actividades y quedaron clasificadas.${nota}` });
          }}
        />
      )}

      {sugiriendo && (
        <AceptarSugerencias
          actividades={actividades}
          sugerencias={sugerencias}
          alCerrar={() => {
            setSugiriendo(false);
          }}
          alAplicar={async (cambios, omitidas) => {
            const resultado = await aplicarPorFila(ctx.cliente, cambios);
            setSugiriendo(false);
            if (resultado.estado !== 'aplicado') {
              setMensaje({ tipo: 'error', texto: resumenDeFallo(resultado) });
              refrescar();
              return;
            }
            const nota = await registrar(`${String(cambios.length)} claves sugeridas aceptadas`);
            refrescar();
            setMensaje({
              tipo: omitidas.length === 0 ? 'ok' : 'aviso',
              texto: `Se asignaron ${String(cambios.length)} claves.${omitidas.length === 0 ? '' : ` Quedaron sin cambios por conflicto: ${omitidas.join('; ')}.`}${nota}`,
            });
          }}
        />
      )}

      {copiando && (
        <CopiarClasificacion
          catalogo={catalogo}
          dictadoId={dictadoId}
          actividades={actividades}
          alCerrar={() => {
            setCopiando(false);
          }}
          alAplicar={async (cambios, origenEtiqueta, omitidas) => {
            const resultado = await aplicarPorFila(ctx.cliente, cambios);
            setCopiando(false);
            if (resultado.estado !== 'aplicado') {
              setMensaje({ tipo: 'error', texto: resumenDeFallo(resultado) });
              refrescar();
              return;
            }
            const nota = await registrar(`copiada de ${origenEtiqueta} (${String(cambios.length)} actividades)`);
            refrescar();
            setMensaje({
              tipo: omitidas.length === 0 ? 'ok' : 'aviso',
              texto: `Se copió la clasificación de ${String(cambios.length)} actividades.${omitidas.length === 0 ? '' : ` Quedaron sin cambios: ${omitidas.join('; ')}.`}${nota}`,
            });
          }}
        />
      )}
      <Text size="xs" c="dimmed">
        Para editar las reglas que usan estas claves, andá a{' '}
        <Link to={`/administracion/reglas?dictado=${dictadoId}`}>Reglas y umbrales</Link>.
      </Text>
    </Stack>
  );
}

// --- Edición de una actividad -----------------------------------------------------------------

function EdicionDeActividad({
  actividad,
  actividades,
  reglas,
  sugerida,
  ctx,
  alCerrar,
  alGuardar,
}: {
  actividad: Actividad;
  actividades: readonly Actividad[];
  reglas: unknown;
  sugerida: string | null;
  ctx: ContextoDeEscritura;
  alCerrar: () => void;
  alGuardar: (resumen: string) => Promise<void>;
}) {
  const etiquetas = etiquetasDeEscala(actividad.escala);
  const [clave, setClave] = useState(actividad.clave ?? '');
  const [tipo, setTipo] = useState<Actividad['tipo']>(actividad.tipo);
  const [obligatoria, setObligatoria] = useState(actividad.obligatoria);
  const [minimo, setMinimo] = useState(actividad.aprobacion_min === null ? '' : String(actividad.aprobacion_min));
  const [aprobadas, setAprobadas] = useState<string[]>(actividad.aprobacion_etiquetas ?? []);
  const [incluida, setIncluida] = useState(actividad.incluida);
  const [error, setError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string[] | null>(null);
  const [enviando, setEnviando] = useState(false);

  const errorDeClave = validarClave(clave.trim() === '' ? null : clave.trim(), actividades, actividad.id);
  const errorDeMinimo = minimo.trim() !== '' && !(Number.isFinite(Number(minimo.replace(',', '.'))) && Number(minimo.replace(',', '.')) >= 0) ? 'Ingresá un número mayor o igual que 0' : null;

  const guardar = async (): Promise<void> => {
    setEnviando(true);
    setError(null);
    const nueva: Clasificacion = {
      clave: clave.trim() === '' ? null : clave.trim(),
      tipo,
      obligatoria,
      aprobacion_min: minimo.trim() === '' ? null : Number(minimo.replace(',', '.')),
      aprobacion_etiquetas: etiquetas === null || aprobadas.length === 0 ? null : aprobadas,
      incluida,
    };
    const resultado = await guardarClasificacion(ctx.cliente, actividad.id, nueva);
    setEnviando(false);
    if (!resultado.ok) {
      setError(resultado.mensaje);
      return;
    }
    await alGuardar(`«${actividad.titulo}» ${nueva.clave === null ? 'sin clave' : `con clave ${nueva.clave}`}, tipo ${nueva.tipo}${nueva.incluida ? '' : ', excluida'}`);
  };

  const intentar = (): void => {
    if (errorDeClave !== null || errorDeMinimo !== null) return;
    const anterior = actividad.clave;
    const nueva = clave.trim() === '' ? null : clave.trim();
    if (anterior !== null && anterior !== nueva) {
      const usos = usosDeClave(reglas, anterior);
      if (usos.length > 0) {
        setConfirmar(usos.map((u) => u.texto));
        return;
      }
    }
    void guardar();
  };

  return (
    <Drawer opened onClose={alCerrar} position="right" title={`Clasificar: ${actividad.titulo}`} transitionProps={{ duration: 0 }}>
      <Stack gap="sm">
        <TextInput
          label="Clave"
          description="Minúsculas, números y guion bajo; única dentro del dictado"
          value={clave}
          error={errorDeClave}
          onChange={(e) => {
            setClave(e.currentTarget.value);
          }}
        />
        {sugerida !== null && clave.trim() === '' && (
          <Button
            variant="subtle"
            size="xs"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => {
              setClave(sugerida);
            }}
          >
            {`Usar la sugerencia: ${sugerida}`}
          </Button>
        )}
        <Select
          label="Tipo"
          data={TIPOS.map((t) => ({ value: t.value, label: t.label }))}
          value={tipo}
          allowDeselect={false}
          onChange={(v) => {
            if (v !== null) setTipo(v);
          }}
        />
        <Switch
          label="Obligatoria"
          checked={obligatoria}
          onChange={(e) => {
            setObligatoria(e.currentTarget.checked);
          }}
        />
        <TextInput
          label="Aprobación mínima"
          description={actividad.nota_max === null ? 'En los mismos puntos que la nota' : `En los mismos puntos que la nota (máximo ${String(actividad.nota_max)})`}
          value={minimo}
          error={errorDeMinimo}
          onChange={(e) => {
            setMinimo(e.currentTarget.value);
          }}
        />
        {etiquetas !== null && (
          <MultiSelect
            label="Etiquetas que cuentan como aprobado"
            description="Valores de la escala de la actividad"
            data={etiquetas}
            value={aprobadas}
            onChange={setAprobadas}
          />
        )}
        <Switch
          label="Incluida en gráficos, porcentajes, planificación y reglas"
          checked={incluida}
          onChange={(e) => {
            setIncluida(e.currentTarget.checked);
          }}
        />
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button loading={enviando} disabled={errorDeClave !== null || errorDeMinimo !== null} onClick={intentar}>
            Guardar clasificación
          </Button>
        </Group>
      </Stack>
      <Modal opened={confirmar !== null} onClose={() => { setConfirmar(null); }} title="Esta clave está en uso" transitionProps={{ duration: 0 }} centered>
        <Stack>
          {(confirmar ?? []).map((texto) => (
            <Text key={texto}>{texto}</Text>
          ))}
          <Text size="sm" c="dimmed">
            Si continuás, las reglas quedarán con un aviso de clave desconocida hasta que las corrijas.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => { setConfirmar(null); }}>
              Cancelar
            </Button>
            <Button
              color="red"
              onClick={() => {
                setConfirmar(null);
                void guardar();
              }}
            >
              Continuar
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Drawer>
  );
}

// --- Edición masiva ----------------------------------------------------------------------------

type CampoMasivo = 'tipo' | 'obligatoria' | 'aprobacion_min' | 'incluida';

function EdicionMasiva({
  filas,
  alCerrar,
  alAplicar,
}: {
  filas: readonly Actividad[];
  alCerrar: () => void;
  alAplicar: (cambio: CambioMasivo, etiqueta: string) => Promise<void>;
}) {
  const [campo, setCampo] = useState<CampoMasivo>('tipo');
  const [tipo, setTipo] = useState<Actividad['tipo']>('tp');
  const [si, setSi] = useState<'si' | 'no'>('si');
  const [minimo, setMinimo] = useState('60');
  const [enviando, setEnviando] = useState(false);

  const valorMinimo = Number(minimo.replace(',', '.'));
  const minimoInvalido = campo === 'aprobacion_min' && (minimo.trim() === '' || !Number.isFinite(valorMinimo) || valorMinimo < 0);
  const cambio: CambioMasivo =
    campo === 'tipo' ? { tipo } : campo === 'aprobacion_min' ? { aprobacion_min: valorMinimo } : campo === 'obligatoria' ? { obligatoria: si === 'si' } : { incluida: si === 'si' };
  const etiqueta = campo === 'tipo' ? `tipo ${tipo}` : campo === 'aprobacion_min' ? `aprobación mínima ${minimo}` : campo === 'obligatoria' ? `obligatoria ${si === 'si' ? 'sí' : 'no'}` : `incluida ${si === 'si' ? 'sí' : 'no'}`;
  const nombreDelCampo = campo === 'tipo' ? 'tipo' : campo === 'aprobacion_min' ? 'aprobación mínima' : campo === 'obligatoria' ? 'obligatoriedad' : 'inclusión';

  return (
    <Modal opened onClose={alCerrar} title="Edición masiva" transitionProps={{ duration: 0 }} size="lg">
      <Stack>
        <Select
          label="Campo a cambiar"
          data={[
            { value: 'tipo', label: 'Tipo' },
            { value: 'obligatoria', label: 'Obligatoria' },
            { value: 'aprobacion_min', label: 'Aprobación mínima' },
            { value: 'incluida', label: 'Incluida' },
          ]}
          value={campo}
          allowDeselect={false}
          onChange={(v) => {
            if (v !== null) setCampo(v);
          }}
        />
        {campo === 'tipo' && (
          <Select
            label="Nuevo tipo"
            data={TIPOS.map((t) => ({ value: t.value, label: t.label }))}
            value={tipo}
            allowDeselect={false}
            onChange={(v) => {
              if (v !== null) setTipo(v);
            }}
          />
        )}
        {(campo === 'obligatoria' || campo === 'incluida') && (
          <SegmentedControl
            aria-label="Nuevo valor"
            value={si}
            onChange={(v) => {
              setSi(v);
            }}
            data={[
              { value: 'si', label: 'Sí' },
              { value: 'no', label: 'No' },
            ]}
          />
        )}
        {campo === 'aprobacion_min' && (
          <TextInput
            label="Aprobación mínima"
            value={minimo}
            error={minimoInvalido ? 'Ingresá un número mayor o igual que 0' : null}
            onChange={(e) => {
              setMinimo(e.currentTarget.value);
            }}
          />
        )}
        <Alert color="blue" variant="light" role="status">
          {`${String(filas.length)} actividades cambiarán de ${nombreDelCampo}. Todas quedarán clasificadas y el cambio se aplica completo o no se aplica.`}
        </Alert>
        <Table withTableBorder aria-label="Actividades afectadas">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Título</Table.Th>
              <Table.Th>Valor actual</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {filas.slice(0, 12).map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>{a.titulo}</Table.Td>
                <Table.Td>{campo === 'tipo' ? a.tipo : campo === 'aprobacion_min' ? (a.aprobacion_min ?? '—') : campo === 'obligatoria' ? (a.obligatoria ? 'sí' : 'no') : a.incluida ? 'sí' : 'no'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {filas.length > 12 && <Text size="xs" c="dimmed">{`…y ${String(filas.length - 12)} más`}</Text>}
        <Group justify="flex-end">
          <Button variant="default" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button
            loading={enviando}
            disabled={minimoInvalido || filas.length === 0}
            onClick={() => {
              setEnviando(true);
              void alAplicar(cambio, etiqueta).finally(() => {
                setEnviando(false);
              });
            }}
          >
            {`Aplicar a ${String(filas.length)} actividades`}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// --- Aceptar sugerencias ------------------------------------------------------------------------

function AceptarSugerencias({
  actividades,
  sugerencias,
  alCerrar,
  alAplicar,
}: {
  actividades: readonly Actividad[];
  sugerencias: ReadonlyMap<string, string>;
  alCerrar: () => void;
  alAplicar: (cambios: ReturnType<typeof cambioPorFila>[], omitidas: string[]) => Promise<void>;
}) {
  const [enviando, setEnviando] = useState(false);
  const conflictos = useMemo(() => conflictosDeClaves(actividades, new Map(sugerencias)), [actividades, sugerencias]);
  const candidatas = actividades.filter((a) => sugerencias.has(a.id));
  const aplicables = candidatas.filter((a) => !conflictos.has(a.id));
  return (
    <Modal opened onClose={alCerrar} title="Aceptar sugerencias de clave" transitionProps={{ duration: 0 }} size="lg">
      <Stack>
        <Text size="sm">
          Las sugerencias salen del título de cada actividad. Las que tienen conflicto con otra clave quedan sin cambios.
        </Text>
        <Table withTableBorder aria-label="Sugerencias de clave">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Actividad</Table.Th>
              <Table.Th>Clave sugerida</Table.Th>
              <Table.Th>Estado</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {candidatas.map((a) => (
              <Table.Tr key={a.id}>
                <Table.Td>{a.titulo}</Table.Td>
                <Table.Td>{sugerencias.get(a.id)}</Table.Td>
                <Table.Td>{conflictos.get(a.id) ?? 'Sin conflicto'}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        <Group justify="flex-end">
          <Button variant="default" onClick={alCerrar}>
            Cancelar
          </Button>
          <Button
            loading={enviando}
            disabled={aplicables.length === 0}
            onClick={() => {
              setEnviando(true);
              const cambios = aplicables.map((a) => cambioPorFila(a, { ...clasificacionDe(a), clave: sugerencias.get(a.id) ?? null }));
              const omitidas = candidatas.filter((a) => conflictos.has(a.id)).map((a) => `«${a.titulo}»`);
              void alAplicar(cambios, omitidas).finally(() => {
                setEnviando(false);
              });
            }}
          >
            {`Asignar ${String(aplicables.length)} claves`}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// --- Copiar la clasificación de otro dictado ------------------------------------------------

function CopiarClasificacion({
  catalogo,
  dictadoId,
  actividades,
  alCerrar,
  alAplicar,
}: {
  catalogo: Catalogo;
  dictadoId: string;
  actividades: readonly Actividad[];
  alCerrar: () => void;
  alAplicar: (cambios: ReturnType<typeof cambioPorFila>[], origenEtiqueta: string, omitidas: string[]) => Promise<void>;
}) {
  const dictado = catalogo.dictadoPorId.get(dictadoId);
  const hermanos = useMemo(
    () => opcionesDeDictado(catalogo, dictadoId).filter((o) => catalogo.dictadoPorId.get(o.value)?.materia_id === dictado?.materia_id),
    [catalogo, dictadoId, dictado?.materia_id],
  );
  const [origenId, setOrigenId] = useState<string | null>(null);
  const origen = useActividadesDelDictado(origenId);
  const [elegidas, setElegidas] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  const pendientes = useMemo(() => actividades.filter((a) => !a.clasificada), [actividades]);
  const plan = useMemo(() => (origen.data === undefined ? null : planearCopia(origen.data, pendientes)), [origen.data, pendientes]);

  const armarCambios = (): { cambios: ReturnType<typeof cambioPorFila>[]; omitidas: string[] } => {
    if (plan === null) return { cambios: [], omitidas: [] };
    const propuestas: { destino: Actividad; origen: Actividad }[] = plan.parejas.map((p) => ({ destino: p.destino, origen: p.origen }));
    for (const duda of plan.dudas) {
      const id = elegidas[duda.destino.id];
      const o = duda.candidatas.find((c) => c.id === id);
      if (o !== undefined) propuestas.push({ destino: duda.destino, origen: o });
    }
    const claves = new Map<string, string | null>(propuestas.map((p) => [p.destino.id, p.origen.clave]));
    const conflictos = conflictosDeClaves(actividades, claves);
    const omitidas = propuestas.filter((p) => conflictos.has(p.destino.id)).map((p) => `«${p.destino.titulo}» (${conflictos.get(p.destino.id) ?? ''})`);
    const cambios = propuestas
      .filter((p) => !conflictos.has(p.destino.id))
      .map((p) => cambioPorFila(p.destino, { ...clasificacionDe(p.origen) }));
    return { cambios, omitidas };
  };
  const { cambios, omitidas } = armarCambios();

  return (
    <Drawer opened onClose={alCerrar} position="right" size="xl" title="Copiar clasificación de otro dictado" transitionProps={{ duration: 0 }}>
      <Stack>
        {hermanos.length === 0 ? (
          <Alert color="blue" role="status">
            No hay otro dictado de la misma materia desde el cual copiar.
          </Alert>
        ) : (
          <Select label="Copiar desde" placeholder="Elegí un dictado de la misma materia" data={hermanos} value={origenId} onChange={setOrigenId} searchable />
        )}
        {origenId !== null && origen.isPending && <Cargando etiqueta="Cargando el dictado de origen" />}
        {origenId !== null && origen.isError && <EstadoError error={origen.error} />}
        {plan !== null && (
          <>
            <Text size="sm">
              {`${String(plan.parejas.length)} con pareja exacta, ${String(plan.dudas.length)} dudosas y ${String(plan.sinPareja.length)} sin pareja. Solo se completan las actividades sin clasificar de este dictado.`}
            </Text>
            <Table withTableBorder aria-label="Vista previa de la copia">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Actividad de este dictado</Table.Th>
                  <Table.Th>Pareja en el origen</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {plan.parejas.map((p) => (
                  <Table.Tr key={p.destino.id}>
                    <Table.Td>{p.destino.titulo}</Table.Td>
                    <Table.Td>{`${p.origen.titulo} (${p.por === 'clave' ? 'misma clave' : 'mismo título'}) → ${p.origen.clave ?? 'sin clave'}`}</Table.Td>
                  </Table.Tr>
                ))}
                {plan.dudas.map((d) => (
                  <Table.Tr key={d.destino.id}>
                    <Table.Td>{d.destino.titulo}</Table.Td>
                    <Table.Td>
                      <Select
                        aria-label={`Pareja de ${d.destino.titulo}`}
                        placeholder="Dudosa: elegí o dejá sin copiar"
                        data={d.candidatas.map((c) => ({ value: c.id, label: `${c.titulo} → ${c.clave ?? 'sin clave'}` }))}
                        value={elegidas[d.destino.id] ?? null}
                        onChange={(v) => {
                          setElegidas((previas) => ({ ...previas, [d.destino.id]: v ?? '' }));
                        }}
                        clearable
                      />
                    </Table.Td>
                  </Table.Tr>
                ))}
                {plan.sinPareja.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td>{a.titulo}</Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">Sin pareja: queda sin clasificar</Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
            {omitidas.length > 0 && (
              <Alert color="yellow" role="status">{`Quedarán sin cambios por conflicto de clave: ${omitidas.join('; ')}.`}</Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={alCerrar}>
                Cancelar
              </Button>
              <Button
                loading={enviando}
                disabled={cambios.length === 0}
                onClick={() => {
                  setEnviando(true);
                  const etiqueta = origenId === null ? 'otro dictado' : (hermanos.find((h) => h.value === origenId)?.label ?? 'otro dictado');
                  void alAplicar(cambios, etiqueta, omitidas).finally(() => {
                    setEnviando(false);
                  });
                }}
              >
                {`Copiar ${String(cambios.length)} actividades`}
              </Button>
            </Group>
          </>
        )}
      </Stack>
    </Drawer>
  );
}
