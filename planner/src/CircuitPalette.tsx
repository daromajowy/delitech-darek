import { useLayoutEffect, useRef } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { Field, Icon, Select, TileText, Tool } from './components';
import { homeCatalog, isRoomSensor, mountingRoom, type HomeDevice } from './home-devices';
import { changeContact, detectorKinds, isContact, supportsClimateReadings } from './detector-config';
import type { Point } from './model';
import { circuitIcon, presetIcon, roofWindow, temperatureControl } from './circuit-catalog';
import { categoryLabels, changeCircuitControl, circuitChoices, circuitLimit, detectorSource, roomSensorSource, isFunctionDetector, multiSource, offersMulti, isIntegration } from './circuit-plan';
import { categories, categoryIcon, removeTargets, type Category, type Circuit, type Project, type Room } from './model';
import { roomFloor } from './floors';
import { DeviceRoomField } from './DeviceRoomField';
import type { CircuitTools } from './useCircuitTools';

type Props = { room: Room; project: Project; edit: (fn: (p: Project) => void) => void; tools: CircuitTools };

function DetectorTile({ room, tools, detector, count, disabled }: Pick<Props, 'room' | 'tools'> & {
  detector: 'window' | 'presence' | 'multi' | 'leak'; count: number; disabled: boolean;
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
    className={device ? 'circuit-tile circuit-choice' : 'outline circuit-preset'} data-sensor={source.sensor?.kind} data-dragging={drag.isDragging}
    title={title + '. Kliknij lub przeciągnij na rzut.'} aria-label={title} aria-expanded={device ? selected : undefined}
    onClick={() => device ? tools.select(selected ? undefined : source) : tools.put(source, room.id)}>
    {device && <Icon name="GripVertical" size={12}/>}<Icon name={icon} size={device ? 21 : 18}/>
    {device ? <><strong><TileText text={device.name.trim() || label}/></strong>
      <small data-placed={!!device.placement}><Icon name={device.placement ? 'MapPinCheck' : 'MapPin'} size={12}/>{device.code}</small></>
      : <><span><TileText text={label}/></span><Icon name="Plus" size={13}/></>}
  </button>;
}

function CircuitPreset({ kind, control, room, tools }: Pick<Props, 'room' | 'tools'> & { kind: Category; control: string }) {
  const source = { roomId: room.id, kind, control };
  const full = room.circuits.length >= circuitLimit;
  const drag = useDraggable({ id: 'preset-' + kind + '-' + control, data: { circuit: source }, disabled: full });
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    className="outline circuit-preset" data-control={control} data-dragging={drag.isDragging} disabled={full}
    aria-label={'Dodaj · ' + control} title={control + '. Kliknij lub przeciągnij na rzut.'}
    onClick={() => tools.put(source, room.id)}>
    <Icon name={presetIcon(kind, control)} size={18}/><span>{control}</span><Icon name="Plus" size={13}/>
  </button>;
}

function Tile({ room, kind, item, tools, extra = 0 }: Pick<Props, 'room' | 'tools'> & { kind: Category; item?: Circuit; extra?: number }) {
  const source = { roomId: room.id, kind, circuitId: item?.id };
  const drag = useDraggable({ id: item ? 'circuit-' + item.id : 'kind-' + kind, data: { circuit: source } });
  const selected = tools.current?.kind === kind && (item ? tools.item?.id === item.id : !tools.item && !tools.sensor);
  const count = room.circuits.filter(c => c.kind === kind).length + extra;
  const code = item && tools.codes.get(item.id);
  const title = item ? `${item.name} · ${item.control} · ${code || (item.offPlan ? 'Poza rzutem' : 'Bez pozycji')}` : kind;
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    className={`circuit-tile ${item ? 'circuit-choice' : 'function-summary'}`} data-dragging={drag.isDragging}
    data-kind={kind} aria-label={item ? title : `${kind} (${count})`} aria-expanded={selected} title={`${title}. Kliknij, aby edytować, lub przeciągnij na rzut.`}
    onClick={() => tools.select(selected ? undefined : source)}>
    <Icon name="GripVertical" size={12}/>
    <Icon name={item ? circuitIcon(item) : categoryIcon[kind]} size={21}/>
    <strong>{item ? item.name.trim() || 'Bez nazwy' : categoryLabels[kind]}</strong>
    {item ? <small data-placed={!!code}><Icon name={code ? 'MapPinCheck' : 'MapPin'} size={12}/>{code || (item.offPlan ? 'Poza rzutem' : 'Na rzut')}</small>
      : <small>{count || <Icon name="Plus" size={12}/>}</small>}
  </button>;
}

export function CircuitPalette({ project, room, edit, tools, openHome }: Props & { openHome: (id: string) => void }) {
  const { current, item, sensor } = tools;
  const readings = (project.homeDevices ?? []).filter(d => isRoomSensor(d.kind) && mountingRoom(project, d)?.id === room.id);
  const leakCount = readings.filter(d => d.kind === 'leak').length;
  const devicesFull = (project.homeDevices?.length ?? 0) >= 250;
  const detectors = project.points.filter(pt => pt.roomId === room.id && isFunctionDetector(pt.detector?.kind));
  const multiCount = detectors.filter(pt => pt.detector?.kind === 'multi').length;
  const sensors = [...readings, ...detectors];
  const devices = [...room.circuits, ...sensors];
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

  function update(fn: (c: Circuit) => void) {
    edit(p => {
      const row = p.rooms.find(r => r.id === room.id)?.circuits.find(c => c.id === item?.id);
      if (row) fn(row);
    });
  }

  function remove() {
    if (!item || !confirm(`Usunąć „${item.name}” wraz z oznaczeniem na rzucie? Powiązane sceny, klawisze i czujniki będą wymagać uzupełnienia.`)) return;
    edit(p => {
      const next = removeTargets(p, [item.id]);
      const owner = next.rooms.find(r => r.id === room.id)!;
      owner.circuits = owner.circuits.filter(c => c.id !== item.id);
      Object.assign(p, next);
    });
    tools.select();
  }

  const placeButton = canPlace && <button className="quiet place-circuit" type="button" aria-pressed={tools.placing}
    onClick={tools.placing ? tools.cancel : tools.startPlacing}>
    <Icon name="MapPinPlus" size={15}/>{tools.placing ? 'Anuluj' : (item?.placement || sensor?.placement) ? 'Przesuń' : 'Wskaż na rzucie'}
  </button>;

  return <section className="function-overview" aria-label="Funkcje pomieszczenia">
    <div className="section-heading functions-heading"><h2>Funkcje · {room.name}</h2>
      <p className="muted">{canPlace ? 'Przeciągnij funkcję lub obwód na rzut. Kliknij kafelek, aby go skonfigurować.' : 'Kliknij funkcję lub przeciągnij ją na pokój.'}</p>
    </div>
    <div className="room-function-buttons" role="group" aria-label="Wybierz funkcję pomieszczenia">
      {categories.filter(k => k !== 'Pozostałe').map(kind => <Tile key={kind} kind={kind} room={room} tools={tools}
        extra={kind === 'Klimat' ? readings.length - leakCount + multiCount : kind === 'Oświetlenie' ? multiCount : kind === 'Ochrona i dostęp' ? leakCount : 0}/>)}
      <DetectorTile detector="window" room={room} tools={tools} disabled={full}
        count={detectors.filter(pt => isContact(pt.detector?.kind)).length}/>
      <DetectorTile detector="presence" room={room} tools={tools} disabled={full}
        count={detectors.filter(pt => pt.detector?.kind === 'presence').length}/>
      <DetectorTile detector="multi" room={room} tools={tools} disabled={full} count={multiCount}/>
      <DetectorTile detector="leak" room={room} tools={tools} disabled={devicesFull} count={leakCount}/>
      <Tile kind="Pozostałe" room={room} tools={tools}/>
    </div>
    {full && <small className="field-warning">W projekcie jest już 500 punktów.</small>}
    {devicesFull && <small className="field-warning">W projekcie jest już 250 urządzeń.</small>}
    {kind && !item && !sensor && <div className="circuit-editor circuit-add" ref={editor}>
      <div className="row spread"><h3>{kind}</h3><Tool icon="X" label="Zamknij ustawienia funkcji" onClick={() => tools.select()}/></div>
      <p className="small muted">{canPlace ? 'Kliknij lub przeciągnij na rzut.' : 'Kliknij kafelek, aby dodać do pomieszczenia.'}
        {kind === 'Zewnętrzne' && canPlace && ' Poza obrysem obwód pozostanie przypisany do wybranego pomieszczenia.'}</p>
      <div className="circuit-presets" role="group" aria-label={`Dodaj · ${kind}`}>
        {circuitChoices(kind).map(control => <CircuitPreset key={control} kind={kind} control={control} room={room} tools={tools}/>)}
        {offersMulti(kind) && <SensorTile room={room} tools={tools} kind={kind} disabled={full}/>}
        {(kind === 'Ochrona i dostęp' || kind === 'Pozostałe') && <SensorTile room={room} tools={tools} kind={kind} disabled={devicesFull}/>}
      </div>
    </div>}
    <div className="circuit-list-title"><h3>Obwody i urządzenia <span>{devices.length}</span></h3>
      {canPlace && devices.length > 0 && <span>Na rzucie {devices.filter(c => c.placement).length}/{devices.length - room.circuits.filter(c => c.offPlan).length}</span>}
    </div>
    <div className="circuit-grid" role="group" aria-label="Obwody i urządzenia pomieszczenia">
      {room.circuits.map(c => <Tile key={c.id} item={c} kind={c.kind} room={room} tools={tools}/>)}
      {sensors.map(d => <SensorTile key={d.id} device={d} room={room} tools={tools}/>)}
    </div>
    {sensor && <div className="circuit-editor" key={sensor.id} ref={editor}>
      <div className="row spread"><h3>{sensor.code} · {sensor.name.trim() || (detector ? detectorKinds[detector.kind].label : homeCatalog[leak ? 'leak' : 'humidity'].title)}</h3>
        <Tool icon="X" label="Zamknij ustawienia czujnika" onClick={() => tools.select()}/></div>
      <small className="muted">{room.name} · {leak ? 'Wykrycie zalania' : !detector ? 'Wilgotność względna (%)' : supportsClimateReadings(detector.kind)
        ? 'Obecność · Wilgotność (%) · Temperatura (°C)' : isContact(detector.kind) ? 'Otwarcie · Zamknięcie' : 'Obecność · Brak obecności'}</small>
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
    {!devices.length && <p className="empty-inline">Zacznij od funkcji powyżej. Dodane obwody wykorzystasz w scenach.</p>}
    {room.circuits.length >= circuitLimit && <p className="field-warning">W tym pomieszczeniu jest już {circuitLimit} obwodów.</p>}
    {item && kind && <div className="circuit-editor" key={item.id} ref={editor}>
      <div className="circuit-row" role="group" aria-label={`Ustawienia · ${item.name}`}>
        <div className="row spread"><h3>{kind}</h3><Tool icon="X" label="Zamknij ustawienia obwodu" onClick={() => tools.select()}/></div>
        <div className="row circuit-heading">
          <Field label={integrated ? 'Nazwa elementu' : 'Nazwa obwodu'}><input ref={name} value={item.name} placeholder="Nazwa" maxLength={150} onChange={e => update(c => { c.name = e.target.value; })}/></Field>
          <Tool icon="Trash2" label={`Usuń ${integrated ? 'element' : 'obwód'} ${item.name}`} onClick={remove}/>
        </div>
        {(!item.name.trim() || room.circuits.some(c => c.id !== item.id && c.name.trim().toLocaleLowerCase('pl') === item.name.trim().toLocaleLowerCase('pl'))) &&
          <small className="field-warning">Nadaj obwodowi unikalną nazwę w tym pomieszczeniu.</small>}
        <DeviceRoomField project={project} device={item} room={room} edit={edit} moved={(to, reposition) => {
          tools.select({ roomId: to.id, circuitId: item.id, kind: item.kind });
          if (reposition) tools.startPlacing();
          tools.setNotice(`Nowe pomieszczenie · ${to.name} · ${to.floor}`);
        }}/>
        <div className="control-options">
          <span>{controlLabel}</span>
          <div className="circuit-presets" role="group" aria-label={controlLabel}>
            {circuitChoices(kind, item.control).map(control => {
              const selected = control === item.control;
              return <button type="button" className="outline circuit-preset" key={control} data-control={control}
                aria-pressed={selected} onClick={() => { if (!selected) update(c => changeCircuitControl(room, c, control)); }}>
                <Icon name={presetIcon(kind, control)} size={18}/><span>{control}</span>{selected && <Icon name="Check" size={14}/>}
              </button>;
            })}
          </div>
        </div>
        {kind === 'Zewnętrzne' && item.control === 'Furtka' && <p className="small muted">Otwarcie wysyła impuls do elektrozaczepu. Stan furtki wymaga osobnego sygnału.</p>}
        {kind === 'Osłony' && item.control === roofWindow && <p className="small muted">Otwórz, zamknij lub zatrzymaj okno. Do scen dodaj je osobno.</p>}
        {kind === 'Klimat' && item.control === temperatureControl && <p className="small muted">W kroku 03 przypisz klawiszom +1°C i −1°C lub ustaw konkretną temperaturę.</p>}
        {integrated && <p className="small muted">Zakres sterowania zależy od wybranego modelu i sposobu połączenia.</p>}
        <details className="flow-details compact" open={current.parameters || undefined}>
          <summary>Parametry i priorytet<Icon name="ChevronDown" size={14}/></summary>
          <Field label="Model / parametry"><input value={item.spec} placeholder="Do ustalenia" maxLength={3000} onChange={e => update(c => { c.spec = e.target.value; })}/></Field>
          <Field label="Priorytet"><Select value={item.priority} options={['Konieczne', 'Opcjonalne']} onChange={v => update(c => { c.priority = v as Circuit['priority']; })}/></Field>
        </details>
        {canPlace && <div className="row circuit-location">{placeButton}
          {!item.placement && <label className="check"><input type="checkbox" checked={!!item.offPlan}
            onChange={e => { tools.cancel(); update(c => { if (e.target.checked) c.offPlan = true; else delete c.offPlan; }); }}/>
            <span>Poza rzutem</span></label>}
          {item.placement && <button type="button" className="quiet" onClick={() => { tools.cancel(); update(c => { delete c.placement; }); }}><Icon name="MapPinOff" size={15}/>Zdejmij z rzutu</button>}
        </div>}
      </div>
    </div>}
    <p className="circuit-notice" role="status">{tools.notice}</p>
  </section>;
}
