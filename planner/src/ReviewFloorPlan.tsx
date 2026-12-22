import { canCommand } from './installation';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { initialStateOptions, reviewItems, type ReviewItem } from './behavior';
import { Field, Icon } from './components';
import type { DetectorSimulation } from './detector-behavior';
import type { Attachment, Project } from './model';
import type { OrbitPlanSelection } from './OrbitReview';
import { PlanBoard } from './PlanBoard';
import { reviewPlanTargets } from './review-plan';
import './review-floor-plan.css';

type Props = {
  project: Project;
  roomId?: string;
  simulation: DetectorSimulation;
  selection: OrbitPlanSelection;
  upload: (file: File) => Promise<Attachment | undefined>;
  busy: boolean;
  jump: (issue: ReviewItem) => void;
};

export function ReviewFloorPlan({ project, roomId, selection, simulation, upload, busy, jump }: Props) {
  const [pickedPage, setPickedPage] = useState<{ revision: number; id: string }>();
  const [settingsRoomId, setSettingsRoomId] = useState('');
  const { sequence, source, option } = selection;
  const sourceId = source?.pointId ?? option?.pointId;
  const targets = useMemo(() => reviewPlanTargets(project, sequence ? simulation : undefined, sourceId),
    [project, sequence, simulation, sourceId]);
  const page = (pickedPage?.revision === sequence && targets.pages.find(item => item.id === pickedPage.id)) || targets.pages[0];
  const pageLabels = targets.pages.map(item => {
    const floor = project.floors?.find(floor => floor.id === item.floorId);
    return floor ? `${floor.name} · str. ${item.page}` : item.label;
  });
  const focus = useMemo(() => page ? { ...page, revision: sequence } : undefined, [page, sequence]);
  const initialRoom = project.rooms.find(r=>r.id===roomId && r.planArea)
    ?? project.rooms.find(r=>r.planArea && project.points.some(p=>p.id===sourceId && p.roomId===r.id))
    ?? project.rooms.find(r=>r.planArea);
  const hasPdf = project.attachments.some(file => file.mime === 'application/pdf');
  const floorRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const floor = floorRef.current;
    if (!floor || !hasPdf) return;
    const fit = () => {
      const canvas = floor.querySelector('.plan-board:not(.expanded) .plan-canvas');
      if (!canvas) return;
      const top = Math.round(canvas.getBoundingClientRect().top + window.scrollY);
      floor.style.setProperty('--review-plan-top', top + 'px');
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(floor.parentElement!);
    observer.observe(floor);
    window.addEventListener('resize', fit);
    return () => { observer.disconnect(); window.removeEventListener('resize', fit); };
  }, [hasPdf]);
  const unplaced = project.rooms.filter(room => targets.unplacedRoomIds.includes(room.id));
  const issues = useMemo(() => reviewItems(project), [project]);
  const configurableRooms = project.rooms.filter(room => room.circuits.some(canCommand));
  const settingsRoom = configurableRooms.find(room => room.id === settingsRoomId)
    ?? configurableRooms.find(room => page?.roomIds.includes(room.id)) ?? configurableRooms[0];

  const pageNavigation = targets.pages.length > 1 && <div className="review-floor-pages" role="group" aria-label="Rzuty powiązane z działaniem">
      <Icon name="Building2" size={16}/>
      {targets.pages.map((item, index) => <button key={item.id} type="button" title={item.label} aria-pressed={page?.id === item.id}
        onClick={() => setPickedPage({ revision: sequence, id: item.id })}>
        {pageLabels.indexOf(pageLabels[index]) === pageLabels.lastIndexOf(pageLabels[index]) ? pageLabels[index] : item.label}
      </button>)}
    </div>;
  return <section ref={floorRef} className="review-floor" aria-label="Rzut i sterowanie">
    {!hasPdf && pageNavigation}
    {hasPdf
      ? <PlanBoard project={project} select={selection.onPointSelect} edit={() => {}} upload={upload} busy={busy}
          dragging={false} readOnly reviewMode roomId={page ? undefined : initialRoom?.id} floorId={page?.floorId} reviewFocus={focus} reviewPageNavigation={pageNavigation}/>
      : <div className="review-floor-empty"><Icon name="Map" size={20}/><div><h3>Rzut projektu</h3>
          <p>Dodaj PDF w kroku „Przestrzeń”, aby zobaczyć działanie scen na planie.</p></div></div>}
    {hasPdf && (unplaced.length > 0 || targets.sourceUnplaced) && <div className="review-floor-note" role="status">
      {unplaced.length > 0 && <p>Pomieszczenia bez obrysu na rzucie: {unplaced.map(room => room.name).join(', ')}.</p>}
      {targets.sourceUnplaced && <p>Wybrany punkt sterowania nie ma jeszcze znacznika na rzucie.</p>}
    </div>}
    {settingsRoom && <details className="flow-details review-floor-settings">
      <summary>Stany obwodów w symulacji<Icon name="ChevronDown" size={15}/></summary>
      <Field label="Pomieszczenie"><select value={settingsRoom.id} onChange={event => setSettingsRoomId(event.target.value)}>
        {configurableRooms.map(room => <option key={room.id} value={room.id}>{room.name}{room.floor ? ' · ' + room.floor : ''}</option>)}
      </select></Field>
      {settingsRoom.circuits.filter(canCommand).map(circuit => <Field label={circuit.name} key={circuit.id}><select value={simulation.values[circuit.id] ?? ''}
        onChange={event => selection.setInitialState(circuit.id, event.target.value)}>
        <option value="">Stan nieustalony</option>
        {[...new Set([...initialStateOptions(circuit), simulation.values[circuit.id]].filter(Boolean))].map(value => <option key={value}>{value}</option>)}
      </select></Field>)}
    </details>}
    {issues.length > 0 && <details className="flow-details review-issues">
      <summary>Do ustalenia ({issues.length})<Icon name="ChevronDown" size={15}/></summary>
      {issues.map((item, index) => <button key={index} type="button" onClick={() => jump(item)}>
        <Icon name="TriangleAlert" size={15}/><span>{item.label}</span><Icon name="ArrowRight" size={15}/></button>)}
    </details>}
  </section>;
}
