import { cm, design, distance, interpolate, items, knownScale, mount, type Item, type Sheet, type Wall, type XY } from './architecture';
import { pairRoom, pairedPosition, pairedMarks, type EdgePair, type Perpendicular } from './boundary-pair';
import { roomSides, type Side } from './mounting';
import { samePlan } from './floors';
import { pointInPolygon, roomVertices } from './room-geometry';
import type { Placement, Project, Room } from './model';

export type End = 'A' | 'B';
type Size = {width:number; height:number};
export type Line = Side & {a:XY;b:XY};
export const isLine = (s: Side): s is Line => !!s.a && !!s.b;
export const fromEnd = (length:number, offset:number, from:End) => from === 'B' ? cm(length-offset) : offset;

// The planner only uses the outline, even if an earlier trial saved walls on top of it.
export function roomBoundaries(p:Project,room:Room,pos?:Placement) {
  return roomSides(p,room,pos,true).filter(isLine).filter(side=>!side.wall)
    .map(side=>({...side,name:side.name.replace(/^Ściana /,'Granica ')}));
}

// All projections use actual page proportions, never angles in normalised coordinates.
export function foot(line: Line, point: XY, size: Size) {
  const {a,b} = line;
  const dx = (b.x-a.x)*size.width, dy = (b.y-a.y)*size.height;
  const len2=dx*dx+dy*dy;
  const t=len2 ? Math.max(0,Math.min(1,((point.x-a.x)*size.width*dx+(point.y-a.y)*size.height*dy)/len2)) : 0;
  const pos = interpolate(a,b,t);
  return { pos, t, gap: Math.hypot((pos.x-point.x)*size.width,(pos.y-point.y)*size.height), offset:cm(line.length*t) };
}

export function closestLine(lines: Line[], pos: XY, size: Size, tolerance=Infinity) {
  let best: (ReturnType<typeof foot> & {line: Line}) | undefined;
  for (const line of lines) {
    const hit = foot(line,pos,size);
    if (hit.gap > tolerance || (best && hit.gap >= best.gap-1e-6 && !(line.wall && !best.line.wall && hit.gap<=best.gap+1e-6))) continue;
    best = {...hit,line};
  }
  return best;
}

export type RoomLines = {room:Room; lines:Line[]};
export function snapDevice(rooms:RoomLines[], pos:XY, rect:Size, selected?:string, touch=false) {
  const radius = touch ? 14 : 9;
  return rooms.map(({room,lines})=>{
    const hit=closestLine(lines,pos,rect,radius);
    if (!hit) return;
    return {...hit,room, score:hit.gap-(hit.line.wall?.id ? .01 : 0)-(room.id===selected ? .02 : 0)};
  }).filter(x=>x!=null).sort((a,b)=>a.score-b.score)[0];
}

export function segmentSpan(base: Line, side: Line, size: Size) {
  const start = foot(base,side.a,size), end = foot(base,side.b,size);
  if (start.gap > .001 || end.gap > .001 || Math.abs(start.t-end.t)<1e-7) return;
  return { start:Math.min(start.t,end.t), end:Math.max(start.t,end.t), reversed:start.t>end.t };
}

// Paths in a 24 x 24 view box, shared by the interactive marker and vector exports.
export const lightSymbol = (sconce:boolean) => sconce
  ? 'M2 7h20M4 7C4 17.67 20 17.67 20 7M12 17v4M3 16l-2 2M21 16l2 2'
  : 'M21 12C21 17 17 21 12 21S3 17 3 12S7 3 12 3S21 7 21 12ZM5.7 5.7l12.6 12.6M18.3 5.7L5.7 18.3';

export function lightAngle(room: Room, lines: Line[], pos:XY, size:Size) {
  const near=closestLine(lines,pos,size,.002);
  if (!near || !room.planArea) return;
  const line=near.line;
  // A gap between marked wall fragments is not a mounting surface.
  if (!line.wall && lines.some(s=>s.wall && segmentSpan(line,s,size))) return;
  const {a,b}=line;
  const dx=(b.x-a.x)*size.width,dy=(b.y-a.y)*size.height;
  const mid=interpolate(a,b,.5), length=Math.hypot(dx,dy);
  const inward=pointInPolygon({x:mid.x-dy/length*.00001,y:mid.y+dx/length*.00001},roomVertices(room.planArea));
  return Math.atan2(dy,dx)*180/Math.PI + (inward ? 0 : 180);
}

export function wallBase(p:Project,room:Room,side:Line,sheet:Sheet) {
  if (!side.wall) return side;
  return roomSides(p,room,undefined,true).filter(isLine).find(s=>!s.wall && segmentSpan(s,side,sheet)) ?? side;
}

export function segment(base:Line, total:number, inset:number, length:number, from:End) {
  if (![total,inset,length].every(Number.isFinite) || total<=0 || length<.1 || inset<0 || inset+length>total+.000001) return;
  const start=Math.max(0,from==='A'?inset:total-inset-length);
  return {a:interpolate(base.a,base.b,start/total),b:interpolate(base.a,base.b,Math.min(1,(start+length)/total))};
}

