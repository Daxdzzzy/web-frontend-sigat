/**
 * Carga masiva de usuarios por CSV (QA-14). El backend no tiene endpoint de importación:
 * cada fila válida se crea con el mismo POST /usuarios del formulario y el servidor valida de nuevo.
 */
import { cedulaValida, codigoTecnicoValido, correoValido, telefonoValido, usuarioValido } from '@/core/utils/validaciones';
import type { NewUserInput, UserRole } from '@/data/models/types';

export const COLUMNAS = ['cedula', 'nombre', 'apellido', 'correo', 'telefono', 'direccion', 'usuario', 'rol', 'contrasena', 'centro_acopio', 'municipio', 'codigo_tecnico'] as const;
const OBLIGATORIAS = ['cedula', 'nombre', 'apellido', 'correo', 'usuario', 'rol'] as const;

export const PLANTILLA = `${COLUMNAS.join(';')}\n1094000001;Ana;Pérez;ana.perez@correo.co;3001234567;Vereda El Uvo;ana.perez;Productor;;;123;\n`;

export interface FilaImportacion { linea: number; datos: NewUserInput; errores: string[] }

const sinTildes = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const ROLES: Record<string, UserRole> = {
  administrador: 'Administrador', agronomo: 'Agrónomo', agronomo_supervisor: 'Agrónomo', tecnico: 'Técnico', productor: 'Productor',
};

/** CSV de Excel: separador «;» o «,» (el de la cabecera) y comillas dobles con "" como escape. */
export function leerCsv(texto: string): string[][] {
  const limpio = texto.replace(/^﻿/, '');
  const primera = limpio.split(/\r?\n/, 1)[0];
  const sep = primera.split(';').length >= primera.split(',').length ? ';' : ',';
  const filas: string[][] = []; let fila: string[] = []; let campo = ''; let comillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (comillas) {
      if (c === '"' && limpio[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') comillas = false; else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) { fila.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && limpio[i + 1] === '\n') i++;
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas.filter(f => f.some(v => v.trim()));
}

/** Convierte el CSV en filas con sus errores. Lanza Error si la cabecera no sirve. */
export function analizarCsv(texto: string): FilaImportacion[] {
  const [cabecera, ...cuerpo] = leerCsv(texto);
  if (!cabecera) throw new Error('El archivo está vacío.');
  const idx = new Map(cabecera.map((h, i) => [sinTildes(h), i]));
  const faltan = OBLIGATORIAS.filter(c => !idx.has(c));
  if (faltan.length) throw new Error(`Faltan columnas obligatorias: ${faltan.join(', ')}. Descarga la plantilla.`);
  if (!cuerpo.length) throw new Error('El archivo no tiene filas de datos.');
  const vistos = { cedula: new Set<string>(), usuario: new Set<string>() };
  return cuerpo.map((celdas, n) => {
    const v = (c: (typeof COLUMNAS)[number]) => (idx.has(c) ? (celdas[idx.get(c)!] ?? '').trim() : '');
    const rol = ROLES[sinTildes(v('rol')).replace(/\s+/g, '_')];
    const datos: NewUserInput = {
      cedula: v('cedula'), firstName: v('nombre'), lastName: v('apellido'), email: v('correo'), phone: v('telefono'), address: v('direccion'),
      username: v('usuario'), password: v('contrasena'), role: rol as UserRole, // sin rol la fila no se envía
      centerId: v('centro_acopio') || undefined,
      municipalityId: v('municipio') || undefined, technicianCode: v('codigo_tecnico') || undefined,
    };
    const e: string[] = [];
    if (!cedulaValida(datos.cedula)) e.push('Cédula: solo números, de 5 a 15 dígitos.');
    else if (vistos.cedula.has(datos.cedula)) e.push('Cédula repetida en el archivo.');
    if (!datos.firstName || !datos.lastName) e.push('Faltan nombres o apellidos.');
    if (!correoValido(datos.email)) e.push('Correo no válido.');
    if (!telefonoValido(datos.phone ?? '')) e.push('Teléfono: solo números (7 a 15), con + opcional.');
    if (!usuarioValido(datos.username)) e.push('Usuario: 3 a 64 caracteres (letras, números, punto, guion o @).');
    else if (vistos.usuario.has(datos.username.toLowerCase())) e.push('Usuario repetido en el archivo.');
    if (datos.password && datos.password.length < 10) e.push('La contraseña temporal debe tener al menos 10 caracteres.');
    if (!rol) e.push('Rol no válido: Administrador, Agrónomo, Técnico o Productor.');
    const id = (x?: string) => !x || /^[0-9]+$/.test(x);
    if (!id(datos.centerId) || !id(datos.municipalityId)) e.push('Centro de acopio y municipio van como número (id).');
    if ((rol === 'Técnico' || rol === 'Administrador') && !datos.centerId) e.push('Falta el centro de acopio (obligatorio para técnico y administrador).');
    if (rol === 'Técnico' && !codigoTecnicoValido(datos.technicianCode ?? '')) e.push('Código de técnico: 8 dígitos (Divipola + consecutivo).');
    vistos.cedula.add(datos.cedula); vistos.usuario.add(datos.username.toLowerCase());
    return { linea: n + 2, datos, errores: e };
  });
}

/** CSV de errores para entregar a quien preparó el archivo. */
export const csvErrores = (filas: { linea: number; usuario: string; error: string }[]) =>
  `linea;usuario;error\n${filas.map(f => [f.linea, f.usuario, f.error].map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n')}\n`;
