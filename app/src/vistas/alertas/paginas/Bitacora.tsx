import { Anchor, Badge, Button, Group, NativeSelect, Paper, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { useCatalogo, usePerfilesDelAlcance } from '../../../datos/consultas';
import { useEnlaceConFiltros, useFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { EstadoVacio, formatearFechaHora } from '../../../ui';
import { ConConsulta } from '../../_lectura/ConConsulta';
import { Panel } from '../../_lectura/Panel';
import { FormularioDecision } from '../componentes/FormularioDecision';
import { ambitosDelAlcance, ambitosRelacionados, claveAmbito, dentroDeFiltros, etiquetaDeAmbito } from '../contexto/ambitos';
import { rutaDeAlerta } from '../contexto/enlaces';
import { tituloDeTipo } from '../contexto/tipos';
import { useAlertasGestion, useEntradasBitacora } from '../datos/consultas';
import { agruparPorDia, coincideTexto, formatearDia, instanteDe, ordenarEntradas, prefijoDeCorreccion, textoDeEntradaAutomatica } from '../datos/historial';
import type { AlertaGestion, EntradaBitacora } from '../datos/tipos';

const POR_PAGINA = 100;

interface Correccion {
  entrada: EntradaBitacora;
}

function Contenido({ entradas, catalogo }: { entradas: readonly EntradaBitacora[]; catalogo: Catalogo }) {
  const { usuario, perfil, alcances, puede } = useSesion();
  const gestiona = puede('gestion_escribir');
  const globales = useFiltros();
  const enlace = useEnlaceConFiltros();
  const { nombre } = usePerfilesDelAlcance();
  const alertas = useAlertasGestion();
  const [ambito, setAmbito] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [autor, setAutor] = useState('');
  const [soloConAlerta, setSoloConAlerta] = useState(false);
  const [automaticas, setAutomaticas] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [formulario, setFormulario] = useState<'cerrado' | 'nueva' | Correccion>('cerrado');

  const opciones = useMemo(() => ambitosDelAlcance(catalogo, alcances, perfil.rol), [catalogo, alcances, perfil.rol]);
  const alertaPorId = useMemo(() => new Map((alertas.data ?? []).map((a) => [a.id, a])), [alertas.data]);

  const ambitosEnEntradas = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const e of entradas) vistas.set(claveAmbito(e.ambito, e.ambito_id), etiquetaDeAmbito(e.ambito, e.ambito_id, catalogo));
    return [...vistas].sort((a, b) => a[1].localeCompare(b[1], 'es', { numeric: true }));
  }, [entradas, catalogo]);
  const autores = useMemo(() => {
    const ids = [...new Set(entradas.map((e) => e.autor_id))];
    return ids.map((id) => ({ value: id, label: nombre(id) })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [entradas, nombre]);

  const visibles = useMemo(() => {
    const relacionados = ambito === '' ? null : ambitosRelacionados(ambito.split(':')[0] as EntradaBitacora['ambito'], ambito.slice(ambito.indexOf(':') + 1), catalogo);
    const filtradas = entradas.filter(
      (e) =>
        (!globales.hayFiltros || dentroDeFiltros(e.ambito, e.ambito_id, globales)) &&
        (relacionados === null || relacionados.has(claveAmbito(e.ambito, e.ambito_id))) &&
        (desde === '' || e.fecha >= desde) &&
        (hasta === '' || e.fecha <= hasta) &&
        (autor === '' || e.autor_id === autor) &&
        (!soloConAlerta || e.alerta_id !== null) &&
        (automaticas || !e.automatica) &&
        coincideTexto(e.texto, busqueda),
    );
    return ordenarEntradas(filtradas, true);
  }, [entradas, catalogo, globales, ambito, desde, hasta, autor, soloConAlerta, automaticas, busqueda]);

  const mostradas = visibles.slice(0, limite);
  const grupos = agruparPorDia(mostradas);

  function descripcionDeAlerta(a: AlertaGestion | undefined): string {
    return a === undefined ? 'Alerta vinculada' : `Alerta: ${tituloDeTipo(a.tipo)}`;
  }

  return (
    <Stack gap="md">
      {gestiona && (
        <Group>
          <Button
            onClick={() => {
              setFormulario(formulario === 'nueva' ? 'cerrado' : 'nueva');
            }}
          >
            Nueva entrada
          </Button>
        </Group>
      )}
      {gestiona && formulario !== 'cerrado' && (
        <Paper withBorder p="md">
          {formulario === 'nueva' ? (
            <FormularioDecision
              opciones={opciones}
              etiquetaGuardar="Guardar entrada"
              alTerminar={() => {
                setFormulario('cerrado');
              }}
              alCancelar={() => {
                setFormulario('cerrado');
              }}
            />
          ) : (
            <FormularioDecision
              key={formulario.entrada.id}
              opciones={opciones}
              ambito={claveAmbito(formulario.entrada.ambito, formulario.entrada.ambito_id)}
              alertaId={formulario.entrada.alerta_id}
              textoInicial={prefijoDeCorreccion(formulario.entrada.fecha)}
              etiquetaTexto="Texto de la corrección"
              etiquetaGuardar="Guardar corrección"
              alTerminar={() => {
                setFormulario('cerrado');
              }}
              alCancelar={() => {
                setFormulario('cerrado');
              }}
            />
          )}
        </Paper>
      )}

      <Group gap="sm" align="flex-end" wrap="wrap" role="search" aria-label="Filtros de la bitácora">
        <TextInput
          label="Buscar en el texto"
          value={busqueda}
          onChange={(e) => {
            setBusqueda(e.currentTarget.value);
            setLimite(POR_PAGINA);
          }}
        />
        <NativeSelect
          label="Ámbito"
          value={ambito}
          onChange={(e) => {
            setAmbito(e.currentTarget.value);
          }}
          data={[{ value: '', label: 'Todos' }, ...ambitosEnEntradas.map(([value, label]) => ({ value, label }))]}
        />
        <TextInput
          label="Desde"
          type="date"
          value={desde}
          onChange={(e) => {
            setDesde(e.currentTarget.value);
          }}
        />
        <TextInput
          label="Hasta"
          type="date"
          value={hasta}
          onChange={(e) => {
            setHasta(e.currentTarget.value);
          }}
        />
        <NativeSelect
          label="Autor"
          value={autor}
          onChange={(e) => {
            setAutor(e.currentTarget.value);
          }}
          data={[{ value: '', label: 'Todos' }, ...autores]}
        />
        <Switch
          label="Solo con alerta"
          checked={soloConAlerta}
          onChange={(e) => {
            setSoloConAlerta(e.currentTarget.checked);
          }}
        />
        <Switch
          label="Mostrar entradas automáticas"
          checked={automaticas}
          onChange={(e) => {
            setAutomaticas(e.currentTarget.checked);
          }}
        />
      </Group>

      {visibles.length === 0 ? (
        <EstadoVacio
          titulo="No hay entradas con estos filtros"
          descripcion={entradas.length === 0 ? 'Todavía no se registró ninguna decisión en tu alcance.' : 'Probá quitar algún filtro o cambiar la búsqueda.'}
        />
      ) : (
        <Panel titulo="Línea de tiempo" descripcion={`${String(visibles.length)} ${visibles.length === 1 ? 'entrada' : 'entradas'}, de la más reciente a la más antigua.`}>
          <Stack gap="md">
            {grupos.map((grupo) => (
              <Stack key={grupo.dia} gap="xs" component="section" aria-label={`Entradas del ${formatearDia(grupo.dia)}`}>
                <Title order={3} size="h5">
                  {formatearDia(grupo.dia)}
                </Title>
                {grupo.entradas.map((e) => {
                  const alerta = e.alerta_id === null ? undefined : alertaPorId.get(e.alerta_id);
                  return (
                    <Paper key={e.id} withBorder p="sm" component="article">
                      <Stack gap={4}>
                        <Group gap="xs" wrap="wrap">
                          <Text size="sm" fw={600} component="span">
                            {etiquetaDeAmbito(e.ambito, e.ambito_id, catalogo)}
                          </Text>
                          <Text size="xs" c="dimmed" component="span">
                            {`${e.creado_en === undefined || e.creado_en === null ? '' : `${formatearFechaHora(instanteDe(e)).slice(11)} · `}${nombre(e.autor_id)}`}
                          </Text>
                          {e.automatica && (
                            <Badge size="xs" variant="light" color="gray">
                              Automática
                            </Badge>
                          )}
                          {e.alerta_id !== null && (
                            <Anchor component={Link} to={enlace(rutaDeAlerta(e.alerta_id))} size="xs">
                              {descripcionDeAlerta(alerta)}
                            </Anchor>
                          )}
                        </Group>
                        <Text style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{e.automatica ? textoDeEntradaAutomatica(e.texto) : e.texto}</Text>
                        {gestiona && !e.automatica && e.autor_id === usuario.id && (
                          <div>
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              onClick={() => {
                                setFormulario({ entrada: e });
                              }}
                            >
                              Agregar corrección
                            </Button>
                          </div>
                        )}
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            ))}
            {visibles.length > mostradas.length && (
              <Button
                variant="default"
                onClick={() => {
                  setLimite(limite + POR_PAGINA);
                }}
              >
                {`Mostrar más (${String(visibles.length - mostradas.length)} restantes)`}
              </Button>
            )}
          </Stack>
        </Panel>
      )}
      {!gestiona && (
        <Text size="sm" c="dimmed">
          Tu rol puede leer la bitácora pero no agregar entradas.
        </Text>
      )}
    </Stack>
  );
}

/** Bitácora de decisiones: línea de tiempo por día, de solo agregado, con filtros y búsqueda sin acentos. */
export default function Bitacora() {
  const entradas = useEntradasBitacora();
  const catalogo = useCatalogo();
  return (
    <ConConsulta consulta={entradas} etiqueta="Cargando la bitácora">
      {(datos) => (
        <ConConsulta consulta={catalogo} etiqueta="Cargando el catálogo">
          {(cat) => <Contenido entradas={datos} catalogo={cat} />}
        </ConConsulta>
      )}
    </ConConsulta>
  );
}
