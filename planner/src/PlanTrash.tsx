import { useRef, useState, type RefObject } from 'react';
import { useDndMonitor, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { Icon } from './components';
import { dragPosition } from './plan-position';
import { findPlanItem, requestRemoval, type PlanItem } from './plan-removal';
import { samePlan } from './floors';
import type { FloorPlan, Project } from './model';

export function usePlanTrash(project: Project, edit: (fn: (p:Project) => void) => void,
  pointer: RefObject<{last: PointerEvent | null}>, plan: FloorPlan, selected?: PlanItem) {
  const button = useRef<HTMLButtonElement>(null);
  const [dragging,setDragging] = useState(false);
  const [over,setOver] = useState(false);
  const item = selected && findPlanItem(project,selected);
  const clickable = item && samePlan(item.placement,plan);
  const hint = clickable ? 'Usuń z projektu · ' + item.name : 'Przeciągnij tu obwód lub punkt z rzutu, aby usunąć go z projektu';

  // Use the release position, not the last hover or the rectangle of a drag overlay.
  function hit(event: DragMoveEvent | DragEndEvent) {
    if (!button.current || !event.active.data.current?.planItem) return false;
    const {x,y} = dragPosition(event.activatorEvent as PointerEvent,event.delta,pointer.current.last);
    return Number.isFinite(x) && Number.isFinite(y) && button.current.contains(document.elementFromPoint(x,y));
  }
  function reset() { setOver(false); setDragging(false); }
  useDndMonitor({
    onDragStart(event) { setDragging(!!event.active.data.current?.planItem); },
    onDragMove(event) { setOver(hit(event)); },
    onDragCancel: reset,
    onDragEnd: reset,
  });
  function drop(event: DragEndEvent) {
    if (!hit(event)) return false;
    const target: PlanItem = event.active.data.current!.planItem;
    if (samePlan(findPlanItem(project,target)?.placement,plan)) requestRemoval(project,target,edit);
    // A cancelled deletion must not fall through to a normal move.
    return true;
  }
  return {drop, button: <button type="button" className="plan-trash" ref={button} title={hint} aria-label={hint}
    data-dragging={dragging} data-over={over} aria-disabled={!clickable && !dragging}
    onClick={() => { if (!dragging && clickable && selected) requestRemoval(project,selected,edit); }}>
    <Icon name="Trash2" size={19}/>
  </button>};
}
