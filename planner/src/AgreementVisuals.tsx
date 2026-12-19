import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { Icon } from './components';
import { documentBlob } from './documents';
import { detectorKinds, pointIcon } from './detector-config';
import type { FloorPlan, Point, Project } from './model';
import { panelFinish } from './panel-finishes';
import { SensorPhoto } from './SensorPreview';
import { sensorLabel } from './sensor-layout';
import { usePlanAppearance } from './PlanAppearance';

function PlanPage({ projectId, plan }: { projectId: string; plan: FloorPlan }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const appearance = usePlanAppearance(plan.documentId, plan.page);
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [fileError, setFileError] = useState(false);
  const [result, setResult] = useState<{ page: number; ready: boolean }>();
  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof import('./pdf').openPdf> | undefined;
    async function load() {
      const [data, { openPdf }] = await Promise.all([documentBlob(projectId, plan.documentId).then(b => b.arrayBuffer()), import('./pdf')]);
      if (!active) return;
      task = openPdf(data);
      const doc = await task.promise;
      if (active) setPdf(doc);
    }
    load().catch(() => { if (active) setFileError(true); });
    return () => { active = false; void task?.destroy(); };
  }, [projectId, plan.documentId]);
  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let rendering: RenderTask | undefined;
    const node = canvas.current!;
    const pageNumber = plan.page;
    async function draw(doc: PDFDocumentProxy) {
      const page = await doc.getPage(pageNumber);
      if (!active) return;
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(780 / size.width, 320 / size.height) });
      node.width = Math.ceil(viewport.width);
      node.height = Math.ceil(viewport.height);
      rendering = page.render({ canvas: node, viewport });
      await rendering.promise;
      if (active) {
        appearance.inspect(node);
        setResult({ page: pageNumber, ready: true });
      }
    }
    draw(pdf).catch(() => { if (active) setResult({ page: pageNumber, ready: false }); });
    return () => { active = false; rendering?.cancel(); };
  }, [pdf, plan.page]);
  const ready = result?.page === plan.page && result.ready;
  const failed = fileError || (result?.page === plan.page && !result.ready);
  return <div className="agreement-sheet">
    <canvas ref={canvas} data-plan-tone={appearance.tone} hidden={!ready} role="img" aria-label={`Rzut projektu, strona ${plan.page}`}/>
    {!ready && <span role="status"><Icon name="Map" size={21}/>{failed ? 'Podgląd niedostępny' : 'Wczytywanie rzutu…'}</span>}
  </div>;
}

export function AgreementCover({ project }: { project: Project }) {
  const [selected, setSelected] = useState('');
  const plans: { label: string; plan: FloorPlan; key: string }[] = [];
  const add = (label: string, plan?: FloorPlan) => {
    if (!plan || !project.attachments.some(a => a.id === plan.documentId && a.mime === 'application/pdf')) return;
    const key = JSON.stringify([plan.documentId, plan.page, label]);
    if (!plans.some(p => p.key === key)) plans.push({ label, plan, key });
  };
  project.floors?.forEach(f => add(f.name, f.plan));
  for (const room of project.rooms) {
    const plan = room.planArea;
    if (plan && !plans.some(p => p.plan.documentId === plan.documentId && p.plan.page === plan.page))
      add(room.floor || room.name, plan);
  }
  const current = plans.find(p => p.key === selected) ?? plans[0];
  if (!current) return <div className="agreement-cover-photo" aria-hidden="true"><img src="media/interior.jpg" alt=""/></div>;
  return <figure className="agreement-cover-plan">
    <PlanPage key={project.id + '/' + current.plan.documentId} projectId={project.id} plan={current.plan}/>
    <figcaption><Icon name="Map" size={13}/>
      {plans.length > 1 ? <select aria-label="Rzut w podsumowaniu" value={current.key} onChange={e => setSelected(e.target.value)}>
        {plans.map(p => <option key={p.key} value={p.key}>{p.label} · str. {p.plan.page}</option>)}
      </select> : <span>{current.label} · str. {current.plan.page}</span>}
    </figcaption>
  </figure>;
}

export function AgreementEquipment({ project }: { project: Project }) {
  const [all, setAll] = useState(false);
  const types = new Map<string, { point: Point; count: number }>();
  for (const point of project.points) {
    const key = JSON.stringify([point.sensor, point.model, point.finish, point.photoId, point.detector?.kind, point.bindings.length, point.frame, point.rockers]);
    const existing = types.get(key);
    if (existing) existing.count++;
    else types.set(key, { point, count: 1 });
  }
  if (!types.size) return null;
  const entries = Array.from(types.entries());
  return <section className="agreement-equipment" aria-label="Osprzęt w projekcie">
    <h3>Osprzęt w projekcie</h3>
    <ul>{(all ? entries : entries.slice(0, 4)).map(([key, { point, count }]) => <li key={key}>
      <div className="agreement-product-image">
        {point.detector && !point.photoId ? <Icon name={pointIcon(point)} size={29}/> : <SensorPhoto project={project} point={point}/>}
        <span aria-label={`Liczba sztuk: ${count}`}>×{count}</span>
      </div>
      <strong title={sensorLabel(point)}>{point.detector ? detectorKinds[point.detector.kind].label : sensorLabel(point) || point.deviceType}</strong>
      <small>{point.detector ? point.model : panelFinish(point.sensor, point.finish).label}</small>
    </li>)}</ul>
    {entries.length > 4 && <button className="quiet" type="button" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Pokaż mniej' : `Więcej wariantów (${entries.length - 4})`}<Icon name={all ? 'ChevronUp' : 'ChevronDown'} size={14}/>
    </button>}
  </section>;
}
