import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { Field, Icon, NumberInput, Select, Tool } from "./components";
import { addControlPoint, deviceTypes, sensors, targets, uid, newPoint, type Attachment, type Binding, type DetectorKind, type Point, type Project } from "./model";
import { SensorPicker, FrameTabs } from './SensorPicker';
import { ff, isJung, isScreen, keyLabel, keyPosition, knownLayout, modules, sensorLabel } from './sensor-layout';
import { SensorKeys } from "./SensorPreview";
import { TouchPageEditor } from "./TouchPanel";
import { ensureTouchPages, isLsTouch, touchPages } from "./touch-pages";
import { KeyActions } from './KeyActions';
import { assignCommands, keyPressId } from './key-commands';
import { actionOptions } from "./behavior";
import { PlanBoard } from "./PlanBoard";
import { DeviceRoomField } from './DeviceRoomField';
import { DetectorEditor } from './DetectorEditor';
import { detectorKinds, pointIcon } from './detector-config';
import { useSidebarViewport } from "./useSidebarViewport";
import { PanelFinishPicker } from './PanelFinishPicker';
import { useHorizontalWheel } from './useHorizontalWheel';

function PointNav({ point, selected, choose }: { point: Point; selected: boolean; choose: () => void }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `point-${point.id}`, data: { pointId: point.id } });
  return <div className={`point-nav ${selected ? "selected" : ""}`}>
    <button ref={setNodeRef} {...listeners} {...attributes} className="point-handle" title={`Przeciągnij ${point.code} na rzut`} aria-label={`Przeciągnij ${point.code} na rzut`}><Icon name="GripVertical" size={18}/></button>
    <button onClick={choose} aria-pressed={selected} title={`${point.code} · ${point.name} · ${sensorLabel(point)}`}><strong>{point.code}</strong><span><span className="point-name">{point.name}</span><small>{point.detector?.kind === 'multi' && point.name === point.sensor ? point.model || 'Czujnik 3 w 1' : sensorLabel(point)}</small></span><Icon name={point.detector ? pointIcon(point) : point.placement ? "MapPinCheck" : "MapPin"} size={16}/></button>
  </div>;
}

