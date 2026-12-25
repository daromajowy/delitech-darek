import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './components';
import { cm, interpolate, knownScale, mount, type Edit, type Item, type Sheet } from './architecture';
import { WallEdges, useDimension } from './WallPicker';
import { pairRoom, nearestPair, gapFrom, pairedPosition, type EdgePair } from './boundary-pair';
import { closestLine, dimensionPair, dimensionPoint, foot, fromEnd, pairArrows, pointArrows, type ArrowMeasurement, type End, type Line } from './wall-geometry';
import type { Project } from './model';

type Drawing = {sheet:Sheet; zoom:number};

function Arrows({line,from,offset,sheet,zoom,row,lane=0,preview=false,perpendicular,height=row.height}:ArrowMeasurement & Drawing & {row:Item;lane?:number;preview?:boolean;height?:number|null}) {
  const [,select]=useDimension();
  const origin=from==='B'?line.b:line.a;
  const point=interpolate(line.a,line.b,offset/line.length);
  const x=origin.x*sheet.width, y=origin.y*sheet.height;
  const dx=(line.b.x-line.a.x)*sheet.width, dy=(line.b.y-line.a.y)*sheet.height;
  const angle=Math.atan2(dy,dx)*180/Math.PI;
  const distance=fromEnd(line.length,offset,from);
  const span=Math.hypot((point.x*sheet.width-x),(point.y*sheet.height-y))*zoom*(from==='A'?1:-1);
  if(perpendicular?.showHeight===false) height=null;
  const inlineHeight=!perpendicular && height!=null && Math.abs(span)<65;
  const label=distance.toLocaleString('pl-PL',{maximumFractionDigits:1})+' cm'+(inlineHeight?' · h='+height:'');
  const w=Math.max(50,label.length*6.6+14), direction=span>=0?1:-1;
  const h=perpendicular?perpendicular.shift*24:36+lane*34;
  const extension=h+5*Math.sign(h);
  const title=perpendicular?'od granicy '+(Number(line.id.slice(5))+1):'od '+from;
  // When both spans are short their labels sit beyond the lamp. Stagger them
  // so the horizontal and vertical text don't meet at the same corner.
  const clearance=perpendicular?.showHeight ? 40 : 12;
  const mid=Math.abs(span)>w+(perpendicular?10:16) ? span/2 : span+direction*(w/2+clearance);
  const left=Math.min(0,span,mid), right=Math.max(0,span,mid);
  const open=()=>select({key:row.key,side:line.id,active:perpendicular?.index});
  return <g className="cad-distance" data-preview={preview} data-perpendicular={perpendicular?.index} transform={'translate('+x+' '+y+') rotate('+angle+') scale('+1/zoom+')'}>
    {preview && <circle cx={span} cy={0} r={4.5} fill="currentColor" stroke="var(--surface)" strokeWidth={1.5}/>}
    <path d={'M0 0V'+extension+' M'+span+' 0V'+extension+' M'+left+' '+h+'H'+right} fill="none" stroke="currentColor" strokeWidth="1.15"/>
    <path d={'M0 '+h+'l'+(6*direction)+' -3v6z M'+span+' '+h+'l'+(-6*direction)+' -3v6z'} fill="currentColor"/>
    <g className="cad-value" transform={'translate('+mid+' '+h+') rotate('+(angle>90||angle<=-90?180:0)+')'}
      role={preview?undefined:'button'} tabIndex={preview?undefined:0} aria-label={'Edytuj odległość '+row.code+' · '+title+' · '+label}
      onClick={e=>{e.stopPropagation();open();}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();open();}}}>
      <rect x={-w/2} y="-10" width={w} height="20" rx="4"/>
      <text y="3.7" textAnchor="middle">{label}</text>
      {height!=null && !inlineHeight && <text className="cad-height" textAnchor="middle" y="21">h={height}</text>}
      <title>{row.code} · {title} · kliknij, aby zmienić</title>
    </g>
  </g>;
}

