import { DetectorTrial } from './DetectorEditor';
import { detectorEvents, pointIcon } from './detector-config';
import { simulateDetector, simulateManual, type DetectorSimulation } from './detector-behavior';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { DndContext } from '@dnd-kit/core';
import { Field, Icon, NumberInput, Select, Tool, Check } from './components';
import { ActionField } from './ActionField';
import { ControlWorkspace } from './ControlWorkspace';
import { PlanBoard } from './PlanBoard';
import { RoomPoints } from './RoomPoints';
import { FloorEditor } from './FloorEditor';
import { useSidebarViewport } from './useSidebarViewport';
import { conflictingPlacements, MAX_FLOORS, moveRoomToFloor, roomFloor } from './floors';
import { assignRoomColors, roomColor, roomColorStyle, roomPalette } from './room-colors';
import { SensorKeys } from './SensorPreview';
import { actionProblem, initialStateOptions, reviewItems, sceneIdeaName, sceneIdeas, suggestedScene, type ReviewItem } from './behavior';
import { categories, controls, duplicateRoom, emptyRoom, newCircuit, newScene, removeTargets, sceneTemplates, targets, uid, type Attachment, type Category, type Circuit, type Floor, type Project, type Room, type Scene } from './model';
import { actionRoomId, addAllSceneRooms, addSceneRoom, forgetSceneRoom, removeSceneRoom, sceneRoomIds, sceneRoomsLabel } from './scene-rooms';

type Edit = (fn: (p: Project) => void) => void;
type FlowProps = {
  project: Project; step: number; roomId: string; setRoomId: (id: string) => void; pointId: string; setPointId: (id: string) => void;
  sceneId: string; setSceneId: (id: string) => void; edit: Edit; upload: (file: File) => Promise<Attachment | undefined>; busy: boolean;
  go: (step: number) => void; openHandoff: () => void; exportFile: (format: 'pdf' | 'xlsx') => void;
};
const roomIcon = (name: string) => /salon/i.test(name) ? 'Sofa' : /kuchni/i.test(name) ? 'CookingPot' : /łazien/i.test(name) ? 'Bath' : /sypial/i.test(name) ? 'Moon' : 'DoorOpen';
const categoryIcon: Record<Category, string> = { Oświetlenie: 'Lightbulb', Osłony: 'Blinds', Klimat: 'Thermometer', 'Muzyka i kino': 'Clapperboard', 'Ochrona i dostęp': 'LockKeyhole', 'Energia i ładowanie': 'Zap', 'Ogród i woda': 'Trees', Pozostałe: 'Ellipsis' };
const integrationCategory = (kind: Category) => ['Muzyka i kino', 'Ochrona i dostęp', 'Energia i ładowanie', 'Ogród i woda'].includes(kind);

export function RoomSidebar({ project, room, floor, selectFloor, select, edit, upload, busy, title = 'Pomieszczenia' }: {
  project: Project; room?: Room; floor?: Floor; selectFloor: (id: string) => void; select: (id: string) => void;
  edit: Edit; upload: FlowProps['upload']; busy: boolean; title?: string;
}) {
  const sidebar = useSidebarViewport();
  const list = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const [editingFloor, setEditingFloor] = useState<string | null>(null);
  useLayoutEffect(() => {
    const viewport = list.current;
    const selected = viewport?.querySelector('.nav-entry[aria-pressed="true"]') ?? viewport?.querySelector('.floor-select[aria-pressed="true"]');
    if (!viewport || !selected) return;
    const bounds = viewport.getBoundingClientRect(), item = selected.getBoundingClientRect();
    if (item.top < bounds.top) viewport.scrollTop += item.top - bounds.top - 4;
    else if (item.bottom > bounds.bottom) viewport.scrollTop += item.bottom - bounds.bottom + 4;
  }, [room?.id, floor?.id]);
  const add = (name = 'Nowe pomieszczenie') => { const r = { ...emptyRoom(name, floor?.name), floorId: floor?.id }; edit(p => { p.rooms.push(r); assignRoomColors(p.rooms); }); select(r.id); };
  const closeMenu = () => { if (menu.current) menu.current.open = false; };
  return <><aside ref={sidebar} className="left-panel flow-rooms">
    <div className="row spread room-sidebar-heading"><h3>{title}</h3><details ref={menu} className="room-add-menu">
      <summary className="tool" aria-label="Dodaj pomieszczenie lub kondygnację" title="Dodaj pomieszczenie lub kondygnację"><Icon name="Plus"/></summary>
      <div className="room-add-options"><button type="button" onClick={() => { closeMenu(); add(); }} disabled={project.rooms.length >= 100}><Icon name="DoorOpen" size={17}/>Dodaj pomieszczenie</button>
        <button type="button" onClick={() => { closeMenu(); setEditingFloor('new'); }} disabled={(project.floors?.length ?? 0) >= MAX_FLOORS}><Icon name="Building2" size={17}/>Dodaj kondygnację</button></div>
    </details></div>
    <div ref={list} className="room-sidebar-content" role="region" aria-label="Lista pomieszczeń" tabIndex={0}>
    {project.floors?.map(f => <section className={`nav-group floor-group ${f.id === floor?.id ? 'active-floor' : ''}`} key={f.id}>
      <div className="floor-group-heading"><button type="button" className="floor-select" aria-label={`Kondygnacja ${f.name}`} aria-pressed={f.id === floor?.id} onClick={() => selectFloor(f.id)}><Icon name="Building2" size={15}/><span>{f.name}</span></button><Tool icon="Pencil" label={`Ustawienia kondygnacji ${f.name}`} onClick={() => setEditingFloor(f.id)}/></div>
      <button className="floor-plan-label" type="button" onClick={() => setEditingFloor(f.id)} title={project.attachments.find(a => a.id === f.plan?.documentId)?.name ?? 'Dodaj rzut kondygnacji'}><Icon name="FileText" size={12}/>{f.plan ? `PDF · strona ${f.plan.page}` : 'Dodaj rzut PDF'}</button>
      {project.rooms.filter(r => roomFloor(project, r)?.id === f.id).map(r => <button key={r.id} className={`nav-entry ${r.id === room?.id ? 'selected' : ''}`} style={roomColorStyle(r)} aria-pressed={r.id === room?.id} onClick={() => select(r.id)}><Icon name={roomIcon(r.name)}/><span>{r.name}<small>{r.area === null ? 'Powierzchnia do ustalenia' : `${r.area} m²`}</small></span><i className={r.circuits.length ? 'complete' : 'pending'}/></button>)}
      {!project.rooms.some(r => roomFloor(project, r)?.id === f.id) && <p className="floor-empty">Brak pomieszczeń</p>}
    </section>)}
    <div className="sidebar-actions"><button className="outline" onClick={() => add()} disabled={project.rooms.length >= 100}><Icon name="Plus"/>Dodaj pomieszczenie</button><select value="" aria-label="Dodaj pomieszczenie z szablonu" disabled={project.rooms.length >= 100} onChange={e => { if (e.target.value) add(e.target.value); }}><option value="">Z szablonu…</option>{['Salon', 'Kuchnia', 'Sypialnia', 'Łazienka', 'Gabinet', 'Taras'].map(n => <option key={n}>{n}</option>)}</select></div>
    <p className="inline-info"><Icon name="FileText"/><span>Nie masz rzutu?<small>Możesz pracować bez niego i dodać PDF później.</small></span></p>
    </div>
  </aside>{editingFloor !== null && <FloorEditor project={project} floor={project.floors?.find(f => f.id === editingFloor)} edit={edit} upload={upload} busy={busy} close={() => setEditingFloor(null)} saved={id => { if (id !== floor?.id) selectFloor(id); }}/>}</>;
}

