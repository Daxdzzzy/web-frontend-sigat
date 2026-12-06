import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Section, DescriptionList, StackedFacts, FormLayout, ProfileHeader, PageActions } from '@/core/ui/patterns';
import { Badge, Button, Card, DataTable, ErrorBox, Field, FilterSelect, Input, Loading, Modal, Notice, Select, Tabs, StateBadge, Textarea, useToast, type Tone } from '@/core/ui';
import { BackLink } from '@/core/ui/PageHeader';
import { usePageMeta } from '@/app/pageMeta';
import { useAuth } from '@/app/auth';
import { services } from '@/data/services';
import { useFarm } from '@/data/hooks';
import { fDate, fLong, fMtd, fNumericTime, todayIso } from '@/core/utils/format';
import { Q } from '@/features/shared/Query';
import type { Harvest, Lot, PlanningStatus } from '@/data/models/types';
import { KIND_LABEL, KIND_TABS, STATUS_TABS, canRespond, historyFilters, historyKey, invalidateAfterResponse, planningKeys, validateRejection, type KindTab, type Period } from './views';
import { ApiError } from '@/data/http/client';
import { isoConZona, observacionDeFecha, operacionPara, type OperacionAlta } from '@/core/utils/registro';
import {
  areaUnits, defaultUnit, diasDesde, doseUnits, fDec, fingerprint, invalidateAfterSelfReport, openHarvestOf, producerKeys, toApplicationInput,
  toHarvestInput, toHarvestRealVersion, validateApplication, validateHarvest, validateHarvestReal, volumeUnits,
  type ApplicationForm, type HarvestForm, type HarvestRealForm,
} from './selfReport';

/** Nombre del predio del productor en sesión (lo entrega el backend). */
const useFarmName = () => { const f = useFarm(); return f.data?.name ?? ''; };
const withFarm = (name: string, rest: string) => (name ? `${name} · ${rest}` : rest.charAt(0).toUpperCase() + rest.slice(1));
const useCrop = () => useQuery({ queryKey: ['cropLots'], queryFn: () => services.producer.cropLots() });
const useApps = (lotId?: string) => useQuery({ queryKey: producerKeys.applications(lotId), queryFn: () => services.producer.applications(lotId) });
const useHarvests = () => useQuery({ queryKey: producerKeys.harvests(), queryFn: () => services.producer.harvests() });
/** Lotes, unidades y productos de los formularios del productor (adaptadores propios, sin tocar `useLots`). */
const useLotOptions = () => useQuery({ queryKey: producerKeys.lotOptions, queryFn: () => services.producer.lotOptions() });
const useUnits = () => useQuery({ queryKey: producerKeys.units, queryFn: () => services.producer.units(), staleTime: 10 * 60_000 });
const useProducts = () => useQuery({ queryKey: producerKeys.products, queryFn: () => services.producer.products(), staleTime: 10 * 60_000 });
const scTone = (s: Lot['scenario']): Tone => (s === 'Supresión' ? 'warn' : s === 'Erradicación' ? 'ok' : 'neutral');
const ScenarioBadge = ({ s }: { s: Lot['scenario'] }) => <Badge tone={scTone(s)}>{s}</Badge>;
const None = ({ children = 'Sin registro' }: { children?: string }) => <span className="text-ink-3">{children}</span>;

/* ------------------------------------------------------------------ Inicio */
export function ProducerHome() {
  const farmName = useFarmName();
  usePageMeta('Inicio', withFarm(farmName, 'resumen de mi cultivo')); const { user } = useAuth(); const nav = useNavigate();
  const crop = useCrop(); const pl = useProducerPlannings('Pendiente'); const apps = useApps(); const hv = useHarvests();
  const lastVisited = (crop.data ?? []).map(c => c.lot).filter(l => l.lastVisit).sort((a, b) => b.lastVisit!.localeCompare(a.lastVisit!))[0];
  const pend = (pl.data ?? []).filter(p => canRespond(p, user?.id));
  const lastApp = apps.data?.[0]; const nextH = (hv.data ?? []).filter(h => h.expectedDate && !h.actualDate).sort((a, b) => a.expectedDate!.localeCompare(b.expectedDate!))[0];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] font-medium">Hola, {user?.name.split(' ')[0]}. Este es el estado de tus {crop.data?.length ?? 0} lotes{farmName ? ` en ${farmName}` : ''}.</p>
        <div className="flex gap-2"><Button variant="secondary" onClick={() => nav('/productor/cosecha/registrar')}>Registrar cosecha</Button><Button onClick={() => nav('/productor/aplicaciones/nueva')}>Registrar aplicación</Button></div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><div className="text-[11px] text-ink-2">Última visita del técnico</div><div className="my-1 text-[20px] font-bold">{lastVisited ? fDate(lastVisited.lastVisit) : 'Sin visitas'}</div><div className="text-[11px] text-brand">{lastVisited ? `Se revisaron ${lastVisited.trapsRead} de ${lastVisited.trapsTotal} trampas del ${lastVisited.name}` : 'Aún no hay visitas registradas'}</div></Card>
        <Card><div className="text-[11px] text-ink-2">Última aplicación registrada</div><div className="my-1 text-[20px] font-bold">{lastApp ? (diasDesde(lastApp.at) === 0 ? 'Hoy' : `Hace ${diasDesde(lastApp.at)} día${diasDesde(lastApp.at) === 1 ? '' : 's'}`) : 'Sin registro'}</div><div className="text-[11px] text-brand">{lastApp ? `${fDate(lastApp.at)} · ${lastApp.lotLabel}` : 'Aún sin registrar'}</div></Card>
        <Card><div className="text-[11px] text-ink-2">Próxima cosecha esperada</div><div className="my-1 text-[20px] font-bold">{nextH ? fDate(nextH.expectedDate) : 'Sin registro'}</div><div className="text-[11px] text-brand">{nextH ? `${fDec(nextH.expectedVolume)} ${nextH.unit} · ${nextH.lotLabel}` : 'Aún sin registrar'}</div></Card>
      </div>
      <Section title="Mis lotes" subtitle="Resultado de la última inspección oficial">
        <Q q={crop}>{cs => (
          <>
            <DataTable rows={cs} rowKey={c => c.lot.id} noun="lotes" columns={[
              { header: 'Lote', cell: c => <b>{c.lot.name}</b> },
              { header: 'Trampas revisadas', cell: c => `${c.lot.trapsRead} de ${c.lot.trapsTotal}` },
              { header: 'Moscas por trampa al día', cell: c => c.mtd == null ? <None>Sin lecturas</None> : <b>{fMtd(c.mtd)}</b> },
              { header: 'Situación fitosanitaria', cell: c => <ScenarioBadge s={c.lot.scenario} /> },
              { header: 'Última aplicación', cell: c => c.lastApplication === 'Sin registro' ? <None /> : c.lastApplication },
              { header: '', cell: c => <Link to={`/productor/estado/${c.lot.id}`} className="text-[12px] font-semibold text-brand">Ver lote ›</Link> },
            ]} />
            <p className="mt-2 text-[10px] text-ink-3">Supresión = hay presencia baja de mosca y se aplican medidas para reducirla. Erradicación = presencia muy baja, cercana a cero.</p>
          </>
        )}</Q>
      </Section>
      <Notice tone="info" title="Lo que registras tú (aplicaciones y cosecha) queda en tu historial como autoreporte y no cambia el resultado de la inspección oficial.">El concepto para exportar todavía no se emite: falta <button className="font-semibold underline" onClick={() => nav('/productor/estado')}>definir el umbral oficial</button>.</Notice>
      <Card>
        <div className="flex items-center justify-between gap-3">
          <div><div className="flex items-center gap-2 text-[14px] font-semibold">Planeaciones {pend.length > 0 && <Badge tone="warn">Nueva</Badge>}</div>
            <p className="text-[11px] text-ink-2">{pend.length ? `${pend.length} pendiente${pend.length > 1 ? 's' : ''} de responder · ${pend[0].activity} · ${fLong(pend[0].date).toLowerCase()} · enviada por ${pend[0].createdByName} (agrónomo)` : 'No tienes planeaciones pendientes de responder.'}</p></div>
          <Link to="/productor/planeaciones" className="whitespace-nowrap text-[12px] font-semibold text-brand">Ver planeaciones ›</Link>
        </div>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ Mi cultivo */
