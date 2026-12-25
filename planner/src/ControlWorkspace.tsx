import type { MenuDestination } from './project-shortcuts';
import { MountingFields } from './MountingFields';
import { usePlanLayers } from './LayerContext';
import { wallOptions } from './wall-set';
import { useCircuitTools } from './useCircuitTools';
import { roomFloor } from './floors';
import { CircuitOverlay } from './CircuitCanvas';
import { WallLibrary, CircuitPalette } from './CircuitPalette';
import { requestRemoval } from './plan-removal';
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { Field, Icon, NumberInput, Select, Tool } from "./components";
import { addControlPoint, deviceTypes, sensors, targets, uid, type Attachment, type Binding, type Placement, type Point, type Project } from "./model";
import { SensorPicker } from './SensorPicker';
import { ff, frameConflicts, isJung, isScreen, keyLabel, knownLayout, modules, sensorLabel } from './sensor-layout';
import { SensorKeys } from "./SensorPreview";
import { TouchPageEditor } from "./TouchPanel";
import { ensureTouchPages, isLsTouch, touchPages } from "./touch-pages";
import { KeyActions } from './KeyActions';
import { assignCommands, keyPressId } from './key-commands';
import { actionOptions } from "./behavior";
import { PlanBoard } from "./PlanBoard";
import { DeviceRoomField } from './DeviceRoomField';
import { DetectorEditor } from './DetectorEditor';
import { pointIcon } from './detector-config';
import { useSidebarViewport } from "./useSidebarViewport";
import { PanelFinishPicker } from './PanelFinishPicker';
import { ControlPalette } from './ControlPalette';
import { insertControl, choiceLabel, type ControlChoice } from './control-palette';

