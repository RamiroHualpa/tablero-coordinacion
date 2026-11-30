/**
 * Reglas de coherencia entre campos que el JSON Schema no puede expresar.
 *
 * Se ejecuta solo sobre documentos que ya pasaron el esquema. Cada regla agrega sus errores sin
 * cortar las demás. La contraparte de Python es `contrato/python/src/contrato_tablero/coherencia.py`;
 * ambas deben dar los mismos códigos sobre el mismo documento.
 */

import { bytesUtf8, canonizar, sha256Hex } from './canonico';
import { puntero } from './errores';
import type { CodigoError, ErrorValidacion } from './errores';
import { excede, parsearFecha } from './fechas';
import type { Instante } from './fechas';
import type { Actividad, Alumno, SeguimientoSnapshot } from './tipos.generado';

export const LIMITE_EXTENSIONES_BYTES = 256 * 1024;
export const NUMERO_MAXIMO = 1_000_000_000;

type Ruta = (string | number)[];

function error(codigo: CodigoError, ruta: string, mensaje: string): ErrorValidacion {
  return { codigo, ruta, mensaje };
}

// --- números y textos ---------------------------------------------------------------------------

export function numeroSoportado(valor: number): boolean {
  if (!Number.isFinite(valor) || Math.abs(valor) > NUMERO_MAXIMO) return false;
  return Math.floor(valor * 10000 + 0.5) / 10000 === valor;
}

const ASCII_IMPRIMIBLE = /^[ -~]*$/;

