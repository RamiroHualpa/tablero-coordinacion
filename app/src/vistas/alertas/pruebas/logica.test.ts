import { describe, expect, it } from 'vitest';

import { leerSeed } from '../../../pruebas/ayudas';
import { ambitoConArticulo, ambitosDelAlcance, ambitosRelacionados, claveAmbito, comisionesDelAmbito, dentroDeFiltros, nombreDeAmbito } from '../contexto/ambitos';
import { actividadDeClave, enlaceContexto } from '../contexto/enlaces';
import { explicarAlerta, formatearMedida, TIPOS_CONOCIDOS, tituloDeTipo } from '../contexto/tipos';
import { contarPorPestana, diasAbierta, enPestana, FILTROS_BANDEJA_VACIOS, filtrarSinPestana, ordenarBandeja, planificarLote } from '../datos/bandeja';
import { condicionResuelta, esCierreAutomatico, mensajeDeCodigo, transicionValida } from '../datos/estados';
import { agruparPorDia, coincideTexto, componerHistorial, formatearDia, ordenarEntradas, prefijoDeCorreccion, sinAcentos, textoDeEntradaAutomatica } from '../datos/historial';
import { escribirFiltrosBandeja, leerFiltrosBandeja, rutaDeBandeja } from '../datos/parametros';
import { construirSerie } from '../datos/serie';
import { ESTADOS } from '../datos/tipos';
import type { AlertaGestion, EntradaBitacora } from '../datos/tipos';
import { almacenLocal, cuentaDeAlertas, etiquetaDeInsignia, evaluarAviso, guardarVisita, leerVisita } from '../datos/visita';
import { catalogoDelSeed } from './ayudas';

const seed = leerSeed();
const catalogo = catalogoDelSeed(seed);
const comision = seed.tablas.comision[0];
if (comision === undefined) throw new Error('El seed no trae comisiones');
const dictadoId = comision.dictado_id;
const carrera = seed.tablas.carrera[0];
if (carrera === undefined) throw new Error('El seed no trae carreras');

function alerta(extra: Partial<AlertaGestion> = {}): AlertaGestion {
  return {
    id: 'a-1',
    clave: `desercion:comision:${comision?.id ?? ''}`,
    tipo: 'desercion',
    nivel: 'critica',
    ambito: 'comision',
    ambito_id: comision?.id ?? '',
    valor: 0.164,
    umbral: 0.15,
    estado: 'abierta',
    responsable_id: null,
    notas: null,
    detalle: {},
    abierta_en: '2026-11-10T13:00:00.000Z',
    cerrada_en: null,
    ...extra,
  };
}

describe('estados de gestión', () => {
  it('replica la tabla de transiciones de gestionar_alerta (16 combinaciones)', () => {
    const validas = new Set(['abierta>en_revision', 'abierta>resuelta', 'abierta>descartada', 'en_revision>abierta', 'en_revision>resuelta', 'en_revision>descartada', 'descartada>abierta']);
    for (const desde of ESTADOS) {
      for (const hacia of ESTADOS) {
        expect(transicionValida(desde, hacia), `${desde} → ${hacia}`).toBe(validas.has(`${desde}>${hacia}`));
      }
    }
  });

  it('traduce cada código de dominio a un mensaje propio y deja uno genérico para los desconocidos', () => {
    const codigos = ['NO_AUTENTICADO', 'SIN_PERFIL', 'SIN_PERMISO', 'ALERTA_NO_ENCONTRADA', 'CAMBIO_VACIO', 'ESTADO_INVALIDO', 'RESPONSABLE_INVALIDO', 'NOTAS_INVALIDAS', 'TRANSICION_INVALIDA', 'ALERTA_VIGENTE_DUPLICADA', 'LOTE_VACIO', 'LOTE_DEMASIADO_GRANDE', 'ERROR_DE_RED'];
    const mensajes = codigos.map(mensajeDeCodigo);
    for (const [i, m] of mensajes.entries()) expect(m, codigos[i]).not.toContain('No se pudo aplicar el cambio (');
    expect(new Set(mensajes).size).toBe(codigos.length);
    expect(mensajeDeCodigo('CODIGO_NUEVO')).toBe('No se pudo aplicar el cambio (CODIGO_NUEVO).');
  });

  it('distingue cierre automático de manual y marca la condición resuelta pendiente de cierre', () => {
    expect(esCierreAutomatico(alerta({ estado: 'resuelta', cerrada_automaticamente: true }))).toBe(true);
    expect(esCierreAutomatico(alerta({ estado: 'resuelta', cerrada_automaticamente: false, responsable_id: 'x' }))).toBe(false);
    // Sin la columna (seed del demo): una resuelta sin responsable ni notas se cerró sola.
    expect(esCierreAutomatico(alerta({ estado: 'resuelta' }))).toBe(true);
    expect(esCierreAutomatico(alerta({ estado: 'resuelta', notas: 'algo' }))).toBe(false);
    expect(esCierreAutomatico(alerta({ estado: 'abierta', cerrada_automaticamente: true }))).toBe(false);
    expect(condicionResuelta(alerta({ estado: 'en_revision', condicion_vigente: false }))).toBe(true);
    expect(condicionResuelta(alerta({ estado: 'en_revision', condicion_vigente: true }))).toBe(false);
    expect(condicionResuelta(alerta({ estado: 'resuelta', condicion_vigente: false }))).toBe(false);
  });
});

