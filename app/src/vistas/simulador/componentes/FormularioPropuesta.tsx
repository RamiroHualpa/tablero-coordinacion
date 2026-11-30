import { Alert, Anchor, Button, Group, Stack, Textarea } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useCliente } from '../../../datos/cliente';
import { useAhora } from '../../../datos/entorno';
import { useEnlaceConFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { registrarEnBitacora, RUTA_REGLAS } from '../../planificacion/datos/bitacora';
import { textoDePropuesta } from '../calculo/resumen';
import type { Simulacion } from '../calculo/simular';
import type { Cambios } from '../parametros/aplicar';

export interface PropsFormularioPropuesta {
  dictadoId: string;
  simulacion: Simulacion;
  cambios: Cambios;
  /** Copia las reglas simuladas al portapapeles; devuelve `true` si pudo. */
  alCopiar: () => Promise<boolean>;
}

/**
 * «Proponer el cambio»: motivo obligatorio y una entrada en la bitácora (ámbito dictado) con el resumen de
 * parámetros y el efecto agregado. No modifica las reglas del dictado.
 */
export function FormularioPropuesta({ dictadoId, simulacion, cambios, alCopiar }: PropsFormularioPropuesta) {
  const { puede, usuario } = useSesion();
  const cliente = useCliente();
  const consultas = useQueryClient();
  const ahora = useAhora();
  const enlace = useEnlaceConFiltros();
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [propuesta, setPropuesta] = useState<{ copiadas: boolean } | null>(null);

  if (!puede('gestion_escribir')) return null;

  const hayCambios = simulacion.cambiados.length > 0;
  const habilitado = motivo.trim() !== '' && hayCambios && simulacion.estado === 'ok' && !simulacion.simulada.pesosNoSuman;

  async function proponer() {
    setGuardando(true);
    setError(null);
    const texto = textoDePropuesta(motivo, simulacion.cambiados, cambios, simulacion.delta);
    const fallo = await registrarEnBitacora(cliente, consultas, { ambito: 'dictado', ambitoId: dictadoId, texto, autorId: usuario.id, ahora });
    setGuardando(false);
    if (fallo !== null) {
      setError(fallo);
      return;
    }
    const copiadas = await alCopiar();
    setPropuesta({ copiadas });
    setMotivo('');
  }

  return (
    <Stack gap="xs">
      <Textarea
        label="Motivo de la propuesta"
        description="Es obligatorio: queda en la bitácora junto con el resumen de los cambios y su efecto. No se modifica ninguna regla."
        placeholder="Por ejemplo: deserción alta en la comisión 4"
        rows={3}
        value={motivo}
        onChange={(e) => {
          setMotivo(e.currentTarget.value);
        }}
      />
      <Group>
        <Button
          disabled={!habilitado}
          loading={guardando}
          onClick={() => {
            void proponer();
          }}
        >
          Proponer el cambio
        </Button>
        {!hayCambios && (
          <span role="note" style={{ fontSize: 13 }}>
            Cambiá algún parámetro para poder proponer.
          </span>
        )}
      </Group>
      {error !== null && (
        <Alert color="red" role="alert">
          {error}
        </Alert>
      )}
      {propuesta !== null && (
        <Alert color="green" role="status" title="Propuesta registrada en la bitácora">
          {propuesta.copiadas ? 'Las reglas simuladas quedaron copiadas al portapapeles. ' : 'Copiá las reglas simuladas con el botón de arriba. '}
          {puede('catalogo_escribir') ? (
            <Anchor component={Link} to={enlace(RUTA_REGLAS)}>
              Ir a Administración para cargarlas
            </Anchor>
          ) : (
            'Quien administra el catálogo puede cargarlas desde Administración.'
          )}
        </Alert>
      )}
    </Stack>
  );
}
