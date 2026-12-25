import { DaliEditor } from './DaliEditor';
import { groupOf, isFixture } from './dali';
import { FloorboxInfo } from './FloorboxInfo';
import { SocketBox } from './SocketBox';
import { isSocketBox } from './box-modules';
import { MountingFields } from './MountingFields';
import { usePlanLayers } from './LayerContext';
import { wallOptions, wallControls } from './wall-set';
import { CircuitDetails } from './InstallationFields';
import { categoryLayer, visibleCircuit, visiblePlanGroups, clearPins, inAutomation, passive, equipment, pins, scopeOf, signals, socketTypes } from './installation';
import { portInUse } from './home-devices';
import { useLayoutEffect, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Field, Icon, Select, TileText, Tool } from './components';
import { homeCatalog, isRoomSensor, mountingRoom, type HomeDevice } from './home-devices';
import { changeContact, detectorKinds, isContact, supportsClimateReadings } from './detector-config';
import type { Point } from './model';
import { circuitIcon, presetIcon, roofWindow, temperatureControl } from './circuit-catalog';
import { categoryLabels, changeCircuitControl, expandedChoices, circuitLimit, detectorSource, roomSensorSource, isFunctionDetector, multiSource, offersMulti, isIntegration } from './circuit-plan';
import { categories, categoryIcon, controls, type Category, type Circuit, type Project, type Room } from './model';
import { roomFloor } from './floors';
import { DeviceRoomField } from './DeviceRoomField';
import { circuitItem, requestRemoval } from './plan-removal';
import type { CircuitTools } from './useCircuitTools';

type Props = { room: Room; project: Project; edit: (fn: (p: Project) => void) => void; tools: CircuitTools };

function DetectorTile({ room, tools, detector, count, disabled }: Pick<Props, 'room' | 'tools'> & {
  detector: 'window' | 'multi' | 'leak'; count: number; disabled: boolean;
}) {
  const source = detector === 'leak' ? roomSensorSource(room, detector) : detectorSource(room, detector);
  const label = detector === 'window' ? 'Kontaktron' : detector === 'leak' ? homeCatalog.leak.title : detectorKinds[detector].label;
  const icon = detector === 'leak' ? homeCatalog.leak.icon : detectorKinds[detector].icon;
  const drag = useDraggable({ id: 'new-detector-' + detector, data: { circuit: source }, disabled });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    className="circuit-tile function-summary" data-sensor={detector} data-dragging={drag.isDragging}
    disabled={disabled} aria-label={'Dodaj · ' + label} title={label + ' · Kliknij lub przeciągnij na rzut.'}
    onClick={() => tools.put(source, room.id)}>
    <Icon name="GripVertical" size={12}/><Icon name={icon} size={21}/>
    <strong><TileText text={label}/></strong><small>{count || <Icon name="Plus" size={12}/>}</small>
  </button>;
}

function SensorTile({ room, tools, device, kind, disabled }: Pick<Props, 'room' | 'tools'> & {
  device?: HomeDevice | Point; kind?: 'Oświetlenie' | 'Klimat' | 'Ochrona i dostęp' | 'Pozostałe'; disabled?: boolean;
}) {
  const detector = device && 'detector' in device ? device.detector?.kind : undefined;
  const reading = device && 'kind' in device && isRoomSensor(device.kind) ? device.kind
    : kind === 'Ochrona i dostęp' || kind === 'Pozostałe' ? 'leak' : undefined;
  const source = reading ? roomSensorSource(room, reading, device?.id) : isFunctionDetector(detector)
    ? detectorSource(room, detector, device?.id) : multiSource(room, undefined, kind && offersMulti(kind) ? kind : undefined);
  const { label, icon } = reading ? { label: homeCatalog[reading].title, icon: homeCatalog[reading].icon }
    : detectorKinds[detector ?? 'multi'];
  const drag = useDraggable({ id: 'circuit-sensor-' + (device?.id ?? kind), data: { circuit: source }, disabled });
  const selected = !!device && tools.sensor?.id === device.id;
  const title = device ? `${device.code} · ${device.name} · ${device.placement ? 'Na rzucie' : 'Bez pozycji'}` : 'Dodaj · ' + label;
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} disabled={disabled}
    className={device ? 'circuit-tile circuit-choice' : 'outline circuit-preset'} data-sensor={source.sensor?.kind} data-menu-id={device?.id} data-dragging={drag.isDragging}
    title={title + '. Kliknij lub przeciągnij na rzut.'} aria-label={title} aria-expanded={device ? selected : undefined}
    onClick={() => device ? tools.select(selected ? undefined : source) : tools.put(source, room.id)}>
    {device && <Icon name="GripVertical" size={12}/>}<Icon name={icon} size={device ? 21 : 18}/>
    {device ? <><strong><TileText text={device.name.trim() || label}/></strong>
      <small data-placed={!!device.placement}><Icon name={device.placement ? 'MapPinCheck' : 'MapPin'} size={12}/>{device.code}</small></>
      : <><span><TileText text={label}/></span><Icon name="Plus" size={13}/></>}
  </button>;
}

