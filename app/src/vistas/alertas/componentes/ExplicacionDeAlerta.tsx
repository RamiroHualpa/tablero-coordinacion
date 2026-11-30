import { Stack, Text } from '@mantine/core';
import { useMemo } from 'react';

import type { Catalogo } from '../../../datos/consultas/catalogo';
import { useIndicadores } from '../../../datos/consultas';
import { useAhora } from '../../../datos/entorno';
import { formatearFechaHora } from '../../../ui';
import { ambitoConArticulo, comisionesDelAmbito } from '../contexto/ambitos';
import { explicarAlerta, formatearMedida } from '../contexto/tipos';
import { diasAbierta } from '../datos/bandeja';
import type { AlertaGestion } from '../datos/tipos';

/** Explicación en lenguaje claro: qué se midió, valor frente al umbral, desde cuándo y último corte de datos. */
export function ExplicacionDeAlerta({ alerta, catalogo }: { alerta: AlertaGestion; catalogo: Catalogo }) {
  const ahora = useAhora();
  const comisionIds = useMemo(() => new Set(comisionesDelAmbito(alerta.ambito, alerta.ambito_id, catalogo)), [alerta.ambito, alerta.ambito_id, catalogo]);
  const indicadores = useIndicadores({ comisionIds, desde: null, hasta: null });
  const corte = indicadores.data?.ultimos.reduce<string | null>(
    (max, f) => (f.fecha_corte !== null && (max === null || f.fecha_corte > max) ? f.fecha_corte : max),
    null,
  );
  const dias = diasAbierta(alerta, ahora);
  return (
    <Stack gap={4}>
      <Text>{explicarAlerta(alerta, ambitoConArticulo(alerta.ambito, alerta.ambito_id, catalogo))}</Text>
      <Text size="sm" c="dimmed">
        {`Valor: ${formatearMedida(alerta.tipo, alerta.valor)} · Umbral: ${formatearMedida(alerta.tipo, alerta.umbral)}`}
      </Text>
      <Text size="sm" c="dimmed">
        {`Abierta desde el ${formatearFechaHora(alerta.abierta_en)} (hace ${String(dias)} ${dias === 1 ? 'día' : 'días'}).`}
      </Text>
      <Text size="sm" c="dimmed">
        {indicadores.isPending ? 'Último corte de datos: cargando…' : `Último corte de datos: ${corte === null || corte === undefined ? 'sin cortes' : formatearFechaHora(corte)}.`}
      </Text>
    </Stack>
  );
}
