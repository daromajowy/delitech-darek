import { MountingFields } from './MountingFields';
import { CabinetField, DetailFields } from './InstallationFields';
import { cameraFields } from './installation';
import { requestRemoval } from './plan-removal';
import { useEffect, useState } from 'react';
import { useDraggable, DragOverlay } from '@dnd-kit/core';
import { createPortal } from 'react-dom';
import { Icon, Field, Tool } from './components';
import { pinLimit, accessPointLocation, accessPointRoom, accessPoints, cameras, integrationPins, putIntegrationPin,
  type AccessPoint, type PinSource } from './access-points';
import { LensControls } from './CameraField';
import { nudgeHint, nudgePlacement } from './plan-position';
import { markerColors } from './room-colors';
import type { Floor, Placement, Project } from './model';
import type { HomeDevice } from './home-devices';

type Edit = (fn: (p: Project) => void) => void;
export function useIntegrationPins(project: Project, floor: Floor | undefined, edit: Edit, editor: string, open: (id: string) => void) {
  const [placing, setPlacing] = useState<PinSource>();
  const [drag, setDrag] = useState<PinSource>();
  const [notice, setNotice] = useState('');
  const [active, setActive] = useState('');
  const cancel = () => { setDrag(undefined); setPlacing(undefined); setNotice(''); };
  useEffect(cancel, [floor?.id, floor?.plan?.page, floor?.plan?.documentId, editor, project.id]);
  useEffect(() => {
    if (!placing) return;
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [placing]);
  function save(source: PinSource, pos?: Placement) {
    const id = source.pinId ?? crypto.randomUUID();
    edit(p => putIntegrationPin(p, source, floor, pos, id));
    if (source.kind === 'camera') setActive(id);
    cancel();
  }
  function start(source: PinSource) {
    cancel();
    if (!floor?.plan) { save(source); return; }
    setPlacing(source);
    const canvas = document.querySelector<HTMLElement>('.flow-step-1 .plan-canvas');
    canvas?.focus({ preventScroll: true });
    canvas?.scrollIntoView({ block: 'nearest' });
  }
  function put(source: PinSource, pos?: Placement) {
    setDrag(undefined);
    if (!pos || !floor?.plan) {
      setNotice('Wskaż miejsce na rzucie wybranej kondygnacji.');
      return;
    }
    save(source, pos);
  }
  return { floor, placing, drag, setDrag, start, put, cancel, notice, active, setActive, editor, open };
}
export type PinTools = ReturnType<typeof useIntegrationPins>;

function PinHandle({ source, tools, disabled, item }: { source: PinSource; tools: PinTools; disabled?: boolean; item?: AccessPoint }) {
  const camera = source.kind === 'camera';
  const drag = useDraggable({ id: 'pin-button-' + (source.pinId || source.deviceId), data: { integrationPin: source }, disabled: disabled || !tools.floor?.plan });
  const title = item ? (item.placement ? 'Przenieś na rzucie' : 'Wskaż na rzucie') : camera ? 'Dodaj kamerę' : 'Dodaj punkt dostępowy';
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="outline ap-handle"
    disabled={disabled} aria-disabled={!!disabled} aria-label={item ? item.code + ' · ' + title : title}
    onClick={() => tools.start(source)}>
    <Icon name={tools.floor?.plan ? 'GripVertical' : 'Plus'} size={15}/><Icon name={camera ? 'Cctv' : 'Wifi'} size={17}/>{title}
  </button>;
}

export function IntegrationPinList({ project, device, tools, edit }: { project: Project; device: HomeDevice; tools: PinTools; edit: Edit }) {
  const camera = device.kind === 'monitoring';
  const all = integrationPins(device);
  const full = (camera ? cameras(project) : accessPoints(project)).length >= pinLimit;
  const source: PinSource = { deviceId: device.id, kind: camera ? 'camera' : 'ap' };
  const title = camera ? 'Kamery' : 'Punkty dostępowe Wi-Fi';
  const update = (id: string, fn: (item: AccessPoint) => void) => edit(p => {
    const owner = p.homeDevices?.find(d => d.id === device.id);
    const pin = owner && integrationPins(owner).find(a => a.id === id);
    if (pin) fn(pin);
  });
  return <section className="ap-list" aria-label={title}>
    <h4>{title} · {all.length}</h4>
    <p className="small muted">{tools.floor?.plan ? camera
      ? 'Przeciągnij kamerę na rzut lub kliknij i wskaż miejsce. Strzałką ustaw kierunek, bocznym uchwytem zmień kąt.'
      : 'Przeciągnij przycisk na rzut lub kliknij i wskaż miejsce. Pokój rozpoznamy po obrysie.'
      : 'Aby rozmieścić ' + (camera ? 'kamery' : 'punkty') + ', wczytaj rzut kondygnacji w kroku 01. Możesz dodać je już teraz.'}</p>
    <PinHandle source={source} tools={tools} disabled={full}/>
    {full && <small>Limit projektu to {pinLimit} {camera ? 'kamer' : 'punktów dostępowych'}.</small>}
    {tools.notice && <small role="status">{tools.notice}</small>}
    {all.map(item => {
      const lens = device.cameras?.find(c => c.id === item.id);
      return <details className="flow-details" key={item.id} data-menu-id={item.id} open={tools.active === item.id}>
        <summary onClick={e => { e.preventDefault(); tools.setActive(tools.active === item.id ? '' : item.id); }}>
          <Icon name={camera ? 'Cctv' : 'Wifi'} size={16}/><span>{item.code} · {item.name || (camera ? 'Kamera' : 'Punkt dostępowy')}
          <small>{accessPointLocation(project,item)}{lens && ` · ${lens.direction}° / ${lens.fov}°`}</small></span><Icon name="ChevronDown" size={15}/>
        </summary>
        <div className="home-form">
          {item.placement && tools.active === item.id && <MountingFields project={project} edit={edit} target={item.id}/>}
          {lens && <LensControls camera={lens} change={patch => update(item.id, pin => Object.assign(pin,patch))}/>}
          <Field label={camera ? 'Nazwa kamery' : 'Nazwa AP'}><input maxLength={100} value={item.name} onChange={e => { const name = e.target.value; update(item.id,a => { a.name = name; }); }}/></Field>
          <Field label={camera ? 'Model kamery' : 'Model AP'}><input maxLength={160} value={item.model} onChange={e => { const model = e.target.value; update(item.id,a => { a.model = model; }); }}/></Field>
          <Field label="Montaż i zasilanie"><input maxLength={500} placeholder="Np. sufit, PoE" value={item.notes} onChange={e => { const notes = e.target.value; update(item.id,a => { a.notes = notes; }); }}/></Field>
          {lens && <div className="outside-panel"><small>Poza KNX · instalacja kamery</small>
            <DetailFields fields={cameraFields} data={item.details} change={(k,v)=>update(item.id,pin=>{(pin.details??={})[k]=v;})}/></div>}
          <CabinetField project={project} value={item.cabinetId} change={id=>update(item.id,pin=>{pin.cabinetId=id||undefined;})}/>
          {tools.floor?.plan && <PinHandle source={{...source, pinId:item.id}} tools={tools} item={item}/>}
          <div className="row spread">
            {item.placement && <button className="quiet" type="button" onClick={() => { tools.cancel(); update(item.id,a => {delete a.placement;}); }}>Zdejmij z rzutu</button>}
            <Tool icon="Trash2" label={'Usuń ' + item.code} onClick={() => {
              if (requestRemoval(project,{kind:source.kind,deviceId:device.id,id:item.id},edit)) {
                tools.cancel();
                tools.setActive('');
              }
            }}/>
          </div>
        </div>
      </details>;
    })}
  </section>;
}

export function IntegrationPin({ item, project, device, tools, scale }: {
  item: AccessPoint; project: Project; device: HomeDevice; tools?: PinTools; scale: number;
}) {
  const lens = device.cameras?.find(c => c.id === item.id);
  const source: PinSource = { deviceId:device.id, pinId:item.id, kind: lens ? 'camera' : 'ap' };
  const drag = useDraggable({ id: 'integration-pin-' + item.id, data: { integrationPin: source, planItem: {kind:source.kind,deviceId:device.id,id:item.id} }, disabled: !tools });
  const pos = item.placement!;
  const label = [item.code, item.name, accessPointLocation(project,item), lens && `kierunek ${lens.direction}°, kąt widzenia ${lens.fov}°`].filter(Boolean).join(' · ');
  const style = { ...markerColors(accessPointRoom(project,item), 'point'), left: pos.x * 100 + '%', top: pos.y * 100 + '%',
    transform: `translate(-50%, -50%) scale(${1/scale})`, opacity: drag.isDragging ? .4 : 1 };
  const content = <><Icon name={lens ? 'Cctv' : 'Wifi'} size={15}/><span>{item.code}</span></>;
  const attrs = lens ? { 'data-camera-id':item.id } : { 'data-ap-id':item.id };
  if (!tools) return <span className="circuit-pin" {...attrs} role="img" aria-label={label} style={style}>{content}</span>;
  return <button type="button" className="circuit-pin" {...attrs} style={style} ref={drag.setNodeRef}
    {...drag.attributes} {...drag.listeners} aria-label={label} title={label + ' · ' + nudgeHint}
    aria-pressed={tools.editor === device.id && tools.active === item.id}
    onClick={event => {event.stopPropagation(); tools.open(device.id); tools.setActive(item.id);}}
    onKeyDown={event => {
      const moved = nudgePlacement(pos, event.currentTarget.parentElement!.getBoundingClientRect(), event.key, event.shiftKey);
      if (!moved) return;
      event.stopPropagation(); event.preventDefault(); tools.put(source, moved);
    }}>{content}</button>;
}
export function PinOverlay({ tools }: { tools: PinTools }) {
  const camera = tools.drag?.kind === 'camera';
  return createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
    {tools.drag && <div className="circuit-ghost"><Icon name={camera ? 'Cctv' : 'Wifi'} size={16}/>{camera ? 'Kamera' : 'Punkt dostępowy'}</div>}
  </DragOverlay>, document.body);
}
