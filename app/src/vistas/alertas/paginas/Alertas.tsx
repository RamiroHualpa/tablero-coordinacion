import { Stack, Tabs, Title } from '@mantine/core';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { PanelSeguro } from '../../../ui';
import Bandeja from './Bandeja';
import Bitacora from './Bitacora';

/** Subruta de la bitácora: comparte la ruta `/alertas/:id?` con el detalle de una alerta (los ids son UUID). */
export const SUBRUTA_BITACORA = 'bitacora';

/**
 * Vista de Alertas: dos pestañas con su propia dirección, `/alertas` (bandeja), `/alertas/<id>` (bandeja con
 * el detalle abierto) y `/alertas/bitacora`.
 */
export default function Alertas() {
  const { id } = useParams();
  const { search } = useLocation();
  const navegar = useNavigate();
  const enBitacora = id === SUBRUTA_BITACORA;
  return (
    <Stack gap="md">
      <Title order={2}>Alertas y bitácora</Title>
      <Tabs
        value={enBitacora ? 'bitacora' : 'bandeja'}
        onChange={(valor) => {
          void navegar({ pathname: valor === 'bitacora' ? `/alertas/${SUBRUTA_BITACORA}` : '/alertas', search });
        }}
        keepMounted={false}
      >
        <Tabs.List aria-label="Secciones de alertas">
          <Tabs.Tab value="bandeja">Bandeja</Tabs.Tab>
          <Tabs.Tab value="bitacora">Bitácora</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="bandeja" pt="md">
          <PanelSeguro titulo="Bandeja de alertas">
            <Bandeja />
          </PanelSeguro>
        </Tabs.Panel>
        <Tabs.Panel value="bitacora" pt="md">
          <PanelSeguro titulo="Bitácora de decisiones">
            <Bitacora />
          </PanelSeguro>
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