export function segmentError(p:Project,room:Room,base:Line,axis:{a:XY;b:XY},sheet:Sheet,previous?:Wall,length?:number,height?:number) {
  const current=segmentSpan(base,{...base,...axis},sheet);
  if (!current || !samePlan(room.planArea,sheet)) return 'Wskaż dwa różne miejsca na tej granicy.';
  for (const s of roomSides(p,room).filter(isLine)) {
    if (!s.wall || s.id===previous?.id) continue;
    const other=segmentSpan(base,s,sheet);
    if (other && Math.min(other.end,current.end)-Math.max(other.start,current.start)>1e-6)
      return 'Ten odcinek pokrywa się z inną ścianą.';
  }
  if (previous?.axis) {
    for (const row of items(p).filter(i=>i.d.wall===previous.id)) {
      if (height && row.height!=null && row.height>height) return 'Punkt '+row.code+' jest wyżej niż ściana.';
      if (row.d.offset==null) continue;
      const pos=interpolate(previous.axis.a,previous.axis.b,row.d.offset/previous.length);
      if (foot({...base,...axis,length:length??base.length},pos,sheet).gap>.001)
        return 'Poza odcinkiem zostałby punkt '+row.code+'. Najpierw zmień jego montaż.';
    }
  }
}

export function commitWall(p:Project,roomId:string,base:Line,sheet:Sheet,wall:Wall) {
  const room=p.rooms.find(r=>r.id===roomId);
  const existing=p.architecture?.walls.find(w=>w.id===wall.id);
  if (!room || !wall.axis || wall.roomId!==roomId || !samePlan(sheet,wall.axis) ||
    ![wall.length,wall.height].every(v=>Number.isFinite(v)&&v>0) || wall.length>100000 || wall.height>10000 ||
    (existing && existing.roomId!==room.id) || segmentError(p,room,base,wall.axis,sheet,existing,wall.length,wall.height)) return;
  const a=design(p);
  if (!existing) a.walls.push(wall);
  else {
    const axis=existing.axis;
    if (axis) for (const d of a.details) {
      if (d.wall!==existing.id || d.offset==null) continue;
      const point=interpolate(axis.a,axis.b,d.offset/existing.length);
      d.offset=foot({...base,...wall.axis,length:wall.length},point,sheet).offset;
    }
    Object.assign(existing,wall);
  }
  return wall.id;
}

export function measuredLine(p:Project,row:Item) {
  if (!row.pos || !row.d.dimension) return;
  const line=roomSides(p,row.room,row.pos,true).find(s=>s.id===(row.d.wall??row.d.boundary));
  if (!line || !isLine(line) || !line.length) return;
  const sheet=line.wall?.axis ?? knownScale(p,row.pos);
  if (!sheet || !samePlan(sheet,row.pos)) return;
  const hit=foot(line,row.pos,sheet);
  if (hit.gap*unitFor(line,sheet)>.11) return;
  return {line, offset: hit.offset, from:row.d.dimension};
}

function unitFor(line:Line,sheet:Sheet) {
  return line.length/distance(sheet,line.a,line.b);
}

export function dimensionPoint(p:Project,key:string,id:string,from:End,value:number,height?:number|null) {
  const row=items(p).find(i=>i.key===key);
  if (!row?.pos) return false;
  const side=roomSides(p,row.room,row.pos,true).find(s=>s.id===id);
  if (!side || !isLine(side) || !side.length || !Number.isFinite(value) || value<0 || value>side.length) return false;
  if (height!=null && (!Number.isInteger(height)||height<0||height>Math.min(row.pt?500:10000,side.wall?.height??10000))) return false;
  const offset=fromEnd(side.length,cm(value),from);
  if (!side.wall) Object.assign(row.pos,interpolate(side.a,side.b,offset/side.length));
  mount(p,key,{wall:side.wall?.id,boundary:side.wall?undefined:side.id,offset,dimension:from,
    ...(height===undefined ? {} : {height:height??undefined}),origin:'Ręcznie',check:false});
  return true;
}

export function dimensionPair(p:Project,key:string,pair:EdgePair,values:number[],height?:number|null) {
  const row=items(p).find(i=>i.key===key);
  if (!row?.pos || row.node) return false;
  const room=pairRoom(row.room.planArea,knownScale(p,row.pos));
  if (!room || (height!=null && (!Number.isInteger(height) || height<0 || height>(row.pt?500:10000)))) return false;
  const result=pairedPosition(room,pair,values);
  if ('error' in result) return false;
  Object.assign(row.pos,result.point);
  mount(p,key,{edgePair:[...pair],origin:'Ręcznie',check:false,
    ...(height===undefined ? {} : {height:height??undefined})});
  return true;
}

export type ArrowMeasurement = {
  line:Line; from:End; offset:number;
  perpendicular?:{index:number; shift:number; showHeight:boolean};
};

export function pairArrows(marks:Perpendicular[]):ArrowMeasurement[] {
  const longest=marks[0].cm>=marks[1].cm?0:1;
  return marks.map((m,i)=>({
    line:{id:'edge:'+m.edge,name:'Granica '+(m.edge+1),a:m.origin,b:m.end,length:m.length},
    offset:m.cm,from:'A',perpendicular:{index:i,shift:m.shift,showHeight:longest===i}
  }));
}

export function pointArrows(project:Project,row:Item):ArrowMeasurement[] {
  if (row.d.edgePair) {
    const marks=pairedMarks(row,knownScale(project,row.pos));
    return marks?pairArrows(marks):[];
  }
  const along=row.d.boundary && measuredLine(project,row);
  return along?[along]:[];
}
