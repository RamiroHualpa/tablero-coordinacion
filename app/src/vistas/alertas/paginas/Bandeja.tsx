import { Alert, Anchor, Checkbox, Grid, Group, NativeSelect, SegmentedControl, Stack, Text } from '@mantine/core';
import { useCallback, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { useCatalogo, usePerfilesDelAlcance } from '../../../datos/consultas';
import { useAhora } from '../../../datos/entorno';
import { useEnlaceConFiltros, useFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { EstadoVacio, formatearCorte, TablaDatos } from '../../../ui';
import type { ColumnaTabla } from '../../../ui';
import { ConConsulta } from '../../_lectura/ConConsulta';
import { diaLocal } from '../../_lectura/fechas';
import { AccionesEnLote } from '../componentes/AccionesEnLote';
import { DetalleAlerta } from '../componentes/DetalleAlerta';
import { InsigniaDeEstado, MarcaDeNivel } from '../componentes/Marcas';
import { claveAmbito, etiquetaDeAmbito, nombreDeAmbito } from '../contexto/ambitos';
import { rutaDeAlerta } from '../contexto/enlaces';
import { formatearMedida, TIPOS_CONOCIDOS, tituloDeTipo } from '../contexto/tipos';
import { contarPorPestana, diasAbierta, enPestana, ETIQUETA_PESTANA, filtrarSinPestana, ordenarBandeja, PESTANAS } from '../datos/bandeja';
import type { FiltrosBandeja } from '../datos/bandeja';
import { useAlertasGestion } from '../datos/consultas';
import { condicionResuelta, esCierreAutomatico } from '../datos/estados';
import { escribirFiltrosBandeja, leerFiltrosBandeja } from '../datos/parametros';
import type { AlertaGestion } from '../datos/tipos';

function useFiltrosDeBandeja(): [FiltrosBandeja, (cambios: Partial<FiltrosBandeja>) => void] {
  const [parametros, setParametros] = useSearchParams();
  const filtros = useMemo(() => leerFiltrosBandeja(parametros), [parametros]);
  const cambiar = useCallback(
    (cambios: Partial<FiltrosBandeja>) => {
      setParametros((actuales) => escribirFiltrosBandeja(actuales, cambios), { replace: true });
    },
    [setParametros],
  );
  return [filtros, cambiar];
}

const diaConBarras = (fecha: string): string => fecha.slice(0, 10).split('-').reverse().join('/');

function Contenido({ alertas, catalogo }: { alertas: readonly AlertaGestion[]; catalogo: Catalogo }) {
  const { id: idSeleccionada } = useParams();
  const { usuario, puede } = useSesion();
  const gestiona = puede('gestion_escribir');
  const ahora = useAhora();
  const globales = useFiltros();
  const enlace = useEnlaceConFiltros();
  const { nombre, perfiles } = usePerfilesDelAlcance();
  const [filtros, cambiar] = useFiltrosDeBandeja();
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [aviso, setAviso] = useState<string | null>(null);

  const sinPestana = useMemo(
    () => filtrarSinPestana(alertas, filtros, { ahora, yo: usuario.id, globales }),
    [alertas, filtros, ahora, usuario.id, globales],
  );
  const conteos = useMemo(() => contarPorPestana(sinPestana), [sinPestana]);
  const filas = useMemo(() => ordenarBandeja(sinPestana.filter((a) => enPestana(a, filtros.pestana))), [sinPestana, filtros.pestana]);
  const hayVigentes = alertas.some((a) => a.estado === 'abierta' || a.estado === 'en_revision');
  const seleccionadas = useMemo(() => filas.filter((a) => marcadas.has(a.id)), [filas, marcadas]);

  const opcionesAmbito = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const a of alertas) vistas.set(claveAmbito(a.ambito, a.ambito_id), etiquetaDeAmbito(a.ambito, a.ambito_id, catalogo));
    return [...vistas].sort((a, b) => a[1].localeCompare(b[1], 'es', { numeric: true }));
  }, [alertas, catalogo]);
  const tipos = useMemo(() => [...new Set([...TIPOS_CONOCIDOS, ...alertas.map((a) => a.tipo)])], [alertas]);
  const responsables = useMemo(() => {
    const ids = new Set(alertas.flatMap((a) => (a.responsable_id === null ? [] : [a.responsable_id])));
    return [...ids].map((id) => ({ value: id, label: nombre(id) })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
    // `perfiles` cambia cuando llega la respuesta de `perfiles_del_alcance()`; `nombre` lo resuelve.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertas, nombre, perfiles]);

  const seleccionada = idSeleccionada === undefined ? undefined : alertas.find((a) => a.id === idSeleccionada);
  const anteriores = seleccionada === undefined ? [] : alertas.filter((a) => a.clave === seleccionada.clave && a.id !== seleccionada.id);

  const alternar = (id: string, marcada: boolean): void => {
    setMarcadas((previas) => {
      const nuevas = new Set(previas);
      if (marcada) nuevas.add(id);
      else nuevas.delete(id);
      return nuevas;
    });
  };
  const todasMarcadas = filas.length > 0 && filas.every((a) => marcadas.has(a.id));

  const columnas: ColumnaTabla<AlertaGestion>[] = [
    ...(gestiona
      ? [
          {
            id: 'seleccion',
            titulo: 'Elegir',
            valor: (a: AlertaGestion) => (marcadas.has(a.id) ? 1 : 0),
            filtrable: false,
            ordenable: false,
            ancho: 64,
            render: (a: AlertaGestion) => (
              <Checkbox
                aria-label={`Elegir ${tituloDeTipo(a.tipo)} · ${nombreDeAmbito(a.ambito, a.ambito_id, catalogo)}`}
                checked={marcadas.has(a.id)}
                onChange={(e) => {
                  alternar(a.id, e.currentTarget.checked);
                }}
              />
            ),
          } satisfies ColumnaTabla<AlertaGestion>,
        ]
      : []),
    { id: 'nivel', titulo: 'Nivel', valor: (a) => (a.nivel === 'critica' ? 'Crítica' : 'Aviso'), render: (a) => <MarcaDeNivel nivel={a.nivel} />, ancho: 110 },
    { id: 'tipo', titulo: 'Tipo', valor: (a) => tituloDeTipo(a.tipo) },
    {
      id: 'ambito',
      titulo: 'Ámbito',
      valor: (a) => nombreDeAmbito(a.ambito, a.ambito_id, catalogo),
      render: (a) => (
        <Anchor component={Link} to={enlace(rutaDeAlerta(a.id))} size="sm">
          {nombreDeAmbito(a.ambito, a.ambito_id, catalogo)}
        </Anchor>
      ),
    },
    { id: 'valor', titulo: 'Valor', valor: (a) => a.valor, tipo: 'numero', formato: (_v, a) => formatearMedida(a.tipo, a.valor) },
    { id: 'umbral', titulo: 'Umbral', valor: (a) => a.umbral, tipo: 'numero', formato: (_v, a) => formatearMedida(a.tipo, a.umbral) },
    {
      id: 'estado',
      titulo: 'Estado',
      valor: (a) => a.estado,
      render: (a) => (
        <Group gap={4} wrap="nowrap">
          <InsigniaDeEstado estado={a.estado} />
          {condicionResuelta(a) && (
            <Text size="xs" c="teal.8">
              Condición resuelta, pendiente de cierre
            </Text>
          )}
        </Group>
      ),
    },
    { id: 'responsable', titulo: 'Responsable', valor: (a) => (a.responsable_id === null ? null : nombre(a.responsable_id)), formato: (v) => (v === null ? '—' : String(v)) },
    {
      id: 'abierta',
      titulo: 'Abierta',
      valor: (a) => a.abierta_en,
      tipo: 'fecha',
      formato: (_v, a) => `${formatearCorte(a.abierta_en)} (${String(diasAbierta(a, ahora))} d)`,
    },
    ...(filtros.pestana === 'resuelta' || filtros.pestana === 'descartada'
      ? [
          {
            id: 'cierre',
            titulo: 'Cierre',
            valor: (a: AlertaGestion) => a.cerrada_en,
            tipo: 'fecha' as const,
            formato: (_v: unknown, a: AlertaGestion) =>
              a.cerrada_en === null ? '—' : `${formatearCorte(a.cerrada_en)} · ${esCierreAutomatico(a) ? 'automático' : 'manual'}`,
          } satisfies ColumnaTabla<AlertaGestion>,
        ]
      : []),
  ];

  return (
    <Stack gap="md">
      <Group gap="sm" align="flex-end" wrap="wrap">
        <NativeSelect
          label="Nivel"
          value={filtros.nivel}
          onChange={(e) => {
            cambiar({ nivel: e.currentTarget.value as FiltrosBandeja['nivel'] });
          }}
          data={[
            { value: '', label: 'Todos' },
            { value: 'critica', label: 'Críticas' },
            { value: 'aviso', label: 'Avisos' },
          ]}
        />
        <NativeSelect
          label="Tipo"
          value={filtros.tipo}
          onChange={(e) => {
            cambiar({ tipo: e.currentTarget.value });
          }}
          data={[{ value: '', label: 'Todos' }, ...tipos.map((t) => ({ value: t, label: tituloDeTipo(t) }))]}
        />
        <NativeSelect
          label="Ámbito"
          value={filtros.ambito}
          onChange={(e) => {
            cambiar({ ambito: e.currentTarget.value });
          }}
          data={[{ value: '', label: 'Todos' }, ...opcionesAmbito.map(([value, label]) => ({ value, label }))]}
        />
        <NativeSelect
          label="Responsable"
          value={filtros.responsable}
          onChange={(e) => {
            cambiar({ responsable: e.currentTarget.value });
          }}
          data={[
            { value: '', label: 'Todos' },
            { value: 'ninguno', label: 'Sin responsable' },
            { value: 'yo', label: 'Asignadas a mí' },
            ...responsables,
          ]}
        />
        <NativeSelect
          label="Antigüedad"
          value={filtros.antiguedad}
          onChange={(e) => {
            cambiar({ antiguedad: e.currentTarget.value as FiltrosBandeja['antiguedad'] });
          }}
          data={[
            { value: '', label: 'Cualquiera' },
            { value: 'hasta7', label: 'Hasta 7 días' },
            { value: 'de8a30', label: 'De 8 a 30 días' },
            { value: 'mas30', label: 'Más de 30 días' },
          ]}
        />
      </Group>
      {filtros.desde !== null && (
        <Text size="sm">
          {`Alertas abiertas desde el ${diaConBarras(filtros.desde)}. `}
          <Anchor
            component="button"
            type="button"
            size="sm"
            onClick={() => {
              cambiar({ desde: null });
            }}
          >
            Ver todas
          </Anchor>
        </Text>
      )}
      <SegmentedControl
        aria-label="Estado de las alertas"
        value={filtros.pestana}
        onChange={(v) => {
          cambiar({ pestana: v });
        }}
        data={PESTANAS.map((p) => ({ value: p, label: `${ETIQUETA_PESTANA[p]} (${String(conteos[p])})` }))}
        fullWidth
        style={{ overflowX: 'auto' }}
      />
      {gestiona && seleccionadas.length > 0 && (
        <AccionesEnLote
          seleccionadas={seleccionadas}
          catalogo={catalogo}
          alTerminar={(mensaje) => {
            setMarcadas(new Set());
            setAviso(mensaje);
          }}
        />
      )}
      {aviso !== null && (
        <Alert color="green" role="status" withCloseButton closeButtonLabel="Cerrar el aviso" onClose={() => { setAviso(null); }}>
          {aviso}
        </Alert>
      )}
      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: idSeleccionada === undefined ? 12 : 7 }}>
          <Stack gap="xs">
            {gestiona && filas.length > 0 && (
              <Checkbox
                label={`Elegir todas las visibles (${String(filas.length)})`}
                checked={todasMarcadas}
                onChange={(e) => {
                  const marcar = e.currentTarget.checked;
                  setMarcadas((previas) => {
                    const nuevas = new Set(previas);
                    for (const a of filas) {
                      if (marcar) nuevas.add(a.id);
                      else nuevas.delete(a.id);
                    }
                    return nuevas;
                  });
                }}
              />
            )}
            <TablaDatos
              etiqueta="Alertas"
              columnas={columnas}
              filas={filas}
              idFila={(a) => a.id}
              filaSeleccionada={(a) => a.id === idSeleccionada}
              vacio={<EstadoVacio titulo="No hay alertas con estos filtros" {...(hayVigentes ? {} : { descripcion: 'Todo en orden en tu alcance' })} />}
            />
          </Stack>
        </Grid.Col>
        {idSeleccionada !== undefined && (
          <Grid.Col span={{ base: 12, lg: 5 }}>
            {seleccionada === undefined ? (
              <EstadoVacio titulo="No encontramos esa alerta" descripcion="Puede que ya no exista o que esté fuera de tu alcance." />
            ) : (
              <Stack gap="sm">
                <DetalleAlerta alerta={seleccionada} catalogo={catalogo} />
                {anteriores.length > 0 && (
                  <Stack gap={2} component="section" aria-label="Veces anteriores">
                    <Text size="sm" fw={600}>
                      Veces anteriores de esta condición
                    </Text>
                    {anteriores.map((a) => (
                      <Anchor key={a.id} component={Link} to={enlace(rutaDeAlerta(a.id))} size="sm">
                        {`${a.estado === 'descartada' ? 'Descartada' : a.estado === 'resuelta' ? (esCierreAutomatico(a) ? 'Resuelta automáticamente' : 'Resuelta') : 'Abierta'} · abierta el ${diaConBarras(diaLocal(a.abierta_en))}`}
                      </Anchor>
                    ))}
                  </Stack>
                )}
              </Stack>
            )}
          </Grid.Col>
        )}
      </Grid>
    </Stack>
  );
}

/** Bandeja de alertas del alcance: filtros, pestañas por estado, acciones en lote y detalle de una alerta. */
export default function Bandeja() {
  const alertas = useAlertasGestion();
  const catalogo = useCatalogo();
  return (
    <ConConsulta consulta={alertas} etiqueta="Cargando las alertas">
      {(datos) => (
        <ConConsulta consulta={catalogo} etiqueta="Cargando el catálogo">
          {(cat) => <Contenido alertas={datos} catalogo={cat} />}
        </ConConsulta>
      )}
    </ConConsulta>
  );
}
