import { Badge, Group, Text } from '@mantine/core';

import { marcaDeNivel } from '../../../nucleo/tema';
import { formatearFechaHora } from '../../../ui';
import { condicionResuelta, esCierreAutomatico, ETIQUETA_ESTADO } from '../datos/estados';
import type { AlertaGestion } from '../datos/tipos';

/** Nivel con símbolo y texto: nunca se comunica solo con color. */
export function MarcaDeNivel({ nivel }: { nivel: AlertaGestion['nivel'] }) {
  const marca = marcaDeNivel(nivel);
  return (
    <Text size="sm" fw={600} component="span" {...(nivel === 'critica' ? { c: 'red.8' } : {})}>
      <span aria-hidden="true">{marca.simbolo} </span>
      {marca.texto}
    </Text>
  );
}

const COLOR_ESTADO = { abierta: 'blue', en_revision: 'violet', resuelta: 'green', descartada: 'gray' } as const;

export function InsigniaDeEstado({ estado }: { estado: AlertaGestion['estado'] }) {
  return (
    <Badge variant={estado === 'abierta' ? 'outline' : 'light'} color={COLOR_ESTADO[estado]}>
      {ETIQUETA_ESTADO[estado]}
    </Badge>
  );
}

/** Marcas de la gestión: «condición resuelta, pendiente de cierre» y «Resuelta automáticamente el …». */
export function MarcasDeGestion({ alerta }: { alerta: AlertaGestion }) {
  const pendiente = condicionResuelta(alerta);
  const automatica = esCierreAutomatico(alerta);
  if (!pendiente && !automatica) return null;
  return (
    <Group gap="xs">
      {pendiente && (
        <Badge variant="dot" color="teal" tt="none">
          Condición resuelta, pendiente de cierre
        </Badge>
      )}
      {automatica && (
        <Badge variant="dot" color="green" tt="none">
          {`Resuelta automáticamente el ${formatearFechaHora(alerta.cerrada_en).slice(0, 10)}`}
        </Badge>
      )}
    </Group>
  );
}
