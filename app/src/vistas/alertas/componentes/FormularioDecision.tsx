import { Alert, Button, Group, NativeSelect, Stack, Textarea } from '@mantine/core';
import { useState } from 'react';

import { useAhora } from '../../../datos/entorno';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { diaLocal } from '../../_lectura/fechas';
import type { OpcionAmbito } from '../contexto/ambitos';
import { claveAmbito } from '../contexto/ambitos';
import { validarTexto, useAgregarEntrada } from '../datos/mutaciones';
import { LIMITE_TEXTO } from '../datos/tipos';

function ambitoDeClave(clave: string): OpcionAmbito | undefined {
  const [ambito, ...resto] = clave.split(':');
  if (ambito !== 'carrera' && ambito !== 'dictado' && ambito !== 'comision') return undefined;
  return { ambito, id: resto.join(':'), etiqueta: '' };
}

export interface PropsFormularioDecision {
  /** Ámbitos dentro del alcance de quien escribe. */
  opciones: readonly OpcionAmbito[];
  /** Ámbito preseleccionado (`ambito:id`); con `fijo` no se puede cambiar ni se muestra (alta desde una alerta). */
  ambito?: string;
  fijo?: boolean;
  etiquetaTexto?: string;
  /** Alerta a la que se vincula la entrada. */
  alertaId?: string | null;
  textoInicial?: string;
  etiquetaGuardar?: string;
  alTerminar?: () => void;
  alCancelar?: () => void;
}

/**
 * Alta de una entrada de bitácora: ámbito del alcance, texto plano de hasta 2000 caracteres y, si viene de una
 * alerta, el vínculo. El autor y la fecha los asigna el sistema al guardar.
 */
export function FormularioDecision({
  opciones,
  ambito,
  fijo = false,
  etiquetaTexto = 'Texto de la decisión',
  alertaId = null,
  textoInicial = '',
  etiquetaGuardar = 'Guardar entrada',
  alTerminar,
  alCancelar,
}: PropsFormularioDecision) {
  const { usuario } = useSesion();
  const ahora = useAhora();
  const agregar = useAgregarEntrada();
  const [elegido, setElegido] = useState(ambito ?? '');
  const [texto, setTexto] = useState(textoInicial);
  const [error, setError] = useState<string | null>(null);
  const opcion = fijo ? ambitoDeClave(elegido) : opciones.find((o) => claveAmbito(o.ambito, o.id) === elegido);
  const problema = validarTexto(texto);
  const puedeGuardar = opcion !== undefined && problema === null && !agregar.isPending;

  function guardar() {
    if (opcion === undefined) return;
    setError(null);
    agregar.mutate(
      { ambito: opcion.ambito, ambitoId: opcion.id, texto, autorId: usuario.id, fecha: diaLocal(ahora.toISOString()), alertaId },
      {
        onSuccess: (resultado) => {
          if (resultado.ok) {
            setTexto('');
            alTerminar?.();
          } else {
            setError(resultado.mensaje);
          }
        },
      },
    );
  }

  return (
    <Stack gap="xs" component="form" onSubmit={(e) => { e.preventDefault(); guardar(); }} aria-label={etiquetaGuardar}>
      {!fijo && (
        <NativeSelect
          label="Ámbito"
          value={elegido}
          onChange={(e) => { setElegido(e.currentTarget.value); }}
          data={[{ value: '', label: 'Elegí un ámbito' }, ...opciones.map((o) => ({ value: claveAmbito(o.ambito, o.id), label: o.etiqueta }))]}
        />
      )}
      <Textarea
        label={etiquetaTexto}
        description={`Texto plano, hasta ${String(LIMITE_TEXTO)} caracteres. No se puede editar ni borrar después.`}
        value={texto}
        onChange={(e) => { setTexto(e.currentTarget.value); }}
        rows={3}
        maxLength={LIMITE_TEXTO}
        required
      />
      {error !== null && <Alert color="red" role="alert">{error}</Alert>}
      <Group justify="flex-end">
        {alCancelar !== undefined && <Button variant="default" onClick={alCancelar}>Cancelar</Button>}
        <Button type="submit" disabled={!puedeGuardar} loading={agregar.isPending}>{etiquetaGuardar}</Button>
      </Group>
    </Stack>
  );
}
