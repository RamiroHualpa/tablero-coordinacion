/**
 * Editor de JSON (CodeMirror 6) con resaltado, numeración de líneas y marcas de error o aviso en las
 * líneas con problemas. Se carga de forma diferida: el editor no se descarga hasta abrir Reglas.
 */

import { json } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';
import type { Diagnostic } from '@codemirror/lint';
import { EditorView } from '@codemirror/view';
import { useComputedColorScheme } from '@mantine/core';
import CodeMirror from '@uiw/react-codemirror';
import { useEffect, useMemo, useRef } from 'react';

export interface MarcaDeLinea {
  linea: number;
  mensaje: string;
  nivel: 'error' | 'aviso';
}

export interface PropsEditorJson {
  valor: string;
  alCambiar: (texto: string) => void;
  marcas: readonly MarcaDeLinea[];
  soloLectura?: boolean;
  etiqueta: string;
  /** Pide llevar el cursor a una línea; `pedido` cambia en cada solicitud. */
  irALinea?: { linea: number; pedido: number } | null;
}

export default function EditorJson({ valor, alCambiar, marcas, soloLectura = false, etiqueta, irALinea = null }: PropsEditorJson) {
  const esquema = useComputedColorScheme('light');
  const vista = useRef<EditorView | null>(null);

  const extensiones = useMemo(
    () => [
      json(),
      lintGutter(),
      linter(
        (v): Diagnostic[] =>
          marcas
            .filter((m) => m.linea >= 1 && m.linea <= v.state.doc.lines)
            .map((m) => {
              const linea = v.state.doc.line(m.linea);
              return { from: linea.from, to: Math.max(linea.from, linea.to), severity: m.nivel === 'error' ? 'error' : 'warning', message: m.mensaje };
            }),
        { delay: 0 },
      ),
      EditorView.contentAttributes.of({ 'aria-label': etiqueta }),
    ],
    [etiqueta, marcas],
  );

  useEffect(() => {
    const v = vista.current;
    if (v === null || irALinea === null || irALinea.linea < 1 || irALinea.linea > v.state.doc.lines) return;
    const linea = v.state.doc.line(irALinea.linea);
    v.dispatch({ selection: { anchor: linea.from }, effects: EditorView.scrollIntoView(linea.from, { y: 'center' }) });
    v.focus();
  }, [irALinea]);

  return (
    <CodeMirror
      value={valor}
      onChange={alCambiar}
      extensions={extensiones}
      editable={!soloLectura}
      readOnly={soloLectura}
      theme={esquema}
      height="420px"
      basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true }}
      onCreateEditor={(v) => {
        vista.current = v;
      }}
    />
  );
}
