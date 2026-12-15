import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { Badge, Button, Card, DataTable, Notice, useAlerts } from '@/core/ui';
import { usePageMeta } from '@/app/pageMeta';
import { services } from '@/data/services';
import { analizarCsv, COLUMNAS, csvErrores, PLANTILLA, type FilaImportacion } from './importUsers';

type Estado = 'pendiente' | 'creado' | 'error';
type Fila = FilaImportacion & { estado: Estado; mensaje?: string };

const descargar = (nombre: string, texto: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿', texto], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre; a.click(); URL.revokeObjectURL(a.href);
};

export default function Imports() {
  usePageMeta('Importaciones', 'Carga masiva de usuarios desde CSV');
  const qc = useQueryClient(); const alerts = useAlerts();
  const [archivo, setArchivo] = useState('');
  const [filas, setFilas] = useState<Fila[]>([]);
  const [errorArchivo, setErrorArchivo] = useState('');
  const [cargando, setCargando] = useState(false);

  const leer = async (f?: File) => {
    setFilas([]); setErrorArchivo(''); setArchivo(f?.name ?? '');
    if (!f) return;
    try { setFilas(analizarCsv(await f.text()).map(x => ({ ...x, estado: 'pendiente' }))); }
    catch (e) { setErrorArchivo(e instanceof Error ? e.message : String(e)); }
  };

  const validas = filas.filter(f => !f.errores.length && f.estado === 'pendiente');
  const importar = async () => {
    setCargando(true);
    // Una a una: el servidor valida cada fila y una que falle no detiene las demás.
    for (const f of validas) {
      let cambio: Partial<Fila>;
      try { await services.admin.createUser(f.datos); cambio = { estado: 'creado' }; }
      catch (e) { cambio = { estado: 'error', mensaje: e instanceof Error ? e.message : String(e) }; }
      setFilas(prev => prev.map(x => (x.linea === f.linea ? { ...x, ...cambio } : x)));
    }
    setCargando(false);
    qc.invalidateQueries({ queryKey: ['users'] }); qc.invalidateQueries({ queryKey: ['audit'] });
    alerts.success('Importación terminada', 'Revisa el resultado de cada fila.');
  };

  const creados = filas.filter(f => f.estado === 'creado').length;
  const conError = filas.flatMap(f => (f.errores.length ? [{ linea: f.linea, usuario: f.datos.username, error: f.errores.join(' ') }]
    : f.estado === 'error' ? [{ linea: f.linea, usuario: f.datos.username, error: f.mensaje ?? '' }] : []));

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 text-[13px] font-semibold">Archivo CSV de usuarios</h2>
        <p className="mb-3 text-[12px] text-ink-2">
          Columnas: {COLUMNAS.join(', ')}. Separador «;» o «,». Centro de acopio y municipio van como número; el técnico lleva código de 8 dígitos.
          Si la contraseña queda vacía, asígnala después desde «Usuarios».
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-[12.5px] font-medium hover:bg-surface-tint">
            <Upload size={14} /> {archivo || 'Elegir archivo…'}
            <input type="file" accept=".csv,text/csv" className="sr-only" disabled={cargando} onChange={e => { leer(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <Button variant="secondary" onClick={() => descargar('plantilla_usuarios.csv', PLANTILLA)}><Download size={14} className="mr-1 inline" />Descargar plantilla</Button>
        </div>
        {errorArchivo && <div className="mt-3"><Notice tone="danger" title="No se pudo leer el archivo">{errorArchivo}</Notice></div>}
      </Card>

      {filas.length > 0 && (
        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[12px]">
              <b>{filas.length}</b> filas · <b>{filas.filter(f => !f.errores.length).length}</b> válidas · <b>{creados}</b> creadas · <b>{conError.length}</b> con error
            </div>
            <div className="flex gap-2">
              {conError.length > 0 && <Button variant="secondary" onClick={() => descargar('errores_importacion.csv', csvErrores(conError))}><Download size={14} className="mr-1 inline" />Descargar errores</Button>}
              <Button disabled={!validas.length || cargando} onClick={importar}>{cargando ? 'Importando…' : `Importar ${validas.length} filas válidas`}</Button>
            </div>
          </div>
          <DataTable rows={filas} rowKey={f => String(f.linea)} noun="filas" footnote="Las filas con error no se envían. El servidor valida de nuevo cada usuario (cédula, usuario o correo ya registrados, centro o municipio inexistente)." columns={[
            { header: 'Línea', cell: f => f.linea },
            { header: 'Usuario', cell: f => <span><b>{f.datos.username}</b><span className="block text-[10px] text-ink-2">{f.datos.firstName} {f.datos.lastName} · C.C. {f.datos.cedula}</span></span> },
            { header: 'Rol', cell: f => f.datos.role ?? '—' },
            { header: 'Resultado', cell: f => f.errores.length ? <Badge tone="danger">Con errores</Badge> : f.estado === 'creado' ? <Badge tone="ok">Creado</Badge> : f.estado === 'error' ? <Badge tone="danger">Rechazado</Badge> : <Badge>Listo</Badge> },
            { header: 'Detalle', cell: f => <span className="text-[11px] text-danger">{f.errores.join(' ') || f.mensaje}</span> },
          ]} />
        </Card>
      )}
    </div>
  );
}