function CircuitPreset({ kind, control, room, tools, plan, icon }: Pick<Props, 'room' | 'tools'> & { kind: Category; control: string; plan?:boolean; icon?:string }) {
  const source = { roomId: room.id, kind, control, scope: plan ? 'plan' as const : undefined };
  const full = room.circuits.length >= circuitLimit;
  const drag = useDraggable({ id: 'preset-' + (plan?'plan-':'') + kind + '-' + control, data: { circuit: source }, disabled: full });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    className="outline circuit-preset" data-control={control} data-dragging={drag.isDragging} disabled={full}
    aria-current={kind === 'Klimat' && control === controls.Klimat[0] ? true : undefined}
    aria-label={(plan?'Poza KNX · ':'Dodaj · ') + control} title={control + '. Kliknij lub przeciągnij na rzut.'}
    onClick={() => tools.put(source, room.id)}>
    <Icon name={wallControls.includes(control) ? presetIcon(kind,control) : icon ?? presetIcon(kind, control)} size={18}/><span>{plan && kind==='Oświetlenie' ? 'Punkt świetlny' : control}</span>
    {control === 'Floorbox' && <FloorboxInfo/>}<Icon name="Plus" size={13}/>
  </button>;
}

function Tile({ room, kind, item, tools, extra = 0 }: Pick<Props, 'room' | 'tools'> & { kind: Category; item?: Circuit; extra?: number }) {
  const source = { roomId: room.id, kind, circuitId: item?.id };
  const drag = useDraggable({ disabled: !!groupOf(item) || !!tools.groupDraft, id: item ? 'circuit-' + item.id : 'kind-' + kind, data: { circuit: source } });
  const selected = tools.current?.kind === kind && (item ? tools.item?.id === item.id : !tools.item && !tools.sensor);
  const visible = usePlanLayers();
  const count = room.circuits.filter(c => inAutomation(c) && c.kind === kind && visibleCircuit(c,visible)).length + extra;
  const code = item?.dali?.members ? 'Grupa ' + item.dali.group : item && tools.codes.get(item.id);
  const title = item ? `${item.name} · ${item.control} · ${code || (item.offPlan ? 'Poza rzutem' : 'Bez pozycji')}` : kind;
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} aria-disabled={undefined}
    className={`circuit-tile ${item ? 'circuit-choice' : 'function-summary'}`} data-dragging={drag.isDragging}
    data-kind={kind} data-scope={item && scopeOf(item)} data-menu-id={item?.id} aria-label={item ? title : `${kind} (${count})`} aria-expanded={selected} title={groupOf(item) ? `${title}. Kliknij, aby edytować grupę.` : `${title}. Kliknij, aby edytować, lub przeciągnij na rzut.`}
    onClick={() => tools.select(selected ? undefined : source)}>
    {!groupOf(item) && <Icon name="GripVertical" size={12}/>}
    <Icon name={groupOf(item) ? 'Layers' : item ? circuitIcon(item) : categoryIcon[kind]} size={21}/>
    {item?.control === 'Floorbox' && <FloorboxInfo/>}
    <strong>{item ? item.name.trim() || 'Bez nazwy' : categoryLabels[kind]}</strong>
    {item ? <small data-placed={!!code}><Icon name={groupOf(item) ? 'Layers' : code ? 'MapPinCheck' : 'MapPin'} size={12}/>{code || (item.offPlan ? 'Poza rzutem' : 'Na rzut')}</small>
      : <small>{count || <Icon name="Plus" size={12}/>}</small>}
  </button>;
}

