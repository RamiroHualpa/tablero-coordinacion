import { Alert, Button, Group, List, Loader, Modal, Radio, Stack, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';

import { aCsv, nombreDeArchivo } from '../exportacion/csv';
import { descargarBlob } from '../exportacion/descargar';
import { describirAlcance } from '../exportacion/documentacion';
import type { DatosDocumentacion } from '../exportacion/documentacion';
import { armarLibro } from '../exportacion/libro';
// write-excel-file se carga aparte dentro de escribirXlsx (import dinámico).
import { escribirXlsx } from '../exportacion/xlsx';
import { construirGrilla, motivoDeRechazo } from '../exportacion/tabla';
import type { ResultadoPivot } from '../pivot/calcular';
import type { ConfigPivot } from '../pivot/config';
import { formatearFechaHora } from '../../../ui';

export type FormatoDeExportacion = 'csv-regional' | 'csv-estandar' | 'xlsx';

export interface PropsDialogoExportar {
  abierto: boolean;
  alCerrar: () => void;
  resultado: ResultadoPivot;
  config: ConfigPivot;
  documentacion: DatosDocumentacion;
  /** Milisegundos antes de mostrar el indicador de progreso (1000 por omisión). */
  retardoProgresoMs?: number;
}

const ESPERAR_UN_TURNO = (): Promise<void> =>
  new Promise((resolver) => {
    setTimeout(resolver, 0);
  });

/**
 * Exportación de la tabla tal como se ve. Todo se genera en el navegador (sin enviar nada a ningún servidor);
 * si tarda más de un segundo muestra un indicador de progreso. Avisa de los datos parciales y rechaza las
 * tablas de más de 100 000 celdas.
 */
export function DialogoExportar({ abierto, alCerrar, resultado, config, documentacion, retardoProgresoMs = 1000 }: PropsDialogoExportar) {
  const [formato, setFormato] = useState<FormatoDeExportacion>('csv-regional');
  const [trabajando, setTrabajando] = useState(false);
  const [lento, setLento] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (temporizador.current !== null) clearTimeout(temporizador.current);
    },
    [],
  );

  const rechazo = motivoDeRechazo(resultado.filas.length * resultado.columnas.length);
  const alcance = documentacion.catalogo === undefined ? [] : describirAlcance(documentacion.catalogo, documentacion.comisionIds);

  async function descargar(): Promise<void> {
    setTrabajando(true);
    setLento(false);
    setError(null);
    setListo(null);
    temporizador.current = setTimeout(() => {
      setLento(true);
    }, retardoProgresoMs);
    try {
      await ESPERAR_UN_TURNO();
      const grilla = construirGrilla(resultado, config);
      // «Hoy» sale del reloj del tablero (en el demo, la fecha de referencia del seed).
      const ahora = documentacion.ahora;
      if (formato === 'xlsx') {
        const blob = await escribirXlsx(armarLibro(grilla, { ...documentacion, ahora }));
        descargarBlob(blob, nombreDeArchivo(documentacion.nombreVista, 'xlsx', ahora));
        setListo(nombreDeArchivo(documentacion.nombreVista, 'xlsx', ahora));
      } else {
        const csv = aCsv(grilla, formato === 'csv-regional' ? 'regional' : 'estandar', config.opciones);
        descargarBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), nombreDeArchivo(documentacion.nombreVista, 'csv', ahora));
        setListo(nombreDeArchivo(documentacion.nombreVista, 'csv', ahora));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el archivo.');
    } finally {
      clearTimeout(temporizador.current);
      setTrabajando(false);
      setLento(false);
    }
  }

  return (
    <Modal opened={abierto} onClose={alCerrar} title="Exportar la tabla">
      <Stack gap="sm">
        <Radio.Group
          label="Formato"
          value={formato}
          onChange={(v) => {
            setFormato(v);
          }}
        >
          <Stack gap={6} mt={6}>
            <Radio value="csv-regional" label="CSV regional (separador «;» y coma decimal) — para Excel en Argentina" />
            <Radio value="csv-estandar" label="CSV estándar (separador «,» y punto decimal)" />
            <Radio value="xlsx" label="Excel (.xlsx) con las hojas Tabla, Filtros y Notas" />
          </Stack>
        </Radio.Group>

        <Stack gap={4}>
          <Text size="sm" fw={600}>
            Qué se exporta
          </Text>
          <Text size="sm">
            {`${String(resultado.filas.length)} filas por ${String(resultado.columnas.length)} columnas, tal como se ven (con totales y orden actuales). No incluye nombres ni identificadores de alumnos o docentes.`}
          </Text>
          {alcance.length > 0 && (
            <List size="sm" aria-label="Alcance de la exportación">
              {alcance.map((l) => (
                <List.Item key={l}>{l}</List.Item>
              ))}
            </List>
          )}
        </Stack>

        {documentacion.cargaIncompleta && (
          <Alert color="yellow" role="alert" title="Datos incompletos">
            La carga de algún dictado quedó incompleta: los números pueden estar incompletos. Podés continuar igual.
          </Alert>
        )}
        {documentacion.desactualizadas.length > 0 && (
          <Alert color="yellow" role="status" title="Comisiones con datos desactualizados">
            {documentacion.desactualizadas.map((d) => `${d.nombre} (${d.ultimoCorte === null ? 'sin datos' : formatearFechaHora(d.ultimoCorte)})`).join('; ')}
          </Alert>
        )}
        {rechazo !== null && (
          <Alert color="red" role="alert" title="La tabla es demasiado grande para exportar">
            {rechazo}
          </Alert>
        )}
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        {trabajando && lento && (
          <Group gap="xs" role="status" aria-label="Generando el archivo">
            <Loader size="sm" />
            <Text size="sm">Generando el archivo…</Text>
          </Group>
        )}
        {listo !== null && (
          <Text size="sm" role="status">
            {`Se descargó ${listo}.`}
          </Text>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={alCerrar}>
            Cerrar
          </Button>
          <Button
            disabled={rechazo !== null || trabajando}
            loading={trabajando}
            onClick={() => {
              void descargar();
            }}
          >
            Descargar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
