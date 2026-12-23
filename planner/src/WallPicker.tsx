import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { cm } from './architecture';
import { clickPosition } from './plan-position';
import type { Room } from './model';
import type { Side } from './mounting';
import './wall-picker.css';

type Target = { roomId: string; selected: string; sides: Side[]; pick: (id: string, offset?: number) => void };
type Dimension = {key:string; side?:string};
const DimensionContext = createContext<[Dimension | undefined, (next?:Dimension)=>void]>([undefined,()=>{}]);
export const useDimension = () => useContext(DimensionContext);
const Editor = createContext<Target | undefined>(undefined);
const Register = createContext<((editor?: Target) => void) | null>(null);

// The board reads the current destination. Only the visible editor can receive
// a selection, and picking an edge never edits a device until the user applies it.
export function WallPickerProvider({children}: {children: ReactNode}) {
  const [editor, register] = useState<Target>();
  const [dimension, setDimension] = useState<Dimension>();
  // Registration of a mounting form must not invalidate its enclosing project flow.
  const selection=useMemo<ReturnType<typeof useDimension>>(()=>[dimension,setDimension],[dimension]);
  return <Register.Provider value={register}><DimensionContext.Provider value={selection}>
    <Editor.Provider value={editor}>{children}</Editor.Provider>
  </DimensionContext.Provider></Register.Provider>;
}
export const useWallEditor = () => useContext(Editor);

export function useWallTarget(target: Target) {
  const register = useContext(Register);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current?.closest('details');
    if (!register || !panel || panel.closest('[hidden]') || !target.sides.some(s => s.a && s.b)) return;
    register({...target, pick(id, offset) {
      panel.open = true;
      target.pick(id,offset);
      requestAnimationFrame(() => panel.scrollIntoView({block: 'nearest', inline: 'nearest'}));
    }});
    return () => register();
  }, [register, target]);
  return ref;
}

export type Edge = {room: Room; side: Side};
export function WallEdges({edges, selected, zoom, width, height, moved, lastPointer, pick}: {
  edges: Edge[]; selected?: Edge; zoom: number; width: number; height: number;
  lastPointer: () => PointerEvent | null;
  moved: () => boolean; pick: (edge: Edge, offset?: number) => void;
}) {
  return <>{edges.map(edge => {
    const {side, room} = edge;
    if (!side.a || !side.b) return null;
    const x1 = side.a.x*width, y1 = side.a.y*height, x2 = side.b.x*width, y2 = side.b.y*height;
    const label = room.name + ' · ' + side.name + (side.length ? ' · ' + side.length + ' cm' : '');
    const active = selected?.room.id === room.id && selected.side.id === side.id;
    const path = 'M'+x1+' '+y1+'L'+x2+' '+y2;
    return <g key={room.id + '/' + side.id} className="wall-edge" data-room-id={room.id} data-wall-id={side.wall?.id} data-active={active}>
      <path d={path} className="wall-hit" role="button" aria-label={label} aria-pressed={active} tabIndex={0}
        strokeWidth={16 / zoom} fill="none" stroke="transparent"
        onClick={e => {
          e.stopPropagation();
          if (!e.detail) return pick(edge);
          if (moved()) return;
          const rect = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
          const p = clickPosition(e.nativeEvent, lastPointer());
          const x = (p.x-rect.left)*width/rect.width - x1;
          const y = (p.y-rect.top)*height/rect.height - y1;
          const dx = x2-x1, dy = y2-y1;
          const t = Math.max(0, Math.min(1, (x*dx+y*dy)/(dx*dx+dy*dy)));
          pick(edge, cm(side.length*t));
        }}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(edge); }
        }}><title>{label}</title></path>
      <g className="wall-highlight" aria-hidden="true">
        <path d={path} stroke="#24310a" strokeWidth={7/zoom}/>
        <path d={path} stroke="#c1ef36" strokeWidth={4/zoom}/>
        {Math.hypot(x2-x1,y2-y1)*zoom > 42 && [[x1,y1],[x2,y2]].map(([x,y],i) =>
          <g key={i} transform={'translate('+x+' '+y+') scale('+(1/zoom)+')'}>
            <circle r="9" stroke="#29340a" strokeWidth="1.3" fill="#c1ef36"/>
            <text textAnchor="middle" y="3.5" fontSize="11" fill="#172008">{i?'B':'A'}</text>
          </g>)}
      </g>
    </g>;
  })}</>;
}
