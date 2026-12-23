import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './components';
import { cm, type Edit, type Sheet } from './architecture';
import { clickPosition } from './plan-position';
import { uid, type Project, type Room } from './model';
import { saveSide, type Side } from './mounting';
import './wall-picker.css';

type Target = { roomId: string; selected: string; sides: Side[]; pick: (id: string, offset?: number) => void };
const Editor = createContext<Target | undefined>(undefined);
const Register = createContext<((editor?: Target) => void) | null>(null);

// The board reads the current destination. Only the visible editor can receive
// a selection, and picking an edge never edits a device until the user applies it.
export function WallPickerProvider({children}: {children: ReactNode}) {
  const [editor, register] = useState<Target>();
  return <Register.Provider value={register}><Editor.Provider value={editor}>{children}</Editor.Provider></Register.Provider>;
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

export function WallStrip({edge, sheet, project, edit, close, show}: {
  edge: Edge; sheet: Sheet; project: Project; edit: Edit; close: () => void; show: (id:string) => void;
}) {
  const {room,side} = edge;
  const [name, rename] = useState(side.name);
  const [length, resize] = useState(String(side.length || ''));
  const [height, setHeight] = useState(String(project.architecture?.walls.find(w => w.roomId === room.id)?.height ?? 270));
  const ok = Number(length)>=.1 && Number(length)<=100000 && Number(height)>=.1 && Number(height)<=10000;
  function save() {
    if (!ok || side.wall) return;
    const input = { id: uid(), name, height: Number(height), length: Number(length) };
    edit(p => { saveSide(p,room.id,side,sheet,input); });
  }
  return <div className="measure-strip wall-strip" role="group" aria-label="Wybrana ściana"
    onKeyDown={e => {
      if (e.key==='Escape') { e.stopPropagation(); close(); }
      if (e.key==='Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); save(); }
    }}>
    <strong><Icon name="Ruler" size={15}/>{room.name}</strong>
    {side.wall ? <>
      <span>{side.name} · {side.length} × {side.wall.height} cm</span>
      <button type="button" className="primary" onClick={()=>show(side.id)}>Pokaż rozwinięcie</button>
    </> : <>
      <input aria-label="Nazwa ściany" maxLength={90} value={name} onChange={e=>rename(e.target.value)}/>
      <label>Długość (cm)<input type="number" step={0.1} min={0.1} max={100000} value={length} onChange={e=>resize(e.target.value)}/></label>
      <label>Wysokość (cm)<input type="number" step={0.1} min={0.1} max={10000} value={height} onChange={e=>setHeight(e.target.value)}/></label>
      <button type="button" className="primary" disabled={!ok} onClick={save}>Utwórz ścianę</button>
      {!side.length && <small>Wpisz długość lub ustaw skalę rzutu.</small>}
    </>}
    <button className="tool" aria-label="Zamknij wybór ściany" type="button" onClick={close}><Icon name="X" size={16}/></button>
  </div>;
}