export function ControlWorkspace({ project, pointId, roomId, floorId, selectRoom, roomNavigation, header, tryScene, showEditor, revealEditor, select, edit, upload, busy, addRoom }: {
  project: Project; pointId: string; select: (id: string) => void; edit: (fn: (p: Project) => void) => void;
  roomId?: string; floorId?: string; selectRoom: (id: string) => void; roomNavigation: ReactNode; header: ReactNode; tryScene: (id: string) => void; showEditor: boolean; revealEditor: () => void;
  upload: (file: File) => Promise<Attachment | undefined>; busy: boolean; addRoom?: () => void;
}) {
  const [picker,setPicker] = useState<{draft:Point; creating:boolean} | null>(null);
  const [closeUp, setCloseUp] = useState(false);
  const room = project.rooms.find(r => r.id === roomId);
  const roomPoints = project.points.filter(p => p.roomId === room?.id);
  const point = roomPoints.find(p => p.id === pointId) ?? roomPoints[0];
  const choosePoint = (id: string) => { const selected = project.points.find(p => p.id === id); if (selected) selectRoom(selected.roomId); select(id); };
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
  function insert(value: Point, kind?: DetectorKind) {
    if (busy || project.points.length>=500 || !room) return;
    const copy = structuredClone(project);
    const added = addControlPoint(copy, room.id, undefined, kind);
    if (!kind) Object.assign(added, value, {id:added.id,code:added.code,roomId:room.id});
    edit(p => { p.points=copy.points; p.nextPointNumber=copy.nextPointNumber; });
    setPicker(null);
    select(added.id);
    revealEditor();
  }
  const editorSidebar = useSidebarViewport(1051);
  const pointList = useRef<HTMLDivElement>(null);
  const editorContent = useRef<HTMLDivElement>(null);
  useHorizontalWheel(pointList, room?.id);
  useLayoutEffect(() => {
    const viewport = pointList.current;
    const selected = viewport?.querySelector('.point-nav.selected');
    if (viewport && selected) {
      const bounds = viewport.getBoundingClientRect(), item = selected.getBoundingClientRect();
      if (item.left < bounds.left) viewport.scrollLeft += item.left - bounds.left - 4;
      else if (item.right > bounds.right) viewport.scrollLeft += item.right - bounds.right + 4;
    }
    if (editorContent.current) editorContent.current.scrollTop = 0;
  }, [point?.id]);
  return <DndContext sensors={dndSensors} onDragStart={e => { setDragId(e.active.data.current?.pointId ?? ""); choosePoint(e.active.data.current?.pointId ?? ""); }} onDragCancel={() => setDragId("")} onDragEnd={() => setDragId("")}>
    <div className="control-workspace plan-stage">
      {header}
      {roomNavigation}
        {room ? <section className="control-point-palette" aria-label={`Przyciski i czujniki: ${room.name}`}>
          <div ref={pointList} className="control-point-tray" role="region" aria-label="Urządzenia wybranego pomieszczenia" tabIndex={0}>
            {roomPoints.map(pt => <PointNav key={pt.id} point={pt} selected={pt.id === point?.id} choose={() => { choosePoint(pt.id); revealEditor(); }}/>)}
            {!roomPoints.length && <p className="control-tray-empty">Dodaj przycisk lub czujnik, a potem przeciągnij go na rzut.</p>}
          </div>
          <div className="control-add-device"><span>Przyciski i czujniki <small>({roomPoints.length})</small></span>
            <button type="button" className="outline add-sensor" disabled={busy || project.points.length >= 500} aria-label={`Dodaj urządzenie w ${room.name}`}
              onClick={() => setPicker({draft:newPoint(room.id),creating:true})}><Icon name="Plus" size={16}/>Dodaj urządzenie</button>
          </div>
        </section> : <button type="button" className="outline" disabled={!addRoom} onClick={() => addRoom?.()}><Icon name="Plus"/>Dodaj pomieszczenie</button>}
      <section className="stage-map">
        {room?.planArea && <button className="quiet room-closeup" aria-pressed={closeUp} onClick={() => setCloseUp(!closeUp)}><Icon name="Scan" size={16}/>{closeUp ? 'Cała kondygnacja' : 'Zbliż pokój'}</button>}
        <PlanBoard key={closeUp ? 'close' : 'full'} project={project} point={point} select={choosePoint} selectRoom={id => { selectRoom(id); select(''); }} edit={edit} upload={upload} busy={busy} dragging={!!dragId} roomId={room?.id} floorId={floorId} focusRoom={closeUp}/>
      </section>
      <aside hidden={!showEditor} ref={editorSidebar} className="right-panel control-editor">
        {point ? <>
          <div className="row spread control-sidebar-heading"><h3>{point.code} · {point.name}</h3><div className="row"><Tool icon="Copy" label="Powiel punkt" onClick={() => { const copy = structuredClone(project); const added = addControlPoint(copy, point.roomId, point); edit(p => { p.points = copy.points; p.nextPointNumber = copy.nextPointNumber; }); select(added.id); }}/><Tool icon="Trash2" label="Usuń punkt sterowania" onClick={() => { if (confirm(`Usunąć ${point.code} wraz z funkcjami i pozycją na rzucie?`)) edit(p => { p.points = p.points.filter(x => x.id !== point.id); }); }}/></div></div>
          <div ref={editorContent} className="control-sidebar-content" role="region" aria-label="Ustawienia punktu sterowania" tabIndex={0}>
          {room && <DeviceRoomField project={project} device={point} room={room} edit={edit}
            moved={to => { selectRoom(to.id); select(point.id); }}/>}
          <>{point.detector ? <DetectorEditor project={project} point={point} update={update} edit={edit}/> : <>
          <button type="button" className="choose-sensor" onClick={() => setPicker({draft:point,creating:false})}>
            <Icon name="PanelsTopLeft" size={17}/><span>{sensorLabel(point)}<small>Wybierz sensor lub ramkę</small></span><Icon name="ChevronRight" size={15}/>
          </button>
          {(isJung(point.sensor) && !modules(point).length || point.sensor===ff && !knownLayout(point)) && <p className="field-warning">Zachowano starszy układ ({point.bindings.length} pól). Wybierz dostępny wariant sensora.</p>}
          <details className="flow-details model-settings" key={point.id}><summary><span><Icon name="Pencil" size={16}/>Zmień model i dane punktu</span><Icon name="ChevronDown" size={16}/></summary><div className="form-grid">
            <Field label="Nazwa punktu"><input value={point.name} maxLength={150} onChange={e => update(p => { p.name = e.target.value; })}/></Field>
            {!sensor && <Field label="Rodzaj urządzenia"><Select value={point.deviceType ?? "Sensor KNX"} options={deviceTypes} onChange={v => update(p => { p.deviceType = v; })}/></Field>}
            {sensor?.description && <div className="field wide"><p className="small muted">{sensor.description}</p></div>}
            {point.sensor === "Inny sensor / panel" && <Field label="Producent i model" wide><input value={point.model ?? ""} maxLength={250} onChange={e => update(p => { p.model = e.target.value; })}/></Field>}
            {(!sensor || isScreen(point)) && <Field label={isScreen(point) ? "Liczba funkcji" : "Liczba klawiszy / pól"}><select value={point.bindings.length} onChange={e => { const n = Number(e.target.value); if (n < point.bindings.length && !confirm("Zmniejszenie liczby funkcji usunie ostatnie przypisania, także z podstron. Kontynuować?")) return; update(p => { p.bindings = Array.from({ length: n }, (_, i) => p.bindings[i] ?? { id: uid(), target: "", action: "Włącz / wyłącz" }); if (p.panelPages) ensureTouchPages(p); }); }}>{Array.from({ length: Math.max(point.bindings.length, touch ? 32 : 24) }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></Field>}
            <Field label="Wysokość montażu (cm)"><NumberInput value={point.height} max={500} onChange={v => update(p => { p.height = v; })}/></Field>
            <Field label="Status"><Select value={point.status} options={["Propozycja", "Do uzgodnienia", "Zatwierdzony"]} onChange={v => update(p => { p.status = v; })}/></Field>
            {!point.frame && <Field label={touch ? "Zdjęcie w PDF" : "Zdjęcie sensora"}><select value={point.photoId ?? ""} onChange={e => update(p => { p.photoId = e.target.value || undefined; })}><option value="">Referencyjne</option>{project.attachments.filter(a => a.mime.startsWith("image/")).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
          </div></details>
          <details className="flow-details choose-finish" key={point.id + point.sensor}><summary>Wykończenie · {point.finish}<Icon name="ChevronDown" size={16}/></summary><PanelFinishPicker point={point} change={finish => update(p => { p.finish = finish; })}/></details>
          <FrameTabs point={point} index={keyPosition(point,point.bindings.indexOf(key)).module} choose={setKeyId}/>
          <SensorKeys project={project} point={point} active={key?.id} choose={setKeyId} pageId={page?.id} changePage={id => { setPageId(id); setKeyId(''); }}/>
          {touch && <TouchPageEditor project={project} point={point} pageId={page!.id} changePage={id => { setPageId(id); setKeyId(''); }} choose={setKeyId} update={update}/>}
          {key && !key.extra?.length && project.scenes.find(s => s.id === key.target) && key.action === 'Uruchom scenę' &&
            <button type="button" className="outline full" onClick={() => tryScene(key.target)}>
              <Icon name="Network" size={16}/>Sprawdź scenę · {project.scenes.find(s => s.id === key.target)?.name}
            </button>}
          <details className="flow-details touch-functions" open={!key && !touch} key={`functions-${point.id}-${touch}`}><summary>{touch ? `Wszystkie funkcje (${point.bindings.length}/32)` : 'Lista klawiszy'}<Icon name="ChevronDown" size={16}/></summary>
            <div className="key-list">{point.bindings.map((b, i) => <button key={b.id} className={b.id === key?.id ? "selected" : ""} aria-label={`${touch ? 'Edytuj funkcję' : 'Funkcje klawisza'} ${i + 1}`} onClick={() => { setKeyId(b.id); if (touch) { const containing = touchPages(point).find(p => p.bindingIds.includes(b.id)); if (containing) setPageId(containing.id); } }}><b>{i + 1}</b><span>{b.label || allTargets.find(t => t.id === b.target)?.label || "Do ustalenia"}{b.extra?.length ? ' +' + b.extra.length : ''}</span><Icon name="ChevronRight" size={15}/></button>)}</div>
          </details>
          {key && <div className="key-editor" key={`${point.id}-${key.id}`}><h3>{isScreen(point) ? 'Funkcja' : point.sensor===ff ? 'Pole' : 'Klawisz'} {keyLabel(point, point.bindings.indexOf(key))}</h3>
            {touch && <Field label="Opis na ekranie"><input value={key.label ?? ""} placeholder="Nazwa obwodu lub sceny" maxLength={150} onChange={e => updateKey(b => { b.label = e.target.value; })}/></Field>}
            <KeyActions project={project} roomId={point.roomId} press={key} label="Krótkie naciśnięcie"
              preview={() => tryScene(keyPressId(point.id,key.id,false))} change={commands => updateKey(b => assignCommands(b,commands))}/>
            {!key.extra?.length && project.scenes.some(s => s.id === key.target) && <p className="small muted">{project.scenes.find(s => s.id === key.target)!.actions.map(a => `${allTargets.find(t => t.id === a.target)?.label ?? 'Do ustalenia'}: ${a.action}`).join(' · ') || 'Scena nie ma jeszcze działań.'}</p>}
            <details className="flow-details"><summary>Przytrzymanie i opis klawisza<Icon name="ChevronDown" size={16}/></summary>
              <label className="check long-press"><input type="checkbox" checked={!!key.hold} onChange={e => updateKey(b => { if (e.target.checked) b.hold = { target: b.target, action: actionOptions(project, b.target)[0] }; else delete b.hold; })}/><span>Długie naciśnięcie</span></label>
              {key.hold && <KeyActions project={project} roomId={point.roomId} press={key.hold} label="Długie naciśnięcie"
                preview={() => tryScene(keyPressId(point.id,key.id,true))} change={commands => updateKey(b => { if (b.hold) assignCommands(b.hold,commands); })}/>}
              {!touch && <Field label="Nazwa / opis klawisza"><input value={key.label ?? ""} maxLength={150} onChange={e => updateKey(b => { b.label = e.target.value; })}/></Field>}
              <Field label="Szczegóły działania"><textarea rows={3} value={key.notes ?? ""} maxLength={3000} onChange={e => updateKey(b => { b.notes = e.target.value; })}/></Field>
            </details>
          </div>}
          <details className="flow-details"><summary>Dane montażowe · {point.height ?? '—'} cm<Icon name="ChevronDown" size={16}/></summary><Field label="Wysokość montażu (cm)"><NumberInput value={point.height} max={500} onChange={v => update(p => { p.height = v; })}/></Field><Field label="Status uzgodnienia"><Select value={point.status} options={["Propozycja", "Do uzgodnienia", "Zatwierdzony"]} onChange={v => update(p => { p.status = v; })}/></Field></details>
          <Field label="Uwagi do punktu"><textarea rows={2} maxLength={3000} value={point.notes} onChange={e => update(p => { p.notes = e.target.value; })}/></Field>
          </>}</>
          </div>
        </> : <div className="empty-inline"><h3>Dodaj punkt sterowania</h3><p>Na pasku urządzeń wybierz „Dodaj urządzenie”. Dodaj przycisk, czujkę lub kontaktron, a potem umieść je na rzucie.</p></div>}
      </aside>

    </div>
    {picker && <SensorPicker initial={picker.draft} close={() => setPicker(null)}
      addDetector={picker.creating ? kind => insert(picker.draft,kind) : undefined}
      save={value => {
        if (picker.creating) return insert(value);
        if (value.id === point?.id) {
          update(p => {
            const { bindings, frame, rockers, sensor, photoId, finish, model, deviceType, panelPages } = value;
            Object.assign(p,{bindings,frame,rockers,sensor,photoId,finish,model,deviceType,panelPages});
          });
          setKeyId(''); setPageId('');
        }
        setPicker(null);
      }}/> }
    <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>{dragPoint && <div className="point-drag"><Icon name={pointIcon(dragPoint)}/><b>{dragPoint.code}</b><span>{dragPoint.name}</span></div>}</DragOverlay>
  </DndContext>;
}