function RoomData({ project, room, edit, select }: { project: Project; room: Room; edit: Edit; select: (id: string) => void }) {
  const update = (fn: (r: Room) => void) => edit(p => { const r = p.rooms.find(r => r.id === room.id); if (r) fn(r); });
  return <div className="room-data">
    <div className="row spread"><h2>{room.name}</h2><div className="row"><Tool icon="Copy" label="Duplikuj pomieszczenie" onClick={() => { const copy = duplicateRoom(project, room.id); edit(p => Object.assign(p, copy)); select(copy.rooms.at(-1)!.id); }}/><Tool icon="Trash2" label="Usuń pomieszczenie" onClick={() => {
      if (!confirm(`Usunąć ${room.name} wraz z obwodami i punktami? Sceny pozostaną do uzupełnienia.`)) return;
      edit(p => { const copy = removeTargets(p, room.circuits.map(c => c.id)); copy.rooms = copy.rooms.filter(r => r.id !== room.id); copy.points = copy.points.filter(pt => pt.roomId !== room.id); copy.scenes.forEach(s => forgetSceneRoom(s, room.id)); Object.assign(p, copy); });
    }}/></div></div>
    <div className="room-data-fields">
      <Field label="Nazwa pomieszczenia"><input value={room.name} maxLength={150} onChange={e => update(r => { r.name = e.target.value; })}/></Field>
      <Field label="Kondygnacja"><select value={roomFloor(project, room)?.id ?? ''} onChange={e => {
        const floor = project.floors?.find(f => f.id === e.target.value);
        if (!floor || floor.id === roomFloor(project, room)?.id) return;
        const count = conflictingPlacements(project, [room.id], floor.plan);
        if (count && !confirm(`Przeniesienie do „${floor.name}” usunie oznaczenie pokoju i jego punktów na poprzednim rzucie. Funkcje pozostaną. Kontynuować?`)) return;
        edit(p => moveRoomToFloor(p, room.id, floor.id));
      }}>{project.floors?.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
      <Field label="Powierzchnia (m²)"><NumberInput value={room.area} onChange={v => update(r => { r.area = v; })}/></Field>
    </div>
    <fieldset className="room-color-picker">
      <legend>Kolor pomieszczenia <span>{roomColor(room).name}</span></legend>
      <div className="room-color-options">{roomPalette.map(color => <button key={color.fill} type="button" className="room-color-swatch" style={{ backgroundColor: color.fill }} title={color.name} aria-label={`Kolor: ${color.name}`} aria-pressed={room.color === color.fill} onClick={() => update(r => { r.color = color.fill; })}>{room.color === color.fill && <Icon name="Check" size={17}/>}</button>)}</div>
    </fieldset>
    <details className="flow-details"><summary>Uwagi do pomieszczenia<Icon name="ChevronDown" size={16}/></summary><Field label="Uwagi"><textarea value={room.notes} maxLength={3000} onChange={e => update(r => { r.notes = e.target.value; })}/></Field></details>
  </div>;
}

export function ProjectFlow(props: FlowProps) {
  const { project, step, edit, roomId, setRoomId, pointId, setPointId, sceneId, setSceneId, upload, busy, go } = props;
  const [floorId, setFloorId] = useState('');
  const selectedRoom = project.rooms.find(r => r.id === roomId);
  const floor = roomFloor(project, selectedRoom) ?? project.floors?.find(f => f.id === floorId) ?? project.floors?.[0];
  const room = selectedRoom ?? project.rooms.find(r => roomFloor(project, r)?.id === floor?.id);
  const selectFloor = (id: string) => { setFloorId(id); setRoomId(project.rooms.find(r => roomFloor(project, r)?.id === id)?.id ?? ''); setSceneId(''); };
  const selectRoom = (id: string) => { setRoomId(id); setSceneId(''); };
  const jump = (item: ReviewItem) => { if (item.roomId) setRoomId(item.roomId); if (item.pointId) setPointId(item.pointId); setSceneId(item.sceneId ?? ''); go(item.step); };
  if (step === 2) return <ControlWorkspace project={project} pointId={pointId} select={setPointId} edit={edit} upload={upload} busy={busy} goRooms={() => go(0)}/>;
  return <DndContext><div className={`flow-layout flow-step-${step}`}>
    <RoomSidebar project={project} room={room} floor={floor} selectFloor={selectFloor} select={selectRoom} edit={edit} upload={upload} busy={busy} title={step === 3 ? 'Podgląd pomieszczeń' : 'Pomieszczenia'}/>
    {step === 0 && <>
      <section className="flow-main"><div className="section-heading"><h2>Twoja przestrzeń</h2><p className="muted">Dodaj pomieszczenia. Rzut możesz dołączyć teraz lub później.</p></div>
        <PlanBoard project={project} select={() => {}} edit={edit} upload={upload} busy={busy} dragging={false} floorId={floor?.id} roomId={room?.id} selectRoom={setRoomId} roomMode/>
      </section>
      <aside className="right-panel flow-context space-room-config" aria-label="Konfiguracja wybranego pomieszczenia">
        {room ? <RoomData project={project} room={room} edit={edit} select={setRoomId}/>
          : <div className="empty-inline"><h3>{floor?.name}</h3>Dodaj pierwsze pomieszczenie na tej kondygnacji przyciskiem „+” po lewej.</div>}
      </aside>
    </>}
    {step === 1 && <FunctionsStep {...props} room={room}/>}
    {step === 3 && <ReviewStep {...props} room={room} jump={jump}/>}
  </div></DndContext>;
}

function CircuitEditor({ project, room, kind, edit }: { project: Project; room: Room; kind: Category; edit: Edit }) {
  const integrated = integrationCategory(kind);
  const label = integrated ? 'Nazwa elementu' : 'Nazwa obwodu';
  const update = (id: string, fn: (c: Circuit) => void) => edit(p => { const c = p.rooms.find(r => r.id === room.id)?.circuits.find(c => c.id === id); if (c) fn(c); });
  return <div className="circuit-editor">
    {room.circuits.filter(c => c.kind === kind).map((c, i) => <div key={c.id} className="circuit-row" role="group" aria-label={`${integrated ? 'Element' : 'Obwód'} ${i + 1}`}>
      <div className="row circuit-heading"><b className="mono">{String(i + 1).padStart(2, '0')}</b><Field label={label}><input value={c.name} aria-label={`${label} ${i + 1}`} placeholder={label} maxLength={150} onChange={e => update(c.id, x => { x.name = e.target.value; })}/></Field><Tool icon="Trash2" label={`Usuń ${integrated ? 'element' : 'obwód'} ${c.name}`} onClick={() => {
        if (confirm(`Usunąć ${c.name}? Przypisania zostaną oznaczone jako do ustalenia.`)) edit(p => { const next = removeTargets(p, [c.id]); next.rooms.find(r => r.id === room.id)!.circuits = next.rooms.find(r => r.id === room.id)!.circuits.filter(x => x.id !== c.id); Object.assign(p, next); });
      }}/></div>
      <Field label={integrated ? 'Urządzenie / funkcja' : 'Rodzaj sterowania'}><Select value={c.control} options={[...new Set([c.control, ...controls[kind]])]} onChange={v => update(c.id, x => { x.control = v; })}/></Field>
      <details className="flow-details compact"><summary>Parametry i priorytet<Icon name="ChevronDown" size={14}/></summary><Field label="Model / parametry"><input value={c.spec} placeholder="Do ustalenia" maxLength={3000} onChange={e => update(c.id, x => { x.spec = e.target.value; })}/></Field><Field label="Priorytet"><Select value={c.priority} options={['Konieczne', 'Opcjonalne']} onChange={v => update(c.id, x => { x.priority = v as Circuit['priority']; })}/></Field></details>
    </div>)}
    {!room.circuits.some(c => c.kind === kind) && <p className="muted small">{integrated ? 'Dodaj urządzenia i funkcje, które chcesz uwzględnić.' : 'Zakres do ustalenia. Dodaj nazwane obwody, które chcesz uwzględnić.'}</p>}
    {integrated && <p className="muted small">Zakres sterowania potwierdzimy dla wybranego modelu i sposobu połączenia.</p>}
    <button className="outline" disabled={room.circuits.length >= 200} onClick={() => edit(p => { const c = newCircuit(kind); if (integrated) c.name = 'Nowy element'; p.rooms.find(r => r.id === room.id)!.circuits.push(c); })}><Icon name="Plus"/>Dodaj {integrated ? 'element' : kind === 'Klimat' ? 'strefę' : 'obwód'}</button>
  </div>;
}

function RoomFunctionFields({ project, room, edit, upload, busy, focusRequest = 0 }: { project: Project; room: Room; edit: Edit; upload: FlowProps['upload']; busy: boolean; focusRequest?: number }) {
  const id = useId();
  const overview = useRef<HTMLElement>(null);
  const [category, setCategory] = useState<Category | null>(null);
  useLayoutEffect(() => {
    if (!focusRequest) return;
    setCategory('Oświetlenie');
    const frame = requestAnimationFrame(() => {
      const button = overview.current?.querySelector<HTMLButtonElement>('.function-summary');
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    });
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);
  return <section ref={overview} className={`function-overview ${category ? 'has-editor' : ''}`} aria-label="Funkcje pomieszczenia">
    <div className="room-function-buttons" role="group" aria-label="Wybierz funkcję pomieszczenia">
      {categories.map((kind, index) => {
        const active = category === kind;
        const count = room.circuits.filter(c => c.kind === kind).length;
        const itemId = `${id}-${index}`;
        return <button key={kind} id={`${itemId}-button`} type="button" className="function-summary" aria-expanded={active}
            aria-controls={`${itemId}-editor`} onClick={() => setCategory(active ? null : kind)}>
            <Icon name={categoryIcon[kind]} size={16}/>
            <span>{kind === 'Oświetlenie' ? 'Światło' : kind}
              <small>{count ? `${integrationCategory(kind) ? 'Elementy' : kind === 'Klimat' ? 'Strefy' : 'Obwody'}: ${count}` : 'Do ustalenia'}</small>
            </span>
            <Icon name={active ? 'ChevronUp' : 'ChevronDown'} size={14}/>
          </button>;
      })}
    </div>
    {categories.map((kind, index) => <div key={kind} id={`${id}-${index}-editor`} className="room-function-editor" hidden={category !== kind} role="region" aria-labelledby={`${id}-${index}-button`}>
      {category === kind && <>
        <div className="function-editor-heading"><h3>{kind === 'Oświetlenie' ? 'Światło' : kind}</h3><Tool icon="X" label="Zamknij ustawienia funkcji" onClick={() => setCategory(null)}/></div>
        <div className="function-editor-scroll" role="region" aria-label={`Ustawienia: ${kind}`} tabIndex={0}><CircuitEditor project={project} room={room} kind={kind} edit={edit}/></div>
      </>}
    </div>)}
    <div className="room-plan-preview">
      <PlanBoard project={project} select={() => {}} edit={() => {}} upload={upload} busy={busy} dragging={false} readOnly roomId={room.id} focusRoom/>
    </div>
  </section>;
}

// Scroll only the scene sidebar on desktop, keeping the floor plan in place.
function revealSceneField(element: HTMLElement, fromTop = false) {
  element.focus({ preventScroll: true });
  const content = element.closest<HTMLElement>('.scenes-sidebar-content');
  if (content && getComputedStyle(content).overflowY !== 'visible') {
    content.scrollTo({ top: fromTop ? 0 : content.scrollTop + element.getBoundingClientRect().top - content.getBoundingClientRect().top - 6, behavior: 'auto' });
  } else element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

function FunctionsStep({ project, room, edit, sceneId, setSceneId, setRoomId, setPointId, go, upload, busy }: FlowProps & { room?: Room }) {
  const scenesSidebar = useSidebarViewport(1051);
  const accordionId = useId();
  const actionsHeading = useRef<HTMLButtonElement>(null);
  const [panel, setPanel] = useState<'choices' | 'actions' | null>(sceneId ? 'actions' : 'choices');
  const [selectionRequest, setSelectionRequest] = useState(0);
  const [functionRequest, setFunctionRequest] = useState({ roomId: '', count: 0 });
  useEffect(() => {
    if (functionRequest.roomId && functionRequest.roomId !== room?.id) setFunctionRequest(r => ({ ...r, roomId: '' }));
  }, [room?.id, functionRequest.roomId]);
  const selected = project.scenes.find(s => s.id === sceneId) ?? project.scenes.find(s => sceneRoomIds(project, s).includes(room?.id ?? ''));
  const openPanel = panel === 'actions' && !selected ? 'choices' : panel;
  const selectScene = (id: string) => { setSceneId(id); setPanel('actions'); setSelectionRequest(n => n + 1); };
  useLayoutEffect(() => {
    if (!selectionRequest) return;
    const frame = requestAnimationFrame(() => { if (actionsHeading.current) revealSceneField(actionsHeading.current, true); });
    return () => cancelAnimationFrame(frame);
  }, [selectionRequest]);
  const addIdea = (name: string, icon: string) => {
    if (!room) return;
    const existing = project.scenes.find(s => sceneIdeaName(s.name) === sceneIdeaName(name) && sceneRoomIds(project, s).includes(room.id));
    if (existing) { selectScene(existing.id); return; }
    const scene = suggestedScene(room, name, icon); edit(p => p.scenes.push(scene)); selectScene(scene.id);
  };
  return <><section className="flow-main">
    <div className="section-heading functions-heading"><h2>{room ? `Co ma robić ${room.name.toLocaleLowerCase('pl')}?` : 'Funkcje i sceny'}</h2><p className="muted">Wybierz funkcje i gotowe sceny.</p></div>
    {room ? <>
      <RoomFunctionFields key={room.id} project={project} room={room} edit={edit} upload={upload} busy={busy} focusRequest={functionRequest.roomId === room.id ? functionRequest.count : 0}/>
      {project.points.some(pt => pt.roomId === room.id && pt.detector) && <div className="room-detector-links"><h3>Czujniki w pomieszczeniu</h3><p className="small muted">Reakcje edytujesz w Sterowaniu. Korzystają z obwodów i scen tego projektu.</p>{project.points.filter(pt => pt.roomId === room.id && pt.detector).map(pt => <button className="quiet" key={pt.id} onClick={() => { setPointId(pt.id); go(2); }}><Icon name={pointIcon(pt)} size={17}/><span>{pt.code} · {pt.name}<small>Reakcje: {pt.detector!.rules.length}</small></span><Icon name="ArrowRight" size={15}/></button>)}</div>}
      <details className="flow-details"><summary>Punkty sterowania ({project.points.filter(pt => pt.roomId === room.id).length})<Icon name="ChevronDown" size={16}/></summary><RoomPoints project={project} room={room} edit={edit} configure={id => { setPointId(id); go(2); }}/></details>
    </> : <p className="empty-inline">Zacznij od dodania pomieszczenia po lewej.</p>}
    <details className="flow-details"><summary>Integracje i urządzenia zewnętrzne<Icon name="ChevronDown" size={16}/></summary>{project.integrations.map(i => <div className="integration-config" key={i.id}><Check label={i.name} checked={i.enabled} onChange={v => edit(p => { p.integrations.find(x => x.id === i.id)!.enabled = v; })}/>{i.enabled && <div className="form-grid"><Field label="Model / system"><input value={i.model} maxLength={1000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.model = e.target.value; })}/></Field><Field label="Zakres integracji"><input value={i.notes} maxLength={3000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.notes = e.target.value; })}/></Field></div>}</div>)}</details>
  </section><aside ref={scenesSidebar} className="right-panel flow-context functions-scenes" aria-label="Sceny i ich działania">
    <div className="scenes-sidebar-heading"><h3>Sceny</h3></div>
    <div className="scenes-sidebar-content" role="region" aria-label="Wybór i ustawienia scen" tabIndex={0}>
      <section className="scene-accordion-step">
        <h3><button type="button" className="scene-step-toggle" id={`${accordionId}-choices-button`} aria-expanded={openPanel === 'choices'} aria-controls={`${accordionId}-choices`} onClick={() => setPanel(openPanel === 'choices' ? null : 'choices')}><b>1</b><span>Wybierz scenę<small>{selected?.name ?? 'Sceny na dobry początek'}</small></span><Icon name={openPanel === 'choices' ? 'ChevronUp' : 'ChevronDown'} size={17}/></button></h3>
        <div id={`${accordionId}-choices`} className="scene-step-body" role="region" aria-labelledby={`${accordionId}-choices-button`} hidden={openPanel !== 'choices'}>
      <p className="scene-guide">Kliknij scenę — otworzymy jej funkcje i działania.</p>
      {room && <>
        <div className="scene-ideas">{sceneIdeas.map(idea => {
          const existing = project.scenes.find(s => sceneIdeaName(s.name) === idea.name && sceneRoomIds(project, s).includes(room.id));
          return <button type="button" key={idea.name} className={`scene-idea ${selected?.id === existing?.id && existing ? 'selected' : ''}`} aria-pressed={!!existing && selected?.id === existing.id} title={idea.description} disabled={!existing && project.scenes.length >= 100} onClick={() => existing ? selectScene(existing.id) : addIdea(idea.name, idea.icon)}><span className="scene-symbol"><Icon name={idea.icon} size={20}/></span><strong>{idea.name}</strong><Icon name={existing ? 'CircleCheck' : 'Plus'} size={14}/></button>;
        })}<button type="button" className="scene-idea" aria-label="Własna scena" title="Utwórz własną scenę" disabled={project.scenes.length >= 100} onClick={() => { const s = newScene(['Nowa scena', 'Sparkles', 'Dom']); addSceneRoom(project, s, room.id); edit(p => p.scenes.push(s)); selectScene(s.id); }}><span className="scene-symbol"><Icon name="Plus" size={20}/></span><strong>Własna</strong></button></div>
        <div className="row scene-add"><select aria-label="Więcej scen" value="" disabled={project.scenes.length >= 100} onChange={e => { const t = sceneTemplates[Number(e.target.value)]; if (e.target.value && t) addIdea(t[0], t[1]); }}><option value="">Więcej scen…</option>{sceneTemplates.map((t, i) => <option key={t[0]} value={i}>{t[0]}</option>)}</select></div>
      </>}
      <details className="flow-details scene-project-list" open={!selected && project.scenes.length > 0}><summary>Wszystkie sceny projektu ({project.scenes.length})<Icon name="ChevronDown" size={16}/></summary><div className="scene-chips">{project.scenes.map(s => <button key={s.id} className={s.id === selected?.id ? 'selected' : ''} onClick={() => selectScene(s.id)}><Icon name={s.icon} size={17}/>{s.name}<small>{sceneRoomsLabel(project, s)}</small></button>)}</div></details>
        </div>
      </section>
      <section className="scene-accordion-step">
        <h3><button type="button" ref={actionsHeading} className="scene-step-toggle" id={`${accordionId}-actions-button`} aria-expanded={openPanel === 'actions'} aria-controls={`${accordionId}-actions`} disabled={!selected} onClick={() => setPanel(openPanel === 'actions' ? null : 'actions')}><b>2</b><span>Funkcje i działania<small>{selected ? 'Ustal, co zrobi dom' : 'Najpierw wybierz scenę'}</small></span><Icon name={openPanel === 'actions' ? 'ChevronUp' : 'ChevronDown'} size={17}/></button></h3>
        <div id={`${accordionId}-actions`} className="scene-step-body" role="region" aria-labelledby={`${accordionId}-actions-button`} hidden={openPanel !== 'actions'}>
          {selected && <SceneEditor key={selected.id} project={project} scene={selected} edit={edit} preferredRoomId={room?.id} configureRoom={id => { setRoomId(id); setFunctionRequest(r => ({ roomId: id, count: r.count + 1 })); }}/>}
        </div>
      </section>
    </div>
  </aside></>;
}

