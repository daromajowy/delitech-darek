import type { PlanVertex as XY } from './model';

export type SnapLine = { a: XY; b: XY; source: 'Obrys' | 'PDF' | 'Wymiar' | 'Ściana' | 'Skan' };
export type Box = { width: number; height: number };
export type FindLines = (raw: XY, size: Box, tolerance: number) => SnapLine[];

const grid = 40;
const cell = (n: number) => Math.min(grid - 1, Math.max(0, Math.floor(n*grid)));

// Keep pointer work local even when a CAD export has thousands of segments.
export class LineIndex {
  private cells = new Map<number, SnapLine[]>();
  count = 0;
  add(line: SnapLine) {
    const {a, b} = line;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y))*grid*2));
    if (steps > grid*2+1 || !Number.isFinite(steps) || this.count >= 60000) return;
    this.count++;
    let last = -1;
    for (let k=0;k<=steps;k++) {
      const key = cell(a.x + (b.x-a.x)*k/steps) + grid*cell(a.y + (b.y-a.y)*k/steps);
      if (last === key) continue;
      const bucket = this.cells.get(key);
      if (bucket) bucket.push(line);
      else this.cells.set(key,[line]);
      last = key;
    }
  }
  near: FindLines = (raw, {width, height}, tolerance) => {
    const dx = tolerance/width + .5/grid, dy = tolerance/height + .5/grid;
    const lines = new Set<SnapLine>();
    for (let i=cell(raw.x-dx); i<=cell(raw.x+dx); i++)
      for (let j=cell(raw.y-dy); j<=cell(raw.y+dy); j++)
        for (const l of this.cells.get(i+j*grid) ?? []) lines.add(l);
    return [...lines];
  };
}

export function lineSnap(raw: XY, size: Box, tolerance: number, lines: SnapLine[], vertices: XY[], aligned?: XY, forMeasure = false) {
  const {width:w, height:h} = size;
  const near: {line: SnapLine; point: XY; d: number; x: number; y: number; length: number}[] = [];
  const dist = (a: XY, b: XY) => Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
  const valid = (p: XY) => p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1 && !vertices.some(q=>dist(q,p)<1);
  for (const line of lines) {
    const {a,b} = line;
    const dx=(b.x-a.x)*w, dy=(b.y-a.y)*h, length=Math.hypot(dx,dy);
    if (length < (line.source==='PDF' ? (forMeasure ? 5 : 16) : 1)) continue;
    const x=dx/length, y=dy/length;
    const t=((raw.x-a.x)*w*x+(raw.y-a.y)*h*y);
    if (t < -tolerance || t > length+tolerance) continue;
    const along = Math.max(0, Math.min(t,length));
    const point = along===0 ? a : along===length ? b : {x: a.x + along*x/w, y: a.y + along*y/h};
    const d=dist(raw,point);
    if (d<=tolerance && valid(point)) near.push({line,point,d,x,y,length});
  }
  if (!near.length) return;
  near.sort((a,b)=>a.d-b.d || b.length-a.length);
  const first = near[0];
  const hit = (point:XY, hint:string, guides:SnapLine[]) => ({point:{x:point.x,y:point.y},hint,guides});
  // Prefer a real corner or intersection, without extending past either wall.
  let best = tolerance, corner: ReturnType<typeof hit> | undefined;
  // A printed dimension often ends in short ticks. The crossing with the
  // dimension line is more accurate than either tip of the tick.
  let crossing = false;
  const consider = (point: XY, guides: SnapLine[]) => {
    const d=dist(raw,point);
    const cross = forMeasure && guides.length > 1;
    if (crossing && !cross) return;
    if (d <= (cross && !crossing ? tolerance : best) && valid(point)) {
      crossing = cross;
      best=d;
      corner=hit(point,'Narożnik',guides);
    }
  };
  const last = vertices.at(-1);
  const candidates = near.slice(0,16);
  for (const [i,u] of candidates.entries()) {
    if (u.line.source!=='Skan') {
      consider(u.line.a,[u.line]);
      consider(u.line.b,[u.line]);
    }
    for (let j=0;j<i;j++) {
      const v=candidates[j], det=u.x*v.y-u.y*v.x;
      if (Math.abs(det)<.18) continue;
      const dx=(v.line.a.x-u.line.a.x)*w, dy=(v.line.a.y-u.line.a.y)*h;
      const s=(dx*v.y-dy*v.x)/det, t=(dx*u.y-dy*u.x)/det;
      if (s<-.001 || s>u.length+.001 || t<-.001 || t>v.length+.001) continue;
      consider({x:u.line.a.x+s*u.x/w,y:u.line.a.y+s*u.y/h},[u.line,v.line]);
    }
  }
  if (corner) return corner;
  if (last && aligned) {
    const ux=(aligned.x-last.x)*w, uy=(aligned.y-last.y)*h;
    const det = ux*first.y - uy*first.x;
    if (Math.abs(det)>.2*Math.hypot(ux,uy)) {
      const t=((first.line.a.x-last.x)*w*first.y-(first.line.a.y-last.y)*h*first.x)/det;
      const p={x:first.x===0 ? first.line.a.x : last.x+ux*t/w,
        y:first.y===0 ? first.line.a.y : last.y+uy*t/h};
      if (valid(p) && dist(raw,p)<=tolerance && dist(p,first.line.a)+dist(p,first.line.b)<=first.length+.001)
        return hit(p,first.line.source,[first.line]);
    }
  }
  return hit(first.point,first.line.source,[first.line]);
}
