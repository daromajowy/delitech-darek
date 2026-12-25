import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { cm } from './architecture';
import { clickPosition } from './plan-position';
import type { Room } from './model';
import type { Side } from './mounting';
import './wall-picker.css';

type Dimension = {key:string; side?:string; active?:number};
const DimensionContext = createContext<[Dimension | undefined, (next?:Dimension)=>void]>([undefined,()=>{}]);
export const useDimension = () => useContext(DimensionContext);
export function WallPickerProvider({children}: {children: ReactNode}) {
  const [dimension, setDimension] = useState<Dimension>();
  const selection=useMemo<ReturnType<typeof useDimension>>(()=>[dimension,setDimension],[dimension]);
  return <DimensionContext.Provider value={selection}>{children}</DimensionContext.Provider>;
}

export type Edge = {room: Room; side: Side};
export function WallEdges({edges, selected, pair, zoom, width, height, moved, lastPointer, pick}: {
  edges: Edge[]; selected?: Edge; pair?:[number,number]; zoom: number; width: number; height: number;
  lastPointer: () => PointerEvent | null;
  moved: () => boolean; pick: (edge: Edge, offset?: number) => void;
}) {
  return <>{edges.map(edge => {
    const {side, room} = edge;
    if (!side.a || !side.b) return null;
    const x1 = side.a.x*width, y1 = side.a.y*height, x2 = side.b.x*width, y2 = side.b.y*height;
    const label = room.name + ' · ' + side.name + (side.length ? ' · ' + side.length + ' cm' : '');
    const slot = pair?.indexOf(Number(side.id.slice(5))) ?? -1;
    const active = pair ? slot >= 0 : selected?.room.id === room.id && selected.side.id === side.id;
    const ink=slot===1?'#79d3f0':'#c1ef36';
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
        <path d={path} stroke={ink} strokeWidth={4/zoom}/>
        {pair && slot>=0 && <g transform={'translate('+((x1+x2)/2)+' '+((y1+y2)/2)+') scale('+(1/zoom)+')'}>
          <circle r="10" stroke="#1d3217" strokeWidth="1.3" fill={ink}/>
          <text textAnchor="middle" y="4" fontSize="12" fill="#172008">{pair[slot]+1}</text>
        </g>}
        {!pair && Math.hypot(x2-x1,y2-y1)*zoom > 42 && [[x1,y1],[x2,y2]].map(([x,y],i) =>
          <g key={i} transform={'translate('+x+' '+y+') scale('+(1/zoom)+')'}>
            <circle r="9" stroke="#29340a" strokeWidth="1.3" fill="#c1ef36"/>
            <text textAnchor="middle" y="3.5" fontSize="11" fill="#172008">{i?'B':'A'}</text>
          </g>)}
      </g>
    </g>;
  })}</>;
}
