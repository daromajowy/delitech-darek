import type { PlanVertex } from './model';
import { lineSnap, type FindLines, type SnapLine } from './snap-lines';
import { closesOutline } from './plan-position';

type Size = {width:number; height:number};
export type RoomCursor = {point:PlanVertex; hint?:string; closing?:boolean; guides?:SnapLine[]};
const inside = (p:PlanVertex) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;

// Distances are CSS pixels on the transformed sheet. Angles in normalized
// coordinates would be distorted by the PDF's aspect ratio.
export function roomCursor(raw:PlanVertex, vertices:PlanVertex[], size:Size, touch:boolean,
  anchors:PlanVertex[] | undefined, findLines?:FindLines, forMeasure = false):RoomCursor {
  if (closesOutline(vertices,raw,size,touch))
    return {point:vertices[0],closing:true,hint:'Zamknij'};
  if (!anchors) return {point:raw};
  const {width:w,height:h} = size;
  const tolerance = touch ? 12 : 7;
  const distance = (a:PlanVertex,b:PlanVertex) => Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
  const last = vertices.at(-1);
  let nearest:PlanVertex|undefined, radius = tolerance;
  for (const p of anchors) {
    const d = distance(p,raw);
    if (d <= radius && inside(p) && !vertices.some(v=>distance(v,p)<1)) { nearest=p; radius=d; }
  }
  if (nearest) return {point:nearest,hint:'Narożnik'};
  const toLine = (angle?:PlanVertex) => findLines && lineSnap(raw,size,tolerance,findLines(raw,size,tolerance),vertices,angle,forMeasure);
  if (!last) return toLine() ?? {point:raw};
  const dx = (raw.x-last.x)*w, dy = (raw.y-last.y)*h;
  const length = Math.hypot(dx,dy);
  if (length < 5) return {point:raw};

  const prev = vertices.at(-2);
  const axis = (from:PlanVertex,to:PlanVertex) => Math.atan2((to.y-from.y)*h,(to.x-from.x)*w);
  let error = Math.min(tolerance,length*Math.sin(Math.PI/30));
  let result:RoomCursor = {point:raw};
  let direction:number|undefined;
  const tryAngle = (radians:number, hint:string) => {
    const x = Math.cos(radians), y = Math.sin(radians);
    const offset = Math.abs(dx*y-dy*x);
    if (offset > error + 1e-8) return;
    const t = dx*x+dy*y;
    const point = {x:Math.abs(x)<1e-10 ? last.x : last.x+t*x/w,
      y:Math.abs(y)<1e-10 ? last.y : last.y+t*y/h};
    if (!inside(point)) return;
    result={point,hint}; direction=radians; error=offset;
  };
  for (const deg of [0,30,45,60,90,120,135,150]) tryAngle(deg*Math.PI/180,deg+'°');
  if (prev) {
    const base=axis(prev,last);
    tryAngle(base,'Równolegle');
    tryAngle(base+Math.PI/2,'90°');
  }
  // Align the end with earlier corners as well, so the final wall closes
  // squarely on both axis-aligned and rotated plans.
  if (direction !== undefined && vertices.length >= 3) {
    const ux=Math.cos(direction), uy=Math.sin(direction);
    let best = tolerance;
    for (let i=0;i<vertices.length-1;i++) {
      const v=vertices[i], a=axis(v,vertices[i+1]);
      const vx=Math.cos(a), vy=Math.sin(a);
      if (Math.abs(ux*vy-uy*vx)>1e-7) continue;
      const t=(v.x-last.x)*w*ux+(v.y-last.y)*h*uy;
      const point={x:Math.abs(ux)<1e-10 ? last.x : Math.abs(uy)<1e-10 ? v.x : last.x+t*ux/w,
        y:Math.abs(uy)<1e-10 ? last.y : Math.abs(ux)<1e-10 ? v.y : last.y+t*uy/h};
      const d=distance(raw,point);
      if (d<=best && inside(point) && vertices.every(q=>distance(q,point)>1)) {
        result={point,hint:'90° · oś'}; best=d;
      }
    }
  }
  // Don't straighten an unmarked measurement or change its length unless
  // a printed edge is actually within reach.
  return toLine(result.hint ? result.point : undefined) ?? (forMeasure ? {point:raw} : result);
}
