import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';
import { cm, interpolate, mount, type Edit, type Item, type Sheet } from './architecture';
import { useDimension } from './WallPicker';
import { dimensionPoint, foot, fromEnd, measuredLine, type End, type Line } from './wall-geometry';
import type { Project } from './model';

type Shape = {line:Line; from:End; offset:number};
type Drawing = {sheet:Sheet; zoom:number};

function Arrows({line,from,offset,sheet,zoom,row,lane=0,preview=false,height=row.height}:Shape & Drawing & {row:Item;lane?:number;preview?:boolean;height?:number|null}) {
  const [,select]=useDimension();
  const origin=from==='B'?line.b:line.a;
  const point=interpolate(line.a,line.b,offset/line.length);
  const x=origin.x*sheet.width, y=origin.y*sheet.height;
  const dx=(line.b.x-line.a.x)*sheet.width, dy=(line.b.y-line.a.y)*sheet.height;
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  const distance=fromEnd(line.length,offset,from);
  const span=Math.hypot((point.x*sheet.width-x),(point.y*sheet.height-y))*zoom*(from==='A'?1:-1);
  const inlineHeight=height!=null && Math.abs(span)<65;
  const label=distance.toLocaleString('pl-PL',{maximumFractionDigits:1})+' cm'+(inlineHeight?' · h='+height:'');
  const w=Math.max(50,label.length*6.6+14), direction=span>=0?1:-1;
  const h=36+lane*34;
  const mid=Math.abs(span)>w+16 ? span/2 : span+direction*(w/2+12);
  const left=Math.min(0,span,mid), right=Math.max(0,span,mid);
  const open=()=>select({key:row.key,side:line.id});
  return <g className="cad-distance" data-preview={preview} transform={'translate('+x+' '+y+') rotate('+angle+') scale('+1/zoom+')'}>
    {preview && <circle cx={span} cy={0} r={4.5} fill="currentColor" stroke="var(--surface)" strokeWidth={1.5}/>}
    <path d={'M0 0V'+(h+5)+' M'+span+' 0V'+(h+5)+' M'+left+' '+h+'H'+right} fill="none" stroke="currentColor" strokeWidth="1.15"/>
    <path d={'M0 '+h+'l'+(6*direction)+' -3v6z M'+span+' '+h+'l'+(-6*direction)+' -3v6z'} fill="currentColor"/>
    <g className="cad-value" transform={'translate('+mid+' '+h+') rotate('+(angle>90||angle<=-90?180:0)+')'}
      role={preview?undefined:'button'} tabIndex={preview?undefined:0} aria-label={'Edytuj wymiar '+row.code+' · od '+from+' · '+label}
      onClick={e=>{e.stopPropagation();open();}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();open();}}}>
      <rect x={-w/2} y="-10" width={w} height="20" rx="4"/>
      <text y="3.7" textAnchor="middle">{label}</text>
      {height!=null && !inlineHeight && <text className="cad-height" textAnchor="middle" y="21">h={height}</text>}
      <title>{row.code} · od {from} · kliknij, aby zmienić</title>
    </g>
  </g>;
}

export function Dimensions({project,rows,sheet,zoom,skip}:{project:Project;rows:Item[];skip?:string}&Drawing) {
  const lanes=new Map<string,number>();
  return <>{rows.filter(row=>row.key!==skip && row.d.boundary && row.d.dimension).map(row=>{
    const ref=measuredLine(project,row);
    if (!ref) return null;
    const group=row.room.id+'/'+ref.line.id;
    const lane=lanes.get(group)??0;
    lanes.set(group,lane+1);
    return <Arrows key={row.key} {...ref} sheet={sheet} zoom={zoom} row={row} lane={lane}/>;
  })}</>;
}

export function DimensionStrip({edit,row,sheet,zoom,svg,side,sides}:Drawing & {
  edit:Edit;row:Item;svg:SVGSVGElement|null;side?:Line;sides:Line[];
}) {
  const [,select]=useDimension();
  const [from,choose]=useState<End>(row.d.boundary && row.d.dimension || 'A');
  const [input,change]=useState(()=>side ? String(fromEnd(side.length,foot(side,row.pos!,sheet).offset,from)):'');
  const [height,setH]=useState(String(row.height??''));
  const close=()=>select();
  const valid=side && input!=='' && Number(input)>=0 && Number(input)<=side.length &&
    (!height || (Number.isInteger(Number(height)) && Number(height)>=0 && Number(height)<=Math.min(row.pt?500:10000,side.wall?.height??10000)));
  function save() {
    if (!side || !valid) return;
    edit(p=>{dimensionPoint(p,row.key,side.id,from,Number(input),height?Number(height):null);});
    close();
  }
  return <div className="measure-strip point-measure" role="group" aria-label="Wymiar punktu" onKeyDown={e=>{
    if(e.key==='Escape'){ e.stopPropagation(); close(); }
    if(e.key==='Enter' && e.target instanceof HTMLInputElement){e.preventDefault(); save();}
  }}>
    <strong><Icon name="Ruler" size={14}/>{row.code} · {row.name}</strong>
    {side ? <>
      <select aria-label="Granica pomieszczenia" value={side.id} onChange={e=>select({key:row.key,side:e.target.value})}>
        {sides.map(s=><option key={s.id} value={s.id}>{s.name} · {s.length} cm</option>)}
      </select>
      <div className="cad-end">{(['A','B'] as const).map(end=><button type="button" key={end} aria-pressed={from===end}
        onClick={()=>{if(from!==end && input!=='')change(String(cm(side.length-Number(input))));choose(end);}}>Od {end}</button>)}</div>
      <label>Odległość (cm)<input type="number" step={.1} min={0} max={side.length} value={input} onChange={e=>change(e.target.value)}
        onFocus={e=>e.target.select()}/></label>
      <label>H (cm)<input type="number" step={1} min={0} placeholder="—" value={height} onChange={e=>setH(e.target.value)}/></label>
      <button type="button" className="primary" onClick={save} disabled={!valid}>Zastosuj wymiar</button>
      {!valid && <small role="alert">Odległość od 0 do {side.length} cm. Sprawdź też wysokość.</small>}
      {valid && svg && createPortal(<Arrows preview height={height?Number(height):null} line={side} from={from} offset={fromEnd(side.length,Number(input),from)}
        sheet={sheet} zoom={zoom} row={row}/>,svg)}
    </> : <span>W Przestrzeni oznacz obrys pomieszczenia i ustaw skalę tej strony PDF.</span>}
    {row.d.boundary && <button type="button" className="outline" onClick={()=>{
      edit(p=>mount(p,row.key,{dimension:undefined,boundary:undefined,...(row.d.boundary?{offset:undefined,origin:undefined}:{})}));close();
    }}>Usuń wymiar</button>}
    <button className="tool" aria-label="Zamknij wymiar" type="button" onClick={close}><Icon name="X" size={16}/></button>
  </div>;
}