function SceneEditor({ project, scene, edit, preferredRoomId, configureRoom }: { project: Project; scene: Scene; edit: Edit; preferredRoomId?: string; configureRoom: (id: string) => void }) {
  const id = useId();
  const editor = useRef<HTMLElement>(null);
  const update = (fn: (s: Scene) => void) => edit(p => { const s = p.scenes.find(s => s.id === scene.id); if (s) fn(s); });
  const roomIds = sceneRoomIds(project, scene);
  const rooms = project.rooms.filter(r => roomIds.includes(r.id));
  const remaining = project.rooms.filter(r => !roomIds.includes(r.id));
  const otherActions = scene.actions.filter(a => !actionRoomId(project, a));
  const [expandedRoomId, setExpandedRoomId] = useState<string | null>(preferredRoomId && roomIds.includes(preferredRoomId) ? preferredRoomId : roomIds[0] ?? null);
  const [roomFocusRequest, setRoomFocusRequest] = useState(0);
  const openRoomId = expandedRoomId && !roomIds.includes(expandedRoomId) ? roomIds[0] ?? null : expandedRoomId;
  const openRoom = (roomId: string) => { setExpandedRoomId(roomId); setRoomFocusRequest(n => n + 1); };
  useLayoutEffect(() => {
    if (!roomFocusRequest) return;
    const frame = requestAnimationFrame(() => {
      const heading = editor.current?.querySelector<HTMLButtonElement>('.scene-room-toggle[aria-expanded="true"]');
      if (heading) revealSceneField(heading);
    });
    return () => cancelAnimationFrame(frame);
  }, [roomFocusRequest]);
  const actionEditor = (action: Scene['actions'][number], roomId?: string) => {
    const number = scene.actions.indexOf(action) + 1;
    return <div className="scene-action" key={action.id}><div className="row spread"><strong>Działanie {number}</strong><Tool icon="X" label={`Usuń działanie ${number}`} onClick={() => update(s => { s.actions = s.actions.filter(a => a.id !== action.id); })}/></div><ActionField project={project} value={action} label={`Działanie ${number}`} scene roomId={roomId} change={v => update(s => { Object.assign(s.actions.find(a => a.id === action.id)!, v); })}/></div>;
  };
  return <section ref={editor} className="scene-editor"><div className="row spread scene-title"><div className="row"><span className="scene-symbol"><Icon name={scene.icon} size={28}/></span><h2>{scene.name}<small>{rooms.length ? `Pomieszczenia: ${rooms.length} · działania: ${scene.actions.length}` : 'Dodaj pomieszczenia do sceny'}</small></h2></div><Tool icon="Trash2" label="Usuń scenę" onClick={() => { if (confirm(`Usunąć scenę ${scene.name}? Powiązane klawisze będą wymagały uzupełnienia.`)) edit(p => { const next = removeTargets(p, [scene.id]); next.scenes = next.scenes.filter(s => s.id !== scene.id); Object.assign(p, next); }); }}/></div>
    <p className="scene-guide scene-guide-active"><Icon name="MousePointer2" size={16}/><span>Rozwiń pokój. Wybierz funkcję i ustaw, co ma się wydarzyć.</span></p>
    <div className="scene-room-picker"><div className="scene-room-picker-controls"><Field label={`Pomieszczenia sceny (${rooms.length})`}><select aria-label="Dodaj pomieszczenie do sceny" value="" disabled={!remaining.length} onChange={e => { const roomId = e.target.value; if (roomId) { update(s => addSceneRoom(project, s, roomId)); openRoom(roomId); } }}><option value="">{remaining.length ? '+ Dodaj pokój…' : 'Wszystkie dodane'}</option>{[...new Set(remaining.map(r => r.floor))].map(floor => <optgroup label={floor} key={floor}>{remaining.filter(r => r.floor === floor).map(r => <option value={r.id} key={r.id}>{r.name}</option>)}</optgroup>)}</select></Field><button type="button" className="outline scene-whole-home" disabled={!remaining.length} title="Dodaj wszystkie pomieszczenia do tej sceny" onClick={() => { update(s => addAllSceneRooms(project, s)); if (remaining[0]) openRoom(remaining[0].id); }}><Icon name={remaining.length ? 'House' : 'Check'} size={16}/>Cały dom</button></div><p className="small muted">„Cały dom” dodaje wszystkie pomieszczenia. Działania dla każdego pokoju ustalasz poniżej.</p></div>
    {!rooms.length && !otherActions.length && <p className="inline-info">Dodaj pomieszczenie, a następnie wybierz jego obwody i działania.</p>}
    {rooms.map(room => {
      const actions = scene.actions.filter(a => actionRoomId(project, a) === room.id);
      const expanded = openRoomId === room.id;
      const panelId = `${id}-${room.id}`;
      return <section className={`scene-room-group ${expanded ? 'is-open' : ''}`} key={room.id} aria-label={`Działania w pomieszczeniu ${room.name} · ${room.floor}`}>
        <div className="scene-room-heading"><h4><button type="button" className="scene-room-toggle" id={`${panelId}-button`} aria-label={`Funkcje: ${room.name} · ${room.floor}`} aria-expanded={expanded} aria-controls={panelId} onClick={() => expanded ? setExpandedRoomId(null) : openRoom(room.id)}><Icon name={roomIcon(room.name)} size={17}/><span>{room.name}<small>{room.floor} · {actions.length ? `Działania: ${actions.length}` : 'Wybierz funkcje'}</small></span><Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={15}/></button></h4><Tool icon="X" label={`Usuń ${room.name} ze sceny`} onClick={() => {
          if (actions.length && !confirm(`Usunąć ${room.name} ze sceny „${scene.name}” razem z działaniami w tym pomieszczeniu (${actions.length})? Pozostałe pomieszczenia i ich działania zostaną zachowane.`)) return;
          update(s => removeSceneRoom(project, s, room.id));
        }}/></div>
        <div id={panelId} className="scene-room-body" role="region" aria-labelledby={`${panelId}-button`} hidden={!expanded}>
        {actions.length > 0 && <p className="scene-guide">Wybierz obwód, potem ustaw jego działanie.</p>}
        <div className="scene-actions">{actions.map(a => actionEditor(a, room.id))}</div>
        {!actions.length && <p className="small muted">{room.circuits.length ? 'Dodaj działanie i wybierz, co ma się zmienić w tym pokoju.' : 'Ten pokój nie ma jeszcze funkcji. Dodaj np. światło, a potem wróć do sceny.'}</p>}
        {room.circuits.length ? <button className="outline full" aria-label={`Dodaj działanie: ${room.name} · ${room.floor}`} disabled={scene.actions.length >= 100} onClick={() => update(s => s.actions.push({ id: uid(), target: room.circuits[0].id, action: 'Do ustalenia' }))}><Icon name="Plus"/>Dodaj działanie</button>
          : <button type="button" className="outline full" aria-label={`Dodaj funkcje: ${room.name} · ${room.floor}`} onClick={() => configureRoom(room.id)}><Icon name="ArrowLeft" size={15}/>Dodaj funkcje tego pokoju</button>}
        </div>
      </section>;
    })}
    {otherActions.length > 0 && <section className="scene-room-group" aria-label="Pozostałe zapisane działania"><h4>Pozostałe zapisane działania</h4><p className="small muted">Uzupełnij brakujący obwód lub pozostaw zapisane wywołanie innej sceny.</p><div className="scene-actions">{otherActions.map(a => actionEditor(a))}</div></section>}
    <p className="small muted scene-note">Pozostałe urządzenia bez zmian. Propozycję działań możesz dowolnie poprawić.</p>
    <details className="flow-details"><summary>Nazwa i zakres sceny<Icon name="ChevronDown" size={16}/></summary><Field label="Nazwa sceny"><input value={scene.name} maxLength={150} onChange={e => update(s => { s.name = e.target.value; })}/></Field><Field label="Obszar"><Select value={scene.area} options={[...new Set([scene.area, 'Dom', 'Na zewnątrz'])]} onChange={v => update(s => { s.area = v; })}/></Field><Field label="Priorytet"><Select value={scene.priority} options={['Konieczne', 'Opcjonalne']} onChange={v => update(s => { s.priority = v as Scene['priority']; })}/></Field></details>
    <details className="flow-details"><summary>Automatyka i warunki<Icon name="ChevronDown" size={16}/></summary><h3>Uruchamianie sceny</h3><div className="checks-grid">{['Przycisk', 'Aplikacja', 'Harmonogram', 'Czujnik', 'Polecenie głosowe'].map(t => <Check key={t} label={t} checked={scene.triggers.includes(t)} onChange={v => update(s => { s.triggers = v ? [...s.triggers, t] : s.triggers.filter(x => x !== t); })}/>)}</div><Check label="Ręczne sterowanie ma pierwszeństwo przed automatyką" checked={scene.exception} onChange={v => update(s => { s.exception = v; })}/><Field label="Warunki, wyjątki i uwagi"><textarea value={scene.notes} maxLength={3000} onChange={e => update(s => { s.notes = e.target.value; })}/></Field></details>
    <p className="inline-info"><Icon name="MousePointer2"/><span>Do klawisza przypiszesz ją w następnym kroku.</span></p>
  </section>;
}

