import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

type Anchor = {x:number; y:number; clientX:number; clientY:number};

// Use a native wheel listener: React's passive wheel handler cannot prevent
// the outer workspace from scrolling while changing the drawing scale.
export function useDrawingZoom(viewport: RefObject<HTMLDivElement | null>, key: string, aiming: boolean) {
  const board = useRef<HTMLDivElement>(null);
  const anchor = useRef<Anchor | null>(null);
  const [zoom,setZoom] = useState(1);
  const change = useCallback((factor: number, event?: WheelEvent) => {
    const node=board.current, view=viewport.current;
    if (!node || !view) return;
    const rect=node.getBoundingClientRect(), box=view.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const clientX=event?.clientX ?? box.left+view.clientWidth/2;
    const clientY=event?.clientY ?? box.top+view.clientHeight/2;
    anchor.current={
      x:(clientX-rect.left)/rect.width, y:(clientY-rect.top)/rect.height, clientX,clientY,
    };
    setZoom(previous => Math.max(1,Math.min(8,previous*factor)));
  },[viewport]);

  useLayoutEffect(() => {
    anchor.current=null;
    setZoom(1);
    viewport.current?.scrollTo(0,0);
  },[key,viewport]);
  useLayoutEffect(() => {
    const pin=anchor.current, view=viewport.current, rect=board.current?.getBoundingClientRect();
    if (!view || !rect || !pin) return;
    anchor.current=null;
    if (zoom===1) view.scrollTo(0,0);
    else view.scrollBy(rect.left+rect.width*pin.x-pin.clientX,rect.top+rect.height*pin.y-pin.clientY);
  },[zoom,viewport]);
  useLayoutEffect(() => {
    const view=viewport.current;
    if (!view) return;
    const wheel=(e:WheelEvent) => {
      if (!board.current || !e.deltaY || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const pixels=e.deltaY * (e.deltaMode===1 ? 18 : e.deltaMode===2 ? view.clientHeight : 1);
      change(Math.exp(-Math.max(-240,Math.min(240,pixels))*.002),e);
    };
    view.addEventListener('wheel',wheel,{passive:false});
    return () => view.removeEventListener('wheel',wheel);
  },[change,viewport]);

  useLayoutEffect(() => {
    const view=viewport.current;
    if (!view || aiming || zoom===1) return;
    let drag: {id:number; x:number; y:number; left:number; top:number} | undefined;
    const start=(e:PointerEvent) => {
      if (e.pointerType==='touch' || e.button!==0 || !e.isPrimary || (e.target as Element).closest('button')) return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:view.scrollLeft,top:view.scrollTop};
      view.setPointerCapture(e.pointerId);
    };
    const move=(e:PointerEvent) => {
      if (drag?.id===e.pointerId) view.scrollTo(drag.left+drag.x-e.clientX,drag.top+drag.y-e.clientY);
    };
    const end=() => {drag=undefined;};
    view.addEventListener('pointerdown',start);
    view.addEventListener('pointermove',move);
    view.addEventListener('lostpointercapture',end);
    return () => {
      view.removeEventListener('pointerdown',start);
      view.removeEventListener('pointermove',move);
      view.removeEventListener('lostpointercapture',end);
      if (drag && view.hasPointerCapture(drag.id)) view.releasePointerCapture(drag.id);
    };
  },[viewport,aiming,zoom]);
  return {board,zoom,change};
}