export function WallLibrary({room,tools,open}:{room:Room;tools:CircuitTools;open:boolean}) {
  const visible=usePlanLayers(), controls=wallOptions(visible);
  const existing=room.circuits.filter(c=>c.wallSet && visibleCircuit(c,visible));
  if (!controls.length || (!open && !existing.length)) return null;
  return <section className="wall-library">
    <h4>Poza KNX · osprzęt</h4>
    {open && <div className="wall-shortcuts">{controls.map(control=>
      <CircuitPreset key={control} kind="Pozostałe" control={control} room={room} tools={tools} plan/>)}</div>}
    {!!existing.length && <div className="wall-existing">{existing.map(c=>
      <button key={c.id} type="button" data-menu-id={c.id} aria-pressed={tools.item?.id===c.id} onClick={()=>tools.select({roomId:room.id,kind:c.kind,circuitId:c.id})}>
        <Icon name={circuitIcon(c)} size={15}/>{tools.codes.get(c.id)} {c.name}
      </button>)}</div>}
  </section>;
}

export function PlanCatalog({room,tools,space=false}:{room:Room;tools:CircuitTools;space?:boolean}) {
  const visible=usePlanLayers(), controls=wallOptions(visible);
  const groups=visiblePlanGroups(visible,space);
  if (!groups.length && (space||!controls.length)) return null;
  return <details className="outside-panel flow-details" open={!visible.includes('KNX')||undefined}>
    <summary><Icon name="Layers" size={16}/>Poza KNX · {space?'szafy i przyłącza':'punkty instalacyjne'}<Icon name="ChevronDown" size={15}/></summary>
    <p className="small muted">Tylko na rzucie i w zestawieniu. Kliknij lub przeciągnij punkt.</p>
    {!space && controls.length>0 && <div className="wall-shortcuts">{controls.map(control=>
      <CircuitPreset key={control} kind="Pozostałe" control={control} room={room} tools={tools} plan/>)}</div>}
    {groups.map(([label,kind,options,icon])=>
      <details className="plan-group" key={label} open={space||undefined}>
        {!space && <summary><Icon name={icon} size={16}/>{label}<Icon name="ChevronDown" size={14}/></summary>}
        <div className="circuit-presets">{options.map(control=>
          <CircuitPreset key={control} kind={kind} control={control} room={room} tools={tools} icon={icon} plan/>)}</div>
      </details>)}
  </details>;
}

