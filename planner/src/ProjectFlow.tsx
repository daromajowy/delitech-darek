import { PinOverlay, useIntegrationPins } from './AccessPoints';
import { RoomStrip } from './PlanNavigation';
import { pointIcon } from './detector-config';
import { simulateDetector, simulateManual, type DetectorContext, type DetectorSimulation } from './detector-behavior';
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Destination } from './assistant';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { humiditySource, multiSource } from './circuit-plan';
import { CircuitPalette } from './CircuitPalette';
import { CircuitOverlay } from './CircuitCanvas';
import { HomeDevicesPanel, HomeSceneActions } from './HomeDevices';
import { type ReadingContext, simulateReading, cancelReturn } from './detector-behavior';
import { affectedRoomIds } from './scene-rooms';
import { homePort, homePorts, canWrite, legacyKind, legacyLabel, projectWide } from './home-devices';
import { useCircuitTools, type CircuitTools } from './useCircuitTools';
import { Field, Icon, NumberInput, Select, Tool, Check } from './components';
import { ActionField } from './ActionField';
import { ControlWorkspace } from './ControlWorkspace';
import { PlanBoard } from './PlanBoard';
import { ScenePicker } from './ScenePicker';
import { OrbitReview } from './OrbitReview';
import { ReviewFloorPlan } from './ReviewFloorPlan';
import { ProjectAgreements } from './ProjectAgreements';
import { RoomPoints } from './RoomPoints';
import { FloorEditor } from './FloorEditor';
import { useSidebarViewport } from './useSidebarViewport';
import { conflictingPlacements, MAX_FLOORS, moveRoomToFloor, namedRoom, roomChecks, roomFloor, samePlan } from './floors';
import { assignRoomColors, roomColor, roomColorStyle, roomPalette } from './room-colors';
import { availableSceneCircuits, MAX_SCENE_ACTIONS, type ReviewItem } from './behavior';
import { duplicateRoom, emptyRoom, removeTargets, roomIcon, uid, type Attachment, type DetectorEvent, type Floor, type Point, type Project, type Room, type Scene } from './model';
import { actionRoomId, addAllSceneRooms, addSceneRoom, forgetSceneRoom, removeSceneRoom, sceneRoomIds } from './scene-rooms';

const MAX_ROOMS = 100;

type Edit = (fn: (p: Project) => void) => void;
type FlowProps = {
  checkFloor?: {id:string};
  helpNavigation?: Ref<(to: Destination) => void>;
  project: Project; step: number; roomId: string; setRoomId: (id: string) => void; pointId: string; setPointId: (id: string) => void;
  sceneId: string; setSceneId: (id: string) => void; edit: Edit; upload: (file: File) => Promise<Attachment | undefined>; busy: boolean;
  go: (step: number) => void; openDetails: () => void; openHandoff: () => void;
};

