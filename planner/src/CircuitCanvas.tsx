import { membership } from './dali';
import type { RefObject } from 'react';
import { lightSymbol } from './wall-geometry';
import { circuitItem } from './plan-removal';
import { dragPosition, nudgeHint, nudgePlacement } from './plan-position';
import { createPortal } from 'react-dom';
import { DragOverlay, useDndMonitor, useDraggable, type DragMoveEvent, type DragEndEvent } from '@dnd-kit/core';
import { Icon } from './components';
import type { BoxSymbol } from './box-modules';
import { FloorboxInfo } from './FloorboxInfo';
import { SocketSymbols } from './SocketBox';
import { FrameMini } from './WallEditor';
import { slotTitle, type WallSet } from './wall-set';
import { categoryLabels, type CircuitSource } from './circuit-plan';
import { circuitIcon } from './circuit-catalog';
import { detectorKinds } from './detector-config';
import { homeCatalog, isRoomSensor } from './home-devices';
import { normalizedDrop, type FloorPlan, type Placement, type Room } from './model';
import { markerColors } from './room-colors';
import { roomLabelPosition } from './room-geometry';
import type { CircuitTools } from './useCircuitTools';

export function CircuitOverlay({ tools, rooms }: { tools: CircuitTools; rooms: Room[] }) {
  const { drag, hover } = tools;
  const target = rooms.find(r => r.id === hover);
  const item = drag && rooms.find(r => r.id === drag.roomId)?.circuits.find(c => c.id === drag.circuitId);
  const sensor = drag?.sensor && (isRoomSensor(drag.sensor.kind)
    ? { label: homeCatalog[drag.sensor.kind].title, icon: homeCatalog[drag.sensor.kind].icon } : detectorKinds[drag.sensor.kind]);
  return createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
    {drag && <div className="circuit-ghost" data-valid={!!target}>
      <Icon name={sensor?.icon ?? circuitIcon(item ?? drag)} size={18}/>{target?.name || item?.name || sensor?.label || drag.control || categoryLabels[drag.kind]}
    </div>}
  </DragOverlay>, document.body);
}

export function useCircuitDrop(tools: CircuitTools | undefined, rooms: Room[], plan: FloorPlan,
  sheet: RefObject<HTMLDivElement | null>, ready: boolean, pointer: RefObject<{ last: PointerEvent | null }>,
  dropOnTrash: (event:DragEndEvent) => boolean,
  snap: (point:{x:number;y:number}, owner?:string)=>{x:number;y:number}) {
  function target(event: DragMoveEvent) {
    const { x, y } = dragPosition(event.activatorEvent as PointerEvent, event.delta, pointer.current.last);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const el = document.elementFromPoint(x, y);
    const roomId = el?.closest<HTMLElement>('[data-drop-room]')?.dataset.dropRoom;
    if (roomId) return roomId;
    if (!ready || !sheet.current || !sheet.current.contains(el)) return;
    const position = normalizedDrop(x, y, sheet.current.getBoundingClientRect());
    if (position) return { ...plan, ...snap(position, event.active.data.current?.circuit?.roomId) };
  }

  useDndMonitor({
    onDragStart(event) {
      const source: CircuitSource | undefined = event.active.data.current?.circuit;
      if (!tools || !source) return;
      tools.cancel();
      tools.setDrag(source);
    },
    onDragMove(event) {
      const source = event.active.data.current?.circuit;
      if (!tools || !source) return;
      const to = target(event);
      const result = to ? tools.resolve(source, to) : undefined;
      tools.setHover(result && 'room' in result ? result.room.id : '');
    },
    onDragCancel() { tools?.cancel(); },
    onDragEnd(event) {
      const source = event.active.data.current?.circuit;
      if (!tools || !source) return;
      if (dropOnTrash(event)) { tools.cancel(); return; }
      const to = target(event);
      if (to) tools.put(source, to);
      else {
        tools.cancel();
        tools.setNotice('Poza rzutem. Nie wprowadzono zmian.');
      }
    },
  });

  function placeAt(x: number, y: number) {
    if (!tools?.placing || !tools.current || !ready || !sheet.current) return;
    const position = normalizedDrop(x, y, sheet.current.getBoundingClientRect());
    if (position) tools.put(tools.current, { ...plan, ...snap(position, tools.current.roomId) });
  }

  function placeByKeyboard() {
    if (!tools?.placing || !tools.current || !ready) return;
    const area = rooms.find(r => r.id === tools.current?.roomId)?.planArea;
    const pos = area ? roomLabelPosition(area) : { x: .5, y: .5 };
    tools.put(tools.current, { ...plan, ...pos });
  }

  return { placeAt, placeByKeyboard };
}

