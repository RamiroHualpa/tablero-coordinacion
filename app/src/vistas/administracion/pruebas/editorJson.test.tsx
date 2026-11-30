/** Humo del editor real (CodeMirror) en jsdom: se monta con su etiqueta accesible y el texto. */

import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderizar } from '../../../pruebas/renderizar';
import EditorJson from '../componentes/EditorJson';

// jsdom no implementa la medición de rangos que CodeMirror usa al dibujar.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);

describe('EditorJson', () => {
  it('muestra el texto con su etiqueta accesible y las marcas de línea no lo rompen', async () => {
    const cambio = vi.fn();
    renderizar(
      <EditorJson
        valor={'{\n  "version": 1\n}'}
        alCambiar={cambio}
        marcas={[{ linea: 2, mensaje: 'esquema: falta «condiciones»', nivel: 'error' }]}
        etiqueta="Reglas del dictado (JSON)"
      />,
    );
    const contenido = await screen.findByLabelText('Reglas del dictado (JSON)');
    await waitFor(() => {
      expect(contenido).toHaveTextContent('"version": 1');
    });
    expect(cambio).not.toHaveBeenCalled();
  });
});
