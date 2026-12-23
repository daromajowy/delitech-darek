import { useLayoutEffect, useState, type RefObject } from 'react';
import { wallPosition, type Wall } from './architecture';

type Box = RefObject<HTMLDivElement | null>;
type Guide = { x: number; y: number; w:number; h:number; left: number; top: number; right: number; bottom: number };
const format = (n: number) => n.toLocaleString('pl-PL') + ' cm';
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

// Keep the text inside the visible part of a zoomed elevation. Only the
// overlay rerenders as the pointer moves, even on a wall with many devices.
export function WallGuides({wall, board, viewport, width, height}: {
  wall: Wall; board: Box; viewport: Box; width: number; height: number;
}) {
  const [cursor, set] = useState<Guide>();
  useLayoutEffect(() => {
    const node=board.current, view=viewport.current;
    if (!node || !view) return;
    let last: PointerEvent | undefined;
    function refresh() {
      if (!node || !view || !last) return;
      const rect=node.getBoundingClientRect(), box=view.getBoundingClientRect();
      const x=last.clientX-rect.left, y=last.clientY-rect.top;
      if (x<0 || y<0 || x>rect.width || y>rect.height) return set(undefined);
      const left=Math.max(0,box.left-rect.left), top=Math.max(0,box.top-rect.top);
      const right=Math.min(rect.width,box.left+view.clientWidth-rect.left);
      const bottom=Math.min(rect.height,box.top+view.clientHeight-rect.top);
      set({x,y,w:rect.width,h:rect.height,left,top,right,bottom});
    }
    const move=(e: PointerEvent) => { if (e.isPrimary) { last=e; refresh(); } };
    const hide=() => { last=undefined; set(undefined); };
    node.addEventListener('pointermove',move);
    node.addEventListener('pointerleave',hide);
    node.addEventListener('pointercancel',hide);
    window.addEventListener('blur',hide);
    window.addEventListener('scroll',refresh,true);
    return () => {
      node.removeEventListener('pointermove',move);
      node.removeEventListener('pointerleave',hide);
      node.removeEventListener('pointercancel',hide);
      window.removeEventListener('blur',hide);
      window.removeEventListener('scroll',refresh,true);
    };
  },[board,viewport,wall.id]);
  if (!cursor || !width || !height) return null;
  const {x,y,left,top,right,bottom}=cursor;
  const {offset,fromB,height:h}=wallPosition(wall,{x:x/cursor.w,y:y/cursor.h});
  const labelY=clamp(y-top>40 ? y-16 : y+16,top+13,bottom-13);
  const stack=right-left<305 || bottom-top<115;
  const midY=clamp((y+bottom)/2,top+13,bottom-13);
  const hY=Math.abs(midY-labelY)>=26 ? midY : labelY+(labelY-top>44?-29:29);
  const hX=clamp(x+(right-x>118?58:-58),left+50,right-50);
  return <div className="wall-sight" aria-hidden="true">
    <svg width="100%" height="100%">
      <path d={'M0 '+y+'H'+width+' M'+x+' '+y+'V'+height}/>
      <path className="wall-extension" d={'M'+x+' 0V'+y}/>
      <circle cx={x} cy={y} r={4}/>
    </svg>
    {stack ? <span style={{left:(left+right)/2,top:labelY}}>A {format(offset)} · B {format(fromB)} · H {format(h)}</span> : <>
      <span style={{left:clamp((left+x)/2,left+52,right-160),top:labelY}}>A {format(offset)}</span>
      <span style={{left:clamp((x+right)/2,left+160,right-52),top:labelY}}>B {format(fromB)}</span>
      <span style={{left:hX,top:hY}}>H {format(h)}</span>
    </>}
  </div>;
}