export function CircuitPin({ source, wallSet, sockets=[], name, code, position: pos, room, tools, effect, light }: {
  source: CircuitSource; wallSet?: WallSet; sockets?:BoxSymbol[]; name: string; code: string; position: Placement; room: Room; tools?: CircuitTools; effect?: string; light?: number | null;
}) {
  const sensor = source.sensor;
  const picking = !!tools?.groupDraft;
  const groups = source.control === 'DALI' ? membership(room,source.circuitId!,source.pin ?? 0) : [];
  const selected = picking ? tools?.groupDraft?.some(m => m.target === source.circuitId && m.pin === (source.pin ?? 0)) :
    groups.some(g => g.id === tools?.item?.id);
  const drag = useDraggable({ id: 'pin-' + (sensor?.id ?? source.circuitId) + '-' + (source.pin??0), disabled: !tools || picking, data: { circuit: source, planItem: circuitItem(source) } });
  const label = [code,name,room.name,...groups.map(g=>g.name),...wallSet?.slots.map(slotTitle)??[],...sockets.map(s=>s.count+' × '+s.label)].join(' · ');
  const style = { ...markerColors(room, sensor ? 'point' : 'circuit'), left: `${pos.x * 100}%`, top: `${pos.y * 100}%`,
    opacity: drag.isDragging ? .4 : 1 };
  const icon = sensor ? isRoomSensor(sensor.kind) ? homeCatalog[sensor.kind].icon : detectorKinds[sensor.kind].icon : circuitIcon(source);
  const content = <>{wallSet ? <FrameMini set={wallSet}/> : sockets.length ? <SocketSymbols symbols={sockets}/> : light!==undefined ?
    <svg data-light={light===null?'ceiling':'sconce'} aria-hidden="true" viewBox="1.5 1.5 21 21" width="14" height="14"
      stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" style={{transform:'rotate('+(light??0)+'deg)'}}>
      <path d={lightSymbol(light!==null)}/>
    </svg> : <Icon name={icon} size={14}/>}<span className="pin-code">{code}</span>
    {selected && <span className="dali-check" aria-hidden="true">✓</span>}
    {source.control === 'Floorbox' && <FloorboxInfo/>}</>;
  if (!tools) return <span className="circuit-pin" data-scope={source.scope} data-circuit-id={source.circuitId} data-pin={source.pin} data-home-id={sensor?.id}
    data-affected={effect ? true : undefined} style={style} role="img" aria-label={effect ? label + ' · ' + effect : label}>{content}</span>;
  return <button type="button" className="circuit-pin" data-scope={source.scope} ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    data-circuit-id={source.circuitId} data-pin={source.pin} data-home-id={sensor?.id} title={label + ' · ' + nudgeHint} aria-label={label}
    aria-disabled={undefined} data-dali-picked={selected || undefined}
    aria-pressed={picking ? !!selected : selected || (sensor ? tools.sensor?.id === sensor.id : tools.item?.id === source.circuitId)} style={style}
    onClick={event => { event.stopPropagation();
      if (picking) { tools.toggleFixture({target:source.circuitId ?? '',pin:source.pin ?? 0}); return; }
      tools.select(source); }}
    onKeyDown={event => {
      if (picking) return;
      const moved = nudgePlacement(pos, event.currentTarget.parentElement!.getBoundingClientRect(), event.key, event.shiftKey);
      if (!moved) return;
      event.stopPropagation();
      event.preventDefault();
      tools.put(source, moved);
    }}>
    {content}
  </button>;
}