export function ControlWorkspace({ focus, project, pointId, roomId, floorId, selectRoom, roomNavigation, selectFloor, inspectorToggle, tryScene, showEditor, revealEditor, select, edit, upload, busy }: {
  focus?: MenuDestination;
  project: Project; pointId: string; select: (id: string) => void; edit: (fn: (p: Project) => void) => void;
  roomId?: string; floorId?: string; selectRoom: (id: string) => void; roomNavigation: ReactNode; selectFloor: (id:string) => void; inspectorToggle: ReactNode; tryScene: (id: string) => void; showEditor: boolean; revealEditor: () => void;
  upload: (file: File) => Promise<Attachment | undefined>; busy: boolean;
}) {
  const [picker,setPicker] = useState<Point>();
  const [closeUp, setCloseUp] = useState(true);
  const [addingIn,setAddingIn] = useState<string>();
  const [dragChoice,setDragChoice] = useState<ControlChoice>();
  const room = project.rooms.find(r => r.id === roomId);
  const visible=usePlanLayers(), knx=visible.includes('KNX');
  const roomPoints = knx ? project.points.filter(p => p.roomId === room?.id) : [];
  const floorRooms=project.rooms.filter(r=>roomFloor(project,r)?.id===floorId);
  const fittings=useCircuitTools(project,floorRooms,room,edit,selectRoom,()=>{setAddingIn('');revealEditor();},true);
  const wall=fittings.item?.wallSet;
  const point = wall ? undefined : roomPoints.find(p => p.id === pointId) ?? roomPoints[0];
  const open = !wall && !!room && (addingIn === room.id || (!roomPoints.length && addingIn !== ''));
  const choosePoint = (id: string) => {
    const selected = project.points.find(p => p.id === id);
    if (!selected) return;
    if (room?.id !== selected.roomId) selectRoom(selected.roomId);
    fittings.select(); select(id); setAddingIn(undefined); revealEditor();
  };
  const conflicts = frameConflicts(point?.frame);
  const sensor = sensors.find(s => s.name === point?.sensor);
  const [keyId, setKeyId] = useState(""), [dragId, setDragId] = useState("");
  const [pageId, setPageId] = useState("");
  const touch = point && isLsTouch(point);
  const page = touch ? touchPages(point).find(p => p.id === pageId) ?? touchPages(point)[0] : undefined;
  const key = point?.bindings.find(b => b.id === keyId) ?? point?.bindings.find(b => b.id === page?.bindingIds[0]) ?? point?.bindings[0];
  const dragPoint = project.points.find(p => p.id === dragId);
  const allTargets = targets(project);
  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const update = (fn: (p: Point) => void) => edit(p => { const pt = p.points.find(x => x.id === point?.id); if (pt) fn(pt); });
  const updateKey = (fn: (b: Binding) => void) => update(p => { const b = p.bindings.find(x => x.id === key?.id); if (b) fn(b); });
  function insert(value: ControlChoice, position?: Placement) {
    if (busy || !room) return;
    const draft = { ...project, points:[...project.points] };
    const added = insertControl(draft, room.id, value, position);
    if (!added) return;
    edit(p => { p.points=draft.points; p.nextPointNumber=draft.nextPointNumber; });
    if (room.id!==added.roomId) selectRoom(added.roomId);
    setAddingIn(undefined); setKeyId(''); setPageId('');
    fittings.select(); select(added.id); revealEditor();
  }
  const editorSidebar = useSidebarViewport(1051);
  const editorContent = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (editorContent.current) editorContent.current.scrollTop = 0;
    const active = editorContent.current?.querySelector<HTMLElement>('.point-tile[aria-pressed=true]');
    if (active && editorContent.current && active.offsetTop > editorContent.current.clientHeight/2) {
      editorContent.current.scrollTop = active.offsetTop-8;
    }
  }, [room?.id,point?.id,open,showEditor,fittings.item?.id]);
  useLayoutEffect(() => {
    if (!focus?.pointId || focus.pointId!==pointId || focus.step!==2) return;
    fittings.select();
    setAddingIn(undefined);
    setKeyId(focus.bindingId ?? '');
    const selected=roomPoints.find(pt=>pt.id===focus.pointId);
    if (selected && isLsTouch(selected)) {
      setPageId(touchPages(selected).find(p=>p.bindingIds.includes(focus.bindingId ?? ''))?.id ?? '');
    }
    const frame=requestAnimationFrame(()=>{
      const selector=focus.bindingId ? '.key-editor' : selected?.detector ? '.detector-editor' : '.point-settings';
      editorContent.current?.querySelector(selector)?.scrollIntoView({block:'start'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[focus]);
  function endDrag() { setDragId(''); setDragChoice(undefined); }
  return <DndContext sensors={dndSensors} onDragStart={e => {
    setDragId(e.active.data.current?.pointId ?? '');
    setDragChoice(e.active.data.current?.newControl);
  }} onDragCancel={endDrag} onDragEnd={endDrag}>
    <div className="control-workspace plan-stage">
      <section className="stage-map">
        <PlanBoard panelRequest={focus} key={closeUp ? 'close' : 'full'} project={project} circuits={fittings} point={point} select={choosePoint} selectRoom={id => { selectRoom(id); select(''); }} edit={edit} upload={upload} busy={busy} dragging={!!dragId || !!dragChoice || !!fittings.drag} dropControl={insert} roomId={room?.id} floorId={floorId} focusRoom={closeUp && !!room?.planArea}
          selectFloor={selectFloor} inspectorToggle={inspectorToggle} toggleFocus={room?.planArea ? () => setCloseUp(!closeUp) : undefined}/>
      </section>
      <aside hidden={!showEditor} ref={editorSidebar} className="right-panel control-editor">
        <div ref={editorContent} className="control-sidebar-content" role="region" aria-label="Urządzenia i ustawienia sterowania" tabIndex={0}>
        {knx && room && <ControlPalette key={room.id} room={room} points={roomPoints} selected={point?.id} choose={choosePoint}
          disabled={busy || project.points.length>=500} open={open} toggle={()=>{fittings.select();setAddingIn(open ? '' : room.id);}} create={insert}/>}
        {room && <WallLibrary room={room} tools={fittings} open={open||!knx}/>}
        {room && wall ? <CircuitPalette wallOnly project={project} room={room} edit={edit} tools={fittings} openHome={choosePoint}/> :
        point && !open ? <div className="point-settings" data-menu-id={point.id} key={point.id}>
          <div className="row spread control-sidebar-heading"><h3>{point.code} · {point.name}</h3><div className="row"><Tool icon="Copy" label="Powiel punkt" disabled={!!conflicts.length || busy || project.points.length>=500} onClick={() => { const copy = structuredClone(project); const added = addControlPoint(copy, point.roomId, point); edit(p => { p.points = copy.points; p.nextPointNumber = copy.nextPointNumber; }); select(added.id); }}/><Tool icon="Trash2" label="Usuń punkt sterowania" onClick={() => requestRemoval(project,{kind:'point',id:point.id},edit)}/></div></div>
          {room && <DeviceRoomField project={project} device={point} room={room} edit={edit}
            moved={to => { selectRoom(to.id); select(point.id); }}/>}
          <MountingFields project={project} edit={edit} target={point.id}/>
          <>{point.detector ? <DetectorEditor project={project} point={point} update={update} edit={edit}/> : <>
          {!!conflicts.length && <p className="field-warning" role="status">Ustaw serię {point.sensor} dla modułów nr {conflicts.join(', ')} przed powieleniem ramki. Przypisania pozostają zapisane.</p>}
          <button type="button" className="choose-sensor" onClick={() => setPicker(point)}>
            <Icon name="PanelsTopLeft" size={17}/><span>{sensorLabel(point)}<small>Wybierz sensor lub ramkę</small></span><Icon name="ChevronRight" size={15}/>
          </button>
          {(isJung(point.sensor) && !modules(point).length || point.sensor===ff && !knownLayout(point)) && <p className="field-warning">Zachowano starszy układ ({point.bindings.length} pól). Wybierz dostępny wariant sensora.</p>}
          <details className="flow-details model-settings" key={point.id}><summary><span><Icon name="Pencil" size={16}/>Zmień model i dane punktu</span><Icon name="ChevronDown" size={16}/></summary><div className="form-grid">
            <Field label="Nazwa punktu"><input value={point.name} maxLength={150} onChange={e => update(p => { p.name = e.target.value; })}/></Field>
            {!sensor && <Field label="Rodzaj urządzenia"><Select value={point.deviceType ?? "Sensor KNX"} options={deviceTypes} onChange={v => update(p => { p.deviceType = v; })}/></Field>}
            {sensor?.description && <div className="field wide"><p className="small muted">{sensor.description}</p></div>}
            {point.sensor === "Inny sensor / panel" && <Field label="Producent i model" wide><input value={point.model ?? ""} maxLength={250} onChange={e => update(p => { p.model = e.target.value; })}/></Field>}
            {(!sensor || isScreen(point)) && <Field label={isScreen(point) ? "Liczba funkcji" : "Liczba klawiszy / pól"}><select value={point.bindings.length} onChange={e => { const n = Number(e.target.value); if (n < point.bindings.length && !confirm("Zmniejszenie liczby funkcji usunie ostatnie przypisania, także z podstron. Kontynuować?")) return; update(p => { p.bindings = Array.from({ length: n }, (_, i) => p.bindings[i] ?? { id: uid(), target: "", action: "Włącz / wyłącz" }); if (p.panelPages) ensureTouchPages(p); }); }}>{Array.from({ length: Math.max(point.bindings.length, touch ? 32 : 24) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></Field>}
            <Field label="Status"><Select value={point.status} options={["Propozycja", "Do uzgodnienia", "Zatwierdzony"]} onChange={v => update(p => { p.status = v; })}/></Field>
            {!point.frame && <Field label={isScreen(point) ? "Zdjęcie w PDF" : "Zdjęcie sensora"}><select value={point.photoId ?? ""} onChange={e => update(p => { p.photoId = e.target.value || undefined; })}><option value="">Referencyjne</option>{project.attachments.filter(a => a.mime.startsWith("image/")).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
          </div></details>
          <details className="flow-details choose-finish" key={point.id + point.sensor}><summary>Wykończenie · {point.finish}<Icon name="ChevronDown" size={16}/></summary><PanelFinishPicker point={point} change={finish => update(p => { p.finish = finish; })}/></details>
          <SensorKeys project={project} point={point} active={key?.id} choose={setKeyId} pageId={page?.id} changePage={id => { setPageId(id); setKeyId(''); }}/>
          {touch && <TouchPageEditor project={project} point={point} pageId={page!.id} changePage={id => { setPageId(id); setKeyId(''); }} choose={setKeyId} update={update}/>}
          {key && !key.extra?.length && project.scenes.find(s => s.id === key.target) && key.action === 'Uruchom scenę' &&
            <button type="button" className="outline full" onClick={() => tryScene(key.target)}>
              <Icon name="Network" size={16}/>Sprawdź scenę · {project.scenes.find(s => s.id === key.target)?.name}
            </button>}
          <details className="flow-details touch-functions" open={!key && !touch} key={`functions-${point.id}-${touch}`}><summary>{touch ? `Wszystkie funkcje (${point.bindings.length}/32)` : isScreen(point) ? 'Lista funkcji' : 'Lista klawiszy'}<Icon name="ChevronDown" size={16}/></summary>
            <div className="key-list">{point.bindings.map((b, i) => <button key={b.id} data-binding-id={b.id} data-menu-id={point.id} className={b.id === key?.id ? "selected" : ""} aria-label={`${isScreen(point) ? 'Edytuj funkcję' : 'Funkcje klawisza'} ${i + 1}`} onClick={() => { setKeyId(b.id); if (touch) { const containing = touchPages(point).find(p => p.bindingIds.includes(b.id)); if (containing) setPageId(containing.id); } }}><b>{i + 1}</b><span>{b.reserved ? 'Rezerwa' : b.label || allTargets.find(t => t.id === b.target)?.label || "Do ustalenia"}{b.extra?.length ? ' +' + b.extra.length : ''}</span><Icon name="ChevronRight" size={15}/></button>)}</div>
          </details>
          {key && <div className="key-editor" key={`${point.id}-${key.id}`}><h3>{isScreen(point) ? 'Funkcja' : point.sensor===ff ? 'Pole' : 'Klawisz'} {keyLabel(point, point.bindings.indexOf(key))}</h3>
            {!key.target && !key.extra?.length && !key.hold && <label className="check long-press reserve-key">
              <input type="checkbox" checked={!!key.reserved} onChange={e => updateKey(b => {
                if (e.target.checked) b.reserved = true;
                else delete b.reserved;
              })}/><span>Rezerwa · celowo bez funkcji</span></label>}
            {!key.reserved && <>
            {isScreen(point) && <Field label="Opis na ekranie"><input value={key.label ?? ""} placeholder="Nazwa obwodu lub sceny" maxLength={150} onChange={e => updateKey(b => { b.label = e.target.value; })}/></Field>}
            <KeyActions project={project} roomId={point.roomId} press={key} label="Krótkie naciśnięcie"
              preview={() => tryScene(keyPressId(point.id,key.id,false))} change={commands => updateKey(b => assignCommands(b,commands))}/>
            {!key.extra?.length && project.scenes.some(s => s.id === key.target) && <p className="small muted">{project.scenes.find(s => s.id === key.target)!.actions.map(a => `${allTargets.find(t => t.id === a.target)?.label ?? 'Do ustalenia'}: ${a.action}`).join(' · ') || 'Scena nie ma jeszcze działań.'}</p>}
            <details className="flow-details"><summary>Przytrzymanie i opis klawisza<Icon name="ChevronDown" size={16}/></summary>
              <label className="check long-press"><input type="checkbox" checked={!!key.hold} onChange={e => updateKey(b => { if (e.target.checked) b.hold = { target: b.target, action: actionOptions(project, b.target)[0] }; else delete b.hold; })}/><span>Długie naciśnięcie</span></label>
              {key.hold && <KeyActions project={project} roomId={point.roomId} press={key.hold} label="Długie naciśnięcie"
                preview={() => tryScene(keyPressId(point.id,key.id,true))} change={commands => updateKey(b => { if (b.hold) assignCommands(b.hold,commands); })}/>}
              {!isScreen(point) && <Field label="Nazwa / opis klawisza"><input value={key.label ?? ""} maxLength={150} onChange={e => updateKey(b => { b.label = e.target.value; })}/></Field>}
              <Field label="Szczegóły działania"><textarea rows={3} value={key.notes ?? ""} maxLength={3000} onChange={e => updateKey(b => { b.notes = e.target.value; })}/></Field>
            </details></>}
          </div>}
          <Field label="Uwagi do punktu"><textarea rows={2} maxLength={3000} value={point.notes} onChange={e => update(p => { p.notes = e.target.value; })}/></Field>
          </>}</>
          </div>
        : !room ? <div className="empty-inline"><h3>Wybierz pomieszczenie</h3><p>Wskaż pokój na dolnym pasku lub dodaj go plusem.</p></div>
        : !knx ? !wallOptions(visible).length && <p className="small muted">Włącz KNX, aby dodać sensor, lub Elektrykę, aby dodać osprzęt.</p>
        : !open && <p className="small muted">Rozwiń „Dodaj urządzenie”, aby wybrać przycisk lub czujnik.</p>}
        </div>
      </aside>
      {roomNavigation}
    </div>
    {picker && <SensorPicker initial={picker} close={() => setPicker(undefined)}
      save={value => {
        if (value.id === point?.id) {
          update(p => {
            const { bindings, frame, rockers, sensor, photoId, finish, model, deviceType, panelPages } = value;
            Object.assign(p,{bindings,frame,rockers,sensor,photoId,finish,model,deviceType,panelPages});
          });
          setKeyId(''); setPageId('');
        }
        setPicker(undefined);
      }}/> }
    {fittings.drag && <CircuitOverlay tools={fittings} rooms={floorRooms}/>}
    <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>{dragChoice ? <div className="point-drag"><Icon name="MapPin"/><span>{choiceLabel(dragChoice)}</span></div> : dragPoint && <div className="point-drag"><Icon name={pointIcon(dragPoint)}/><b>{dragPoint.code}</b><span>{dragPoint.name}</span></div>}</DragOverlay>
  </DndContext>;
}