export function RoomSidebar({ project, room, floor, selectFloor, select, addRoom, edit, upload, busy, title = 'Pomieszczenia', review }: {
  review?: ReactNode;
  addRoom?: (name?: string) => void;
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
  const closeMenu = () => { if (menu.current) menu.current.open = false; };
  return <><aside ref={sidebar} className="left-panel flow-rooms">
    <div className="row spread room-sidebar-heading"><h3>{title}</h3><details ref={menu} className="room-add-menu">
      <summary className="tool" aria-label="Dodaj pomieszczenie lub kondygnację" title="Dodaj pomieszczenie lub kondygnację"><Icon name="Plus"/></summary>
      <div className="room-add-options"><button type="button" onClick={() => { closeMenu(); addRoom?.(); }} disabled={!addRoom}><Icon name="DoorOpen" size={17}/>Dodaj pomieszczenie</button>
        <button type="button" onClick={() => { closeMenu(); setEditingFloor('new'); }} disabled={(project.floors?.length ?? 0) >= MAX_FLOORS}><Icon name="Building2" size={17}/>Dodaj kondygnację</button></div>
    </details></div>
    {review}
    <div ref={list} className="room-sidebar-content" role="region" aria-label="Lista pomieszczeń" tabIndex={0}>
    {project.floors?.map(f => <section className={`nav-group floor-group ${f.id === floor?.id ? 'active-floor' : ''}`} key={f.id}>
      <div className="floor-group-heading"><button type="button" className="floor-select" aria-label={`Kondygnacja ${f.name}`} aria-pressed={f.id === floor?.id} onClick={() => selectFloor(f.id)}><Icon name="Building2" size={15}/><span>{f.name}</span></button><Tool icon="Pencil" label={`Ustawienia kondygnacji ${f.name}`} onClick={() => setEditingFloor(f.id)}/></div>
      <button className="floor-plan-label" type="button" onClick={() => setEditingFloor(f.id)} title={project.attachments.find(a => a.id === f.plan?.documentId)?.name ?? 'Dodaj rzut kondygnacji'}><Icon name="FileText" size={12}/>{f.plan ? `PDF · strona ${f.plan.page}` : 'Dodaj rzut PDF'}{f.plan && (f.roomsConfirmed ? ' · gotowe' : ' · sprawdź pokoje')}</button>
      {project.rooms.filter(r => roomFloor(project, r)?.id === f.id).map(r => <button key={r.id} className={`nav-entry ${r.id === room?.id ? 'selected' : ''}`} style={roomColorStyle(r)} aria-pressed={r.id === room?.id} onClick={() => select(r.id)}><Icon name={roomIcon(r.name)}/><span>{r.name}<small>{f.plan && review && !samePlan(f.plan,r.planArea) ? 'Brak obrysu' : r.area === null ? 'Powierzchnia do ustalenia' : `${r.area} m²`}</small></span><i className={(f.plan && review ? namedRoom(r) && samePlan(f.plan,r.planArea) : r.circuits.length) ? 'complete' : 'pending'}/></button>)}
      {!project.rooms.some(r => roomFloor(project, r)?.id === f.id) && <p className="floor-empty">Brak pomieszczeń</p>}
    </section>)}
    <div className="sidebar-actions"><button className="outline" onClick={() => addRoom?.()} disabled={!addRoom}><Icon name="Plus"/>Dodaj pomieszczenie</button><select value="" aria-label="Dodaj pomieszczenie z szablonu" disabled={!addRoom} onChange={e => { if (e.target.value) addRoom?.(e.target.value); }}><option value="">Z szablonu…</option>{['Salon', 'Kuchnia', 'Sypialnia', 'Łazienka', 'Gabinet', 'Taras'].map(n => <option key={n}>{n}</option>)}</select></div>
    <p className="inline-info"><Icon name="FileText"/><span>Nie masz rzutu?<small>Możesz pracować bez niego i dodać PDF później.</small></span></p>
    </div>
  </aside>{editingFloor !== null && <FloorEditor project={project} floor={project.floors?.find(f => f.id === editingFloor)} edit={edit} upload={upload} busy={busy} close={() => setEditingFloor(null)} saved={id => { if (id !== floor?.id) selectFloor(id); }}/>}</>;
}

function RoomData({ project, room, edit, select }: { project: Project; room: Room; edit: Edit; select: (id: string) => void }) {
  const update = (fn: (r: Room) => void) => edit(p => { const r = p.rooms.find(r => r.id === room.id); if (r) fn(r); });
  return <div className="room-data">
    <div className="row spread"><h2>{room.name}</h2><div className="row"><Tool icon="Copy" label="Duplikuj pomieszczenie" disabled={project.rooms.length >= MAX_ROOMS} onClick={() => { const copy = duplicateRoom(project, room.id); edit(p => Object.assign(p, copy)); select(copy.rooms.at(-1)!.id); }}/><Tool icon="Trash2" label="Usuń pomieszczenie" onClick={() => {
      if (!confirm(`Usunąć ${room.name} wraz z obwodami i punktami? Sceny pozostaną do uzupełnienia.`)) return;
      edit(p => { const copy = removeTargets(p, [room.id, ...room.circuits.map(c => c.id)]); copy.rooms = copy.rooms.filter(r => r.id !== room.id); copy.points = copy.points.filter(pt => pt.roomId !== room.id); copy.scenes.forEach(s => forgetSceneRoom(s, room.id)); Object.assign(p, copy); });
    }}/></div></div>
    <div className="room-data-fields">
      <Field label="Nazwa pomieszczenia"><input data-guide="room-name" value={room.name} maxLength={150} onChange={e => update(r => { r.name = e.target.value; })}/></Field>
      <Field label="Kondygnacja"><select value={roomFloor(project, room)?.id ?? ''} onChange={e => {
        const floor = project.floors?.find(f => f.id === e.target.value);
        if (!floor || floor.id === roomFloor(project, room)?.id) return;
        const count = conflictingPlacements(project, [room.id], floor.plan);
        if (count && !confirm(`Przeniesienie do „${floor.name}” usunie oznaczenie pokoju oraz jego obwodów i punktów na poprzednim rzucie. Funkcje pozostaną. Kontynuować?`)) return;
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
  const [zoomRoom, setZoomRoom] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(!project.rooms.length || !floor?.plan);
  const [properties, setProperties] = useState(false);
  const [drawRequest, setDrawRequest] = useState<{roomId:string}>();
  const [blocked,setBlocked] = useState(false);
  const checks = roomChecks(project);
  const check = checks.find(row => row.floor.id === floor?.id);
  const pending = checks.find(row => !row.complete);
  useEffect(() => {
    if (!props.checkFloor) return;
    setFloorId(props.checkFloor.id);
    setRoomsOpen(true);
    setBlocked(true);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.room-check')?.scrollIntoView({block:'nearest'}));
  }, [props.checkFloor]);
  useEffect(() => {
    if (floor?.plan && step === 0 && !floor.roomsConfirmed) setRoomsOpen(true);
  }, [floor?.plan?.documentId,floor?.plan?.page,floor?.id,step,floor?.roomsConfirmed]);
  const [inspectors, setInspectors] = useState({ functions: true, controls: true });
  const panel = step === 1 ? 'functions' : 'controls';
  const details = inspectors[panel];
  const setDetails = (open: boolean) => setInspectors(previous => ({ ...previous, [panel]: open }));
  const [tools, setTools] = useState<'scenes' | 'home' | 'functions'>('functions');
  const [homeId, setHomeId] = useState('');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  useLayoutEffect(() => {
    if (step !== 1) {
      setTools('functions');
      setInspectors(previous => previous.functions ? previous : { ...previous, functions: true });
    }
  }, [step]);
  const currentScene = project.scenes.find(s => s.id === sceneId) ?? project.scenes[0];
  const editingScene = step === 1 && tools === 'scenes' ? currentScene : undefined;
  const chooseRoom = (id: string) => {
    setRoomId(id);
    setPointId('');
    if (step === 0 && !project.rooms.some(r => r.id === id)) setProperties(true);
    if (step === 2 && !project.points.some(p => p.roomId === id)) setDetails(true);
  };
  const addRoom = project.rooms.length >= MAX_ROOMS ? undefined : (name?: string) => {
    const next = { ...emptyRoom(name, floor?.name), floorId: floor?.id };
    edit(p => {
      p.rooms.push(next);
      assignRoomColors(p.rooms);
    });
    chooseRoom(next.id);
  };
  const selectFloor = (id: string) => {
    setFloorId(id);
    chooseRoom(project.rooms.find(r => roomFloor(project, r)?.id === id)?.id ?? '');
  };
  const openHome = (id: string) => {
    const pt = project.points.find(p => p.id === id && p.detector?.kind === 'multi');
    if (pt) {
      setPointId(pt.id); setRoomId(pt.roomId);
      setInspectors(prev => ({ ...prev, controls: true }));
      go(2);
      return;
    }
    setHomeId(id); setTools('home'); setDetails(true);
  };
  const pinTools = useIntegrationPins(project, floor, edit, step === 1 && tools === 'home' && details ? homeId : '', openHome);
  const showFunctions = () => { setTools('functions'); setDetails(true); };
  const rooms = project.rooms.filter(r => roomFloor(project, r)?.id === floor?.id);
  const circuits = useCircuitTools(project, rooms, room, edit, chooseRoom,
    () => setInspectors(previous => ({ ...previous, functions: true })), step === 1 && tools === 'functions');
  const jump = (item: ReviewItem) => {
    if (item.step === 0 && !item.roomId && project.rooms.length) { props.openDetails(); return; }
    if (item.roomId) setRoomId(item.roomId);
    if (item.pointId) {
      const point = project.points.find(pt => pt.id === item.pointId);
      if (point) { setRoomId(point.roomId); setPointId(point.id); }
    }
    setSceneId(item.sceneId ?? '');
    setInspectors({ functions: true, controls: true });
    if (item.step === 1) {
      if (item.homeId) openHome(item.homeId);
      else setTools(item.sceneId || item.openScenes ? 'scenes' : 'functions');
      const circuit = project.rooms.find(r => r.id === item.roomId)?.circuits.find(c => c.id === item.circuitId);
      if (circuit && item.roomId) circuits.select({ roomId: item.roomId, kind: circuit.kind, circuitId: circuit.id, parameters: true });
    }
    if (item.step === 0) { setProperties(true); if (!project.rooms.length) setRoomsOpen(true); }
    go(item.step);
  };
  useImperativeHandle(props.helpNavigation, () => (to: Destination) => {
    if (typeof to === 'object') { jump(to); return; }
    switch (to) {
      case 'rooms': setRoomsOpen(true); go(0); break;
      case 'circuits': setTools('functions'); setInspectors(prev => ({ ...prev, functions: true })); go(1); break;
      case 'home': openHome(''); setInspectors(prev => ({ ...prev, functions: true })); go(1); break;
      case 'scenes': setTools('scenes'); setInspectors(prev => ({ ...prev, functions: true })); go(1); break;
      case 'controls': setInspectors(prev => ({ ...prev, controls: true })); go(2); break;
      case 'simulation': go(3); break;
      case 'summary': go(4); break;
      case 'documents': props.openHandoff(); break;
    }
  });
  const editRoom = (id: string, scene?: string) => {
    if (project.homeDevices?.some(d => d.id === id)) { openHome(id); go(1); return; }
    chooseRoom(id);
    setSceneId(scene ?? '');
    setTools(scene ? 'scenes' : 'functions');
    setInspectors(previous => ({ ...previous, functions: true }));
    go(1);
  };
  if (step >= 3) return <DndContext><ReviewStep key={project.id} {...props} jump={jump} editRoom={editRoom}/></DndContext>;
  function workOn(next: Room) {
    chooseRoom(next.id);
    if (!namedRoom(next)) {
      setProperties(true);
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>('[data-guide="room-name"]');
        input?.focus(); input?.select();
      });
    } else {
      setDrawRequest({roomId:next.id});
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.plan-canvas')?.scrollIntoView({block:'nearest'}));
    }
  }
  const needsRoom = check?.missing;
  const review = step===0 && (check || pending) && <section className="room-check" data-complete={!pending} aria-label="Oznaczanie pomieszczeń">
    <div className="row spread"><strong>{check?.floor.name ?? 'Rzuty'}</strong>
      <small>{checks.filter(row=>row.complete).length}/{checks.length} kond.</small></div>
    {blocked && pending && <small role="alert">Przed kolejnym krokiem uzupełnij wszystkie rzuty.</small>}
    {check && <small aria-live="polite">Obrysy {check.marked} z {check.rooms.length}{check.complete && ' · potwierdzono'}</small>}
    {check && !check.complete ? <>
      {needsRoom && <button type="button" className="outline" data-guide="missing-room" onClick={()=>workOn(needsRoom)}>
        {namedRoom(needsRoom) ? 'Oznacz · '+needsRoom.name : 'Nadaj nazwę pomieszczenia'}</button>}
      {check.ready && <button type="button" className="primary" data-guide="confirm-rooms" onClick={()=>{
        edit(p=>{const f=p.floors?.find(f=>f.id===check.floor.id);if(f) f.roomsConfirmed=true;});
        setBlocked(false);
        const next=checks.find(row=>!row.complete && row!==check);
        if(next) selectFloor(next.floor.id);
      }}>To wszystkie pomieszczenia</button>}
      <button type="button" className="quiet" data-guide="add-room" disabled={!addRoom} onClick={()=>addRoom?.()}><Icon name="Plus" size={15}/>Dodaj pomieszczenie</button>
    </> : pending ? <button type="button" className="outline" data-guide="next-floor" onClick={()=>selectFloor(pending.floor.id)}>Uzupełnij · {pending.floor.name}</button>
    : <small>Wszystkie rzuty gotowe</small>}
  </section>;
  const roomNavigation = roomsOpen && <RoomSidebar review={review} project={project} room={room} floor={floor} selectFloor={selectFloor} select={chooseRoom} addRoom={addRoom} edit={edit} upload={upload} busy={busy}/>;
  const asideOpen = step === 0 ? properties && !!room : details;
  const header = <div className="stage-toolbar">
    <button className="quiet floor-switch" aria-pressed={roomsOpen} title="Pomieszczenia i kondygnacje" onClick={() => setRoomsOpen(!roomsOpen)}>
      <Icon name="Layers" size={16}/><span>{floor?.name || 'Pomieszczenia'}{step === 2 && room ? ' · ' + room.name : ''}</span><Icon name="ChevronDown" size={14}/>
    </button>
    {step === 1 && <div className="view-switch">
      <button data-guide="functions" aria-pressed={details && tools === 'functions'} onClick={showFunctions}><Icon name="Settings2" size={16}/>Obwody</button>
      <button aria-pressed={details && tools === 'home'} onClick={() => openHome('')}><Icon name="Cpu" size={16}/>Urządzenia domu</button>
      <button data-guide="scenes" aria-pressed={details && tools === 'scenes'} onClick={() => { setTools('scenes'); setDetails(true); }}><Icon name="Clapperboard" size={16}/>Sceny</button>
    </div>}
    {(step !== 0 || room) && <button className="quiet inspector-toggle" aria-expanded={asideOpen}
      onClick={() => step === 0 ? setProperties(!properties) : setDetails(!details)}>
      <Icon name={asideOpen ? 'Maximize2' : 'Pencil'} size={15}/>
      {asideOpen ? 'Pełny rzut' : step === 0 ? 'Dane pokoju' : step === 1 ? 'Ustawienia' : 'Urządzenie'}
    </button>}
  </div>;
  if (step === 2) return <ControlWorkspace project={project} pointId={pointId} roomId={room?.id} floorId={floor?.id} selectRoom={setRoomId}
    select={setPointId} edit={edit} upload={upload} busy={busy} addRoom={addRoom} roomNavigation={roomNavigation}
    tryScene={id => { setSceneId(id); go(3); }} header={header} showEditor={details} revealEditor={() => setDetails(true)}/>;
  return <DndContext sensors={sensors} autoScroll={{ threshold: { x: .04, y: .045 },
    canScroll: node => !circuits.hover && !node.classList.contains('function-panel') }}><div className={`plan-stage flow-step-${step}`}>
    {header}
    {roomNavigation}
    <section className="stage-map">
      {step === 1 && room?.planArea && <button className="quiet room-closeup" aria-pressed={zoomRoom} onClick={() => setZoomRoom(!zoomRoom)}><Icon name="Scan" size={16}/>{zoomRoom ? 'Cała kondygnacja' : 'Zbliż pokój'}</button>}
      <PlanBoard key={step === 1 && zoomRoom ? 'room' : step} focusRoom={step === 1 && zoomRoom} project={project} select={id => jump({ pointId: id, step: 2, label: 'Sterowanie' })} edit={edit} upload={upload} busy={busy} dragging={!!circuits.drag || !!pinTools.drag} pinTools={step === 1 && tools !== 'scenes' ? pinTools : undefined}
        circuits={step === 1 && tools === 'functions' ? circuits : undefined}
        floorId={floor?.id} roomId={room?.id} drawRequest={drawRequest} selectRoom={chooseRoom} roomMode readOnly={step === 1} previewScene={editingScene}/>
      {step === 0 && room && !properties && <button className="room-caption" title="Edytuj pomieszczenie" onClick={() => setProperties(true)}>
        <Icon name={roomIcon(room.name)} size={18}/><span>{room.name}</span>
        {room.area != null && <em>{room.area.toLocaleString('pl')} m²</em>}<Icon name="Pencil" size={14}/>
      </button>}
    </section>
    {step === 0 && room && properties && <aside className="right-panel flow-context space-room-config" aria-label="Konfiguracja wybranego pomieszczenia">
      <RoomData project={project} room={room} edit={edit} select={setRoomId}/>
    </aside>}
    {step === 1 && details && tools === 'home' && <HomeDevicesPanel pinTools={pinTools} addMulti={() => {
      if (room) { showFunctions(); circuits.put(multiSource(room), room.id); }
    }} project={project} edit={edit} room={room} selected={homeId} select={openHome}
      place={(owner, device) => {
        showFunctions();
        circuits.select(humiditySource(owner, device.id));
        circuits.startPlacing();
      }}/>}
    {step === 1 && <FunctionsStep {...props} openHome={openHome} circuits={circuits} room={room} sceneId={currentScene?.id ?? ''} mode={details ? tools : null} showFunctions={showFunctions}/>}
    <RoomStrip hover={circuits.hover} rooms={rooms} current={room?.id} select={chooseRoom} addRoom={addRoom}
      inScene={editingScene ? sceneRoomIds(project, editingScene) : []}/>
  </div>{step === 1 && pinTools.drag && <PinOverlay tools={pinTools}/>}{step === 1 && tools === 'functions' && !pinTools.drag && <CircuitOverlay tools={circuits} rooms={rooms}/>}</DndContext>;
}

// Scroll only the scene sidebar on desktop, keeping the floor plan in place.
function revealSceneField(element: HTMLElement, fromTop = false) {
  element.focus({ preventScroll: true });
  const content = element.closest<HTMLElement>('.scenes-sidebar-content');
  if (content && getComputedStyle(content).overflowY !== 'visible') {
    content.scrollTo({ top: fromTop ? 0 : content.scrollTop + element.getBoundingClientRect().top - content.getBoundingClientRect().top - 6, behavior: 'auto' });
  } else element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

function FunctionsStep({ mode, openHome, showFunctions, project, room, edit, sceneId, setSceneId, setPointId, go, circuits }: FlowProps & { room?: Room; mode: "functions" | "scenes" | "home" | null; openHome: (id: string) => void; showFunctions: () => void; circuits: CircuitTools }) {
  const scenesSidebar = useSidebarViewport(1051);
  function configureRoom(roomId: string) {
    showFunctions();
    circuits.select({ roomId, kind: 'Oświetlenie' });
  }
  return <><section className="flow-main function-panel" hidden={mode !== "functions"} aria-label="Funkcje i obwody">
    {room ? <>
      <CircuitPalette project={project} room={room} edit={edit} tools={circuits} openHome={openHome}/>
      {project.points.some(pt => pt.roomId === room.id && pt.detector) && <div className="room-detector-links"><h3>Czujniki w pomieszczeniu</h3><p className="small muted">Reakcje edytujesz w Sterowaniu. Korzystają z obwodów i scen tego projektu.</p>{project.points.filter(pt => pt.roomId === room.id && pt.detector).map(pt => <button className="quiet" key={pt.id} onClick={() => { setPointId(pt.id); go(2); }}><Icon name={pointIcon(pt)} size={17}/><span>{pt.code} · {pt.name}<small>Reakcje: {pt.detector!.rules.length}</small></span><Icon name="ArrowRight" size={15}/></button>)}</div>}
      <details className="flow-details"><summary>Punkty sterowania ({project.points.filter(pt => pt.roomId === room.id).length})<Icon name="ChevronDown" size={16}/></summary><RoomPoints project={project} room={room} edit={edit} configure={id => { setPointId(id); go(2); }}/></details>
    </> : <><p className="empty-inline">Najpierw dodaj pomieszczenie na tej kondygnacji.</p>
      <button className="outline full" onClick={() => go(0)}>Wróć do przestrzeni</button></>}
    <button className="outline full" type="button" onClick={() => openHome('')}><Icon name="Network" size={16}/>Integracje całego projektu</button>
    <details className="flow-details"><summary>Pozostałe integracje<Icon name="ChevronDown" size={16}/></summary>{project.integrations.filter(i => !legacyKind(i.name) || i.enabled || i.model || i.notes).map(i => <div className="integration-config" key={i.id}><Check label={legacyLabel(i.name)} checked={i.enabled} onChange={v => edit(p => { p.integrations.find(x => x.id === i.id)!.enabled = v; })}/>{i.enabled && <div className="form-grid"><Field label="Model / system"><input value={i.model} maxLength={1000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.model = e.target.value; })}/></Field><Field label="Zakres integracji"><input value={i.notes} maxLength={3000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.notes = e.target.value; })}/></Field></div>}</div>)}</details>
  </section><aside hidden={mode !== "scenes"} ref={scenesSidebar} className="right-panel flow-context functions-scenes" aria-label="Sceny i ich działania">
    <div className="scenes-sidebar-heading"><h3>Sceny</h3>{sceneId && <button className="quiet" onClick={() => { setSceneId(sceneId); go(3); }}>Sprawdź działanie <Icon name="ArrowRight" size={15}/></button>}</div>
    <div className="scenes-sidebar-content" role="region" aria-label="Wybór i ustawienia scen" tabIndex={0}>
      {!room && !homePorts(project).some(c => projectWide(c.device) && canWrite(c)) &&
        <button className="outline full" onClick={() => openHome('')}>Dodaj integrację z funkcją sterowania</button>}
      <ScenePicker project={project} room={room} sceneId={sceneId} select={setSceneId} edit={edit} configureRoom={configureRoom}
        renderEditor={scene => <SceneEditor openHome={openHome} project={project} scene={scene} edit={edit} preferredRoomId={room?.id} configureRoom={configureRoom}/>}/>
    </div>
  </aside></>;
}