function ReviewStep({ project, room, edit, pointId, setPointId, upload, busy, openHandoff, exportFile, jump }: FlowProps & { room?: Room; jump: (item: ReviewItem) => void }) {
  const [simulation, setSimulation] = useState<DetectorSimulation>({ values: {}, warnings: [], changed: [] });
  const [activeKey, setActiveKey] = useState(''), [last, setLast] = useState('');
  const point = project.points.find(p => p.id === pointId && p.roomId === room?.id) ?? project.points.find(p => p.roomId === room?.id);
  const configuration = JSON.stringify([project.rooms, project.points, project.scenes]);
  useEffect(() => { setSimulation({ values: {}, warnings: [], changed: [] }); setLast(''); setActiveKey(''); }, [configuration]);
  const run = (target: string, action: string, label: string) => { setSimulation(prev => simulateManual(project, { target, action }, prev)); setLast(label); };
  const allTargets = targets(project);
  const problems = reviewItems(project);
  return <><section className="flow-main simulation-main"><div className="section-heading"><h2>{room ? `Sprawdź, jak będzie działać ${room.name.toLocaleLowerCase('pl')}` : 'Sprawdź projekt'}</h2><p className="muted">Wypróbuj klawisz, czujnik lub scenę i zobacz efekt. Zapisany projekt pozostaje bez zmian.</p></div>
    <div className="row spread simulation-toolbar"><span className="view-label"><Icon name="Map"/>Rzut · podgląd 2D</span><button className="quiet" onClick={() => { setSimulation({ values: {}, warnings: [], changed: [] }); setLast(''); setActiveKey(''); }}><Icon name="RotateCcw"/>Resetuj podgląd</button></div>
    {project.attachments.some(a => a.mime === 'application/pdf') && <PlanBoard project={project} point={point} select={setPointId} edit={() => {}} upload={upload} busy={busy} dragging={false} readOnly roomId={room?.id}/>}
    <div className="simulation-states" aria-label="Stany urządzeń w symulacji" aria-live="polite">{(room?.circuits ?? []).map(c => <div className={`receiver-state ${simulation.changed.includes(c.id) ? 'changed' : ''}`} key={c.id}><Icon name={categoryIcon[c.kind]}/><div><strong>{c.name}</strong><small>{c.control}</small></div><output>{simulation.values[c.id] ?? 'Stan nieustalony'}</output></div>)}</div>
    {!room?.circuits.length && <p className="inline-info">Dodaj funkcje pomieszczenia w kroku 2, aby zobaczyć ich działanie.</p>}
    <p className="simulation-status" role="status"><Icon name={last ? 'CircleCheck' : 'MousePointer2'}/>{last ? `Wypróbowano: ${last}` : 'Wybierz scenę lub klawisz po prawej.'}</p>
    {simulation.changed.some(id => !room?.circuits.some(c => c.id === id)) && <div className="inline-info">Zmiany także poza tym pomieszczeniem:<ul>{simulation.changed.filter(id => !room?.circuits.some(c => c.id === id)).map(id => <li key={id}>{allTargets.find(t => t.id === id)?.label}: {simulation.values[id]}</li>)}</ul></div>}
    {simulation.warnings.length > 0 && <div className="simulation-warnings" role="status"><strong>Wymaga ustalenia</strong><ul>{simulation.warnings.map(w => <li key={w}>{w}</li>)}</ul></div>}
    <details className="flow-details"><summary>Ustal stan początkowy w podglądzie<Icon name="ChevronDown" size={16}/></summary><p className="small muted">Przełączanie wymaga znanego stanu. Te ustawienia dotyczą wyłącznie symulacji.</p>{room?.circuits.map(c => <Field label={c.name} key={c.id}><select value={simulation.values[c.id] ?? ''} onChange={e => { const value = e.target.value; setSimulation(s => { const values = { ...s.values }; if (value) values[c.id] = value; else delete values[c.id]; return { ...s, values, changed: [], warnings: [] }; }); }}><option value="">Stan nieustalony</option>{initialStateOptions(c).map(v => <option key={v}>{v}</option>)}</select></Field>)}</details>
    <details className="flow-details review-issues"><summary><span>Do ustalenia ({problems.length})</span><Icon name="ChevronDown" size={16}/></summary><p className="small muted">Możesz przekazać projekt do konsultacji także z otwartymi pytaniami.</p>{problems.map((item, i) => <button key={i} onClick={() => jump(item)}><Icon name="TriangleAlert" size={16}/><span>{item.label}</span><Icon name="ArrowRight" size={16}/></button>)}{!problems.length && <p>Założenia uzupełnione.</p>}</details>
    <p className="small muted">Symulacja założeń, bez połączenia z instalacją. Nie odwzorowuje czasów napędów, logiki ETS ani blokad bezpieczeństwa.</p>
  </section><aside className="right-panel flow-context simulation-context"><h3>Wypróbuj sterowanie</h3>
    <Field label="Punkt sterowania"><select value={point?.id ?? ''} onChange={e => { setPointId(e.target.value); setActiveKey(''); }}>{!point && <option value="">Brak punktu w pomieszczeniu</option>}{project.points.filter(p => p.roomId === room?.id).map(pt => <option key={pt.id} value={pt.id}>{pt.code} · {pt.name}</option>)}</select></Field>
    {point?.detector && <DetectorTrial key={point.id} point={point} run={(event, context) => {
      setSimulation(previous => simulateDetector(project, point, event, context, previous)); setLast(`${point.code} · ${detectorEvents[event]}`);
    }}/>}
    {point && !point.detector && <><SensorKeys project={project} point={point} active={activeKey} simulate choose={id => { const b = point.bindings.find(b => b.id === id)!; setActiveKey(id); run(b.target, b.action, `${point.code} · klawisz ${point.bindings.indexOf(b) + 1}`); }}/><div className="sim-key-list">{point.bindings.map((b, i) => <div key={b.id}><button className={activeKey === b.id ? 'selected' : ''} onClick={() => { setActiveKey(b.id); run(b.target, b.action, `${point.code} · klawisz ${i + 1}`); }}><b>{i + 1}</b><span>{b.label || allTargets.find(t => t.id === b.target)?.label || 'Do ustalenia'}<small>{b.action}</small></span><Icon name="ChevronRight" size={16}/></button>{b.hold && <button className="quiet" onClick={() => { setActiveKey(b.id); run(b.hold!.target, b.hold!.action, `${point.code} · przytrzymanie ${i + 1}`); }}>Przytrzymaj {i + 1}</button>}</div>)}</div></>}
    <details className="flow-details"><summary>Wypróbuj scenę<Icon name="ChevronDown" size={16}/></summary><div className="scene-chips">{project.scenes.map(s => <button key={s.id} onClick={() => { setActiveKey(''); run(s.id, 'Uruchom scenę', `scena ${s.name}`); }}><Icon name={s.icon} size={17}/>{s.name}</button>)}</div></details>
    <div className="review-export"><button className="outline full" disabled={busy} onClick={() => exportFile('pdf')}><Icon name="FileText"/>Pobierz PDF</button><small>Rzut, urządzenia, reakcje czujników, klawisze i sceny.</small><button className="quiet" onClick={openHandoff}><Icon name="FolderOpen"/>Wszystkie eksporty i dokumenty</button></div>
  </aside></>;
}
