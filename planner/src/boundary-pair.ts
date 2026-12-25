import type { Scale, XY, Item } from './architecture';
import type { RoomPlanArea } from './model';
import { clockwiseVertices, pointInPolygon } from './room-geometry';

// Store just the two references. The placement remains the single source
// of truth for measurements after dragging, recalibration or PDF replacement.
export type EdgePair = [number, number];
type Axis = { index: number; a: XY; normal: XY; length: number };
export type PairRoom = { axes: Axis[]; vertices: XY[]; width: number; height: number };
export type Perpendicular = { edge:number; origin:XY; end:XY; cm:number; length:number; shift:number };
export type PairResult = { point:XY; marks:Perpendicular[] } | { error:string };

const dot = (a:XY,b:XY) => a.x*b.x+a.y*b.y;
const cross = (a:XY,b:XY) => a.x*b.y-a.y*b.x;
const delta = (a:XY,b:XY) => ({x:a.x-b.x,y:a.y-b.y});
const tenth = (v:number) => Math.round(v*10)/10;
const eps = 1e-7;
const parallel = 'Wybierz dwie różne, nierównoległe granice.';
const outside = 'Punkt wypada poza pokojem. Zmień odległości lub granice.';
const missed = 'Pomiar nie trafia w wybraną granicę. Wybierz inny bok lub zmień odległość.';

export function pairRoom(area?:RoomPlanArea, scale?:Scale):PairRoom | undefined {
  if (!area || !scale || area.documentId!==scale.documentId || area.page!==scale.page) return;
  const unit=scale.cm/Math.hypot((scale.b.x-scale.a.x)*scale.width,(scale.b.y-scale.a.y)*scale.height);
  if (!Number.isFinite(unit) || unit<=0) return;
  const width=scale.width*unit, height=scale.height*unit;
  const vertices=clockwiseVertices(area);
  const axes=vertices.map((p,index)=>{
    const q=vertices[(index+1)%vertices.length];
    const dx=(q.x-p.x)*width,dy=(q.y-p.y)*height;
    const length=Math.hypot(dx,dy);
    return {index,a:{x:p.x*width,y:p.y*height},normal:{x:-dy/length,y:dx/length},length};
  });
  return {axes,vertices,width,height};
}

const metric = (r:PairRoom,p:XY) => ({x:p.x*r.width,y:p.y*r.height});

export function gapFrom(r:PairRoom, index:number, p:XY) {
  const edge=r.axes[index];
  return edge ? tenth(dot(delta(metric(r,p),edge.a),edge.normal)) : NaN;
}

// A dimension in a concave room must never pass across an intervening wall.
function unobstructed(r:PairRoom,a:XY,b:XY) {
  const v=delta(b,a);
  const cuts=[0,1];
  for(let i=0;i<r.vertices.length;i++) {
    const start=r.vertices[i], w=delta(r.vertices[(i+1)%r.vertices.length],start);
    const det=cross(v,w);
    if (Math.abs(det)<1e-12) continue;
    const rel=delta(start,a), t=cross(rel,w)/det, u=cross(rel,v)/det;
    if (t>eps && t<1-eps && u>=-eps && u<=1+eps) cuts.push(t);
  }
  cuts.sort((x,y)=>x-y);
  return cuts.slice(1).every((end,i)=>{
    const t=(cuts[i]+end)/2;
    return pointInPolygon({x:a.x+t*v.x,y:a.y+t*v.y},r.vertices);
  });
}

function mark(r:PairRoom,edge:Axis,point:XY,shift:number):Perpendicular | undefined {
  const pos=metric(r,point), v=delta(pos,edge.a);
  const along=cross(v,edge.normal), gap=dot(v,edge.normal);
  if (gap < -eps || along < -eps || along > edge.length+eps) return;
  const origin={x:(pos.x-gap*edge.normal.x)/r.width,y:(pos.y-gap*edge.normal.y)/r.height};
  if (!unobstructed(r,origin,point)) return;
  const cm=Math.max(0,tenth(gap));
  // Keep a direction for the arrow and its label even for a zero distance.
  const length=cm || 1;
  const end=cm ? point : {x:origin.x+edge.normal.x/r.width,y:origin.y+edge.normal.y/r.height};
  return {edge:edge.index,origin,end,cm,length,shift};
}

function measure(r:PairRoom,keys:EdgePair,point:XY):PairResult {
  const a=r.axes[keys[0]], b=r.axes[keys[1]];
  if (!a || !b || Math.abs(cross(a.normal,b.normal))<eps) return {error:parallel};
  if (!pointInPolygon(point,r.vertices)) return {error:outside};
  const shift=Math.sign(cross(a.normal,b.normal));
  const first=mark(r,a,point,shift),second=mark(r,b,point,-shift);
  return first && second ? {point,marks:[first,second]} : {error:missed};
}

export function pairedPosition(r:PairRoom, keys:EdgePair, offsets:number[]):PairResult {
  const a=r.axes[keys[0]], b=r.axes[keys[1]];
  if (!a || !b) return {error:parallel};
  const det=cross(a.normal,b.normal);
  if (Math.abs(det)<eps) return {error:parallel};
  if (offsets.length!==2 || offsets.some(n=>!Number.isFinite(n) || n<0)) return {error:'Podaj dwie odległości w centymetrach.'};
  const da=dot(a.a,a.normal)+tenth(offsets[0]),db=dot(b.a,b.normal)+tenth(offsets[1]);
  const x=(da*b.normal.y-db*a.normal.y)/det/r.width;
  const y=(db*a.normal.x-da*b.normal.x)/det/r.height;
  if (x < -eps || x>1+eps || y < -eps || y>1+eps) return {error:outside};
  return measure(r,keys,{x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y))});
}

export function nearestPair(r:PairRoom,point:XY):EdgePair {
  const p=metric(r,point);
  const score=(a:Axis)=>Math.abs(dot(delta(p,a.a),a.normal));
  const sorted=[...r.axes].sort((a,b)=>score(a)-score(b));
  const available=sorted.filter(axis=>mark(r,axis,point,1));
  for (const choices of [available,sorted]) {
    const first=choices[0];
    const second=first && choices.find(e=>Math.abs(cross(first.normal,e.normal))>=eps);
    if (first && second) return [first.index,second.index];
  }
  return [0,1];
}

export function pairedMarks(item:Item,scale?:Scale) {
  if (!item.pos || !item.d.edgePair) return;
  const r=pairRoom(item.room.planArea,scale);
  if (!r) return;
  const result=measure(r,item.d.edgePair,item.pos);
  if ('marks' in result) return result.marks;
}