function SceneEditor({ openHome, project, scene, edit, preferredRoomId, configureRoom }: { openHome: (id: string) => void; project: Project; scene: Scene; edit: Edit; preferredRoomId?: string; configureRoom: (id: string) => void }) {
  const id = useId();
  const editor = useRef<HTMLElement>(null);
  const update = (fn: (s: Scene) => void) => edit(p => { const s = p.scenes.find(s => s.id === scene.id); if (s) fn(s); });
  const global = homePorts(project).some(port => canWrite(port) && projectWide(port.device));
  const affected = affectedRoomIds(project, scene);
  const roomIds = sceneRoomIds(project, scene);
  const rooms = project.rooms.filter(r => roomIds.includes(r.id));
  const remaining = project.rooms.filter(r => !roomIds.includes(r.id));
  const otherActions = scene.actions.filter(a => !actionRoomId(project, a) && !homePort(project, a.target));
  const [expandedRoomId, setExpandedRoomId] = useState<string | null>(preferredRoomId ? (roomIds.includes(preferredRoomId) ? preferredRoomId : null) : roomIds[0] ?? null);
  const [roomFocusRequest, setRoomFocusRequest] = useState(0);
  const openRoomId = expandedRoomId && !roomIds.includes(expandedRoomId) ? roomIds[0] ?? null : expandedRoomId;
  useEffect(() => {
    if (preferredRoomId) setExpandedRoomId(roomIds.includes(preferredRoomId) ? preferredRoomId : null);
  }, [preferredRoomId]);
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
    const usedTargets = new Set(scene.actions.filter(a => a.id !== action.id).map(a => a.target));
    return <div className="scene-action" key={action.id}><div className="row spread"><strong>Działanie {number}</strong><Tool icon="X" label={`Usuń działanie ${number}`} onClick={() => update(s => { s.actions = s.actions.filter(a => a.id !== action.id); })}/></div><ActionField usedTargets={usedTargets} project={project} value={action} label={`Działanie ${number}`} scene roomId={roomId} change={v => update(s => { Object.assign(s.actions.find(a => a.id === action.id)!, v); })}/></div>;
  };
  return <section ref={editor} className="scene-editor"><div className="row spread scene-title"><span className="small muted">{global && !affected.length ? `Integracje projektu · działania: ${scene.actions.length}` : rooms.length || scene.actions.length ? `Pomieszczenia: ${affected.length} · działania: ${scene.actions.length}` : 'Dodaj pomieszczenia do sceny'}</span><Tool icon="Trash2" label="Usuń scenę" onClick={() => { if (confirm(`Usunąć scenę ${scene.name}? Powiązane klawisze będą wymagały uzupełnienia.`)) edit(p => { const next = removeTargets(p, [scene.id]); next.scenes = next.scenes.filter(s => s.id !== scene.id); Object.assign(p, next); }); }}/></div>
    {!rooms.length && !scene.actions.length && <p className="scene-guide scene-guide-active"><Icon name="MousePointer2" size={16}/><span>{global ? 'Wybierz funkcję integracji lub dodaj pokój do sceny.' : 'Dodaj pokój do sceny, wybierz obwody i ustaw ich działanie.'}</span></p>}
    {remaining.filter(room => room.id === preferredRoomId).map(room => <button key={room.id} type="button" className="outline full add-selected-room"
      onClick={() => { update(s => addSceneRoom(project, s, room.id)); openRoom(room.id); }}>
      <Icon name="Plus" size={16}/>Dodaj do sceny · {room.name}
    </button>)}
    {project.rooms.length > 0 && <details className="flow-details scene-scope" open={!rooms.length && !global}><summary>Dodaj pokoje do sceny<Icon name="ChevronDown" size={15}/></summary><div className="scene-room-picker"><div className="scene-room-picker-controls"><Field label={`Pomieszczenia sceny (${rooms.length})`}><select aria-label="Dodaj pomieszczenie do sceny" value="" disabled={!remaining.length} onChange={e => { const roomId = e.target.value; if (roomId) { update(s => addSceneRoom(project, s, roomId)); openRoom(roomId); } }}><option value="">{remaining.length ? '+ Dodaj pokój…' : 'Wszystkie dodane'}</option>{[...new Set(remaining.map(r => r.floor))].map(floor => <optgroup label={floor} key={floor}>{remaining.filter(r => r.floor === floor).map(r => <option value={r.id} key={r.id}>{r.name}</option>)}</optgroup>)}</select></Field><button type="button" className="outline scene-whole-home" disabled={!remaining.length} title="Dodaj wszystkie pomieszczenia do tej sceny" onClick={() => { update(s => addAllSceneRooms(project, s)); if (remaining[0]) openRoom(remaining[0].id); }}><Icon name={remaining.length ? 'House' : 'Check'} size={16}/>Cały dom</button></div><p className="small muted">„Cały dom” dodaje wszystkie pomieszczenia. Działania dla każdego pokoju ustalasz poniżej.</p></div></details>}
    <HomeSceneActions project={project} scene={scene} edit={edit} open={openHome} renderAction={actionEditor}/>
    {[...rooms].sort((a, b) => Number(b.id === preferredRoomId) - Number(a.id === preferredRoomId)).map(room => {
      const actions = scene.actions.filter(a => actionRoomId(project, a) === room.id);
      const available = availableSceneCircuits(room, scene);
      const shared = homePorts(project).filter(port => canWrite(port) && port.device.roomIds.includes(room.id));
      const viaDevice = shared.some(port => scene.actions.some(a => a.target === port.id));
      const expanded = openRoomId === room.id;
      const panelId = `${id}-${room.id}`;
      return <section className={`scene-room-group ${expanded ? 'is-open' : ''}`} key={room.id} aria-label={`Działania w pomieszczeniu ${room.name} · ${room.floor}`}>
        <div className="scene-room-heading"><h4><button type="button" className="scene-room-toggle" id={`${panelId}-button`} aria-label={`Funkcje: ${room.name} · ${room.floor}`} aria-expanded={expanded} aria-controls={panelId} onClick={() => expanded ? setExpandedRoomId(null) : openRoom(room.id)}><Icon name={roomIcon(room.name)} size={17}/><span>{room.name}<small>{room.floor} · {actions.length ? `Działania: ${actions.length}` : viaDevice ? 'Urządzenia domu' : 'Wybierz funkcje'}</small></span><Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={15}/></button></h4><Tool icon="X" label={`Usuń ${room.name} ze sceny`} onClick={() => {
          if (actions.length && !confirm(`Usunąć ${room.name} ze sceny „${scene.name}” razem z działaniami w tym pomieszczeniu (${actions.length})? Pozostałe pomieszczenia i ich działania zostaną zachowane.`)) return;
          update(s => removeSceneRoom(project, s, room.id));
        }}/></div>
        <div id={panelId} className="scene-room-body" role="region" aria-labelledby={`${panelId}-button`} hidden={!expanded}>
        <div className="scene-actions">{actions.map(a => actionEditor(a, room.id))}</div>
        {scene.actions.length >= MAX_SCENE_ACTIONS ? <p className="field-warning">Scena ma już {MAX_SCENE_ACTIONS} działań. Utwórz kolejną scenę lub usuń wybrane działanie.</p>
          : available.length ? <button className="outline full" aria-label={`Dodaj działanie: ${room.name} · ${room.floor}`}
              onClick={() => update(s => s.actions.push({ id: uid(), target: available[0].id, action: 'Do ustalenia' }))}><Icon name="Plus"/>Dodaj działanie</button>
          : <>
            <p className="small muted">{actions.length ? 'Brak kolejnych obwodów do sterowania w tym pokoju.' : viaDevice ? 'To pomieszczenie obsługuje urządzenie domu.' : shared.length ? 'Możesz użyć polecenia w sekcji „Urządzenia domu”.' : room.circuits.length ? 'Wybierz rodzaj sterowania. Sam pomiar nie jest działaniem sceny.' : 'Najpierw dodaj obwód w tym pokoju.'}</p>
            <button type="button" className="outline full" aria-label={`Edytuj obwody: ${room.name} · ${room.floor}`} onClick={() => configureRoom(room.id)}><Icon name="ArrowLeft" size={15}/>Przejdź do obwodów</button>
          </>}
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

function ReviewStep({ project, step, go, upload, busy, openHandoff, jump, sceneId, setSceneId, editRoom }: FlowProps & { editRoom: (id: string, scene?: string) => void; jump: (item: ReviewItem) => void }) {
  const [simulation, setSimulation] = useState<DetectorSimulation>({ values: {}, warnings: [], changed: [] });
  const configuration = JSON.stringify([project.rooms, project.points, project.scenes, project.homeDevices]);
  useEffect(() => { setSimulation({ values: {}, warnings: [], changed: [] }); }, [configuration]);
  const run = (commands: Parameters<typeof simulateManual>[1]) => setSimulation(previous => simulateManual(project, commands, previous));
  const runReading = (id: string, context: ReadingContext) =>
    setSimulation(previous => simulateReading(project, id, context, previous));
  const runDetector = (sensor: Point, event: DetectorEvent, context: DetectorContext) =>
    setSimulation(previous => simulateDetector(project, sensor, event, context, previous));
  const reset = () => setSimulation({ values: {}, warnings: [], changed: [] });
  const setInitial = (id: string, value: string) => setSimulation(previous => {
    const values = { ...previous.values };
    if (value) values[id] = value;
    else delete values[id];
    const next = { ...structuredClone(previous), values, warnings: [], changed: [], controlEffects: undefined };
    cancelReturn(next, id);
    return next;
  });
  if (step === 4) return <ProjectAgreements project={project} openHandoff={openHandoff} jump={jump} openPlan={() => go(0)} showScene={id => { setSceneId(id); go(3); }}/>;
  return <OrbitReview sceneId={sceneId} setSceneId={setSceneId} editRoom={editRoom} project={project} simulation={simulation} run={run} runDetector={runDetector} runReading={runReading}
    setInitial={setInitial} reset={reset} openHandoff={openHandoff} openAgreements={() => go(4)}
    renderPlan={selection => <ReviewFloorPlan project={project} selection={selection} simulation={simulation} upload={upload} busy={busy} jump={jump}/>}/>;
}