export function Dimensions({project,rows,sheet,zoom,skip}:{project:Project;rows:Item[];skip?:string}&Drawing) {
  const lanes=new Map<string,number>();
  return <>{rows.filter(row=>row.key!==skip && (row.d.boundary || row.d.edgePair)).flatMap(row=>
    pointArrows(project,row).map((ref,i)=>{
      const group=row.room.id+'/'+ref.line.id;
      const lane=ref.perpendicular?0:lanes.get(group)??0;
      if (!ref.perpendicular) lanes.set(group,lane+1);
      return <Arrows key={row.key+'-'+i} {...ref} sheet={sheet} zoom={zoom} row={row} lane={lane}/>;
    }))}</>;
}

export function DimensionStrip({project,edit,row,sheet,zoom,svg,sides,moved,lastPointer}:Drawing & {
  project:Project;edit:Edit;row:Item;svg:SVGSVGElement|null;sides:Line[];
  moved:()=>boolean;lastPointer:()=>PointerEvent|null;
}) {
  const [dimension,select]=useDimension();
  const scale=knownScale(project,row.pos);
  const room=useMemo(()=>pairRoom(row.room.planArea,scale),[row.room.planArea,scale]);
  const nearest=closestLine(sides,row.pos!,sheet);
  const initial=sides.find(s=>s.id===(dimension?.side??row.d.boundary)) ?? nearest?.line;
  const [sideId,setSide]=useState(initial?.id);
  const side=sides.find(s=>s.id===sideId) ?? initial;
  const [from,choose]=useState<End>(row.d.boundary && row.d.dimension || 'A');
  const [input,change]=useState(()=>initial ? String(fromEnd(initial.length,foot(initial,row.pos!,sheet).offset,from)):'');
  const [height,setH]=useState(String(row.height??''));
  const [dual,setDual]=useState(()=>!!row.d.edgePair || (!row.d.boundary && !row.d.wall &&
    row.c?.kind==='Oświetlenie' && !!nearest && nearest.gap>.001));
  const [active,focus]=useState(dimension?.active??0);
  const [pair,pickPair]=useState<EdgePair>(()=>row.d.edgePair ?? (room?nearestPair(room,row.pos!):[0,1]));
  const gap=(index:number)=>{
    const n=room && gapFrom(room,index,row.pos!);
    return n!=null && Number.isFinite(n) && n>=0 ? String(n) : '';
  };
  const [values,setValues]=useState(()=>pair.map(gap));
  const numbers=values.map(v=>v===''?NaN:Number(v));
  const result=dual && room ? pairedPosition(room,pair,numbers) : undefined;
  const close=()=>select();
  const validH=!height || (Number.isInteger(Number(height)) && Number(height)>=0 && Number(height)<=(row.pt?500:10000));
  const valid=validH && (dual ? result && 'point' in result : side && input!=='' && Number(input)>=0 && Number(input)<=side.length);
  const edges=sides.map(s=>({room:row.room,side:s}));
  function pick(id:string,slot=active) {
    const next=sides.find(s=>s.id===id);
    if (!next) return;
    if (!dual) {
      setSide(id);
      change(String(fromEnd(next.length,foot(next,row.pos!,sheet).offset,from)));
      return;
    }
    const index=Number(id.slice(5));
    const updated:EdgePair=[...pair];
    const distances=[...values];
    if (index===pair[1-slot]) {
      updated.reverse();
      distances.reverse();
    } else if (index!==pair[slot]) {
      updated[slot]=index;
      distances[slot]=gap(index);
    }
    pickPair(updated);
    setValues(distances);
    focus(1-slot);
  }
  function save() {
    if (!side || !valid) return;
    const h=height?Number(height):null;
    edit(p=>{
      if(dual) dimensionPair(p,row.key,pair,numbers,h);
      else dimensionPoint(p,row.key,side.id,from,Number(input),h);
    });
    close();
  }
  const preview:ArrowMeasurement[]=valid && side ? (dual ?
    result && 'marks' in result ? pairArrows(result.marks) : [] :
    [{line:side,from,offset:fromEnd(side.length,Number(input),from)}]) : [];
  return <div className="measure-strip point-measure" data-pair={dual} role="group" aria-label="Wymiar punktu" onKeyDown={e=>{
    if(e.key==='Escape'){ e.stopPropagation(); close(); }
    if(e.key==='Enter' && e.target instanceof HTMLInputElement){e.preventDefault(); save();}
  }}>
    <strong><Icon name="Ruler" size={14}/>{row.code} · {row.name}</strong>
    {side && room ? <>
      <div className="cad-end cad-mode">
        <button type="button" aria-pressed={!dual} onClick={()=>setDual(false)}>Jedna granica</button>
        <button type="button" aria-pressed={dual} onClick={()=>setDual(true)}>Dwie granice</button>
      </div>
      {dual ? pair.map((edge,i)=><div key={i} className="pair-field" data-slot={i} data-active={active===i}>
        <button type="button" aria-pressed={active===i} title="Wybierz ten bok na rzucie"
          aria-label={'Wskaż granicę '+(i+1)+' na rzucie'} onClick={()=>focus(i)}>{edge+1}</button>
        <select aria-label={'Granica '+(i+1)} value={'edge:'+edge} onFocus={()=>focus(i)} onChange={e=>pick(e.target.value,i)}>
          {sides.map(s=><option key={s.id} value={s.id}>{s.name.replace(/^Granica \d+ · /,'')}</option>)}
        </select>
        <label><input aria-label={'Odległość od granicy '+(i+1)+' (cm)'} type="number" step={.1} min={0} value={values[i]}
          onChange={e=>setValues(values.map((v,j)=>i===j?e.target.value:v))}
          onFocus={e=>{focus(i);e.target.select();}}/>cm</label>
      </div>) : <>
        <select aria-label="Granica pomieszczenia" value={side.id} onChange={e=>pick(e.target.value)}>
          {sides.map(s=><option key={s.id} value={s.id}>{s.name} · {s.length} cm</option>)}
        </select>
        <div className="cad-end">{(['A','B'] as const).map(end=><button type="button" key={end} aria-pressed={from===end}
          onClick={()=>{if(from!==end && input!=='')change(String(cm(side.length-Number(input))));choose(end);}}>Od {end}</button>)}</div>
        <label>Odległość (cm)<input type="number" step={.1} min={0} max={side.length} value={input} onChange={e=>change(e.target.value)}
          onFocus={e=>e.target.select()}/></label>
      </>}
      <label>H (cm)<input type="number" step={1} min={0} placeholder="—" value={height} onChange={e=>setH(e.target.value)}/></label>
      <button type="button" className="primary" onClick={save} disabled={!valid}>Zastosuj wymiar</button>
      {!valid && <small role="alert">{!validH?'Sprawdź wysokość montażu.':result && 'error' in result?result.error:'Odległość od 0 do '+side.length+' cm.'}</small>}
      {svg && createPortal(<>
        <WallEdges edges={edges} selected={edges.find(e=>e.side.id===side.id)} pair={dual?pair:undefined}
          width={sheet.width} height={sheet.height} zoom={zoom} lastPointer={lastPointer} moved={moved} pick={edge=>pick(edge.side.id)}/>
        {preview.map((ref,i)=><Arrows key={i} {...ref} preview height={height?Number(height):null} sheet={sheet} zoom={zoom} row={row}/>)}
      </>,svg)}
    </> : <span>W Przestrzeni oznacz obrys pomieszczenia i ustaw skalę tej strony PDF.</span>}
    {(row.d.boundary || row.d.edgePair) && <button type="button" className="outline" onClick={()=>{
      edit(p=>mount(p,row.key,{dimension:undefined,boundary:undefined,edgePair:undefined,offset:undefined,origin:undefined}));close();
    }}>Usuń wymiar</button>}
    <button className="tool" aria-label="Zamknij wymiar" type="button" onClick={close}><Icon name="X" size={16}/></button>
  </div>;
}