describe('enlaceContexto: un caso por tipo, tipo desconocido y fallback por ámbito', () => {
  const id = comision.id;
  const casos: [string, Partial<AlertaGestion>, string][] = [
    ['deserción de una comisión', { tipo: 'desercion' }, `/comision/${id}?x.estado=inactivo,en_riesgo`],
    ['sin datos frescos', { tipo: 'sin_datos_frescos', clave: `sin_datos_frescos:comision:${id}` }, `/cargas?comision=${id}`],
    ['corrección demorada', { tipo: 'correccion_demorada', clave: `correccion_demorada:comision:${id}` }, `/materia/${dictadoId}?x.comision=${id}`],
    ['entrega baja con actividad en la clave', { tipo: 'entrega_baja', clave: `entrega_baja:comision:${id}:act-7` }, `/comision/${id}?x.actividad=act-7`],
    ['entrega baja sin actividad en la clave', { tipo: 'entrega_baja', clave: `entrega_baja:comision:${id}` }, `/comision/${id}`],
    ['saturación', { tipo: 'saturacion', clave: `saturacion:comision:${id}` }, `/comision/${id}`],
    ['tipo desconocido de comisión', { tipo: 'tipo_nuevo', clave: `tipo_nuevo:comision:${id}` }, `/comision/${id}`],
    ['deserción de un dictado', { tipo: 'desercion', ambito: 'dictado', ambito_id: dictadoId }, `/materia/${dictadoId}`],
    ['deserción de una carrera', { tipo: 'desercion', ambito: 'carrera', ambito_id: carrera.id }, `/?carrera=${carrera.codigo}`],
    ['carrera que ya no está en el catálogo', { tipo: 'desercion', ambito: 'carrera', ambito_id: 'otra' }, '/'],
  ];
  it.each(casos)('%s', (_nombre, extra, esperado) => {
    expect(enlaceContexto(alerta(extra), catalogo)).toBe(esperado);
  });

  it('extrae la actividad solo de la clave de una entrega baja', () => {
    expect(actividadDeClave('entrega_baja:comision:c:a')).toBe('a');
    expect(actividadDeClave('entrega_baja:comision:c')).toBeNull();
    expect(actividadDeClave('desercion:comision:c:a')).toBeNull();
  });
});

