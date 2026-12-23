import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { normalizedDrop, type PlanVertex } from './model';
import { roomCursor, type RoomCursor } from './room-snap';
import type { FindLines } from './snap-lines';
import './plan-sight.css';

type Tracker = { last: PointerEvent | null; refresh?: () => void };

export function usePlanPointer(enabled: boolean) {
  const pointer = useRef<Tracker>({ last: null });
  useLayoutEffect(() => {
    if (!enabled) return;
    const tracker = pointer.current;
    const update = (event: PointerEvent) => {
      if (!event.isPrimary) return;
      tracker.last = event;
      tracker.refresh?.();
    };
    const reset = () => { tracker.last = null; tracker.refresh?.(); };
    const leave = (event: PointerEvent) => {
      // A tap sends pointerout before its compatibility click. Keep the precise
      // release sample, even though its on-screen sight is already hidden.
      if (event.pointerType === 'touch' && tracker.last?.type === 'pointerup') return;
      if (!event.relatedTarget) reset();
    };
    window.addEventListener('pointerdown', update, true);
    window.addEventListener('pointermove', update, true);
    window.addEventListener('pointerup', update, true);
    window.addEventListener('pointercancel', reset, true);
    window.addEventListener('pointerout', leave, true);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('pointerdown', update, true);
      window.removeEventListener('pointermove', update, true);
      window.removeEventListener('pointerup', update, true);
      window.removeEventListener('pointercancel', reset, true);
      window.removeEventListener('pointerout', leave, true);
      window.removeEventListener('blur', reset);
      tracker.last = null;
    };
  }, [enabled]);
  return pointer;
}

// Only the overlay updates on pointer movement, even on a plan with hundreds of markers.
export function PlanSight({ pointer, sheet, width, height, scale, vertices, corner, anchors, findLines, invalid, measuring, device }: {
  device?:(p:PlanVertex)=>RoomCursor|undefined;
  pointer: RefObject<Tracker>; sheet: RefObject<HTMLDivElement | null>;
  width: number; height: number; scale: number; vertices: PlanVertex[]; corner: PlanVertex | null; anchors?: PlanVertex[]; findLines?: FindLines; invalid: boolean; measuring?: boolean;
}) {
  const [cursor, setCursor] = useState<(PlanVertex & Omit<RoomCursor,"point">) | null>(null);
  useLayoutEffect(() => {
    const tracker = pointer.current;
    let sample = tracker.last;
    let free = sample?.altKey ?? false;
    const refresh = () => {
      const event = tracker.last, node = sheet.current;
      if (!node || !event || (event.type === 'pointerup' && event.pointerType === 'touch') ||
          !node.contains(document.elementFromPoint(event.clientX, event.clientY))) {
        setCursor(null);
        return;
      }
      const rect = node.getBoundingClientRect();
      const p = normalizedDrop(event.clientX, event.clientY, rect);
      if (!p) { setCursor(null); return; }
      const result = (!free && device?.(p)) || roomCursor(p,vertices,rect,event.pointerType==='touch',free ? undefined : anchors,findLines,measuring);
      setCursor({...result.point,closing:result.closing,hint:result.hint,guides:result.guides});
    };
    tracker.refresh = () => {
      // Auto-pan reprojects the same pointer sample. Preserve any Alt change
      // since that sample until a new pointer event supplies the modifier state.
      if (sample !== tracker.last) {
        sample=tracker.last;
        free=sample?.altKey ?? false;
      }
      refresh();
    };
    const modifier = (e:KeyboardEvent) => { if (e.key==='Alt') {free=e.altKey;refresh();} };
    window.addEventListener('keydown',modifier,true);
    window.addEventListener('keyup',modifier,true);
    refresh();
    window.addEventListener('scroll', refresh, true);
    return () => {
      delete tracker.refresh;
      window.removeEventListener('scroll',refresh,true);
      window.removeEventListener('keydown',modifier,true);
      window.removeEventListener('keyup',modifier,true);
    };
  }, [pointer, sheet, scale, width, height, vertices, anchors, findLines, measuring, device]);

  const fixed = corner ? [corner] : vertices;
  const draft = corner && cursor
    ? [corner, { x: cursor.x, y: corner.y }, cursor, { x: corner.x, y: cursor.y }]
    : cursor && !cursor.closing ? [...vertices, cursor] : vertices;
  return <svg className="plan-sight" aria-hidden="true" width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
    {draft.length > 1 && <polygon className={`room-draft ${invalid ? 'invalid' : ''}`}
      points={draft.map(p => `${p.x * width},${p.y * height}`).join(' ')} vectorEffect="non-scaling-stroke"/>}
    {cursor?.guides?.map(({a,b},i)=><line key={'guide'+i} className="snap-line"
      x1={a.x*width} y1={a.y*height} x2={b.x*width} y2={b.y*height} vectorEffect="non-scaling-stroke"/>)}
    {fixed.map((v, i) => <circle key={i} className={`room-vertex ${i === 0 ? 'first' : ''}`}
      cx={v.x * width} cy={v.y * height} r={(i === 0 && !corner ? 5 : 3) / scale} vectorEffect="non-scaling-stroke"/>)}
    {cursor && <g className="plan-crosshair" transform={`translate(${cursor.x * width} ${cursor.y * height}) scale(${1 / scale})`}>
      <path className="sight-guides" d={`M-20 0H${-width * scale} M20 0H${width * scale} M0 -20V${-height * scale} M0 20V${height * scale}`}/>
      <path className="sight-edge" d="M-17 0H-3 M3 0H17 M0 -17V-3 M0 3V17"/>
      <path d="M-17 0H-3 M3 0H17 M0 -17V-3 M0 3V17"/>
      {cursor.hint && <g className="snap-hint" transform={`translate(${(1-cursor.x)*width*scale<110 ? -94 : 18} ${cursor.y*height*scale<42 ? 18 : -36})`}>
        <rect width="76" height="21" rx="5"/><text x="38" y="14" textAnchor="middle">{cursor.hint}</text>
      </g>}
      <circle className="sight-centre"  r="1.25"/>
      {cursor.closing && vertices.length >= 3 && <circle r="10" className="sight-close" cx={(vertices[0].x - cursor.x) * width * scale} cy={(vertices[0].y - cursor.y) * height * scale}/>}
    </g>}
  </svg>;
}
