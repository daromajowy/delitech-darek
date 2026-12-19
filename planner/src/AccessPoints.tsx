import { useEffect, useState } from 'react';
import { useDraggable, DragOverlay } from '@dnd-kit/core';
import { createPortal } from 'react-dom';
import { Icon, Field, Tool } from './components';
import { accessPointLimit, accessPointLocation, accessPointRoom, accessPoints, putAccessPoint, type AccessPoint, type APSource } from './access-points';
import { nudgeHint, nudgePlacement } from './plan-position';
import { markerColors } from './room-colors';
import type { Floor, Placement, Project } from './model';
import type { HomeDevice } from './home-devices';

type Edit = (fn: (p: Project) => void) => void;
export function useAccessPoints(project: Project, floor: Floor | undefined, edit: Edit, editor: string, open: (id: string) => void) {
  const [placing, setPlacing] = useState<APSource>();
  const [drag, setDrag] = useState<APSource>();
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
  function start(source: APSource) {
    cancel();
    if (!floor?.plan) {
      edit(p => putAccessPoint(p, source));
      return;
    }
    setPlacing(source);
    const canvas = document.querySelector<HTMLElement>('.flow-step-1 .plan-canvas');
    canvas?.focus({ preventScroll: true });
    canvas?.scrollIntoView({ block: 'nearest' });
  }
  function put(source: APSource, pos?: Placement) {
    setDrag(undefined);
    if (!pos || !floor?.plan) {
      setNotice('Wskaż miejsce na rzucie wybranej kondygnacji.');
      return;
    }
    edit(p => putAccessPoint(p, source, floor, pos));
    cancel();
  }
  return { floor, placing, drag, setDrag, start, put, cancel, notice, active, setActive, open };
}
export type APTools = ReturnType<typeof useAccessPoints>;

function APHandle({ source, tools, disabled, ap }: { source: APSource; tools: APTools; disabled?: boolean; ap?: AccessPoint }) {
  const drag = useDraggable({ id: 'ap-button-' + (source.apId || source.networkId), data: { ap: source }, disabled: disabled || !tools.floor?.plan });
  const title = ap ? (ap.placement ? 'Przenieś na rzucie' : 'Wskaż na rzucie') : 'Dodaj punkt dostępowy';
  return <button type="button" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners} className="outline ap-handle"
    disabled={disabled} aria-disabled={!!disabled} aria-label={ap ? ap.code + ' · ' + title : title}
    onClick={() => tools.start(source)}>
    <Icon name={tools.floor?.plan ? 'GripVertical' : 'Plus'} size={15}/><Icon name="Wifi" size={17}/>{title}
  </button>;
}

export function AccessPointList({ project, network, tools, edit }: { project: Project; network: HomeDevice; tools: APTools; edit: Edit }) {
  const all = network.accessPoints ?? [];
  const full = accessPoints(project).length >= accessPointLimit;
  const update = (id: string, fn: (ap: AccessPoint) => void) => edit(p => {
    const ap = p.homeDevices?.find(d => d.id === network.id)?.accessPoints?.find(a => a.id === id);
    if (ap) fn(ap);
  });
  return <section className="ap-list" aria-label="Punkty dostępowe Wi-Fi">
    <h4>Punkty dostępowe Wi-Fi · {all.length}</h4>
    <p className="small muted">{tools.floor?.plan ? 'Przeciągnij przycisk na rzut lub kliknij i wskaż miejsce. Pokój rozpoznamy po obrysie.' : 'Możesz dodać punkty teraz. Aby je rozmieścić, wczytaj rzut kondygnacji w kroku 01.'}</p>
    <APHandle source={{networkId: network.id}} tools={tools} disabled={full}/>
    {full && <small>Limit projektu to {accessPointLimit} punktów dostępowych.</small>}
    {tools.notice && <small role="status">{tools.notice}</small>}
    {all.map(ap => <details className="flow-details" key={ap.id} open={tools.active === ap.id}>
      <summary onClick={e => { e.preventDefault(); tools.setActive(tools.active === ap.id ? '' : ap.id); }}>
        <Icon name="Wifi" size={16}/><span>{ap.code} · {ap.name || 'Punkt dostępowy'}<small>{accessPointLocation(project,ap)}</small></span><Icon name="ChevronDown" size={15}/>
      </summary>
      <div className="home-form">
        <Field label="Nazwa AP"><input maxLength={100} value={ap.name} onChange={e => { const name = e.target.value; update(ap.id,a => { a.name = name; }); }}/></Field>
        <Field label="Model AP"><input maxLength={160} value={ap.model} onChange={e => { const model = e.target.value; update(ap.id,a => { a.model = model; }); }}/></Field>
        <Field label="Montaż i zasilanie"><input maxLength={500} placeholder="Np. sufit, PoE" value={ap.notes} onChange={e => { const notes = e.target.value; update(ap.id,a => { a.notes = notes; }); }}/></Field>
        {tools.floor?.plan && <APHandle source={{networkId: network.id, apId: ap.id}} tools={tools} ap={ap}/>}
        <div className="row spread">
          {ap.placement && <button className="quiet" type="button" onClick={() => { tools.cancel(); update(ap.id,a => {delete a.placement;}); }}>Zdejmij z rzutu</button>}
          <Tool icon="Trash2" label={'Usuń ' + ap.code} onClick={() => {
            if (!confirm('Usunąć punkt ' + ap.code + ' z projektu i rzutu?')) return;
            tools.cancel();
            edit(p => {
              const d = p.homeDevices?.find(d => d.id === network.id);
              if (d) d.accessPoints = d.accessPoints?.filter(a => a.id !== ap.id);
            });
          }}/>
        </div>
      </div>
    </details>)}
  </section>;
}

export function AccessPointPin({ ap, project, networkId, tools, scale }: {
  ap: AccessPoint; project: Project; networkId: string; tools?: APTools; scale: number;
}) {
  const source = { networkId, apId: ap.id };
  const drag = useDraggable({ id: 'ap-pin-' + ap.id, data: { ap: source }, disabled: !tools });
  const pos = ap.placement!;
  const label = [ap.code, ap.name, accessPointLocation(project,ap)].filter(Boolean).join(' · ');
  const style = { ...markerColors(accessPointRoom(project,ap), 'point'), left: pos.x * 100 + '%', top: pos.y * 100 + '%',
    transform: `translate(-50%, -50%) scale(${1/scale})`, opacity: drag.isDragging ? .4 : 1 };
  const content = <><Icon name="Wifi" size={15}/><span>{ap.code}</span></>;
  if (!tools) return <span className="circuit-pin" data-ap-id={ap.id} role="img" aria-label={label} style={style}>{content}</span>;
  return <button type="button" className="circuit-pin" data-ap-id={ap.id} style={style} ref={drag.setNodeRef}
    {...drag.attributes} {...drag.listeners} aria-label={label} title={label + ' · ' + nudgeHint}
    onClick={event => {event.stopPropagation(); tools.open(networkId); tools.setActive(ap.id);}}
    onKeyDown={event => {
      const moved = nudgePlacement(pos, event.currentTarget.parentElement!.getBoundingClientRect(), event.key, event.shiftKey);
      if (!moved) return;
      event.stopPropagation(); event.preventDefault(); tools.put(source, moved);
    }}>{content}</button>;
}
export function APOverlay({ tools }: { tools: APTools }) {
  return createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
    {tools.drag && <div className="circuit-ghost"><Icon name="Wifi" size={16}/>Punkt dostępowy</div>}
  </DragOverlay>, document.body);
}
