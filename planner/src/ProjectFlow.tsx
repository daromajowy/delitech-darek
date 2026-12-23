import { ProjectMenu } from './ProjectMenu';
import { useDimension } from './WallPicker';
import { architectureLayer } from './installation';
import { deleteScene, type MenuDestination } from './project-shortcuts';
import { usePlanLayers } from './LayerContext';
import { homeLayer, visibleCircuit } from './installation';
import { PinOverlay, useIntegrationPins } from './AccessPoints';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { RoomStrip } from './PlanNavigation';
import { frameConflicts } from './sensor-layout';
import { pointIcon } from './detector-config';
import { simulateDetector, simulateManual, type DetectorContext, type DetectorSimulation } from './detector-behavior';
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { Destination } from './assistant';
import { DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { detectorSource, isFunctionDetector, roomSensorSource } from './circuit-plan';
import { CircuitPalette, PlanCatalog } from './CircuitPalette';
import { CircuitOverlay } from './CircuitCanvas';
import { HomeDevicesPanel, HomeSceneActions } from './HomeDevices';
import { type ReadingContext, simulateReading, cancelReturn } from './detector-behavior';
import { affectedRoomIds } from './scene-rooms';
import { coverage, homePort, homePorts, canWrite, legacyKind, legacyLabel, projectWide, isRoomSensor, mountingRoom, homeName } from './home-devices';
import { useCircuitTools, type CircuitTools } from './useCircuitTools';
import { Field, Icon, NumberInput, Select, Tool, Check } from './components';
import { ActionField } from './ActionField';
import { ControlWorkspace } from './ControlWorkspace';
import { PlanBoard } from './PlanBoard';
import { RoomMeasurements } from './PlanMeasure';
import { ScenePicker } from './ScenePicker';
import { OrbitReview } from './OrbitReview';
import type { MarkActivity } from './guide-progress';
import { advanceLights, cancelLight } from './scene-timing';
import { ReviewFloorPlan } from './ReviewFloorPlan';
import { ProjectAgreements } from './ProjectAgreements';
import { RoomPoints } from './RoomPoints';
import { useSidebarViewport } from './useSidebarViewport';
import { conflictingPlacements, moveRoomToFloor, namedRoom, roomChecks, roomFloor } from './floors';
import { assignRoomColors, roomColor, roomColorStyle, roomPalette } from './room-colors';
import { availableSceneCircuits, MAX_SCENE_ACTIONS, type ReviewItem } from './behavior';
import { duplicateRoom, emptyRoom, removeTargets, roomIcon, uid, type Attachment, type DetectorEvent, type Point, type Project, type Room, type Scene } from './model';
import { actionRoomId, addAllSceneRooms, addSceneRoom, forgetSceneRoom, removeSceneRoom, sceneRoomIds } from './scene-rooms';

const MAX_ROOMS = 100;

type Edit = (fn: (p: Project) => void) => void;
type FlowProps = {
  openDrawing: (tab: string, room: string, wall?: string, item?: string) => void;
  closeDrawing: () => void;
  drawing?: React.ReactNode;
  exportCards: (roomId?: string) => Promise<void>;
  logoControl: React.ReactNode;
  markActivity: MarkActivity;
  checkFloor?: {id:string};
  helpNavigation?: Ref<(to: Destination) => void>;
  project: Project; step: number; roomId: string; setRoomId: (id: string) => void; pointId: string; setPointId: (id: string) => void;
  sceneId: string; setSceneId: (id: string) => void; edit: Edit; upload: (file: File) => Promise<Attachment | undefined>; busy: boolean;
  go: (step: number) => void; openDetails: () => void; openHandoff: () => void;
};

function RoomData({ project, room, edit, select }: { project: Project; room: Room; edit: Edit; select: (id: string) => void }) {
  const update = (fn: (r: Room) => void) => edit(p => { const r = p.rooms.find(r => r.id === room.id); if (r) fn(r); });
  const mixed = project.points.find(pt=>pt.roomId===room.id && frameConflicts(pt.frame).length);
  return <div className="room-data">
    <div className="row spread"><h2>{room.name}</h2><div className="row"><Tool icon="Copy" label="Duplikuj pomieszczenie" disabled={!!mixed || project.rooms.length >= MAX_ROOMS} onClick={() => { const copy = duplicateRoom(project, room.id); edit(p => Object.assign(p, copy)); select(copy.rooms.at(-1)!.id); }}/><Tool icon="Trash2" label="Usuń pomieszczenie" onClick={() => {
      if (!confirm(`Usunąć ${room.name} wraz z obwodami i punktami? Sceny pozostaną do uzupełnienia.`)) return;
      edit(p => { const copy = removeTargets(p, [room.id, ...room.circuits.map(c => c.id)]); copy.rooms = copy.rooms.filter(r => r.id !== room.id); copy.points = copy.points.filter(pt => pt.roomId !== room.id); copy.scenes.forEach(s => forgetSceneRoom(s, room.id)); Object.assign(p, copy); });
    }}/></div></div>
    {mixed && <p className="field-warning">Zanim skopiujesz pokój, ustaw jedną serię sensorów w ramce {mixed.code} w kroku „Sterowanie”.</p>}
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
    <RoomMeasurements project={project} room={room} edit={edit}/>
    <details className="flow-details"><summary>Uwagi do pomieszczenia<Icon name="ChevronDown" size={16}/></summary><Field label="Uwagi"><textarea value={room.notes} maxLength={3000} onChange={e => update(r => { r.notes = e.target.value; })}/></Field></details>
  </div>;
}

export function ProjectFlow(props: FlowProps) {
  const { project, step, edit, roomId, setRoomId, pointId, setPointId, sceneId, setSceneId, upload, busy, go } = props;
  const [floorId, setFloorId] = useState('');
  const selectedRoom = project.rooms.find(r => r.id === roomId);
  const floor = roomFloor(project, selectedRoom) ?? project.floors?.find(f => f.id === floorId) ?? project.floors?.[0];
  const room = selectedRoom ?? project.rooms.find(r => roomFloor(project, r)?.id === floor?.id);
  const [zoomRoom, setZoomRoom] = useState(true);
  useEffect(() => { if (step === 1) setZoomRoom(true); }, [step]);
  const [properties, setProperties] = useState(false);
  const [drawRequest, setDrawRequest] = useState<{roomId:string}>();
  const [panRequest, setPanRequest] = useState<{roomId:string}>();
  const [blocked,setBlocked] = useState(false);
  const checks = roomChecks(project);
  const check = checks.find(row => row.floor.id === floor?.id);
  const pending = checks.find(row => !row.complete);
  useEffect(() => {
    if (!props.checkFloor) return;
    setFloorId(props.checkFloor.id);
    setBlocked(true);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.room-check')?.scrollIntoView({block:'nearest'}));
  }, [props.checkFloor]);
  const [inspectors, setInspectors] = useState({ functions: true, controls: true });
  const panel = step === 1 ? 'functions' : 'controls';
  const details = inspectors[panel];
  const setDetails = (open: boolean) => setInspectors(previous => ({ ...previous, [panel]: open }));
  const [tools, setTools] = useState<'scenes' | 'home' | 'functions'>('functions');
  const [focus,requestFocus] = useState<MenuDestination>();
  const [panelRequest, requestPanel] = useState<object>();
  const [,dimension] = useDimension();
  useLayoutEffect(()=>dimension(),[step,project.id,props.drawing!=null]);
  useLayoutEffect(()=>{ if (focus && focus.step!==step) requestFocus(undefined); },[step,focus]);
  const [homeId, setHomeId] = useState('');
  const visible=usePlanLayers(), knx=visible.includes('KNX');
  const homeAvailable=visible.some(l=>l!=='AV' && l!==architectureLayer);
  const device=project.homeDevices?.find(d=>d.id===homeId);
  useLayoutEffect(()=>{
    if ((tools==='scenes' && !knx) || (tools==='home' && !homeAvailable)) setTools('functions');
    if (device && !visible.includes(homeLayer(device.kind))) setHomeId('');
  },[visible,knx,homeAvailable,tools,device?.kind]);
  const leakEditor = tools === 'home' && project.homeDevices?.find(d => d.id === homeId && d.kind === 'leak');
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
    if (leakEditor) setTools('functions');
    setRoomId(id);
    setPointId('');
    if (step === 0 && id && !project.rooms.some(r => r.id === id)) setProperties(true);
    if (step === 2 && !project.points.some(p => p.roomId === id)) setDetails(true);
  };
  const addRoom = project.rooms.length >= MAX_ROOMS ? undefined : (name?: string) => {
    props.closeDrawing();
    const next = { ...emptyRoom(name, floor?.name), floorId: floor?.id };
    edit(p => {
      p.rooms.push(next);
      assignRoomColors(p.rooms);
    });
    if (step !== 0) go(0);
    setProperties(true);
    chooseRoom(next.id);
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement>('[data-guide="room-name"]');
      field?.focus({preventScroll:true}); field?.select();
    });
  };
  const selectFloor = (id: string) => {
    props.closeDrawing();
    if (!project.floors?.some(f=>f.id===id) && step !== 0) go(0);
    setFloorId(id);
    chooseRoom(project.rooms.find(r => roomFloor(project, r)?.id === id)?.id ?? '');
  };
  const openHome = (id: string) => {
    const pt = project.points.find(p => p.id === id && p.detector);
    if (pt) {
      setPointId(pt.id); setRoomId(pt.roomId);
      setInspectors(prev => ({ ...prev, controls: true }));
      go(2);
      return;
    }
    const leak = project.homeDevices?.find(d => d.id === id && d.kind === 'leak');
    const owner = leak && mountingRoom(project, leak);
    if (owner) setRoomId(owner.id);
    setHomeId(id); setTools('home'); setDetails(true);
  };
  const pinTools = useIntegrationPins(project, floor, edit, step === 1 && tools === 'home' && details ? homeId : '', openHome);
  const showFunctions = () => { setTools('functions'); setDetails(true); };
  const rooms = project.rooms.filter(r => roomFloor(project, r)?.id === floor?.id);
  const circuits = useCircuitTools(project, rooms, room, edit, chooseRoom,
    () => step===0 ? setProperties(true) : setInspectors(previous => ({ ...previous, functions: true })), step === 0 || (step === 1 && tools === 'functions'));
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
    if (item.step === 0) setProperties(true);
    go(item.step);
  };
  useImperativeHandle(props.helpNavigation, () => (to: Destination) => {
    if (typeof to === 'object') { jump(to); return; }
    switch (to) {
      case 'rooms': setProperties(true); go(0); break;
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
  const navigate = (to:MenuDestination) => {
    circuits.cancel(); pinTools.cancel();
    requestPanel(to);
    requestFocus(to);
    if (!to.pointId) setPointId('');
    if (to.step===1) {
      pinTools.setActive(to.pinId ?? '');
      if (!to.homeId) setHomeId('');
    }
    jump({...to,circuitId:undefined,label:'Menu projektu'});
    if (to.step===1 && !to.homeId && !to.openScenes && !to.sceneId) {
      const owner=project.rooms.find(r=>r.id===to.roomId);
      const c=owner?.circuits.find(c=>c.id===to.circuitId);
      const pt=project.points.find(pt=>pt.id===to.detectorId);
      if (c && owner) circuits.select({roomId:owner.id,circuitId:c.id,kind:c.kind,pin:to.pin});
      else if (pt && owner && isFunctionDetector(pt.detector?.kind))
        circuits.select(detectorSource(owner,pt.detector.kind,pt.id));
      else circuits.select();
    }
  };
  const menu=<ProjectMenu project={project} edit={edit} step={step} pending={!!pending} room={room} visible={visible}
    dimension={step<3 && visible.includes(architectureLayer) ? key=>dimension({key}) : undefined}
    navigate={navigate} drawing={(...args)=>{requestPanel({});props.openDrawing(...args);}}/>;
  if (step >= 3 && !props.drawing) return <DndContext>{menu}<ReviewStep key={project.id} {...props} jump={jump} editRoom={editRoom}/></DndContext>;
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
  const review = step===0 && pending && <section className="room-check" aria-label="Oznaczanie pomieszczeń">
    {blocked && <small role="alert">Uzupełnij wszystkie rzuty.</small>}
    {check && <small aria-live="polite" title={`${checks.filter(row=>row.complete).length} z ${checks.length} kondygnacji gotowych`}>
      Obrysy {check.marked} z {check.rooms.length}{check.complete && ' · potwierdzono'}</small>}
    {check && !check.complete ? <>
      {needsRoom && <button type="button" className="outline" data-guide="missing-room" onClick={()=>workOn(needsRoom)}>
        {namedRoom(needsRoom) ? 'Oznacz · '+needsRoom.name : 'Nadaj nazwę pomieszczenia'}</button>}
      {check.ready && <button type="button" className="primary" data-guide="confirm-rooms" onClick={()=>{
        edit(p=>{const f=p.floors?.find(f=>f.id===check.floor.id);if(f) f.roomsConfirmed=true;});
        setBlocked(false);
        const next=checks.find(row=>!row.complete && row!==check);
        if(next) selectFloor(next.floor.id);
      }}>To wszystkie pomieszczenia</button>}
    </> : <button type="button" className="outline" data-guide="next-floor" onClick={()=>selectFloor(pending.floor.id)}>Uzupełnij · {pending.floor.name}</button>}
  </section>;
  const roomNavigation = <RoomStrip {...{project, floor, room, addRoom, selectFloor, edit, upload, busy, step}}
    hover={circuits.hover} select={id => {
      if (step === 0) setPanRequest({roomId:id});
      chooseRoom(id);
    }} inScene={editingScene ? sceneRoomIds(project, editingScene) : []}/>;
  if (props.drawing && step !== 0) return <DndContext>{menu}
    <div className="plan-stage drawing-mode">{props.drawing}{roomNavigation}</div>
  </DndContext>;
  const asideOpen = step === 0 ? properties && !!room : details;
  const panelLabel = (asideOpen ? 'Ukryj ' : 'Pokaż ') + ['dane pokoju','panel funkcji i scen','panel sterowania'][step];
  const PanelIcon = asideOpen ? PanelRightClose : PanelRightOpen;
  const inspectorToggle = (step !== 0 || room) && <button type="button" className="tool inspector-toggle"
    title={panelLabel} aria-label={panelLabel} aria-expanded={asideOpen}
    onClick={() => step === 0 ? setProperties(!properties) : setDetails(!details)}>
    <PanelIcon size={18} aria-hidden="true"/>
  </button>;
  if (step === 2) return <>{menu}<ControlWorkspace focus={focus} project={project} pointId={pointId} roomId={room?.id} floorId={floor?.id} selectRoom={setRoomId}
    select={setPointId} edit={edit} upload={upload} busy={busy} roomNavigation={roomNavigation}
    tryScene={id => { setSceneId(id); go(3); }} selectFloor={selectFloor} inspectorToggle={inspectorToggle} showEditor={details} revealEditor={() => setDetails(true)}/></>;
  return <DndContext sensors={sensors} autoScroll={{ threshold: { x: .04, y: .045 },
    canScroll: node => !circuits.hover && !node.classList.contains('function-panel') }}>{menu}<div className={`plan-stage flow-step-${step}${props.drawing ? " drawing-mode" : ""}`}>
    {step === 1 && details && <div className="stage-toolbar">
      <div className="view-switch">
        <button data-guide="functions" aria-pressed={tools === 'functions' || !!leakEditor} onClick={showFunctions}><Icon name="Settings2" size={16}/>Obwody</button>
        {knx && <button data-guide="scenes" aria-pressed={tools === 'scenes'} onClick={() => setTools('scenes')}><Icon name="Clapperboard" size={16}/>Sceny</button>}
        {homeAvailable && <button data-guide="home" aria-pressed={tools === 'home' && !leakEditor} onClick={() => openHome('')}><Icon name="Cpu" size={16}/>Urządzenia domu</button>}
      </div>
    </div>}
    {review && asideOpen && <div className="stage-toolbar">{review}</div>}
    {props.drawing}
    <section className="stage-map" inert={!!props.drawing}>
      <PlanBoard panelRequest={panelRequest} key={step === 1 && zoomRoom ? 'room' : step} focusRoom={step === 1 && zoomRoom && !!room?.planArea} project={project} select={id => jump({ pointId: id, step: 2, label: 'Sterowanie' })} edit={edit} upload={upload} busy={busy} dragging={!!circuits.drag || !!pinTools.drag} pinTools={step === 1 && tools !== 'scenes' ? pinTools : undefined}
        circuits={(step === 1 && tools === 'functions') || (step === 0 && properties && room) ? circuits : undefined}
        sceneCircuitCodes={step === 1 && tools === 'scenes' ? circuits.codes : undefined}
        openTools={step === 0 && room ? (wall?: string) => props.openDrawing(wall ? 'Ściany' : 'Wymiary', room.id, wall) : undefined}
        selectFloor={selectFloor} inspectorToggle={inspectorToggle} roomCheck={!asideOpen && review}
        toggleFocus={step === 1 && room?.planArea ? () => setZoomRoom(!zoomRoom) : undefined}
        floorId={floor?.id} roomId={room?.id} drawRequest={drawRequest} panRequest={step === 0 ? panRequest : undefined}
        selectRoom={chooseRoom} roomMode readOnly={step === 1} previewScene={editingScene}/>
      {step === 0 && room && !properties && <button className="room-caption" title="Edytuj pomieszczenie" onClick={() => setProperties(true)}>
        <Icon name={roomIcon(room.name)} size={18}/><span>{room.name}</span>
        {room.area != null && <em>{room.area.toLocaleString('pl')} m²</em>}<Icon name="Pencil" size={14}/>
      </button>}
    </section>
    {step === 0 && room && properties && <aside inert={!!props.drawing} className="right-panel flow-context space-room-config" aria-label="Konfiguracja wybranego pomieszczenia">
      <RoomData project={project} room={room} edit={edit} select={setRoomId}/>
      {!floor?.plan && <button className="outline" type="button" onClick={()=>props.openDrawing('Ściany', room.id)}>
        <Icon name="Ruler" size={15}/>Szkic ściany i narzędzia</button>}
      <PlanCatalog room={room} tools={circuits} space/>
      {circuits.item && <button className="outline full" type="button" onClick={()=>{showFunctions();go(1);}}>
        <Icon name="Pencil" size={15}/>{circuits.item.name} · ustawienia</button>}
      {circuits.notice && <small role="status">{circuits.notice}</small>}
    </aside>}
    {step === 1 && details && tools === 'home' && <HomeDevicesPanel pinTools={pinTools}
      project={project} edit={edit} room={room} selected={homeId} select={id => {
        if (id || !leakEditor) return openHome(id);
        showFunctions();
        const owner = mountingRoom(project, leakEditor);
        if (owner) circuits.select(roomSensorSource(owner, 'leak', leakEditor.id));
      }}
      place={(owner, device) => {
        if (!isRoomSensor(device.kind)) return;
        showFunctions();
        circuits.select(roomSensorSource(owner, device.kind, device.id));
        circuits.startPlacing();
      }}/>}
    {step === 1 && <FunctionsStep {...props} focus={focus} openHome={openHome} circuits={circuits} room={room} sceneId={currentScene?.id ?? ''} mode={details ? tools : null} showFunctions={showFunctions}/>}
    {roomNavigation}
  </div>{step === 1 && pinTools.drag && <PinOverlay tools={pinTools}/>}{(step === 0 || (step === 1 && tools === 'functions')) && !pinTools.drag && <CircuitOverlay tools={circuits} rooms={rooms}/>}</DndContext>;
}

// Scroll only the scene sidebar on desktop, keeping the floor plan in place.
function revealSceneField(element: HTMLElement, fromTop = false) {
  element.focus({ preventScroll: true });
  const content = element.closest<HTMLElement>('.scenes-sidebar-content');
  if (content && getComputedStyle(content).overflowY !== 'visible') {
    content.scrollTo({ top: fromTop ? 0 : content.scrollTop + element.getBoundingClientRect().top - content.getBoundingClientRect().top - 6, behavior: 'auto' });
  } else element.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

function FunctionsStep({ mode, focus, openHome, showFunctions, project, room, edit, sceneId, setSceneId, setPointId, go, circuits }: FlowProps & { focus?:MenuDestination; room?: Room; mode: "functions" | "scenes" | "home" | null; openHome: (id: string) => void; showFunctions: () => void; circuits: CircuitTools }) {
  const scenesSidebar = useSidebarViewport(1051);
  const visible=usePlanLayers(), knx=visible.includes('KNX');
  function configureRoom(roomId: string) {
    showFunctions();
    circuits.select({ roomId, kind: 'Oświetlenie' });
  }
  return <><section className="flow-main function-panel" hidden={mode !== "functions"} aria-label="Funkcje i obwody">
    {room ? <>
      <CircuitPalette project={project} room={room} edit={edit} tools={circuits} openHome={openHome}/>
      {knx && <>{project.points.some(pt => pt.roomId === room.id && pt.detector) && <div className="room-detector-links"><h3>Czujniki w pomieszczeniu</h3><p className="small muted">Reakcje edytujesz w Sterowaniu. Korzystają z obwodów i scen tego projektu.</p>{project.points.filter(pt => pt.roomId === room.id && pt.detector).map(pt => <button className="quiet" data-menu-id={pt.id} key={pt.id} onClick={() => { setPointId(pt.id); go(2); }}><Icon name={pointIcon(pt)} size={17}/><span>{pt.code} · {pt.name}<small>Reakcje: {pt.detector!.rules.length}</small></span><Icon name="ArrowRight" size={15}/></button>)}</div>}
      <details className="flow-details"><summary>Punkty sterowania ({project.points.filter(pt => pt.roomId === room.id).length})<Icon name="ChevronDown" size={16}/></summary><RoomPoints project={project} room={room} edit={edit} configure={id => { setPointId(id); go(2); }}/></details></>}
    </> : <><p className="empty-inline">Najpierw dodaj pomieszczenie na tej kondygnacji.</p>
      <button className="outline full" onClick={() => go(0)}>Wróć do przestrzeni</button></>}
    {knx && project.homeDevices?.filter(d => d.kind === 'leak' && !mountingRoom(project,d)).map(d =>
      <button key={d.id} className="outline full" type="button" onClick={() => openHome(d.id)}>
        <Icon name="Waves" size={16}/>{homeName(d)} · Przypisz pomieszczenie
      </button>)}
    {(knx||visible.includes('Ochrona')||visible.includes('Sieć')) && <button className="outline full" type="button" onClick={() => openHome('')}><Icon name="Network" size={16}/>Integracje całego projektu</button>}
    {knx && <details className="flow-details"><summary>Pozostałe integracje<Icon name="ChevronDown" size={16}/></summary>{project.integrations.filter(i => !legacyKind(i.name) || i.enabled || i.model || i.notes).map(i => <div className="integration-config" key={i.id}><Check label={legacyLabel(i.name)} checked={i.enabled} onChange={v => edit(p => { p.integrations.find(x => x.id === i.id)!.enabled = v; })}/>{i.enabled && <div className="form-grid"><Field label="Model / system"><input value={i.model} maxLength={1000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.model = e.target.value; })}/></Field><Field label="Zakres integracji"><input value={i.notes} maxLength={3000} onChange={e => edit(p => { p.integrations.find(x => x.id === i.id)!.notes = e.target.value; })}/></Field></div>}</div>)}</details>}
  </section><aside hidden={mode !== "scenes"} ref={scenesSidebar} className="right-panel flow-context functions-scenes" aria-label="Sceny i ich działania">
    <div className="scenes-sidebar-heading"><h3>Sceny</h3></div>
    <div className="scenes-sidebar-content" role="region" aria-label="Wybór i ustawienia scen" tabIndex={0}>
      {!room && !homePorts(project).some(c => projectWide(c.device) && canWrite(c)) &&
        <button className="outline full" onClick={() => openHome('')}>Dodaj integrację z funkcją sterowania</button>}
      <ScenePicker focus={focus?.step===1 ? focus : undefined} project={project} room={room} sceneId={sceneId} select={setSceneId} edit={edit} configureRoom={configureRoom}
        renderEditor={scene => <SceneEditor focus={focus?.sceneId===scene.id ? focus : undefined} openHome={openHome} project={project} scene={scene} edit={edit} preferredRoomId={room?.id} configureRoom={configureRoom}/>}/>
    </div>
  </aside></>;
}

function SceneEditor({ focus, openHome, project, scene, edit, preferredRoomId, configureRoom }: { focus?:MenuDestination; openHome: (id: string) => void; project: Project; scene: Scene; edit: Edit; preferredRoomId?: string; configureRoom: (id: string) => void }) {
  const id = useId();
  const visible=usePlanLayers();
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
  useLayoutEffect(() => {
    if (preferredRoomId) setExpandedRoomId(roomIds.includes(preferredRoomId) ? preferredRoomId : null);
  }, [preferredRoomId,focus]);
  const openRoom = (roomId: string) => { setExpandedRoomId(roomId); setRoomFocusRequest(n => n + 1); };
  useLayoutEffect(() => {
    if (!roomFocusRequest) return;
    const frame = requestAnimationFrame(() => {
      const heading = editor.current?.querySelector<HTMLButtonElement>('.scene-room-toggle[aria-expanded="true"]');
      if (heading) revealSceneField(heading);
    });
    return () => cancelAnimationFrame(frame);
  }, [roomFocusRequest]);
  const removeRoom = (room: Room) => {
    const count = scene.actions.filter(a => actionRoomId(project, a) === room.id).length;
    if (count && !confirm(`Usunąć ${room.name} (${room.floor}) ze sceny „${scene.name}” razem z działaniami w tym pomieszczeniu (${count})? Pozostałe pomieszczenia i ich działania zostaną zachowane.`)) return;
    update(s => removeSceneRoom(project, s, room.id));
  };
  const actionEditor = (action: Scene['actions'][number], roomId?: string) => {
    const number = scene.actions.indexOf(action) + 1;
    const usedTargets = new Set(scene.actions.filter(a => a.id !== action.id).map(a => a.target));
    return <div className="scene-action" key={action.id} tabIndex={-1} data-action-target={action.target} data-circuit-id={roomId ? action.target : undefined}><div className="row spread"><strong>Działanie {number}</strong><Tool icon="X" label={`Usuń działanie ${number}`} onClick={() => update(s => { s.actions = s.actions.filter(a => a.id !== action.id); })}/></div><ActionField usedTargets={usedTargets} project={project} value={action} label={`Działanie ${number}`} scene roomId={roomId} change={v => update(s => {
      const current = s.actions.find(a => a.id === action.id)!;
      if (current.target !== v.target) {
        delete current.slatAngle;
        delete current.delaySeconds;
        delete current.offAfterSeconds;
      }
      Object.assign(current, v);
    })}/></div>;
  };
  return <section ref={editor} className="scene-editor"><div className="row spread scene-title"><span className="small muted">{global && !affected.length ? `Integracje projektu · działania: ${scene.actions.length}` : rooms.length || scene.actions.length ? `Pomieszczenia: ${affected.length} · działania: ${scene.actions.length}` : 'Dodaj pomieszczenia do sceny'}</span><Tool icon="Trash2" label="Usuń scenę" onClick={() => deleteScene(scene,edit)}/></div>
    {!rooms.length && !scene.actions.length && <p className="scene-guide scene-guide-active"><Icon name="MousePointer2" size={16}/><span>{global ? 'Wybierz funkcję integracji lub dodaj pokój do sceny.' : 'Dodaj pokój do sceny, wybierz obwody i ustaw ich działanie.'}</span></p>}
    {remaining.filter(room => room.id === preferredRoomId).map(room => <button key={room.id} type="button" className="outline full add-selected-room"
      onClick={() => { update(s => addSceneRoom(project, s, room.id)); openRoom(room.id); }}>
      <Icon name="Plus" size={16}/>Dodaj do sceny · {room.name}
    </button>)}
    {project.rooms.length > 0 && <details className="flow-details scene-scope" open={!rooms.length && !global}>
      <summary>Edytuj pomieszczenia ({rooms.length})<Icon name="ChevronDown" size={15}/></summary>
      <div className="scene-room-picker">
        <button type="button" className="outline scene-whole-home" disabled={!remaining.length}
          onClick={() => update(s => addAllSceneRooms(project, s))}>
          <Icon name={remaining.length ? 'House' : 'Check'} size={16}/>Cały dom
        </button>
        {[...new Set(project.rooms.map(r => r.floor))].map(floor => <div key={floor}>
          <p>{floor || 'Bez kondygnacji'}</p>
          <div className="scene-room-choices">
            {project.rooms.filter(r => r.floor === floor).map(room => {
              const picked = roomIds.includes(room.id);
              return <button type="button" key={room.id} aria-pressed={picked} aria-label={`${room.name} · ${floor}`}
                onClick={() => picked ? removeRoom(room) : update(s => addSceneRoom(project, s, room.id))}>
                <Icon name={picked ? 'Check' : 'Plus'} size={15}/>{room.name}
              </button>;
            })}
          </div>
        </div>)}
        <p>Wybierz pokoje, a poniżej ustaw ich działania. Kliknij ponownie, żeby odłączyć pokój.</p>
        {affected.some(id => !roomIds.includes(id)) && <p>Niektóre pokoje obejmuje też wspólna integracja. Jej działanie zmienisz w urządzeniach domu.</p>}
      </div>
    </details>}
    <HomeSceneActions project={project} scene={scene} edit={edit} open={openHome} renderAction={actionEditor}/>
    {[...rooms].sort((a, b) => Number(b.id === preferredRoomId) - Number(a.id === preferredRoomId)).map(room => {
      const actions = scene.actions.filter(a => actionRoomId(project, a) === room.id);
      const available = availableSceneCircuits(room, scene).filter(c=>visibleCircuit(c,visible));
      const shared = homePorts(project).filter(port => canWrite(port) && coverage(port.device).includes(room.id));
      const viaDevice = shared.some(port => scene.actions.some(a => a.target === port.id));
      const expanded = openRoomId === room.id;
      const panelId = `${id}-${room.id}`;
      return <section className={`scene-room-group ${expanded ? 'is-open' : ''}`} key={room.id} aria-label={`Działania w pomieszczeniu ${room.name} · ${room.floor}`}>
        <div className="scene-room-heading"><h4><button type="button" className="scene-room-toggle" id={`${panelId}-button`} aria-label={`Funkcje: ${room.name} · ${room.floor}`} aria-expanded={expanded} aria-controls={panelId} onClick={() => expanded ? setExpandedRoomId(null) : openRoom(room.id)}><Icon name={roomIcon(room.name)} size={17}/><span>{room.name}<small>{room.floor} · {actions.length ? `Działania: ${actions.length}` : viaDevice ? 'Urządzenia domu' : 'Wybierz funkcje'}</small></span><Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={15}/></button></h4><Tool icon="X" label={`Usuń ${room.name} ze sceny`} onClick={() => {
          removeRoom(room);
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

function ReviewStep({ project, edit, roomId, step, go, upload, busy, logoControl, openHandoff, openDrawing, exportCards, jump, sceneId, setSceneId, editRoom, markActivity }: FlowProps & { editRoom: (id: string, scene?: string) => void; jump: (item: ReviewItem) => void }) {
  const [simulation, setSimulation] = useState<DetectorSimulation>({ values: {}, warnings: [], changed: [] });
  const configuration = JSON.stringify([project.rooms, project.points, project.scenes, project.homeDevices]);
  useEffect(() => { setSimulation({ values: {}, warnings: [], changed: [] }); }, [configuration]);
  const waiting = !!simulation.scheduled?.length;
  useEffect(() => {
    if (!waiting || step !== 3) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((performance.now() - last) / 1000);
      if (elapsed < 1) return;
      last += elapsed * 1000;
      setSimulation(previous => advanceLights(previous, elapsed));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waiting, step]);
  const run = (commands: Parameters<typeof simulateManual>[1]) =>
    setSimulation(previous => simulateManual(project, commands, previous));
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
    cancelLight(next, id);
    return next;
  });
  if (step === 4) return <ProjectAgreements cards={{roomId, busy, exportCards, openDrawing}} project={project} edit={edit} logoControl={logoControl} openHandoff={openHandoff} jump={jump} openPlan={() => go(0)} showScene={id => { setSceneId(id); go(3); }}/>;
  return <OrbitReview markActivity={markActivity} sceneId={sceneId} setSceneId={setSceneId} editRoom={editRoom} project={project} simulation={simulation} run={run} runDetector={runDetector} runReading={runReading}
    setInitial={setInitial} reset={reset} openHandoff={openHandoff} openAgreements={() => go(4)}
    advance={() => setSimulation(previous => advanceLights(previous, previous.scheduled?.[0]?.seconds ?? 0))}
    renderPlan={selection => <ReviewFloorPlan roomId={roomId} project={project} selection={selection} simulation={simulation} upload={upload} busy={busy} jump={jump}/>}/>;
}