describe('diccionario de tipos y explicación', () => {
  it('explica una deserción crítica con el valor frente al umbral', () => {
    expect(explicarAlerta(alerta(), 'la comisión M25 C4-03')).toBe('La tasa de deserción de la comisión M25 C4-03 es 16,4 %, por encima del umbral crítico de 15 %.');
  });

  it('usa «umbral de aviso» para un aviso y «igual al» si el valor coincide', () => {
    expect(explicarAlerta(alerta({ nivel: 'aviso', valor: 0.1, umbral: 0.1 }), 'la comisión X')).toContain('igual al umbral de aviso de 10 %');
  });

  it('explica una comisión que nunca cargó y una con datos viejos', () => {
    const nunca = alerta({ tipo: 'sin_datos_frescos', valor: null, umbral: 7, detalle: { nunca: true } });
    expect(explicarAlerta(nunca, 'la comisión X')).toBe('La comisión X todavía no cargó datos y ya pasó el plazo de 7 días desde el inicio del periodo (umbral crítico).');
    const vieja = alerta({ tipo: 'sin_datos_frescos', nivel: 'aviso', valor: 8, umbral: 7, detalle: { nunca: false } });
    expect(explicarAlerta(vieja, 'la comisión X')).toContain('tiene 8 días de antigüedad, por encima del umbral de aviso de 7 días');
  });

  it('explica entrega baja y saturación con los recuentos del detalle', () => {
    const baja = alerta({ tipo: 'entrega_baja', valor: 0.25, umbral: 0.4, detalle: { entregaron: 5, matriculados: 20, dias_para_vencer: 3 } });
    expect(explicarAlerta(baja, 'la comisión X')).toContain('entregaron 5 de 20 matriculados (25 %) en una actividad que vence en 3 días, por debajo del umbral crítico de 40 %');
    const sat = alerta({ tipo: 'saturacion', nivel: 'aviso', valor: 0.8, umbral: 0.7, detalle: { en_riesgo: 16, matriculados: 20 } });
    expect(explicarAlerta(sat, 'la comisión X')).toContain('16 de 20 alumnos está en riesgo (80 %)');
  });

  it('un tipo desconocido muestra el tipo tal cual y los valores sin interpretación', () => {
    const texto = explicarAlerta(alerta({ tipo: 'tipo_nuevo', valor: 3.5, umbral: 2 }), 'la comisión X');
    expect(texto).toBe('Alerta de tipo «tipo_nuevo» en la comisión X. Valor: 3,5. Umbral: 2.');
    expect(tituloDeTipo('tipo_nuevo')).toBe('tipo nuevo');
    expect(formatearMedida('tipo_nuevo', null)).toBe('—');
  });

  it('conoce los cinco tipos de la sección 6', () => {
    expect([...TIPOS_CONOCIDOS].sort()).toEqual(['correccion_demorada', 'desercion', 'entrega_baja', 'saturacion', 'sin_datos_frescos']);
  });
});

