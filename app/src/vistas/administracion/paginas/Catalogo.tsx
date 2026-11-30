import { Alert, Badge, Button, Drawer, Group, NativeSelect, SegmentedControl, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { useMemo, useState } from 'react';
import type { SyntheticEvent } from 'react';
import { Link } from 'react-router-dom';

import { useCatalogo } from '../../../datos/consultas';
import type { Catalogo as DatosDelCatalogo } from '../../../datos/consultas';
import { useFiltros } from '../../../filtros';
import { useSesion } from '../../../nucleo/sesion/contexto';
import { Cargando, EstadoError, EstadoVacio, ModalConfirmar, TablaDatos } from '../../../ui';
import type { ColumnaTabla } from '../../../ui';
import { Aviso } from '../componentes/Aviso';
import type { MensajeDeAviso } from '../componentes/Aviso';
import { textoDe } from '../datos/etiquetas';
import { actualizarFila, insertarFila } from '../datos/escritura';
import type { ResultadoEscritura } from '../datos/errores';
import { useEscritura } from '../datos/useEscritura';
import type { ContextoDeEscritura } from '../datos/useEscritura';
import { copiarReglasDePlantilla } from '../validacion/plantillas';
import { aplicarAvisoDeSkill, ENTIDADES, ORDEN_DE_ENTIDADES, SIN_PLANTILLA } from './catalogoDefiniciones';
import type { ClaveDeEntidad, DefinicionDeEntidad, FilaGenerica, ValoresDeForm } from './catalogoDefiniciones';

const num = (texto: string): number => Number(texto.trim());

/** Escribe la entidad con la carga útil que acepta la base. */
async function persistir(
  ctx: ContextoDeEscritura,
  clave: ClaveDeEntidad,
  idActual: string | null,
  v: ValoresDeForm,
): Promise<ResultadoEscritura<unknown>> {
  const { cliente } = ctx;
  const texto = (campo: string): string => (v[campo] ?? '').trim();
  switch (clave) {
    case 'carrera': {
      const datos = { codigo: texto('codigo'), nombre: texto('nombre') };
      return idActual === null ? insertarFila(cliente, 'carrera', datos, 'catalogo') : actualizarFila(cliente, 'carrera', 'id', idActual, datos, 'catalogo');
    }
    case 'campus': {
      const datos = { alias: texto('alias'), sede: texto('sede'), url: texto('url') };
      return idActual === null ? insertarFila(cliente, 'campus', datos, 'catalogo') : actualizarFila(cliente, 'campus', 'id', idActual, datos, 'catalogo');
    }
    case 'periodo': {
      const datos = { codigo: texto('codigo'), nombre: texto('nombre'), inicio: texto('inicio'), fin: texto('fin') };
      return idActual === null ? insertarFila(cliente, 'periodo', datos, 'catalogo') : actualizarFila(cliente, 'periodo', 'id', idActual, datos, 'catalogo');
    }
    case 'materia': {
      const anio = texto('anio_plan') === '' ? null : num(texto('anio_plan'));
      const datos = { codigo: texto('codigo'), nombre: texto('nombre'), anio_plan: anio };
      return idActual === null
        ? insertarFila(cliente, 'materia', { ...datos, carrera_id: texto('carrera_id') }, 'catalogo')
        : actualizarFila(cliente, 'materia', 'id', idActual, datos, 'catalogo');
    }
    case 'dictado':
      return insertarFila(
        cliente,
        'dictado',
        {
          materia_id: texto('materia_id'),
          periodo_id: texto('periodo_id'),
          campus_id: texto('campus_id'),
          moodle_course_id: num(texto('moodle_course_id')),
          nombre_curso: texto('nombre_curso'),
          reglas: texto('plantilla') === '' || texto('plantilla') === SIN_PLANTILLA ? {} : copiarReglasDePlantilla(texto('plantilla')),
          umbrales: {},
          estado: 'activo',
        },
        'catalogo',
      );
    case 'comision': {
      const nombre = texto('nombre');
      return idActual === null
        ? insertarFila(cliente, 'comision', { dictado_id: texto('dictado_id'), moodle_group_id: num(texto('moodle_group_id')), nombre, estado: 'activa' }, 'catalogo')
        : actualizarFila(cliente, 'comision', 'id', idActual, { nombre }, 'catalogo');
    }
  }
}

interface EdicionAbierta {
  fila: FilaGenerica | null;
}

function Formulario({
  definicion,
  catalogo,
  edicion,
  valoresIniciales,
  alGuardar,
  alVerExistente,
}: {
  definicion: DefinicionDeEntidad;
  catalogo: DatosDelCatalogo;
  edicion: EdicionAbierta;
  valoresIniciales: ValoresDeForm;
  alGuardar: (valores: ValoresDeForm) => Promise<{ errores?: Record<string, string>; mensaje?: string }>;
  alVerExistente: (id: string) => void;
}) {
  const [valores, setValores] = useState<ValoresDeForm>(valoresIniciales);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [existenteId, setExistenteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const esAlta = edicion.fila === null;
  const idActual = edicion.fila?.id ?? null;

  const cambiar = (id: string, valor: string): void => {
    setValores((previos) => {
      const siguientes = { ...previos, [id]: valor };
      return id === 'aviso_skill' ? aplicarAvisoDeSkill(siguientes) : siguientes;
    });
  };

  const enviar = async (evento: SyntheticEvent): Promise<void> => {
    evento.preventDefault();
    const validacion = definicion.validar(valores, catalogo, idActual);
    setExistenteId(validacion.existenteId ?? null);
    setErrores(validacion.errores);
    setError(null);
    if (Object.keys(validacion.errores).length > 0) return;
    setEnviando(true);
    const respuesta = await alGuardar(valores);
    setEnviando(false);
    if (respuesta.errores !== undefined) setErrores(respuesta.errores);
    if (respuesta.mensaje !== undefined) setError(respuesta.mensaje);
  };

  return (
    <form
      onSubmit={(e) => {
        void enviar(e);
      }}
      noValidate
    >
      <Stack gap="sm">
        {definicion.campos
          .filter((campo) => esAlta || campo.auxiliar !== true)
          .map((campo) => {
            const bloqueado = !esAlta && campo.soloAlta === true;
            const comun = { label: campo.etiqueta, required: campo.requerido === true && !bloqueado, disabled: bloqueado, error: errores[campo.id], description: campo.ayuda };
            return campo.nativo === true ? (
              <NativeSelect
                key={campo.id}
                {...comun}
                data={campo.opciones?.(catalogo) ?? []}
                value={valores[campo.id] ?? ''}
                onChange={(e) => {
                  cambiar(campo.id, e.currentTarget.value);
                }}
              />
            ) : campo.tipo === 'select' ? (
              <Select
                key={campo.id}
                {...comun}
                data={campo.opciones?.(catalogo) ?? []}
                value={valores[campo.id] === '' ? null : (valores[campo.id] ?? null)}
                onChange={(valor) => {
                  cambiar(campo.id, valor ?? '');
                }}
                searchable
                clearable={campo.requerido !== true}
                nothingFoundMessage="Sin coincidencias"
              />
            ) : (
              <TextInput
                key={campo.id}
                {...comun}
                placeholder={campo.placeholder}
                value={valores[campo.id] ?? ''}
                onChange={(e) => {
                  cambiar(campo.id, e.currentTarget.value);
                }}
              />
            );
          })}
        {existenteId !== null && (
          <Button variant="subtle" size="xs" onClick={() => { alVerExistente(existenteId); }} style={{ alignSelf: 'flex-start' }}>
            Ver el dictado existente
          </Button>
        )}
        {error !== null && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button type="submit" loading={enviando}>
            {esAlta ? `Crear ${definicion.singular}` : 'Guardar cambios'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function Estado({ valor }: { valor: string }) {
  const cerrado = valor === 'cerrado' || valor === 'cerrada';
  return <Badge color={cerrado ? 'gray' : 'green'} variant="light">{cerrado ? (valor === 'cerrada' ? 'Cerrada' : 'Cerrado') : valor === 'activa' ? 'Activa' : 'Activo'}</Badge>;
}

const GUIA: Partial<Record<ClaveDeEntidad, string>> = {
  materia: 'Nada del catálogo se borra: los hechos lo referencian. Si creaste algo por error, corregilo cambiando su nombre o código; si hace falta borrarlo, pedíselo a quien administra la base.',
  dictado: 'Un dictado nuevo no trae actividades: llegan con el primer relevamiento y después hay que clasificarlas en la página Actividades. Las reglas y los umbrales se editan en Reglas.',
  comision: 'Si la skill informó «comisión no catalogada: M25 C4-16», dala de alta acá con su id de grupo de Moodle para que el próximo relevamiento la incluya.',
};

/** Catálogo: carreras, campus, periodos, materias, dictados y comisiones. */
export default function CatalogoPagina() {
  const catalogo = useCatalogo();
  if (catalogo.isPending) return <Cargando etiqueta="Cargando el catálogo" lineas={4} />;
  if (catalogo.isError) {
    return (
      <EstadoError
        error={catalogo.error}
        alReintentar={() => {
          void catalogo.refetch();
        }}
      />
    );
  }
  return <ContenidoDelCatalogo catalogo={catalogo.data} />;
}

function ContenidoDelCatalogo({ catalogo }: { catalogo: DatosDelCatalogo }) {
  const { perfil, puede } = useSesion();
  const ctx = useEscritura();
  const filtros = useFiltros();
  const [clave, setClave] = useState<ClaveDeEntidad>('materia');
  const [edicion, setEdicion] = useState<EdicionAbierta | null>(null);
  const [mensaje, setMensaje] = useState<MensajeDeAviso | null>(null);
  const [aCambiar, setACambiar] = useState<{ fila: FilaGenerica; cerrar: boolean } | null>(null);
  const [claveDelFormulario, setClaveDelFormulario] = useState(0);

  const definicion = ENTIDADES[clave];
  const puedeEscribir = definicion.soloAdmin ? perfil.rol === 'admin' : puede('catalogo_escribir');
  const filas = useMemo(() => definicion.filas(catalogo), [definicion, catalogo]);

  const columnas = useMemo<ColumnaTabla<FilaGenerica>[]>(() => {
    const base = definicion.columnas(catalogo).map((c) =>
      c.id === 'estado'
        ? { ...c, render: (f: FilaGenerica) => <Estado valor={String(f.estado)} /> }
        : c,
    );
    if (!puedeEscribir) return base;
    base.push({
      id: 'acciones',
      titulo: 'Acciones',
      valor: () => null,
      filtrable: false,
      ordenable: false,
      render: (f) => {
        const cerrada = f.estado === 'cerrado' || f.estado === 'cerrada';
        return (
          <Group gap="xs" wrap="nowrap">
            {definicion.editable && (
              <Button
                size="compact-xs"
                variant="light"
                onClick={() => {
                  setClaveDelFormulario((n) => n + 1);
                  setEdicion({ fila: f });
                }}
                aria-label={`Editar ${definicion.singular} ${textoDe(f.codigo) || textoDe(f.nombre) || textoDe(f.alias)}`}
              >
                Editar
              </Button>
            )}
            {definicion.conEstado && (
              <Button
                size="compact-xs"
                variant="light"
                color={cerrada ? 'green' : 'red'}
                onClick={() => {
                  setACambiar({ fila: f, cerrar: !cerrada });
                }}
                aria-label={`${cerrada ? 'Reabrir' : 'Cerrar'} ${definicion.singular} ${textoDe(f.nombre) || textoDe(f.nombre_curso)}`}
              >
                {cerrada ? 'Reabrir' : 'Cerrar'}
              </Button>
            )}
            {clave === 'dictado' && (
              <Button component={Link} to={`/administracion/reglas?dictado=${f.id}`} size="compact-xs" variant="subtle">
                Reglas
              </Button>
            )}
          </Group>
        );
      },
    });
    return base;
  }, [definicion, catalogo, puedeEscribir, clave]);

  const alGuardar = async (valores: ValoresDeForm): Promise<{ errores?: Record<string, string>; mensaje?: string }> => {
    const idActual = edicion?.fila?.id ?? null;
    const resultado = await persistir(ctx, clave, idActual, valores);
    if (!resultado.ok) return { mensaje: resultado.mensaje };
    ctx.invalidarCatalogo();
    setEdicion(null);
    const nombre = `${definicion.articulo === 'la' ? 'La' : 'El'} ${definicion.singular}`;
    const extra =
      clave === 'dictado' && idActual === null
        ? ' Las actividades llegan con el primer relevamiento y hay que clasificarlas en la página Actividades.'
        : '';
    setMensaje({ tipo: 'ok', texto: `${nombre} se ${idActual === null ? 'creó' : 'actualizó'} correctamente.${extra}` });
    return {};
  };

  const confirmarCambioDeEstado = async (): Promise<void> => {
    if (aCambiar === null) return;
    const { fila, cerrar } = aCambiar;
    setACambiar(null);
    const estado = clave === 'dictado' ? (cerrar ? 'cerrado' : 'activo') : cerrar ? 'cerrada' : 'activa';
    const resultado =
      clave === 'dictado'
        ? await actualizarFila(ctx.cliente, 'dictado', 'id', fila.id, { estado: estado as 'activo' | 'cerrado' }, 'catalogo')
        : await actualizarFila(ctx.cliente, 'comision', 'id', fila.id, { estado: estado as 'activa' | 'cerrada' }, 'catalogo');
    if (!resultado.ok) {
      setMensaje({ tipo: 'error', texto: resultado.mensaje });
      return;
    }
    ctx.invalidarCatalogo();
    setMensaje({ tipo: 'ok', texto: `${definicion.articulo === 'la' ? 'La' : 'El'} ${definicion.singular} quedó ${cerrar ? (clave === 'dictado' ? 'cerrado' : 'cerrada') : clave === 'dictado' ? 'activo' : 'activa'}. No se borró ningún dato.` });
  };

  const textoDeCambio = (cambio: { fila: FilaGenerica; cerrar: boolean }): string => {
    const nombre = textoDe(cambio.fila.nombre_curso) || textoDe(cambio.fila.nombre);
    return cambio.cerrar
      ? `«${nombre}» deja de figurar en los filtros por defecto. Conserva todos sus datos y se puede reabrir cuando haga falta.`
      : `«${nombre}» vuelve a figurar en los filtros por defecto.`;
  };

  return (
    <Stack gap="md">
      <Stack gap={4}>
        <Title order={2} size="h3">
          Catálogo
        </Title>
        <Text size="sm" c="dimmed">
          Carreras, campus, periodos, materias, dictados y comisiones. {perfil.rol === 'admin' ? 'Como administración podés editar todo.' : 'Carrera, campus y periodo son de solo lectura para tu rol.'}
        </Text>
      </Stack>

      <SegmentedControl
        aria-label="Entidad del catálogo"
        value={clave}
        onChange={(valor) => {
          setClave(valor);
          setEdicion(null);
          setMensaje(null);
        }}
        data={ORDEN_DE_ENTIDADES.map((c) => ({ value: c, label: ENTIDADES[c].plural }))}
      />

      <Aviso
        mensaje={mensaje}
        alCerrar={() => {
          setMensaje(null);
        }}
      />
      {GUIA[clave] !== undefined && (
        <Alert color="blue" variant="light" role="note">
          {GUIA[clave]}
        </Alert>
      )}

      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {`${String(filas.length)} ${filas.length === 1 ? definicion.singular : definicion.plural.toLowerCase()}`}
          {!puedeEscribir && ' · solo lectura'}
        </Text>
        {puedeEscribir && (
          <Button
            onClick={() => {
              setClaveDelFormulario((n) => n + 1);
              setEdicion({ fila: null });
            }}
          >
            {`Nuev${definicion.articulo === 'la' ? 'a' : 'o'} ${definicion.singular}`}
          </Button>
        )}
      </Group>

      {filas.length === 0 ? (
        <EstadoVacio
          titulo={`No hay ${definicion.plural.toLowerCase()} en tu alcance`}
          {...(puedeEscribir ? { descripcion: `Creá ${definicion.articulo === 'la' ? 'la primera' : 'el primero'} con el botón de arriba.` } : {})}
        />
      ) : (
        <TablaDatos etiqueta={definicion.plural} columnas={columnas} filas={filas} idFila={(f) => f.id} alto={360} />
      )}

      <Drawer
        opened={edicion !== null}
        onClose={() => {
          setEdicion(null);
        }}
        position="right"
        title={edicion?.fila === null ? `Nuev${definicion.articulo === 'la' ? 'a' : 'o'} ${definicion.singular}` : `Editar ${definicion.singular}`}
        transitionProps={{ duration: 0 }}
      >
        {edicion !== null && (
          <Formulario
            key={`${clave}-${String(claveDelFormulario)}`}
            definicion={definicion}
            catalogo={catalogo}
            edicion={edicion}
            valoresIniciales={definicion.iniciales(edicion.fila, catalogo, filtros.valores)}
            alGuardar={alGuardar}
            alVerExistente={(id) => {
              setEdicion(null);
              setClave('dictado');
              setMensaje({ tipo: 'info', texto: <>Ese es el dictado existente: <Link to={`/administracion/reglas?dictado=${id}`}>abrir sus reglas</Link>.</> });
            }}
          />
        )}
      </Drawer>

      <ModalConfirmar
        abierto={aCambiar !== null}
        titulo={aCambiar?.cerrar === true ? `Cerrar ${definicion.singular}` : `Reabrir ${definicion.singular}`}
        mensaje={aCambiar === null ? '' : textoDeCambio(aCambiar)}
        etiquetaConfirmar={aCambiar?.cerrar === true ? 'Cerrar' : 'Reabrir'}
        peligro={aCambiar?.cerrar === true}
        alConfirmar={() => {
          void confirmarCambioDeEstado();
        }}
        alCancelar={() => {
          setACambiar(null);
        }}
      />
    </Stack>
  );
}
