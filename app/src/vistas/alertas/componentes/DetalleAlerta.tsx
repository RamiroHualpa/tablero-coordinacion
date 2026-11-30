import { Anchor, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { usePerfilesDelAlcance } from '../../../datos/consultas';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { Cargando, EstadoError } from '../../../ui';
import { Panel } from '../../_lectura/Panel';
import { ambitosDelAlcance, claveAmbito, nombreDeAmbito } from '../contexto/ambitos';
import { enlaceContexto, rutaDeAlerta } from '../contexto/enlaces';
import { tituloDeTipo } from '../contexto/tipos';
import { useEntradasDeAlerta } from '../datos/consultas';
import { componerHistorial } from '../datos/historial';
import type { AlertaGestion } from '../datos/tipos';
import { AccionesAlerta } from './AccionesAlerta';
import { ExplicacionDeAlerta } from './ExplicacionDeAlerta';
import { FormularioDecision } from './FormularioDecision';
import { MarcaDeNivel, InsigniaDeEstado, MarcasDeGestion } from './Marcas';
import { MinigraficoIndicador } from './MinigraficoIndicador';
import { PanelHistorial } from './PanelHistorial';

/** Detalle de una alerta: explicación, acciones de gestión, evolución, contexto, historial y notas. */
export function DetalleAlerta({ alerta, catalogo, alCerrar }: { alerta: AlertaGestion; catalogo: Catalogo; alCerrar?: () => void }) {
  const { usuario, perfil, alcances, puede } = useSesion();
  const gestiona = puede('gestion_escribir');
  const { nombre } = usePerfilesDelAlcance();
  const entradas = useEntradasDeAlerta(alerta.id);
  const [registrando, setRegistrando] = useState(false);
  const opciones = useMemo(() => ambitosDelAlcance(catalogo, alcances, perfil.rol), [catalogo, alcances, perfil.rol]);
  const items = useMemo(() => componerHistorial(alerta, entradas.data ?? []), [alerta, entradas.data]);
  const ambito = claveAmbito(alerta.ambito, alerta.ambito_id);

  return (
    <Paper withBorder p="md" component="section" aria-label="Detalle de la alerta">
      <Stack gap="md">
        <Stack gap={4}>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <Title order={2} size="h4">
              {`${tituloDeTipo(alerta.tipo)} · ${nombreDeAmbito(alerta.ambito, alerta.ambito_id, catalogo)}`}
            </Title>
            {alCerrar !== undefined && (
              <Button variant="subtle" size="xs" onClick={alCerrar}>
                Cerrar detalle
              </Button>
            )}
          </Group>
          <Group gap="sm">
            <MarcaDeNivel nivel={alerta.nivel} />
            <InsigniaDeEstado estado={alerta.estado} />
          </Group>
          <MarcasDeGestion alerta={alerta} />
        </Stack>

        <ExplicacionDeAlerta alerta={alerta} catalogo={catalogo} />

        <Group gap="md">
          <Button component={Link} to={enlaceContexto(alerta, catalogo)} variant="light" size="xs">
            Ver en contexto
          </Button>
          <Anchor component={Link} to={rutaDeAlerta(alerta.id)} size="sm">
            Enlace a esta alerta
          </Anchor>
        </Group>

        {gestiona ? (
          <Panel titulo="Gestión">
            <AccionesAlerta alerta={alerta} usuarioId={usuario.id} />
          </Panel>
        ) : (
          <Text size="sm" c="dimmed">
            Tu rol puede ver esta alerta pero no gestionarla.
          </Text>
        )}

        <Panel titulo="Evolución del indicador">
          <MinigraficoIndicador alerta={alerta} catalogo={catalogo} />
        </Panel>

        <Panel titulo="Historial y notas">
          {entradas.isPending && <Cargando etiqueta="Cargando el historial" />}
          {entradas.isError && (
            <EstadoError
              error={entradas.error}
              alReintentar={() => {
                void entradas.refetch();
              }}
            />
          )}
          {!entradas.isPending && !entradas.isError && <PanelHistorial items={items} nombreDe={nombre} />}
          {gestiona && (
            <Stack gap="sm">
              <FormularioDecision
                opciones={opciones}
                ambito={ambito}
                fijo
                alertaId={alerta.id}
                etiquetaTexto="Nueva nota"
                etiquetaGuardar="Agregar nota"
              />
              {registrando ? (
                <Paper withBorder p="sm">
                  <FormularioDecision
                    opciones={opciones}
                    ambito={ambito}
                    alertaId={alerta.id}
                    etiquetaGuardar="Registrar decisión"
                    alTerminar={() => {
                      setRegistrando(false);
                    }}
                    alCancelar={() => {
                      setRegistrando(false);
                    }}
                  />
                </Paper>
              ) : (
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => {
                    setRegistrando(true);
                  }}
                >
                  Registrar decisión
                </Button>
              )}
            </Stack>
          )}
        </Panel>
      </Stack>
    </Paper>
  );
}