describe('serie del minigráfico', () => {
  const filaDe = (comisionId: string, fecha: string, tasa: number | null) =>
    ({ id: `${comisionId}-${fecha}`, comision_id: comisionId, fecha, tasa_desercion: tasa, snapshot_id: null, fecha_corte: null }) as unknown as ReturnType<typeof leerSeed>['tablas']['indicador_comision'][number];

  it('con menos de 3 puntos dice que no hay suficiente historia', () => {
    const filas = [filaDe(comision.id, '2026-11-01', 0.1), filaDe(comision.id, '2026-11-08', 0.12)];
    expect(construirSerie(alerta(), catalogo, filas)).toEqual({ tipo: 'corta' });
    expect(construirSerie(alerta(), catalogo, [])).toEqual({ tipo: 'corta' });
  });

  it('arma la serie de una comisión con el umbral y la fecha de apertura marcada', () => {
    const filas = ['2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15'].map((f, i) => filaDe(comision.id, f, 0.1 + i * 0.02));
    const datos = construirSerie(alerta({ abierta_en: '2026-11-08T13:00:00.000Z' }), catalogo, filas);
    expect(datos.tipo).toBe('serie');
    if (datos.tipo !== 'serie') return;
    expect(datos.series).toHaveLength(1);
    expect(datos.fechas).toHaveLength(4);
    expect(datos.umbral).toBe(0.15);
    expect(datos.apertura).toBe('2026-11-08');
    expect(datos.unidad).toBe('fraccion');
  });

  it('se queda con las últimas 10 semanas', () => {
    const fechas = ['2026-08-01', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15'];
    const datos = construirSerie(alerta(), catalogo, fechas.map((f) => filaDe(comision.id, f, 0.1)));
    expect(datos.tipo === 'serie' && datos.fechas).toEqual(fechas.slice(1));
  });

  it('una alerta de dictado muestra una serie por comisión, en orden de nombre y no de valor', () => {
    const comisiones = catalogo.comisionesDeDictado.get(dictadoId) ?? [];
    expect(comisiones.length).toBeGreaterThan(1);
    const filas = comisiones.flatMap((c, i) =>
      ['2026-11-01', '2026-11-08', '2026-11-15'].map((f) => filaDe(c.id, f, 0.3 - i * 0.05)),
    );
    const datos = construirSerie(alerta({ ambito: 'dictado', ambito_id: dictadoId }), catalogo, filas);
    expect(datos.tipo).toBe('serie');
    if (datos.tipo !== 'serie') return;
    expect(datos.series.map((s) => s.nombre)).toEqual(comisiones.map((c) => c.nombre));
  });

  it('una alerta de carrera o de un tipo sin serie no inventa un gráfico', () => {
    expect(construirSerie(alerta({ ambito: 'carrera', ambito_id: carrera.id }), catalogo, []).tipo).toBe('sin_serie');
    expect(construirSerie(alerta({ tipo: 'tipo_nuevo' }), catalogo, []).tipo).toBe('sin_serie');
  });
});

describe('historial de la alerta y bitácora', () => {
  const entrada = (extra: Partial<EntradaBitacora>): EntradaBitacora => ({
    id: 'e1',
    ambito: 'comision',
    ambito_id: comision.id,
    fecha: '2026-11-12',
    texto: 'texto',
    autor_id: 'u1',
    alerta_id: 'a-1',
    automatica: false,
    ...extra,
  });

  it('compone apertura, cambios automáticos y notas en orden cronológico, con la nota heredada al principio', () => {
    const items = componerHistorial(alerta({ notas: 'Nota vieja' }), [
      entrada({ id: 'n2', texto: 'segunda', creado_en: '2026-11-12T16:00:00.000Z' }),
      entrada({ id: 'c1', texto: 'Estado: abierta → en_revision; Responsable asignado', automatica: true, creado_en: '2026-11-12T15:00:00.000Z' }),
      entrada({ id: 'otra', alerta_id: 'b-9', texto: 'de otra alerta' }),
    ]);
    expect(items.map((i) => i.tipo)).toEqual(['apertura', 'heredada', 'cambio', 'nota']);
    expect(items[2]?.texto).toBe('Estado: Abierta → En revisión; Responsable asignado');
    expect(items[1]?.texto).toBe('Nota vieja');
  });

  it('agrega «Resuelta automáticamente» solo cuando el cierre fue del sistema', () => {
    const auto = componerHistorial(alerta({ estado: 'resuelta', cerrada_en: '2026-11-15T10:00:00.000Z', cerrada_automaticamente: true }), []);
    expect(auto.at(-1)?.tipo).toBe('cierre');
    const manual = componerHistorial(alerta({ estado: 'resuelta', cerrada_en: '2026-11-15T10:00:00.000Z', cerrada_automaticamente: false }), []);
    expect(manual.map((i) => i.tipo)).toEqual(['apertura']);
  });

  it('el texto de las notas no se interpreta: queda tal cual para que React lo escape', () => {
    const items = componerHistorial(alerta(), [entrada({ texto: '<script>alert(1)</script>' })]);
    expect(items[1]?.texto).toBe('<script>alert(1)</script>');
    expect(textoDeEntradaAutomatica('Notas actualizadas')).toBe('Notas actualizadas');
  });

  it('ordena por hora de alta y, sin ella, conserva el orden de llegada dentro del día', () => {
    const a = entrada({ id: 'a', fecha: '2026-11-12' });
    const b = entrada({ id: 'b', fecha: '2026-11-12' });
    const c = entrada({ id: 'c', fecha: '2026-11-13' });
    expect(ordenarEntradas([c, a, b]).map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(ordenarEntradas([a, b, c], true).map((e) => e.id)).toEqual(['c', 'b', 'a']);
  });

  it('agrupa por día, formatea fechas y arma el prefijo de una corrección', () => {
    const grupos = agruparPorDia([entrada({ id: '1', fecha: '2026-11-13' }), entrada({ id: '2', fecha: '2026-11-13' }), entrada({ id: '3', fecha: '2026-11-12' })]);
    expect(grupos.map((g) => [g.dia, g.entradas.length])).toEqual([['2026-11-13', 2], ['2026-11-12', 1]]);
    expect(formatearDia('2026-11-12')).toBe('12/11/2026');
    expect(prefijoDeCorreccion('2026-11-12')).toBe('Corrige la entrada del 12/11/2026: ');
  });

  it('la búsqueda ignora mayúsculas y acentos', () => {
    expect(sinAcentos('Corrección')).toBe('correccion');
    expect(coincideTexto('Se fija el 2.º PARCIAL de Programación', 'parcial')).toBe(true);
    expect(coincideTexto('Corrección del parcial', 'CORRECCIÓN')).toBe(true);
    expect(coincideTexto('Corrección del parcial', 'correccion')).toBe(true);
    expect(coincideTexto('otra cosa', 'parcial')).toBe(false);
    expect(coincideTexto('lo que sea', '  ')).toBe(true);
  });
});

describe('ámbitos: herencia y alcance', () => {
  it('relaciona un dictado con su carrera y sus comisiones, y una comisión con su dictado y su carrera', () => {
    const delDictado = ambitosRelacionados('dictado', dictadoId, catalogo);
    expect(delDictado.has(claveAmbito('dictado', dictadoId))).toBe(true);
    expect(delDictado.has(claveAmbito('carrera', carrera.id))).toBe(true);
    for (const c of catalogo.comisionesDeDictado.get(dictadoId) ?? []) expect(delDictado.has(claveAmbito('comision', c.id))).toBe(true);
    const deLaComision = ambitosRelacionados('comision', comision.id, catalogo);
    expect(deLaComision.has(claveAmbito('dictado', dictadoId))).toBe(true);
    expect(deLaComision.has(claveAmbito('carrera', carrera.id))).toBe(true);
    expect(deLaComision.size).toBe(3);
    // Una comisión no hereda las entradas de las hermanas.
    const hermana = (catalogo.comisionesDeDictado.get(dictadoId) ?? []).find((c) => c.id !== comision.id);
    expect(hermana === undefined || !deLaComision.has(claveAmbito('comision', hermana.id))).toBe(true);
  });

  it('la carrera incluye todos sus dictados y comisiones', () => {
    const todos = ambitosRelacionados('carrera', carrera.id, catalogo);
    expect(todos.size).toBe(1 + catalogo.dictados.length + catalogo.comisiones.length);
    expect(comisionesDelAmbito('carrera', carrera.id, catalogo)).toHaveLength(catalogo.comisiones.length);
    expect(comisionesDelAmbito('dictado', dictadoId, catalogo)).toEqual((catalogo.comisionesDeDictado.get(dictadoId) ?? []).map((c) => c.id));
    expect(comisionesDelAmbito('comision', comision.id, catalogo)).toEqual([comision.id]);
  });

  it('el selector de alta ofrece solo lo que está dentro del alcance', () => {
    const tutor = seed.tablas.alcance.filter((a) => a.user_id === seed.perfiles_demo.find((p) => p.clave === 'tutor')?.user_id);
    const delTutor = ambitosDelAlcance(catalogo, tutor, 'tutor');
    expect(delTutor.map((o) => o.ambito)).toEqual(['comision']);
    const coordinacion = seed.tablas.alcance.filter((a) => a.user_id === seed.perfiles_demo.find((p) => p.clave === 'coordinacion')?.user_id);
    const deCarrera = ambitosDelAlcance(catalogo, coordinacion, 'coordinacion_carrera');
    expect(deCarrera.filter((o) => o.ambito === 'carrera')).toHaveLength(1);
    expect(deCarrera.filter((o) => o.ambito === 'comision')).toHaveLength(catalogo.comisiones.length);
    const materia = seed.tablas.alcance.filter((a) => a.tipo === 'dictado').slice(0, 1);
    const deMateria = ambitosDelAlcance(catalogo, materia, 'coordinacion_materia');
    expect(deMateria.filter((o) => o.ambito === 'carrera')).toHaveLength(0);
    expect(deMateria.filter((o) => o.ambito === 'dictado')).toHaveLength(1);
    expect(ambitosDelAlcance(catalogo, [], 'admin').filter((o) => o.ambito === 'carrera')).toHaveLength(catalogo.carreras.length);
    expect(ambitosDelAlcance(catalogo, [], 'lectura')).toEqual([]);
  });

  it('nombra los ámbitos y respeta los filtros globales', () => {
    expect(nombreDeAmbito('comision', comision.id, catalogo)).toMatch(/^\w+ · Comisión \d+$/);
    expect(ambitoConArticulo('comision', comision.id, catalogo)).toMatch(/^la comisión /);
    expect(ambitoConArticulo('carrera', carrera.id, catalogo)).toBe(`la carrera ${carrera.nombre}`);
    const globales = { comisionIds: new Set([comision.id]), dictadoIds: new Set([dictadoId]), carreraIds: new Set<string>() };
    expect(dentroDeFiltros('comision', comision.id, globales)).toBe(true);
    expect(dentroDeFiltros('dictado', dictadoId, globales)).toBe(true);
    expect(dentroDeFiltros('carrera', carrera.id, globales)).toBe(false);
  });
});

describe('bandeja: filtros, orden y lote', () => {
  const ahora = new Date('2026-11-21T13:00:00.000Z');
  const globales = { comisionIds: new Set([comision.id]), dictadoIds: new Set([dictadoId]), carreraIds: new Set([carrera.id]) };
  const contexto = { ahora, yo: 'yo', globales };
  const lista: AlertaGestion[] = [
    alerta({ id: '1', nivel: 'aviso', abierta_en: '2026-10-01T10:00:00.000Z' }),
    alerta({ id: '2', nivel: 'critica', abierta_en: '2026-11-20T10:00:00.000Z', responsable_id: 'yo', estado: 'en_revision' }),
    alerta({ id: '3', nivel: 'critica', abierta_en: '2026-11-01T10:00:00.000Z', tipo: 'sin_datos_frescos' }),
    alerta({ id: '4', estado: 'resuelta', cerrada_en: '2026-11-18T10:00:00.000Z', abierta_en: '2026-10-20T10:00:00.000Z' }),
    alerta({ id: '5', ambito_id: 'fuera-de-los-filtros' }),
  ];

  it('por defecto muestra abiertas y en revisión, las críticas primero y luego las más antiguas', () => {
    const sin = filtrarSinPestana(lista, FILTROS_BANDEJA_VACIOS, contexto);
    expect(sin.map((a) => a.id)).toEqual(['1', '2', '3', '4']);
    const vigentes = ordenarBandeja(sin.filter((a) => enPestana(a, 'vigentes')));
    expect(vigentes.map((a) => a.id)).toEqual(['3', '2', '1']);
    expect(contarPorPestana(sin)).toEqual({ vigentes: 3, abierta: 2, en_revision: 1, resuelta: 1, descartada: 0 });
  });

  it('filtra por nivel, tipo, responsable, antigüedad y apertura desde un día', () => {
    const ids = (f: Partial<typeof FILTROS_BANDEJA_VACIOS>) => filtrarSinPestana(lista, { ...FILTROS_BANDEJA_VACIOS, ...f }, contexto).map((a) => a.id);
    expect(ids({ nivel: 'aviso' })).toEqual(['1']);
    expect(ids({ tipo: 'sin_datos_frescos' })).toEqual(['3']);
    expect(ids({ responsable: 'yo' })).toEqual(['2']);
    expect(ids({ responsable: 'ninguno' })).toEqual(['1', '3', '4']);
    expect(ids({ antiguedad: 'hasta7' })).toEqual(['2']);
    expect(ids({ antiguedad: 'de8a30' })).toEqual(['3']);
    expect(ids({ antiguedad: 'mas30' })).toEqual(['1', '4']);
    expect(ids({ desde: '2026-11-01' })).toEqual(['2', '3']);
    expect(ids({ desde: '2026-11-20T11:00:00.000Z' })).toEqual([]);
    expect(ids({ ambito: claveAmbito('comision', comision.id) })).toEqual(['1', '2', '3', '4']);
    expect(diasAbierta(alerta({ abierta_en: '2026-10-01T10:00:00.000Z' }), ahora)).toBe(51);
  });

  it('separa del lote lo que no admite el cambio, porque el lote es de todo o nada', () => {
    const plan = planificarLote(lista.slice(0, 4), { estado: 'en_revision' });
    expect(plan.aplicables.map((a) => a.id)).toEqual(['1', '3']);
    expect(plan.excluidas.map((e) => e.alerta.id)).toEqual(['2', '4']);
    expect(planificarLote(lista.slice(0, 4), { responsable_id: 'yo' }).excluidas.map((e) => e.alerta.id)).toEqual(['2']);
    expect(planificarLote([], { estado: 'resuelta' })).toEqual({ aplicables: [], excluidas: [] });
  });
});

describe('filtros en la URL y rutas', () => {
  it('lee y escribe los filtros con el prefijo a_ sin tocar los globales', () => {
    const base = new URLSearchParams('carrera=TUP&tipo=tp');
    const con = escribirFiltrosBandeja(base, { nivel: 'critica', pestana: 'resuelta' });
    expect(con.toString()).toBe('carrera=TUP&tipo=tp&a_nivel=critica&a_estado=resuelta');
    expect(leerFiltrosBandeja(con)).toMatchObject({ nivel: 'critica', pestana: 'resuelta', tipo: '' });
    expect(escribirFiltrosBandeja(con, { nivel: '', pestana: 'vigentes' }).toString()).toBe('carrera=TUP&tipo=tp');
    expect(rutaDeBandeja()).toBe('/alertas');
    expect(rutaDeBandeja({ nivel: 'critica' })).toBe('/alertas?a_nivel=critica');
  });

  it('ignora valores inválidos de la URL', () => {
    const f = leerFiltrosBandeja(new URLSearchParams('a_nivel=x&a_estado=y&a_edad=z&a_desde=ayer'));
    expect(f).toEqual(FILTROS_BANDEJA_VACIOS);
  });
});

describe('última visita y insignia', () => {
  it('avisa de las alertas posteriores a la última visita y nombra primero la crítica más reciente', () => {
    const vivas = [alerta({ id: '1', nivel: 'aviso', abierta_en: '2026-11-15T10:00:00.000Z' }), alerta({ id: '2', abierta_en: '2026-11-18T10:00:00.000Z' }), alerta({ id: '3', abierta_en: '2026-10-01T10:00:00.000Z' })];
    const aviso = evaluarAviso('2026-11-10T00:00:00.000Z', vivas);
    expect(aviso?.cantidad).toBe(2);
    expect(aviso?.critica?.id).toBe('2');
    expect(evaluarAviso('2026-11-30T00:00:00.000Z', vivas)).toBeNull();
    expect(evaluarAviso(null, vivas)).toBeNull();
  });

  it('el almacenamiento que falla no rompe nada', () => {
    const roto = { getItem: () => { throw new Error('bloqueado'); }, setItem: () => { throw new Error('bloqueado'); } };
    expect(leerVisita(roto, 'k')).toBeNull();
    expect(guardarVisita(roto, 'k', new Date())).toBe(false);
    expect(leerVisita(null, 'k')).toBeNull();
    expect(guardarVisita(null, 'k', new Date())).toBe(false);
    expect(leerVisita({ getItem: () => 'no es una fecha', setItem: () => undefined }, 'k')).toBeNull();
    expect(almacenLocal()).not.toBeUndefined();
  });

  it('cuenta y etiqueta la insignia', () => {
    expect(etiquetaDeInsignia(cuentaDeAlertas([{ nivel: 'critica' }, { nivel: 'critica' }, { nivel: 'aviso' }, { nivel: 'aviso' }, { nivel: 'aviso' }]))).toBe('5 alertas abiertas, 2 críticas');
    expect(etiquetaDeInsignia({ total: 1, criticas: 1 })).toBe('1 alerta abierta, 1 crítica');
    expect(etiquetaDeInsignia({ total: 3, criticas: 0 })).toBe('3 alertas abiertas');
  });
});