export function MyCrop() {
  const farmName = useFarmName(); const q = useCrop();
  usePageMeta('Mi cultivo', withFarm(farmName, `durazno · ${q.data?.length ?? 0} lote${q.data?.length === 1 ? '' : 's'}`));
  return (
    <div className="space-y-4">
      <p className="text-[13px] font-medium">Tus lotes y lo último que se registró en cada uno.</p>
      <Q q={q}>{cs => (
        <div className="grid gap-4 md:grid-cols-2">{cs.map(c => (
          <Card key={c.lot.id}>
            <div className="flex items-start justify-between"><div><h3 className="text-[16px] font-semibold">{c.lot.name}</h3><div className="mt-1.5"><ScenarioBadge s={c.lot.scenario} /></div></div>
              <Link to={`/productor/estado/${c.lot.id}`} className="text-[12px] font-semibold text-brand">Ver estado del lote ›</Link></div>
            <dl className="mt-3 divide-y divide-line/70 text-[12px]">{([['Trampas del lote', c.trapRange, true], ['Última visita del técnico', c.lastVisit, !c.lastVisit.startsWith('Sin')], ['Última aplicación', c.lastApplication, c.lastApplication !== 'Sin registro'], ['Cosecha esperada', c.expectedHarvest, c.expectedHarvest !== 'Sin registro']] as const).map(([k, v, has]) => (
              <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-ink-2">{k}</dt><dd className={has ? 'font-semibold' : 'text-ink-3'}>{v}</dd></div>))}</dl>
          </Card>))}</div>
      )}</Q>
      <p className="text-[10px] text-ink-3">Solo el técnico registra las visitas y las lecturas de trampas; tú registras tus aplicaciones y tu cosecha.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Estado del lote */
export function LotState() {
  const { id } = useParams(); const crop = useCrop(); const lotId = id ?? crop.data?.[0]?.lot.id ?? ''; const nav = useNavigate(); const farmName = useFarmName();
  const q = useQuery({ queryKey: ['lotStatus', lotId], queryFn: () => services.producer.lotStatus(lotId), enabled: !!lotId });
  usePageMeta('Estado del lote', [q.data?.lot.name, farmName].filter(Boolean).join(' · '));
  if (!lotId) return crop.error ? <ErrorBox error={crop.error} /> : crop.isLoading ? <Loading /> : <Notice tone="info">Aún no tienes lotes registrados.</Notice>;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between"><BackLink to="/productor/mi-cultivo">Volver a Mi cultivo</BackLink>
        <div className="flex gap-2"><Button variant="secondary" onClick={() => nav('/productor/cosecha/registrar?lote=' + lotId)}>Registrar cosecha</Button><Button onClick={() => nav('/productor/aplicaciones/nueva?lote=' + lotId)}>Registrar aplicación</Button></div></div>
      <Q q={q}>{s => (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><h3 className="mb-2 text-[14px] font-semibold">Resumen del lote</h3>
            <StackedFacts rows={[['Situación fitosanitaria', s.situation, s.situationNote], ['Moscas por trampa al día', fMtd(s.mtd), s.mtdNote], ['Concepto para exportar', s.concept, s.conceptNote], ['Etapa del cultivo', s.stage, s.stageNote], ['Última aplicación', s.lastApplication, s.lastApplicationNote], ['Cosecha', s.harvest, s.harvestNote], ['Hallazgos fitosanitarios vigentes', s.findings, s.findingsNote]]} /></Card>
          <Card className="flex flex-col"><h3 className="text-[14px] font-semibold">Línea de tiempo del lote</h3><p className="mb-3 text-[10px] text-ink-3">Ordenada por la fecha en que ocurrió</p>
            <ol className="relative flex-1 space-y-5 pl-5 before:absolute before:left-[4px] before:top-1 before:h-[calc(100%-8px)] before:w-px before:bg-line">{s.timeline.map((t, i) => (
              <li key={i} className="relative flex items-start justify-between gap-3"><span className={`absolute -left-5 top-1 h-2.5 w-2.5 rounded-full ${t.badge === 'Autoreporte' ? 'bg-info' : 'bg-brand'}`} />
                <div><div className="text-[10px] text-ink-2">{fDate(t.at)}</div><div className="text-[13px] font-semibold">{t.title}</div><div className="text-[11px] text-ink-2">{t.subtitle}</div></div>
                <Badge tone={t.badge === 'Autoreporte' ? 'info' : 'ok'}>{t.badge}</Badge></li>))}</ol>
            <Link to="/productor/historial" className="mt-4 text-[12px] font-semibold text-brand">Ver historial completo ›</Link></Card>
        </div>
      )}</Q>
    </div>
  );
}

/* ------------------------------------------------------------------ Aplicaciones (PW03) */
const lineageTone = (l: string): Tone => (l === 'Autoreporte' ? 'info' : 'ok');

export function Applications() {
  usePageMeta('Aplicaciones', 'Aplicaciones fitosanitarias que registras en tus lotes'); const nav = useNavigate();
  const lots = useLotOptions(); const [lot, setLot] = useState('');
  const apps = useApps(lot || undefined);
  // El listado llega del más reciente al más antiguo: la primera de cada lote es la última aplicación.
  const latestByLot = useMemo(() => {
    const m = new Map<string, NonNullable<typeof apps.data>[number]>();
    for (const a of apps.data ?? []) if (!m.has(a.lotId)) m.set(a.lotId, a);
    return [...m.values()];
  }, [apps.data]);
  return (
    <div className="space-y-4">
      <PageActions intro="Registra cada fumigación u otra aplicación para tener tu propio control."><Button onClick={() => nav('/productor/aplicaciones/nueva' + (lot ? `?lote=${lot}` : ''))}>Registrar aplicación</Button></PageActions>
      <div className="w-64"><FilterSelect label="Lote" value={lot} onChange={setLot} options={[{ value: '', label: 'Todos los lotes' }, ...(lots.data ?? []).map(l => ({ value: l.id, label: l.name }))]} /></div>
      <Section title="Última aplicación por lote">
        <Q q={apps}>{() => <DataTable rows={latestByLot} rowKey={a => a.lotId} noun="lotes" empty="Aún no has registrado aplicaciones." columns={[
          { header: 'Lote', cell: a => <b>{a.lotLabel}</b> },
          { header: 'Última aplicación', cell: a => fDate(a.at) },
          { header: 'Días desde la aplicación', cell: a => { const n = diasDesde(a.at); return `${n} día${n === 1 ? '' : 's'}`; } },
          { header: 'Producto', cell: a => a.product }]} />}</Q>
      </Section>
      <Section title="Mis aplicaciones registradas" subtitle={`${apps.data?.length ?? 0} registro${apps.data?.length === 1 ? '' : 's'}`}>
        <Q q={apps}>{as => <DataTable rows={as} rowKey={a => a.registroId} noun="registros" empty="Aún no has registrado aplicaciones." footnote="Las aplicaciones son autoreportes: quedan en tu historial y no cambian el resultado de la inspección oficial." columns={[
          { header: 'Fecha', cell: a => <b>{fDate(a.at)}</b> }, { header: 'Lote', cell: a => a.lotLabel }, { header: 'Producto', cell: a => a.product },
          { header: 'Dosis', cell: a => `${fDec(a.dose)} ${a.doseUnit}` }, { header: 'Área tratada', cell: a => `${fDec(a.area)} ${a.areaUnit}` },
          { header: 'Responsable', cell: a => a.responsible ?? '—' },
          { header: 'Registro', cell: a => <span className="flex items-center gap-1.5"><Badge tone={lineageTone(a.lineage)}>{a.lineage}</Badge>{a.version > 1 && <span className="text-[10px] text-ink-3">v{a.version}</span>}</span> }]} />}</Q>
      </Section>
    </div>
  );
}

const OTRO_PRODUCTO = '__otro__';
export function NewApplication() {
  usePageMeta('Registrar aplicación', 'Aplicación · nuevo registro'); const { user } = useAuth(); const nav = useNavigate(); const qc = useQueryClient(); const toast = useToast(); const [sp] = useSearchParams();
  const lots = useLotOptions(); const units = useUnits(); const prods = useProducts();
  const dUnits = useMemo(() => doseUnits(units.data ?? []), [units.data]); const aUnits = useMemo(() => areaUnits(units.data ?? []), [units.data]);
  const [f, setF] = useState<ApplicationForm>({ lotId: sp.get('lote') ?? '', at: todayIso(), productMode: 'catalogo', productId: '', productText: '', dose: '', doseUnitId: '', area: '', areaUnitId: '', who: user?.name ?? '', note: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const catalogOk = (prods.data?.length ?? 0) > 0;
  // Valores efectivos: el área toma «ha» del catálogo si existe; la unidad de la dosis la elige siempre el usuario
  // (no hay una unidad de dosis «natural» que se pueda suponer). Producto en texto libre si el catálogo está vacío.
  const form: ApplicationForm = { ...f, productMode: catalogOk ? f.productMode : 'texto', areaUnitId: f.areaUnitId || defaultUnit(aUnits, 'ha') };
  const op = useRef<OperacionAlta | null>(null); // mismo registro_id en los reintentos del mismo contenido
  const m = useMutation({
    mutationFn: (input: ReturnType<typeof toApplicationInput>) => services.producer.registerApplication(input),
    onSuccess: async () => { op.current = null; await invalidateAfterSelfReport(qc, 'applications'); toast('Aplicación registrada.'); nav('/productor/aplicaciones'); },
  });
  const set = (k: keyof ApplicationForm) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const unitsMissing = units.isSuccess && (!dUnits.length || !aUnits.length);
  const go = () => {
    const e = validateApplication(form, { today: todayIso(), lots: lots.data ?? [], units: units.data ?? [] }); setErrs(e);
    if (Object.keys(e).length) return;
    const o = operacionPara(op.current, fingerprint(form), () => observacionDeFecha(form.at)); op.current = o;
    m.mutate(toApplicationInput(form, o));
  };
  const n = Object.keys(errs).length; const bd = (k: string) => (errs[k] ? 'border-danger' : '');
  return (
    <div><BackLink to="/productor/aplicaciones">Volver a Aplicaciones</BackLink>
      <FormLayout title="Datos de la aplicación" subtitle="Las observaciones son opcionales; el resto es obligatorio." errorCount={n} aside={<><p>Tu registro queda como autoreporte y no cambia el resultado de la inspección oficial.</p><p>Las unidades vienen del catálogo institucional.</p><p>El técnico verá tu aplicación en el historial del lote.</p></>}>
          <div className="space-y-3">
            {lots.error && <ErrorBox error={lots.error} />}
            {units.error && <ErrorBox error={units.error} />}
            {unitsMissing && <Notice tone="warn" title="Faltan unidades en el catálogo">El catálogo institucional de unidades no tiene unidades de {!dUnits.length ? 'dosis' : 'área'}. Pide al administrador que las registre.</Notice>}
            {lots.isSuccess && !lots.data.length && <Notice tone="info">Aún no tienes lotes registrados.</Notice>}
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Lote" error={errs.lotId}><Select value={f.lotId} onChange={set('lotId')} className={bd('lotId')} disabled={lots.isLoading}><option value="">{lots.isLoading ? 'Cargando lotes…' : 'Selecciona un lote'}</option>{lots.data?.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
              <Field label="Fecha de la aplicación" error={errs.at}><Input type="date" max={todayIso()} value={f.at} onChange={set('at')} className={bd('at')} /></Field>
            </div>
            {form.productMode === 'catalogo'
              ? <Field label="Producto aplicado" error={errs.product} hint="Elige uno de los productos registrados o escribe otro."><Select value={f.productId} onChange={e => e.target.value === OTRO_PRODUCTO ? setF({ ...f, productMode: 'texto', productId: '' }) : setF({ ...f, productId: e.target.value })} className={bd('product')}><option value="">Selecciona un producto</option>{prods.data?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value={OTRO_PRODUCTO}>Otro (escribir el nombre)</option></Select></Field>
              : <Field label="Producto aplicado" error={errs.product} hint={catalogOk ? undefined : prods.isLoading ? 'Cargando el catálogo de productos…' : 'El catálogo oficial de productos aún no tiene registros: escribe el nombre del producto.'}>
                  <Input value={f.productText} maxLength={150} onChange={set('productText')} className={bd('product')} />
                  {catalogOk && <button type="button" className="mt-1 text-[11px] font-semibold text-brand" onClick={() => setF({ ...f, productMode: 'catalogo', productText: '' })}>Elegir del catálogo</button>}
                </Field>}
            {prods.error && <p className="text-[11px] text-ink-3">No se pudo cargar el catálogo de productos; puedes escribir el nombre.</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Dosis" error={errs.dose}><div className="flex gap-2"><Input type="number" min={0} step="any" inputMode="decimal" value={f.dose} onChange={set('dose')} className={bd('dose')} /><Select value={form.doseUnitId} onChange={set('doseUnitId')} className={`w-44 ${bd('dose')}`} disabled={!dUnits.length}><option value="">Unidad</option>{dUnits.map(u => <option key={u.id} value={u.id}>{u.symbol}</option>)}</Select></div></Field>
              <Field label="Área tratada" error={errs.area}><div className="flex gap-2"><Input type="number" min={0} step="any" inputMode="decimal" value={f.area} onChange={set('area')} className={bd('area')} /><Select value={form.areaUnitId} onChange={set('areaUnitId')} className="w-28" disabled={!aUnits.length}>{aUnits.map(u => <option key={u.id} value={u.id}>{u.symbol}</option>)}</Select></div></Field>
            </div>
            <Field label="Persona responsable" error={errs.who}><Input value={f.who} maxLength={150} onChange={set('who')} className={bd('who')} /></Field>
            <Field label="Observaciones (opcional)" error={errs.note}><Textarea rows={2} maxLength={1000} value={f.note} onChange={set('note')} /></Field>
            {m.error && <ErrorBox error={m.error} />}
            <div className="flex justify-center gap-3 pt-2"><Button disabled={m.isPending || unitsMissing || units.isLoading} onClick={go}>{m.isPending ? 'Guardando…' : 'Guardar aplicación'}</Button><Button variant="secondary" onClick={() => nav('/productor/aplicaciones')}>Cancelar</Button></div>
          </div>
      </FormLayout>
    </div>
  );
}

/* ------------------------------------------------------------------ Cosecha (PW04) */
export function Harvests() {
  usePageMeta('Cosecha', 'Cosecha esperada y real de tus lotes'); const q = useHarvests(); const nav = useNavigate();
  return (
    <div className="space-y-4">
      <PageActions intro="Registra cuándo esperas cosechar y, cuando cosechas, completa la cosecha real."><Button onClick={() => nav('/productor/cosecha/registrar')}>Registrar cosecha</Button></PageActions>
      <Section title="Mis cosechas">
        <Q q={q}>{hs => <DataTable rows={hs} rowKey={h => h.registroId} noun="registros" empty="Aún no has registrado cosechas." footnote="La cosecha es autoreporte: queda en tu historial y no cambia el resultado de la inspección oficial. Cada corrección crea una versión nueva; la anterior se conserva." columns={[
          { header: 'Lote', cell: h => <b>{h.lotLabel}</b> },
          { header: 'Cosecha esperada', cell: h => <span><b>{fDate(h.expectedDate)}</b> · {fDec(h.expectedVolume)} {h.unit}</span> },
          { header: 'Cosecha real', cell: h => h.actualDate ? <span><b>{fDate(h.actualDate)}</b>{h.actualVolume != null ? ` · ${fDec(h.actualVolume)} ${h.unit}` : ''}</span> : <None>Pendiente</None> },
          { header: 'Registro', cell: h => <span className="flex items-center gap-1.5"><Badge tone={lineageTone(h.lineage)}>{h.lineage}</Badge>{h.version > 1 && <span className="text-[10px] text-ink-3">v{h.version}</span>}</span> },
          { header: '', cell: h => <button className="text-[12px] font-semibold text-brand" onClick={() => nav(`/productor/cosecha/registrar?registro=${encodeURIComponent(h.registroId)}`)}>{h.actualDate ? 'Corregir cosecha real' : 'Registrar cosecha real'} ›</button> }]} />}</Q>
      </Section>
    </div>
  );
}

/** Alta de una cosecha nueva (`?lote=`) o cosecha real de una existente (`?registro=`, nueva versión). */
export function NewHarvest() {
  const [sp] = useSearchParams(); const registro = sp.get('registro');
  return registro ? <HarvestRealVersion registroId={registro} /> : <NewHarvestForm />;
}

function NewHarvestForm() {
  usePageMeta('Registrar cosecha', 'Cosecha · nuevo registro'); const lots = useLotOptions(); const units = useUnits(); const hv = useHarvests(); const nav = useNavigate(); const qc = useQueryClient(); const toast = useToast(); const [sp] = useSearchParams();
  const vUnits = useMemo(() => volumeUnits(units.data ?? []), [units.data]);
  const [f, setF] = useState<HarvestForm>({ lotId: sp.get('lote') ?? '', expectedDate: '', expectedVolume: '', unitId: '', actualDate: '', actualVolume: '' }); const [errs, setErrs] = useState<Record<string, string>>({});
  const form: HarvestForm = { ...f, unitId: f.unitId || defaultUnit(vUnits, 'kg') };
  const op = useRef<OperacionAlta | null>(null);
  const m = useMutation({
    mutationFn: (input: ReturnType<typeof toHarvestInput>) => services.producer.registerHarvest(input),
    onSuccess: async () => { op.current = null; await invalidateAfterSelfReport(qc, 'harvests'); toast('Cosecha registrada.'); nav('/productor/cosecha'); },
  });
  const set = (k: keyof HarvestForm) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const open = f.lotId ? openHarvestOf(hv.data ?? [], f.lotId) : undefined;
  const go = () => {
    const e = validateHarvest(form, { today: todayIso(), harvests: hv.data ?? [] }); setErrs(e);
    if (Object.keys(e).length) return;
    const o = operacionPara(op.current, fingerprint(form), () => isoConZona(new Date())); op.current = o;
    m.mutate(toHarvestInput(form, o));
  };
  const n = Object.keys(errs).length; const bd = (k: string) => (errs[k] ? 'border-danger' : '');
  const unitsMissing = units.isSuccess && !vUnits.length;
  return (
    <div><BackLink to="/productor/cosecha">Volver a Cosecha</BackLink>
      <FormLayout title="Datos de la cosecha" errorCount={n} aside={<><p>La cosecha esperada es obligatoria; la real puedes completarla después desde el listado.</p><p>Solo puede haber una cosecha abierta (sin cosecha real) por lote.</p><p>Tu registro queda como autoreporte y no cambia el resultado de la inspección oficial.</p></>}>
          <div className="space-y-3">
            {lots.error && <ErrorBox error={lots.error} />}
            {units.error && <ErrorBox error={units.error} />}
            {hv.error && <ErrorBox error={hv.error} />}
            {unitsMissing && <Notice tone="warn" title="Faltan unidades en el catálogo">El catálogo institucional de unidades no tiene unidades de masa o volumen. Pide al administrador que las registre.</Notice>}
            <Field label="Lote" error={errs.lotId}><Select value={f.lotId} onChange={set('lotId')} className={bd('lotId')} disabled={lots.isLoading}><option value="">{lots.isLoading ? 'Cargando lotes…' : 'Selecciona un lote'}</option>{lots.data?.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</Select></Field>
            {open && <Notice tone="warn" title="Este lote ya tiene una cosecha abierta">Esperada el {fDate(open.expectedDate)}. <button className="font-semibold underline" onClick={() => nav(`/productor/cosecha/registrar?registro=${encodeURIComponent(open.registroId)}`)}>Registrar su cosecha real</button></Notice>}
            <div className="text-[12px] font-semibold">Cosecha esperada</div>
            <div className="grid gap-3 md:grid-cols-2"><Field label="Fecha" error={errs.expectedDate}><Input type="date" value={f.expectedDate} onChange={set('expectedDate')} className={bd('expectedDate')} /></Field>
              <Field label="Volumen" error={errs.expectedVolume || errs.unitId}><div className="flex gap-2"><Input type="number" min={0} step="any" inputMode="decimal" value={f.expectedVolume} onChange={set('expectedVolume')} className={bd('expectedVolume')} /><Select value={form.unitId} onChange={set('unitId')} className="w-28" disabled={!vUnits.length}>{vUnits.map(u => <option key={u.id} value={u.id}>{u.symbol}</option>)}</Select></div></Field></div>
            <div className="text-[12px] font-semibold">Cosecha real (opcional)</div>
            <div className="grid gap-3 md:grid-cols-2"><Field label="Fecha" error={errs.actualDate}><Input type="date" max={todayIso()} value={f.actualDate} onChange={set('actualDate')} className={bd('actualDate')} /></Field>
              <Field label="Volumen" error={errs.actualVolume} hint="En la misma unidad del volumen esperado."><Input type="number" min={0} step="any" inputMode="decimal" value={f.actualVolume} onChange={set('actualVolume')} className={bd('actualVolume')} /></Field></div>
            {m.error && <ErrorBox error={m.error} />}
            <div className="flex justify-center gap-3 pt-2"><Button disabled={m.isPending || unitsMissing || units.isLoading || !!open} onClick={go}>{m.isPending ? 'Guardando…' : 'Guardar cosecha'}</Button><Button variant="secondary" onClick={() => nav('/productor/cosecha')}>Cancelar</Button></div>
          </div>
      </FormLayout>
    </div>
  );
}

function HarvestRealVersion({ registroId }: { registroId: string }) {
  usePageMeta('Cosecha real', 'Cosecha · nueva versión del registro'); const hv = useHarvests();
  return (
    <div><BackLink to="/productor/cosecha">Volver a Cosecha</BackLink>
      <Q q={hv}>{hs => { const h = hs.find(x => x.registroId === registroId); return h ? <HarvestRealForm key={h.registroId} h={h} /> : <Notice tone="warn" title="No se encontró la cosecha">Puede haber sido anulada o no pertenecer a tus lotes.</Notice>; }}</Q>
    </div>
  );
}

function HarvestRealForm({ h }: { h: Harvest }) {
  const nav = useNavigate(); const qc = useQueryClient(); const toast = useToast();
  const [f, setF] = useState<HarvestRealForm>({ actualDate: h.actualDate ?? '', actualVolume: h.actualVolume != null ? String(h.actualVolume) : '', reason: '' }); const [errs, setErrs] = useState<Record<string, string>>({});
  const m = useMutation({
    mutationFn: () => services.producer.versionHarvest(toHarvestRealVersion(h, f)),
    onSuccess: async () => { await invalidateAfterSelfReport(qc, 'harvests'); toast(h.actualDate ? 'Cosecha real corregida.' : 'Cosecha real registrada.'); nav('/productor/cosecha'); },
    // 412: otra versión se guardó antes. Se recarga la vigente para que el usuario revise y reintente.
    onError: err => { if (err instanceof ApiError && err.status === 412) qc.invalidateQueries({ queryKey: ['harvests'] }); },
  });
  const set = (k: keyof HarvestRealForm) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const go = () => { const e = validateHarvestReal(f, { today: todayIso(), harvest: h }); setErrs(e); if (!Object.keys(e).length) m.mutate(); };
  const bd = (k: string) => (errs[k] ? 'border-danger' : '');
  return (
    <FormLayout title={h.actualDate ? 'Corregir la cosecha real' : 'Registrar la cosecha real'} subtitle={`${h.lotLabel} · versión vigente ${h.version}`} errorCount={Object.keys(errs).length} aside={<><p>Se guarda como una versión nueva del mismo registro; la anterior queda en el historial.</p><p>Si alguien guardó otra versión antes, verás un aviso y deberás revisar los datos.</p></>}>
      <div className="space-y-3">
        <DescriptionList rows={[['Lote', h.lotLabel], ['Cosecha esperada', `${fDate(h.expectedDate)} · ${fDec(h.expectedVolume)} ${h.unit}`]]} />
        <div className="grid gap-3 md:grid-cols-2"><Field label="Fecha real" error={errs.actualDate}><Input type="date" max={todayIso()} value={f.actualDate} onChange={set('actualDate')} className={bd('actualDate')} /></Field>
          <Field label={`Volumen real (${h.unit})`} error={errs.actualVolume}><Input type="number" min={0} step="any" inputMode="decimal" value={f.actualVolume} onChange={set('actualVolume')} className={bd('actualVolume')} /></Field></div>
        <Field label="Motivo del cambio" error={errs.reason} hint="Entre 5 y 500 caracteres."><Textarea rows={2} maxLength={500} value={f.reason} onChange={set('reason')} className={bd('reason')} /></Field>
        {m.error && <ErrorBox error={m.error} />}
        <div className="flex justify-center gap-3 pt-2"><Button disabled={m.isPending} onClick={go}>{m.isPending ? 'Guardando…' : 'Guardar cosecha real'}</Button><Button variant="secondary" onClick={() => nav('/productor/cosecha')}>Cancelar</Button></div>
      </div>
    </FormLayout>
  );
}

/* ------------------------------------------------------------------ Historial (PW05) */
export function ProducerHistory() {
  usePageMeta('Historial', 'Visitas, aplicaciones y cosecha de tus lotes'); const lots = useLotOptions();
  const [lot, setLot] = useState(''); const [per, setPer] = useState<Period>('todo'); const [kind, setKind] = useState<KindTab>('todo');
  // El instante de «desde» se fija al elegir el período (no en cada render) para que la clave de la consulta sea estable.
  const filters = useMemo(() => historyFilters({ lot, period: per, kind }), [lot, per, kind]);
  const q = useQuery({ queryKey: historyKey(filters), queryFn: () => services.producer.history(filters), placeholderData: prev => prev });
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-56"><FilterSelect label="Lote" value={lot} onChange={setLot} options={[{ value: '', label: 'Todos los lotes' }, ...(lots.data ?? []).map(l => ({ value: l.id, label: l.name }))]} /></div>
        <div className="w-56"><FilterSelect label="Período" value={per} onChange={v => setPer(v as Period)} options={[{ value: 'todo', label: 'Todo el período' }, { value: '7', label: 'Últimos 7 días' }, { value: '30', label: 'Últimos 30 días' }]} /></div>
        <div className="ml-auto"><Tabs variant="pill" value={kind} onChange={setKind} items={KIND_TABS} /></div>
      </div>
      {q.isFetching && q.data && <p className="mb-2 text-[11px] text-ink-3">Actualizando…</p>}
      <Q q={q}>{hs => <DataTable rows={hs} rowKey={h => h.key} noun="registros" empty="No hay actividad registrada para estos filtros." footnote="Las visitas, hallazgos y etapas son de la inspección oficial; las aplicaciones y la cosecha son autoreportes tuyos." columns={[
        { header: 'Fecha', cell: h => <b>{fNumericTime(h.at)}</b> }, { header: 'Lote', cell: h => h.lotLabel },
        { header: 'Actividad', cell: h => <span><span className="block text-[10px] text-ink-3">{KIND_LABEL[h.kind]}</span>{h.title}{h.detail && <span className="block text-[11px] text-ink-2">{h.detail}</span>}</span> },
        { header: 'Registrado por', cell: h => <span>{h.author}<span className="block text-[10px] text-ink-3">{h.authorRole}</span></span> },
        { header: 'Tipo', cell: h => <Badge tone={lineageTone(h.lineage)}>{h.lineage}</Badge> }]} />}</Q>
    </Card>
  );
}

/* ------------------------------------------------------------------ Planeaciones (PW07) */
const useProducerPlannings = (status?: PlanningStatus) => useQuery({ queryKey: planningKeys.list(status), queryFn: () => services.producer.plannings({ inbox: 'recibidas', status }) });

export function ProducerPlannings() {
  usePageMeta('Planeaciones', 'Planeaciones que envía tu agrónomo'); const nav = useNavigate(); const [t, setT] = useState<'' | PlanningStatus>(''); const loc = useLocation(); const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => { const s = (loc.state as { flash?: string } | null)?.flash; if (s) { setFlash(s); window.history.replaceState({}, ''); } }, [loc.state]);
  const q = useProducerPlannings(t || undefined); // el estado lo filtra el servidor
  return (
    <div className="space-y-3">
      {flash && <Notice tone="ok">{flash}</Notice>}
      <Card><Tabs variant="pill" value={t} onChange={setT} items={STATUS_TABS.map(x => ({ value: x.value, label: x.value === t && q.data ? `${x.label} (${q.data.length})` : x.label }))} />
        <div className="mt-3"><Q q={q}>{ps => <DataTable rows={ps} rowKey={p => p.id} noun="registros" empty="No tienes planeaciones en esta bandeja." onRowClick={p => nav(`/productor/planeaciones/${p.id}`)} footnote="Tu agrónomo envía las planeaciones. Revisa cada una y acéptala o recházala con un motivo." columns={[
          { header: 'Fecha propuesta', cell: p => <b>{fLong(p.date)}</b> }, { header: 'Actividad', cell: p => p.activity },
          { header: 'Lotes', cell: p => p.lotNames.join(', ') || '—' }, { header: 'Enviada por', cell: p => p.createdByName },
          { header: 'Estado', cell: p => <StateBadge s={p.status} /> }, { header: 'Acciones', cell: p => <span className="text-[12px] font-semibold text-brand">{p.status === 'Pendiente' ? 'Responder ›' : 'Ver detalle ›'}</span> }]} />}</Q></div></Card>
    </div>
  );
}

/**
 * Detalle del productor. Usa el adaptador propio (`services.producer.planning`) porque `httpPlanning`,
 * compartido con el agrónomo, todavía no traduce el contrato (ver informe de coordinación). Cuando se
 * conecte allí, esta ruta puede volver a `features/shared/PlanningDetail`.
 */
export function ProducerPlanningDetail() {
  usePageMeta('Planeaciones', 'Detalle de la planeación'); const { id = '' } = useParams(); const { user } = useAuth(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: planningKeys.detail(id), queryFn: () => services.producer.planning(id), enabled: !!id });
  const [modal, setModal] = useState(false); const [reason, setReason] = useState(''); const [err, setErr] = useState('');
  const respond = useMutation({
    mutationFn: (v: { d: 'Aceptada' | 'Rechazada'; r?: string }) => services.producer.respondPlanning(id, v.d, v.r),
    onSuccess: async p => {
      qc.setQueryData(planningKeys.detail(id), p); await invalidateAfterResponse(qc, id); setModal(false);
      nav('/productor/planeaciones', { state: { flash: p.status === 'Aceptada' ? `Aceptaste la planeación «${p.activity}».` : `Rechazaste «${p.activity}». Tu agrónomo puede ver el motivo y reprogramar.` } });
    },
    // 409 PLANIFICACION_YA_RESPONDIDA: se recarga para mostrar el estado real.
    onError: e => { if (e instanceof ApiError && e.status === 409) qc.invalidateQueries({ queryKey: planningKeys.detail(id) }); },
  });
  const reject = () => { const e = validateRejection(reason); setErr(e ?? ''); if (!e) respond.mutate({ d: 'Rechazada', r: reason }); };
  return (
    <div className="mx-auto max-w-[620px]">
      <BackLink to="/productor/planeaciones">Volver a planeaciones</BackLink>
      <Q q={q}>{p => {
        const puede = canRespond(p, user?.id);
        return (
          <div className="space-y-5">
            {p.status === 'Rechazada' && <Notice tone="danger" title="Planeación rechazada">Rechazaste «{p.activity}». Tu agrónomo puede ver el motivo.</Notice>}
            {p.status === 'Aceptada' && <Notice tone="ok" title="Planeación aceptada">Quedó confirmada para el {fLong(p.date)}.</Notice>}
            {p.status === 'Completada' && <Notice tone="ok" title="Planeación completada">La actividad ya se ejecutó.</Notice>}
            {p.status === 'Pendiente' && <Notice tone="warn" title="Pendiente de respuesta">{puede ? 'Acepta o rechaza esta planeación.' : 'Esta planeación no está dirigida a tu usuario.'}</Notice>}
            {p.rejectionReason && <div><h3 className="mb-1.5 text-[13px] font-bold">Motivo del rechazo</h3><div className="rounded-[10px] border border-danger-line bg-danger-soft p-3 text-[12px] italic">“{p.rejectionReason}”{p.respondedAt && <div className="mt-1 text-[10px] not-italic text-ink-3">{fNumericTime(p.respondedAt)}</div>}</div></div>}
            <div><h3 className="mb-2 text-[13px] font-bold">Información de la planeación</h3>
              <DescriptionList rows={[
                ['Actividad', p.activity],
                ['Fecha propuesta', p.dateEnd && p.dateEnd !== p.date ? `${fLong(p.date)} al ${fLong(p.dateEnd)}` : fLong(p.date)],
                ...(p.schedule ? [['Horario', p.schedule] as [string, string]] : []),
                ['Enviada por', p.createdByName],
                ['Lotes', p.lotNames.join(', ') || '—'],
                ['Estado', p.status],
                ...(p.respondedAt ? [['Respondida', `${fNumericTime(p.respondedAt)}${p.respondedBy ? ` · ${p.respondedBy}` : ''}`] as [string, string]] : []),
              ]} /></div>
            <div><h3 className="mb-2 text-[13px] font-bold">Documento de instrucciones</h3>
              <p className="text-[12px] text-ink-2">{p.document ? `${p.document.name}${p.document.size ? ` · ${p.document.size}` : ''} (la descarga aún no está disponible en el servidor)` : 'Sin documento adjunto.'}</p></div>
            <div><h3 className="mb-2 text-[13px] font-bold">Observaciones</h3><div className="rounded-[10px] border border-line bg-white px-3 py-2.5 text-[12px] text-ink-2">{p.observations || 'Sin observaciones'}</div></div>
            {p.responseNote && p.status !== 'Rechazada' && <div><h3 className="mb-2 text-[13px] font-bold">Tu observación al aceptar</h3><p className="text-[12px] text-ink-2">{p.responseNote}</p></div>}
            {respond.error && !modal && <ErrorBox error={respond.error} />}
            <div className="mx-auto flex max-w-[300px] flex-col gap-2">
              {puede && <><Button onClick={() => respond.mutate({ d: 'Aceptada' })} disabled={respond.isPending}>{respond.isPending ? 'Enviando…' : 'Aceptar planeación'}</Button>
                <Button variant="dangerSoft" disabled={respond.isPending} onClick={() => { setReason(''); setErr(''); respond.reset(); setModal(true); }}>Rechazar planeación</Button></>}
              <Button variant="secondary" onClick={() => nav('/productor/planeaciones')}>Volver a mis planeaciones</Button>
            </div>
          </div>
        );
      }}</Q>
      <Modal open={modal} onClose={() => setModal(false)} title="Rechazar la planeación" subtitle="El agrónomo verá tu motivo y podrá preparar una nueva.">
        <Field label="Motivo del rechazo (10 a 500 caracteres)" error={err}><Textarea rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} autoFocus /></Field>
        <p className="mt-1 text-right text-[10px] text-ink-3">{reason.trim().length}/500</p>
        {respond.error && <div className="mt-3"><ErrorBox error={respond.error} /></div>}
        <div className="mt-4 space-y-2"><Button block variant="danger" disabled={respond.isPending} onClick={reject}>{respond.isPending ? 'Enviando…' : 'Rechazar planeación'}</Button><Button block variant="secondary" onClick={() => setModal(false)}>Cancelar</Button></div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ Perfil (PW06) */
export function Profile() {
  usePageMeta('Mi perfil', 'Datos de tu cuenta en SIGAT'); const { user } = useAuth(); const farmName = useFarmName();
  const perfil = useQuery({ queryKey: ['ownProfile'], queryFn: () => services.producer.profile() });
  const cultivo = useQuery({ queryKey: ['cropSummary'], queryFn: () => services.producer.cropSummary(), retry: false });
  const apps = useApps(); const hv = useHarvests();
  const cuenta = (n: number | undefined) => (n == null ? '—' : `${n} registro${n === 1 ? '' : 's'}`);
  // /productor/cultivo responde 501 en `develop` hasta que se publique el backend del Sprint 5.
  const cultivoNoDisponible = cultivo.error instanceof ApiError && cultivo.error.status === 501;
  const vigilancia = cultivo.data ? (cultivo.data.surveillanceActive ? 'Activa (algún lote con periodo de trampeo abierto)' : 'Sin periodo de trampeo abierto') : cultivo.isLoading ? 'Cargando…' : 'No disponible';
  return (
    <div className="space-y-4"><BackLink to="/productor/inicio">Volver</BackLink>
      <Q q={perfil}>{p => (
        <ProfileHeader initials={user?.initials ?? p.name.split(' ').map(x => x[0]).slice(0, 2).join('')} name={p.name} subtitle={[p.roleLabel, farmName].filter(Boolean).join(' · ')} badges={<Badge tone="info">{p.roleLabel}</Badge>} />
      )}</Q>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Datos de la cuenta"><Q q={perfil}>{p => <DescriptionList rows={[
          ['Nombre completo', p.name], ['Usuario', p.username], ['Rol en SIGAT', p.roleLabel],
          ['Correo electrónico', p.email ?? 'Sin registrar'], ['Teléfono', p.phone ?? 'Sin registrar'],
          ['Última actualización', p.updatedAt ? fNumericTime(p.updatedAt) : '—'],
        ]} />}</Q></Section>
        <Section title="Mi cultivo">
          {cultivo.error && !cultivoNoDisponible && <div className="mb-2"><ErrorBox error={cultivo.error} /></div>}
          <DescriptionList rows={[
            ['Predio', farmName || '—'],
            ['Cultivo', cultivo.data?.crop ?? '—'],
            ['Lotes', cultivo.data ? String(cultivo.data.lotCount) : '—'],
            ['Vigilancia', vigilancia],
            ['Mis aplicaciones registradas', apps.isError ? 'No disponible' : cuenta(apps.data?.length)],
            ['Mis cosechas', hv.isError ? 'No disponible' : cuenta(hv.data?.length)],
          ]} />
          {cultivoNoDisponible && <p className="mt-2 text-[10px] text-ink-3">El resumen del cultivo aún no está disponible en el servidor.</p>}
        </Section>
      </div>
      <p className="text-[10px] text-ink-3">La edición de datos, la foto de perfil y el cambio de contraseña todavía no están disponibles en el portal. Las inspecciones oficiales son gestionadas por el técnico.</p>
    </div>
  );
}