export function CircuitPalette({ project, room, edit, tools, openHome, wallOnly=false }: Props & { openHome: (id: string) => void; wallOnly?: boolean }) {
  const { current, item, sensor } = tools;
  const readings = (project.homeDevices ?? []).filter(d => isRoomSensor(d.kind) && mountingRoom(project, d)?.id === room.id);
  const leakCount = readings.filter(d => d.kind === 'leak').length;
  const devicesFull = (project.homeDevices?.length ?? 0) >= 250;
  const detectors = project.points.filter(pt => pt.roomId === room.id && isFunctionDetector(pt.detector?.kind));
  const multiCount = detectors.filter(pt => pt.detector?.kind === 'multi').length;
  const visible=usePlanLayers(), knx=visible.includes('KNX');
  const sensors = knx ? [...readings, ...detectors] : [];
  const managed = room.circuits.filter(c=>inAutomation(c) && visibleCircuit(c,visible));
  const outside = room.circuits.filter(c=>!inAutomation(c) && visibleCircuit(c,visible));
  const devices = [...managed, ...sensors];
  const specialized = item && (passive.includes(item.control) || equipment.includes(item.control) || socketTypes.slice(0,3).includes(item.control));
  const detector = sensor && 'detector' in sensor ? sensor.detector : undefined;
  const leak = sensor && 'kind' in sensor && sensor.kind === 'leak';
  const full = project.points.length >= 500;
  const kind = current?.kind;
  const integrated = kind && isIntegration(kind);
  const controlLabel = integrated ? 'Urządzenie / funkcja' : 'Rodzaj sterowania';
  const canPlace = !!(room.planArea || roomFloor(project, room)?.plan);
  const editor = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (!current) return;
    if (current.rename) {
      name.current?.focus({ preventScroll: true });
      name.current?.select();
    }
    const field = current.parameters ? editor.current?.querySelector<HTMLInputElement>('details input') : undefined;
    if (field) field.focus({ preventScroll: true });
    (field || editor.current)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  function update(fn: (c: Circuit, p: Project) => void) {
    edit(p => {
      const row = p.rooms.find(r => r.id === room.id)?.circuits.find(c => c.id === item?.id);
      if (row) fn(row, p);
    });
  }

  function remove() {
    const target = circuitItem(current);
    if (target && requestRemoval(project,target,edit)) tools.select();
  }

  const placeButton = canPlace && <button className="quiet place-circuit" type="button" aria-pressed={tools.placing}
    onClick={tools.placing ? tools.cancel : () => tools.startPlacing()}>
    <Icon name="MapPinPlus" size={15}/>{tools.placing ? 'Anuluj' : (item?.placement || sensor?.placement) ? 'Przesuń' : 'Wskaż na rzucie'}
  </button>;

  return <section className={wallOnly?'wall-only':'function-overview'} aria-label={wallOnly?'Ustawienia osprzętu':'Funkcje pomieszczenia'}>
    {!wallOnly && <><div className="section-heading functions-heading"><h2>Funkcje · {room.name}</h2>
      {visible.length>0 ? <p className="muted">{canPlace ? 'Przeciągnij funkcję lub obwód na rzut. Kliknij kafelek, aby go skonfigurować.' : 'Kliknij funkcję lub przeciągnij ją na pokój.'}</p> : <p className="muted">Włącz warstwę obok ołówka na górnym pasku.</p>}
    </div>
    <div className="room-function-buttons" role="group" aria-label="Wybierz funkcję pomieszczenia">
      {categories.filter(k => k !== 'Pozostałe' && visible.includes(categoryLayer(k))).map(kind => <Tile key={kind} kind={kind} room={room} tools={tools}
        extra={kind === 'Klimat' ? readings.length - leakCount + multiCount : kind === 'Oświetlenie' ? multiCount : kind === 'Ochrona i dostęp' ? leakCount : 0}/>)}
      {knx && <><DetectorTile detector="window" room={room} tools={tools} disabled={full}
        count={detectors.filter(pt => isContact(pt.detector?.kind)).length}/>
      <DetectorTile detector="multi" room={room} tools={tools} disabled={full} count={multiCount}/>
      <DetectorTile detector="leak" room={room} tools={tools} disabled={devicesFull} count={leakCount}/>
      <Tile kind="Pozostałe" room={room} tools={tools}/></>}
    </div>
    {full && <small className="field-warning">W projekcie jest już 500 punktów.</small>}
    {devicesFull && <small className="field-warning">W projekcie jest już 250 urządzeń.</small>}
    {kind && !item && !sensor && <div className="circuit-editor circuit-add" ref={editor}>
      <div className="row spread"><h3>{kind}</h3><Tool icon="X" label="Zamknij ustawienia funkcji" onClick={() => tools.select()}/></div>
      <p className="small muted">{canPlace ? 'Kliknij lub przeciągnij na rzut.' : 'Kliknij kafelek, aby dodać do pomieszczenia.'}
        {kind === 'Zewnętrzne' && canPlace && ' Poza obrysem obwód pozostanie przypisany do wybranego pomieszczenia.'}</p>
      <div className="circuit-presets" role="group" aria-label={`Dodaj · ${kind}`}>
        {expandedChoices(kind).map(control => <CircuitPreset key={control} kind={kind} control={control} room={room} tools={tools}/>)}
        {offersMulti(kind) && <SensorTile room={room} tools={tools} kind={kind} disabled={full}/>}
        {knx && (kind === 'Ochrona i dostęp' || kind === 'Pozostałe') && <SensorTile room={room} tools={tools} kind={kind} disabled={devicesFull}/>}
      </div>
    </div>}
    <PlanCatalog room={room} tools={tools}/>
    {(knx||devices.length>0) && <><div className="circuit-list-title"><h3>Obwody i urządzenia <span>{devices.length}</span></h3>
      {canPlace && devices.length > 0 && <span>Na rzucie {devices.filter(c => c.placement).length}/{devices.length - managed.filter(c => c.offPlan).length}</span>}
    </div>
    <div className="circuit-grid" role="group" aria-label="Obwody i urządzenia pomieszczenia">
      {managed.map(c => <Tile key={c.id} item={c} kind={c.kind} room={room} tools={tools}/>)}
      {sensors.map(d => <SensorTile key={d.id} device={d} room={room} tools={tools}/>)}
    </div></>}
    {!!outside.length && <div className="outside-list"><div className="circuit-list-title"><h3>Poza KNX <span>{outside.length}</span></h3>
      <span>Na rzucie {outside.filter(c=>c.placement).length}/{outside.length}</span></div>
      <div className="circuit-grid" role="group" aria-label="Punkty poza KNX">{outside.map(c=>
        <Tile key={c.id} item={c} kind={c.kind} room={room} tools={tools}/>)}</div></div>}
    {sensor && <div className="circuit-editor" data-menu-id={sensor.id} key={sensor.id} ref={editor}>
      <div className="circuit-editor-heading"><h3>{sensor.code} · {sensor.name.trim() || (detector ? detectorKinds[detector.kind].label : homeCatalog[leak ? 'leak' : 'humidity'].title)}</h3>
        <Tool icon="Trash2" label={`Usuń czujnik ${sensor.code} · ${sensor.name}`} onClick={remove}/>
        <Tool icon="X" label="Zamknij ustawienia czujnika" onClick={() => tools.select()}/></div>
      <small className="muted">{room.name} · {leak ? 'Wykrycie zalania' : !detector ? 'Wilgotność względna (%)' : supportsClimateReadings(detector.kind)
        ? 'Obecność · Wilgotność (%) · Temperatura (°C)' : isContact(detector.kind) ? 'Otwarcie · Zamknięcie' : 'Obecność · Brak obecności'}</small>
      <MountingFields project={project} edit={edit} target={sensor.id}/>
      {detector && isContact(detector.kind) && <div className="circuit-presets" role="group" aria-label="Miejsce montażu kontaktronu">
        {(['window','door'] as const).map(type => <button key={type} className="outline circuit-preset" type="button"
          aria-pressed={type === detector.kind} onClick={() => {
            if (type === detector.kind) return;
            edit(p => {
              const point = p.points.find(pt => pt.id === sensor.id);
              if (point) changeContact(point, type);
            });
            tools.select(detectorSource(room, type, sensor.id));
          }}><Icon name={detectorKinds[type].icon} size={17}/><span>{type === 'window' ? 'Okno' : 'Drzwi'}</span></button>)}
      </div>}
      <div className="row circuit-location">{placeButton}
        {sensor.placement && <button className="quiet" type="button" onClick={() => {
          tools.cancel();
          edit(p => {
            const device = 'detector' in sensor ? p.points.find(pt => pt.id === sensor.id) : p.homeDevices?.find(d => d.id === sensor.id);
            if (device) delete device.placement;
          });
        }}><Icon name="MapPinOff" size={15}/>Zdejmij z rzutu</button>}
        <button type="button" className="outline" onClick={() => openHome(sensor.id)}>
          <Icon name="Settings2" size={15}/>Ustawienia i reguły</button>
      </div>
      {!canPlace && <small>Dodaj rzut PDF w kroku 01, aby wskazać pozycję.</small>}
    </div>}
    {!devices.length && !outside.length && <p className="empty-inline">Zacznij od funkcji powyżej. Dodane obwody wykorzystasz w scenach.</p>}
    {room.circuits.length >= circuitLimit && <p className="field-warning">W tym pomieszczeniu jest już {circuitLimit} obwodów.</p>}
    </>}
    {item && kind && <div className="circuit-editor" data-menu-id={item.id} key={item.id} ref={editor}>
      <div className="circuit-row" role="group" aria-label={`Ustawienia · ${item.name}`}>
        <div className="circuit-editor-heading"><h3>{inAutomation(item) ? kind : 'Poza KNX'} · {item.control}</h3>
          <Tool icon="Trash2" label={`Usuń ${integrated || item.wallSet ? 'element' : 'obwód'} ${item.name}`} onClick={remove}/>
          <Tool icon="X" label="Zamknij ustawienia obwodu" onClick={() => tools.select()}/></div>
        <div className="row circuit-heading">
          <Field label={integrated || item.wallSet ? 'Nazwa elementu' : 'Nazwa obwodu'}><input ref={name} value={item.name} placeholder="Nazwa" maxLength={150} onChange={e => update(c => { c.name = e.target.value; })}/></Field>
        </div>
        {(!item.name.trim() || room.circuits.some(c => c.id !== item.id && c.name.trim().toLocaleLowerCase('pl') === item.name.trim().toLocaleLowerCase('pl'))) &&
          <small className="field-warning">Nadaj obwodowi unikalną nazwę w tym pomieszczeniu.</small>}
        {!groupOf(item) && <>
        <DeviceRoomField project={project} device={item} room={room} edit={edit} moved={(to, reposition) => {
          tools.select({ roomId: to.id, circuitId: item.id, kind: item.kind });
          if (reposition) tools.startPlacing();
          tools.setNotice(`Nowe pomieszczenie · ${to.name} · ${to.floor}`);
        }}/>
        {!isSocketBox(item) && <MountingFields key={item.id + '-' + (current.pin ?? 0)} project={project} edit={edit} target={item.id} pin={current.pin}/>}
        {isSocketBox(item) && <SocketBox project={project} item={item} edit={edit} update={update}/>}
        <CircuitDetails project={project} item={item} tools={tools} update={update} canPlace={canPlace}/>
        {!specialized && <div className="control-options">
          <span>{controlLabel}</span>
          <div className="circuit-presets" role="group" aria-label={controlLabel}>
            {expandedChoices(kind, item.control).map(control => {
              const selected = control === item.control;
              return <button type="button" className="outline circuit-preset" key={control} data-control={control}
                aria-pressed={selected} disabled={!selected && (signals.includes(control)||control==='Przejście') && (portInUse(project,item.id)||!!project.homeDevices?.some(d=>d.circuitIds.includes(item.id)))}
                onClick={() => { if (!selected) update((c, p) => {
                  changeCircuitControl(room,c,control,p.scenes);
                  if (c.details && !(control.startsWith('Brama ')||control==='Furtka'||control==='Przejście')) delete c.details.write;
                  if ((signals.includes(control) || control==='Przejście') && inAutomation(c)) c.scope='integration';
                  if (control==='DALI') (c.details??={}).method='DALI';
                }); }}>
                <Icon name={presetIcon(kind, control)} size={18}/><span>{control}</span>
                {control === 'Floorbox' && <FloorboxInfo/>}{selected && <Icon name="Check" size={14}/>}
              </button>;
            })}
          </div>
        </div>}
        </>}
        {(isFixture(item) || groupOf(item)) && <DaliEditor key={item.id} {...{ room,project,item,tools,update }}/> }
        {kind === 'Zewnętrzne' && item.control === 'Furtka' && <p className="small muted">Otwarcie wysyła impuls do elektrozaczepu. Stan furtki wymaga osobnego sygnału.</p>}
        {kind === 'Osłony' && item.control === roofWindow && <p className="small muted">Otwórz, zamknij lub zatrzymaj okno. Do scen dodaj je osobno.</p>}
        {kind === 'Klimat' && item.control === temperatureControl && <p className="small muted">W kroku 03 przypisz klawiszom +1°C i −1°C lub ustaw konkretną temperaturę.</p>}
        {integrated && inAutomation(item) && <p className="small muted">Zakres sterowania zależy od wybranego modelu i sposobu połączenia.</p>}
        <details className="flow-details compact" open={current.parameters || undefined}>
          <summary>Parametry i priorytet<Icon name="ChevronDown" size={14}/></summary>
          <Field label="Model / parametry"><input value={item.spec} placeholder="Do ustalenia" maxLength={3000} onChange={e => update(c => { c.spec = e.target.value; })}/></Field>
          <Field label="Priorytet"><Select value={item.priority} options={['Konieczne', 'Opcjonalne']} onChange={v => update(c => { c.priority = v as Circuit['priority']; })}/></Field>
        </details>
        {canPlace && !groupOf(item) && <div className="row circuit-location">{placeButton}
          {!item.placement && <label className="check"><input type="checkbox" checked={!!item.offPlan}
            onChange={e => { tools.cancel(); update(c => { if (e.target.checked) c.offPlan = true; else delete c.offPlan; }); }}/>
            <span>Poza rzutem</span></label>}
          {item.placement && <button type="button" className="quiet" onClick={() => { if (pins(item).length>1 && !confirm('Zdjąć wszystkie znaczniki tej pozycji?')) return; tools.cancel(); update(clearPins); }}><Icon name="MapPinOff" size={15}/>Zdejmij z rzutu</button>}
        </div>}
      </div>
    </div>}
    <p className="circuit-notice" role="status">{tools.notice}</p>
  </section>;
}
