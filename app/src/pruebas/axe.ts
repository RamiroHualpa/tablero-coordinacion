import axe from 'axe-core';

/**
 * Ejecuta axe-core (reglas WCAG 2 A y AA) sobre un elemento y lanza si hay violaciones.
 * `color-contrast` queda desactivada: jsdom no calcula estilos ni layout, así que no es confiable.
 */
export async function verificarAccesibilidad(contenedor: Element): Promise<void> {
  const resultado = await axe.run(contenedor, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  if (resultado.violations.length > 0) {
    const detalle = resultado.violations
      .map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(' | ')})`)
      .join('\n');
    throw new Error(`Violaciones de accesibilidad:\n${detalle}`);
  }
}
