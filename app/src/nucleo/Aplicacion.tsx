import { Container, Group } from '@mantine/core';
import { HashRouter } from 'react-router-dom';

import { SelectorEsquema } from '../componentes/SelectorEsquema';
import { Enrutador } from './Enrutador';
import { Proveedores } from './Proveedores';

/** `HashRouter`: cualquier ruta funciona en GitHub Pages sin configuración de servidor. */
export function Aplicacion() {
  return (
    <Proveedores>
      <HashRouter>
        <Container size="lg" py="md">
          <Group justify="flex-end" mb="md">
            <SelectorEsquema />
          </Group>
          <Enrutador />
        </Container>
      </HashRouter>
    </Proveedores>
  );
}
