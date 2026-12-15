import { describe, expect, it } from 'vitest';
import { analizarCsv, csvErrores, leerCsv, PLANTILLA } from './importUsers';

const CAB = 'cedula;nombre;apellido;correo;telefono;direccion;usuario;rol;contrasena;centro_acopio;municipio;codigo_tecnico';

describe('leerCsv', () => {
  it('detecta coma o punto y coma, respeta comillas y quita el BOM', () => {
    expect(leerCsv('﻿a;b\r\n"x;y";"di ""z"""\n')).toEqual([['a', 'b'], ['x;y', 'di "z"']]);
    expect(leerCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('ignora filas vacías', () => expect(leerCsv('a;b\n;\n\n1;2\n')).toEqual([['a', 'b'], ['1', '2']]));
});

describe('analizarCsv', () => {
  it('la plantilla es válida y mapea el rol', () => {
    const [f] = analizarCsv(PLANTILLA);
    expect(f.errores).toEqual([]);
    expect(f.linea).toBe(2);
    expect(f.datos).toMatchObject({ cedula: '1094000001', role: 'Productor', municipalityId: '123', centerId: undefined });
  });
  it('acepta el rol sin tilde, en mayúsculas o con el código del backend', () => {
    const filas = analizarCsv(`${CAB}\n11111;A;B;a@b.co;;;u1;AGRONOMO_SUPERVISOR;;;;\n22222;A;B;c@d.co;;;u2;agronomo;;;;`);
    expect(filas.map(f => f.datos.role)).toEqual(['Agrónomo', 'Agrónomo']);
  });
  it('marca errores por fila y duplicados dentro del archivo', () => {
    const filas = analizarCsv(`${CAB}\n12;A;;malo;12;;x;Jefe;corta;;;\n33333;A;B;a@b.co;;;dup;Técnico;;;;123\n44444;A;B;a@b.co;;;DUP;Productor;;;;`);
    expect(filas[0].errores).toHaveLength(7);
    expect(filas[1].errores).toEqual(['Falta el centro de acopio (obligatorio para técnico y administrador).', 'Código de técnico: 8 dígitos (Divipola + consecutivo).']);
    expect(filas[2].errores).toEqual(['Usuario repetido en el archivo.']);
  });
  it('rechaza cabecera incompleta o archivo sin datos', () => {
    expect(() => analizarCsv('cedula;nombre\n1;2')).toThrow(/apellido, correo, usuario, rol/);
    expect(() => analizarCsv(CAB)).toThrow(/no tiene filas/);
    expect(() => analizarCsv('')).toThrow(/vacío/);
  });
});

it('csvErrores escapa comillas', () => {
  expect(csvErrores([{ linea: 3, usuario: 'u', error: 'Dice "no"' }])).toBe('linea;usuario;error\n"3";"u";"Dice ""no"""\n');
});
