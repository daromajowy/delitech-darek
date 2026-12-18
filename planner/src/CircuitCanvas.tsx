import { useEffect, useRef, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { DragOverlay, useDndMonitor, useDraggable, type DragMoveEvent } from '@dnd-kit/core';
import { Icon } from './components';
import { categoryLabels, resolveCircuitDrop, type CircuitSource } from './circuit-plan';
import { categoryIcon, normalizedDrop, type Circuit, type FloorPlan, type Placement, type Room } from './model';
import { roomLabelPosition } from './room-geometry';
import type { CircuitTools } from './useCircuitTools';

export function CircuitOverlay({ tools, rooms }: { tools: CircuitTools; rooms: Room[] }) {
  const { drag, hover } = tools;
  const target = rooms.find(r => r.id === hover);
  const item = drag && rooms.find(r => r.id === drag.roomId)?.circuits.find(c => c.id === drag.circuitId);
  return createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
    {drag && <div className="circuit-ghost" data-valid={!!target}>
      <Icon name={categoryIcon[drag.kind]} size={18}/>{target?.name || item?.name || categoryLabels[drag.kind]}
    </div>}
  </DragOverlay>, document.body);
}

export function useCircuitDrop(tools: CircuitTools | undefined, rooms: Room[], plan: FloorPlan,
  sheet: RefObject<HTMLDivElement | null>, ready: boolean) {
  // dnd-kit includes scroll compensation for the source sidebar in event.delta.
  // Drop coordinates must stay relative to the viewport even when that panel scrolls.
  const pointer = useRef<PointerEvent | null>(null);
  const enabled = !!tools;
  useEffect(() => {
    if (!enabled) return;
    const track = (event: PointerEvent) => { if (event.isPrimary && (event.buttons === 1 || event.type === 'pointerup')) pointer.current = event; };
    window.addEventListener('pointermove', track, true);
    window.addEventListener('pointerup', track, true);
    return () => {
      window.removeEventListener('pointermove', track, true);
      window.removeEventListener('pointerup', track, true);
      pointer.current = null;
    };
  }, [enabled]);

  function target(event: DragMoveEvent) {
    const origin = event.activatorEvent as PointerEvent;
    const last = pointer.current;
    const usePointer = last && last.pointerId === origin.pointerId && last.timeStamp >= origin.timeStamp;
    const x = usePointer ? last.clientX : origin.clientX + event.delta.x;
    const y = usePointer ? last.clientY : origin.clientY + event.delta.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const el = document.elementFromPoint(x, y);
    const roomId = el?.closest<HTMLElement>('[data-drop-room]')?.dataset.dropRoom;
    if (roomId) return roomId;
    if (!ready || !sheet.current || !sheet.current.contains(el)) return;
    const position = normalizedDrop(x, y, sheet.current.getBoundingClientRect());
    if (position) return { ...plan, ...position };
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
      const result = to ? resolveCircuitDrop(rooms, source, to) : undefined;
      tools.setHover(result && 'room' in result ? result.room.id : '');
    },
    onDragCancel() { tools?.cancel(); },
    onDragEnd(event) {
      const source = event.active.data.current?.circuit;
      if (!tools || !source) return;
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
    if (position) tools.put(tools.current, { ...plan, ...position });
  }

  function placeByKeyboard() {
    if (!tools?.placing || !tools.current || !ready) return;
    const area = rooms.find(r => r.id === tools.current?.roomId)?.planArea;
    const pos = area ? roomLabelPosition(area) : { x: .5, y: .5 };
    tools.put(tools.current, { ...plan, ...pos });
  }

  return { placeAt, placeByKeyboard };
}

export function CircuitPin({ circuit, room, tools, scale }: {
  circuit: Circuit & { placement: Placement }; room: Room; tools: CircuitTools; scale: number;
}) {
  const source = { roomId: room.id, circuitId: circuit.id, kind: circuit.kind };
  const drag = useDraggable({ id: 'pin-' + circuit.id, data: { circuit: source } });
  const pos = circuit.placement;
  const label = `${tools.codes.get(circuit.id)} · ${circuit.name} · ${room.name}`;
  return <button type="button" className="circuit-pin" ref={drag.setNodeRef} {...drag.attributes} {...drag.listeners}
    data-circuit-id={circuit.id} title={label} aria-label={label} aria-pressed={tools.item?.id === circuit.id}
    style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: `translate(-50%, -50%) scale(${1 / scale})`, opacity: drag.isDragging ? .4 : 1 }}
    onClick={event => { event.stopPropagation(); tools.select(source); }}
    onKeyDown={event => {
      const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!delta) return;
      event.stopPropagation();
      event.preventDefault();
      const step = event.shiftKey ? .01 : .002;
      tools.put(source, { ...pos, x: pos.x + delta[0] * step, y: pos.y + delta[1] * step });
    }}>
    <Icon name={categoryIcon[circuit.kind]} size={14}/><span>{tools.codes.get(circuit.id)}</span>
  </button>;
}
