import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';
import { cm, type Edit, type Sheet } from './architecture';
import { uid, type Project } from './model';
import type { Edge } from './WallPicker';
import type { Side } from './mounting';
import { commitWall, foot, isLine, segment, segmentError, segmentSpan, wallBase, type End } from './wall-geometry';

type Props = {
  edge: Edge; sheet: Sheet; project: Project; edit: Edit; close: () => void; show: (id:string) => void;
  svg: SVGSVGElement | null; zoom:number; saved:(side:Side)=>void;
};
export function WallStrip({edge,sheet,project,edit,close,show,svg,zoom,saved}:Props) {
  const {room,side}=edge, previous=side.wall;
  const source=wallBase(project,room,{...side,a:side.a!,b:side.b!},sheet);
  const base=isLine(side) && segmentSpan(source,side,sheet)?.reversed ? {...source,a:source.b,b:source.a} : source;
  const span=isLine(side) && segmentSpan(base,side,sheet);
  const initial=base.length || (span && previous ? cm(previous.length/(span.end-span.start)) : 0);
  const [editing,change]=useState(!previous);
  const [name, rename]=useState(side.name);
  const [total, setTotal]=useState(String(initial||''));
  const [length, resize]=useState(String(side.length || ''));
  const [height,setHeight]=useState(String(previous?.height ?? project.architecture?.walls.find(w=>w.roomId===room.id)?.height ?? 270));
  const [start,shift]=useState(String(span?cm(span.start*initial):0));
  const [from,choose]=useState<End>('A');
  const [partial,split]=useState(!!previous && !!span && span.end-span.start<.99999);
  const full=Number(total), extent=partial?full:Number(length);
  const axis=segment(base,extent,partial?Number(start):0,Number(length),from);
  const issue=full>0 && Number(length)>full ? 'Ściana jest dłuższa od granicy.' : axis ? segmentError(project,room,base,axis,sheet,previous,Number(length),Number(height)) :
    partial ? 'Długość i odsunięcie muszą mieścić się na granicy.' : '';
  const ok=axis && !issue && Number(length)<=100000 && Number(height)>=.1 && Number(height)<=10000;
  function save() {
    if (!ok || !axis || !editing) return;
    const wall={...previous,id:previous?.id??uid(),roomId:room.id,name:name.trim()||side.name,
      length:cm(Number(length)),height:Number(height),axis:{...sheet,...axis}};
    edit(p=>{commitWall(p,room.id,base,sheet,wall);});
    saved({id:wall.id,name:wall.name,length:wall.length,wall,...axis});
    change(false);
  }
  function drag(e:React.PointerEvent<SVGCircleElement>,end:End) {
    if (!svg || !axis || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const rect=svg.getBoundingClientRect();
    const hit=foot(base,{x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height},rect);
    const v=cm(hit.t*full);
    const lo=from==='A'?Number(start):cm(full-Number(start)-Number(length));
    const a=end==='A'?Math.min(v,cm(lo+Number(length)-.1)):lo;
    const b=end==='B'?Math.max(v,cm(lo+.1)):cm(lo+Number(length));
    shift(String(from==='A'?a:cm(full-b))); resize(String(cm(b-a)));
  }
  return <div className="measure-strip wall-strip" role="group" aria-label="Wybrana ściana"
    onKeyDown={e=>{
      if(e.key==='Escape'){ e.stopPropagation(); close(); }
      if(e.key==='Enter' && e.target instanceof HTMLInputElement){ e.preventDefault(); save(); }
    }}>
    <strong><Icon name="Ruler" size={15}/>{room.name}</strong>
    {!editing ? <>
      <span>{side.name} · {side.length} × {previous?.height} cm</span>
      <button className="outline" type="button" onClick={()=>change(true)}>Edytuj odcinek</button>
      <button type="button" className="primary" onClick={()=>show(side.id)}>Pokaż rozwinięcie</button>
    </> : <>
      <input aria-label="Nazwa ściany" maxLength={90} value={name} onChange={e=>rename(e.target.value)}/>
      <button type="button" className="outline" aria-pressed={partial} onClick={()=>{
        split(!partial);shift('0');
        if(!total && length) setTotal(length);
        resize(partial ? String(full||'') : String(cm((full||Number(length))/2)||''));
      }}>Część granicy</button>
      {partial && <>
        {!base.length && <label>Cała granica (cm)<input type="number" value={total} onChange={e=>setTotal(e.target.value)}/></label>}
        <div className="cad-end" role="group" aria-label="Początek odcinka">
          {(['A','B'] as const).map(end=><button type="button" key={end} aria-pressed={end===from} onClick={()=>choose(end)}>Od {end}</button>)}
        </div>
        <label>Odsunięcie (cm)<input type="number" min={0} step={.1} value={start} onChange={e=>shift(e.target.value)}/></label>
      </>}
      <label>Długość (cm)<input type="number" step={.1} min={.1} max={full||100000} value={length} onChange={e=>{
        if(!partial && full>0 && Number(e.target.value)<full) split(true);
        resize(e.target.value);
      }}/></label>
      <label>Wysokość (cm)<input type="number" step={.1} min={.1} max={10000} value={height} onChange={e=>setHeight(e.target.value)}/></label>
      <button type="button" className="primary" disabled={!ok} onClick={save}>{previous?'Zapisz odcinek':'Utwórz ścianę'}</button>
      {issue ? <small role="alert">{issue}</small> : partial ? <small>Przeciągnij końce na rzucie · granica {full} cm</small>
        : !side.length && <small>Wpisz długość lub ustaw skalę rzutu.</small>}
      {partial && svg && axis && createPortal(<g className="segment-preview">
        <line x1={axis.a.x*sheet.width} y1={axis.a.y*sheet.height} x2={axis.b.x*sheet.width} y2={axis.b.y*sheet.height}
          stroke={issue?'#df8444':'#48d7d1'} strokeWidth={5/zoom}/>
        {[axis.a,axis.b].map((v,i)=><circle key={i} className="segment-grip" cx={v.x*sheet.width} cy={v.y*sheet.height} r={8/zoom}
          strokeWidth={2/zoom} onPointerDown={e=>{ e.stopPropagation(); e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={e=>drag(e,i?'B':'A')} onClick={e=>e.stopPropagation()}><title>{i?'Koniec':'Początek'} odcinka</title></circle>)}
      </g>,svg)}
    </>}
    <button className="tool" aria-label="Zamknij wybór ściany" type="button" onClick={close}><Icon name="X" size={16}/></button>
  </div>;
}