function problemaDeTexto(texto: string, permiteSaltos: boolean): string | null {
  if (ASCII_IMPRIMIBLE.test(texto)) return null;
  for (let i = 0; i < texto.length; i++) {
    const codigo = texto.charCodeAt(i);
    if (codigo >= 0xd800 && codigo <= 0xdbff) {
      const siguiente = texto.charCodeAt(i + 1);
      if (siguiente >= 0xdc00 && siguiente <= 0xdfff) {
        i++;
        continue;
      }
      return 'contiene un sustituto Unicode suelto';
    }
    if (codigo >= 0xdc00 && codigo <= 0xdfff) return 'contiene un sustituto Unicode suelto';
    const esControl = codigo < 0x20 || (codigo >= 0x7f && codigo <= 0x9f);
    if (esControl && !(permiteSaltos && (codigo === 0x09 || codigo === 0x0a))) {
      return `contiene el carácter de control U+${codigo.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return texto.normalize('NFC') === texto ? null : 'no está en forma NFC';
}

function esContenedor(valor: unknown): valor is Record<string, unknown> | unknown[] {
  return typeof valor === 'object' && valor !== null;
}

function recorrer(valor: Record<string, unknown> | unknown[], ruta: Ruta, errores: ErrorValidacion[]): void {
  const entradas: [string | number, unknown][] = Array.isArray(valor)
    ? valor.map((hijo, posicion): [number, unknown] => [posicion, hijo])
    : Object.entries(valor);
  const esObjeto = !Array.isArray(valor);
  for (const [clave, hijo] of entradas) {
    if (esObjeto) {
      const problema = problemaDeTexto(String(clave), false);
      if (problema !== null) {
        errores.push(error('TEXTO_NO_NORMALIZADO', puntero([...ruta, clave]), `La clave ${problema}.`));
      }
    }
    if (typeof hijo === 'string') {
      const esTitulo = ruta.length === 2 && ruta[0] === 'actividades' && clave === 'titulo';
      const problema = problemaDeTexto(hijo, esTitulo);
      if (problema !== null) {
        errores.push(error('TEXTO_NO_NORMALIZADO', puntero([...ruta, clave]), `El texto ${problema}.`));
      }
    } else if (typeof hijo === 'number') {
      if (!numeroSoportado(hijo)) {
        errores.push(
          error(
            'NUMERO_NO_SOPORTADO',
            puntero([...ruta, clave]),
            'Número con más de 4 decimales o de valor absoluto mayor que 1 000 000 000.',
          ),
        );
      }
    } else if (esContenedor(hijo)) {
      ruta.push(clave);
      recorrer(hijo, ruta, errores);
      ruta.pop();
    }
  }
}

// --- reglas por entidad ----------------------------------------------------------------------------

class Fechas {
  corte: Instante | null = null;

  constructor(readonly errores: ErrorValidacion[]) {}

  existe(texto: string, ruta: string): Instante | null {
    const instante = parsearFecha(texto);
    if (instante === null) {
      this.errores.push(error('FECHA_INVALIDA', ruta, `La fecha ${texto} no existe en el calendario.`));
    }
    return instante;
  }

  noPosteriorAlCorte(texto: string, ruta: string): void {
    const instante = this.existe(texto, ruta);
    if (instante !== null && this.corte !== null && excede(instante, this.corte)) {
      this.errores.push(
        error('FECHA_POSTERIOR_AL_CORTE', ruta, 'La fecha supera la fecha de corte en más de 300 segundos.'),
      );
    }
  }
}

function actividades(lista: Actividad[], fechas: Fechas, errores: ErrorValidacion[]): Map<number, Actividad> {
  const porCmid = new Map<number, Actividad>();
  lista.forEach((actividad, posicion) => {
    const ruta = puntero(['actividades', posicion]);
    if (porCmid.has(actividad.cmid)) {
      errores.push(error('ACTIVIDAD_DUPLICADA', ruta, `El cmid ${String(actividad.cmid)} ya existe.`));
    } else {
      porCmid.set(actividad.cmid, actividad);
    }
    if (actividad.vence !== null) fechas.existe(actividad.vence, `${ruta}/vence`);
    if (actividad.escala !== null && actividad.nota_max !== actividad.escala.valores.length) {
      errores.push(
        error('ESCALA_INCOHERENTE', ruta, 'nota_max debe ser igual a la cantidad de valores de la escala.'),
      );
    }
  });
  return porCmid;
}

function acceso(
  estado: Alumno['acceso_materia'],
  fecha: string | null,
  nombres: [string, string],
  ruta: string,
  fechas: Fechas,
): void {
  if ((estado === 'registrado') !== (fecha !== null)) {
    const conOSin = fecha === null ? 'no tiene' : 'tiene';
    fechas.errores.push(
      error(
        'ACCESO_INCOHERENTE',
        ruta,
        `${nombres[0]} es ${estado} y ${nombres[1]} ${conOSin} fecha (la fecha solo va con registrado).`,
      ),
    );
  }
  if (fecha !== null) fechas.noPosteriorAlCorte(fecha, `${ruta}/${nombres[1]}`);
}

function resultadoCoherente(
  resultado: Alumno['resultados'][number],
  ruta: string,
  errores: ErrorValidacion[],
): void {
  const { entrega, correccion, nota, nota_texto: notaTexto } = resultado;
  const motivos: string[] = [];
  if ((entrega === 'sin_entrega' || entrega === 'no_aplica') && resultado.entregada_en !== null) {
    motivos.push(`entrega ${entrega} no admite entregada_en`);
  }
  if (entrega === 'no_aplica' && correccion !== 'no_aplica') {
    motivos.push('entrega no_aplica exige correccion no_aplica');
  }
  if ((correccion === 'pendiente' || correccion === 'no_aplica') && (nota !== null || resultado.calificada_en !== null)) {
    motivos.push(`correccion ${correccion} no admite nota ni calificada_en`);
  }
  if (correccion === 'corregida' && nota === null) motivos.push('correccion corregida exige nota');
  if (nota === null && notaTexto !== null) motivos.push('nota_texto exige nota');
  for (const motivo of motivos) errores.push(error('RESULTADO_INCOHERENTE', ruta, motivo));
}

function notaEnRango(nota: number, actividad: Actividad): boolean {
  if (nota < 0) return false;
  if (actividad.escala !== null) {
    return Number.isInteger(nota) && nota >= 1 && nota <= actividad.escala.valores.length;
  }
  return actividad.nota_max === null || nota <= actividad.nota_max;
}

function verificarAlumno(
  alumno: Alumno,
  ruta: string,
  porCmid: Map<number, Actividad>,
  fechas: Fechas,
): void {
  const errores = fechas.errores;
  acceso(alumno.acceso_materia, alumno.ultimo_acceso_materia, ['acceso_materia', 'ultimo_acceso_materia'], ruta, fechas);
  acceso(alumno.acceso_campus, alumno.ultimo_acceso_campus, ['acceso_campus', 'ultimo_acceso_campus'], ruta, fechas);
  const vistos = new Set<number>();
  alumno.resultados.forEach((resultado, posicion) => {
    const rutaResultado = `${ruta}/resultados/${String(posicion)}`;
    const actividad = porCmid.get(resultado.cmid);
    if (actividad === undefined) {
      errores.push(
        error('RESULTADO_ACTIVIDAD_INEXISTENTE', rutaResultado, `El cmid ${String(resultado.cmid)} no está en actividades.`),
      );
    }
    if (vistos.has(resultado.cmid)) {
      errores.push(error('RESULTADO_DUPLICADO', rutaResultado, `El cmid ${String(resultado.cmid)} ya tiene resultado.`));
    }
    vistos.add(resultado.cmid);
    resultadoCoherente(resultado, rutaResultado, errores);
    if (resultado.nota !== null && actividad !== undefined && !notaEnRango(resultado.nota, actividad)) {
      errores.push(
        error('NOTA_FUERA_DE_RANGO', `${rutaResultado}/nota`, 'La nota es negativa, supera el máximo o no es una posición de la escala.'),
      );
    }
    if (resultado.entregada_en !== null) fechas.noPosteriorAlCorte(resultado.entregada_en, `${rutaResultado}/entregada_en`);
    if (resultado.calificada_en !== null) fechas.noPosteriorAlCorte(resultado.calificada_en, `${rutaResultado}/calificada_en`);
  });
  if ([...porCmid.keys()].some((cmid) => !vistos.has(cmid))) {
    errores.push(error('MATRIZ_INCOMPLETA', ruta, 'Falta el resultado de alguna actividad.'));
  }
}

function comisiones(documento: SeguimientoSnapshot, porCmid: Map<number, Actividad>, fechas: Fechas): void {
  const errores = fechas.errores;
  const grupos = new Set<number>();
  documento.comisiones.forEach((comision, posicionComision) => {
    const ruta = puntero(['comisiones', posicionComision]);
    if (grupos.has(comision.moodle_group_id)) {
      errores.push(error('COMISION_DUPLICADA', ruta, `El grupo ${String(comision.moodle_group_id)} ya existe.`));
    }
    grupos.add(comision.moodle_group_id);
    const docentes = new Set<number>();
    comision.docentes.forEach((docente, posicion) => {
      if (docentes.has(docente.moodle_user_id)) {
        errores.push(
          error('DOCENTE_DUPLICADO', `${ruta}/docentes/${String(posicion)}`, `El docente ${String(docente.moodle_user_id)} ya figura en la comisión.`),
        );
      }
      docentes.add(docente.moodle_user_id);
    });
    const alumnos = new Set<number>();
    comision.alumnos.forEach((alumno, posicion) => {
      const rutaAlumno = `${ruta}/alumnos/${String(posicion)}`;
      if (alumnos.has(alumno.moodle_user_id)) {
        errores.push(
          error('ALUMNO_DUPLICADO', rutaAlumno, `El alumno ${String(alumno.moodle_user_id)} ya figura en la comisión.`),
        );
      }
      alumnos.add(alumno.moodle_user_id);
      verificarAlumno(alumno, rutaAlumno, porCmid, fechas);
    });
  });
}

async function extensionesYHash(
  documento: SeguimientoSnapshot,
  canonico: string,
  errores: ErrorValidacion[],
): Promise<void> {
  const bloques: unknown[] = [];
  if (documento.extensiones !== undefined) bloques.push(documento.extensiones);
  for (const comision of documento.comisiones) {
    for (const alumno of comision.alumnos) {
      if (alumno.extensiones !== undefined) bloques.push(alumno.extensiones);
    }
  }
  const total = bloques.reduce<number>((suma, bloque) => suma + bytesUtf8(canonizar(bloque)), 0);
  if (total > LIMITE_EXTENSIONES_BYTES) {
    errores.push(error('EXTENSIONES_DEMASIADO_GRANDES', '', 'El JSON canónico de todos los bloques extensiones supera 256 KiB.'));
  }
  if (documento.generado.hash !== (await sha256Hex(canonico))) {
    errores.push(error('HASH_NO_COINCIDE', '/generado/hash', 'generado.hash no coincide con el hash canónico recalculado.'));
  }
}

/**
 * Errores de coherencia de un documento que ya cumple el esquema.
 * `canonico` es el JSON canónico del documento sin `generado` (null si no se pudo calcular).
 */
export async function verificar(documento: SeguimientoSnapshot, canonico: string | null): Promise<ErrorValidacion[]> {
  const errores: ErrorValidacion[] = [];
  recorrer(documento as unknown as Record<string, unknown>, [], errores);
  const formaCanonicaIndefinida = errores.length > 0;

  const fechas = new Fechas(errores);
  const generadoEn = fechas.existe(documento.generado.en, '/generado/en');
  const corte = fechas.existe(documento.fecha_corte, '/fecha_corte');
  fechas.corte = corte;
  if (corte !== null && generadoEn !== null && excede(corte, generadoEn)) {
    errores.push(
      error('FECHA_POSTERIOR_AL_CORTE', '/fecha_corte', 'La fecha de corte supera la fecha de generación en más de 300 segundos.'),
    );
  }
  const porCmid = actividades(documento.actividades, fechas, errores);
  comisiones(documento, porCmid, fechas);

  // Con números o textos no soportados la forma canónica no está definida: no se hashea.
  if (!formaCanonicaIndefinida && canonico !== null) await extensionesYHash(documento, canonico, errores);
  return errores;
}
