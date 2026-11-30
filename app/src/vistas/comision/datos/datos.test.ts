import { describe, expect, it } from 'vitest';

import { describirResultado, textoDeAcceso, textoDeMotivo } from './armarComision';
import { enlacePerfilMoodle } from './enlaces';

describe('describirResultado', () => {
  it('cada estado de entrega trae símbolo y texto', () => {
    expect(describirResultado({ entrega: 'sin_entrega', correccion: 'pendiente', nota: null, nota_texto: null })).toMatchObject({ simbolo: '✗', texto: 'Sin entrega', nivel: 'critica' });
    expect(describirResultado({ entrega: 'borrador', correccion: 'pendiente', nota: null, nota_texto: null })).toMatchObject({ simbolo: '◐', texto: 'Borrador' });
    expect(describirResultado({ entrega: 'entregada', correccion: 'corregida', nota: 66, nota_texto: '66,00' })).toMatchObject({ simbolo: '✓', texto: 'Corregida 66,00' });
    expect(describirResultado({ entrega: 'entregada', correccion: 'pendiente', nota: null, nota_texto: null }).texto).toBe('Entregada, corrección pendiente');
    expect(describirResultado({ entrega: 'no_aplica', correccion: 'no_aplica', nota: null, nota_texto: null }).texto).toBe('No aplica');
    expect(describirResultado(undefined).texto).toBe('Sin dato');
  });
});

describe('textos de estado y acceso', () => {
  it('traduce los motivos guardados y deja pasar los desconocidos', () => {
    expect(textoDeMotivo('nunca_abrio')).toBe('Nunca abrió la materia');
    expect(textoDeMotivo('otro_motivo')).toBe('otro_motivo');
  });

  it('el acceso sin dato o nunca no inventa una fecha', () => {
    expect(textoDeAcceso('sin_dato', null)).toBe('Sin dato');
    expect(textoDeAcceso('nunca', null)).toBe('Nunca ingresó');
    expect(textoDeAcceso('registrado', '2026-11-20T13:00:00.000Z')).toBe('20/11/2026 10:00');
  });
});

describe('enlacePerfilMoodle', () => {
  it('arma el enlace solo con la URL del campus y el id de Moodle', () => {
    expect(enlacePerfilMoodle('https://campus-a.example.edu/', 42)).toBe('https://campus-a.example.edu/user/profile.php?id=42');
  });

  it('rechaza esquemas que no son http(s) y URL inválidas', () => {
    expect(enlacePerfilMoodle('javascript:alert(1)', 1)).toBeNull();
    expect(enlacePerfilMoodle('no es una url', 1)).toBeNull();
    expect(enlacePerfilMoodle(undefined, 1)).toBeNull();
  });
});
