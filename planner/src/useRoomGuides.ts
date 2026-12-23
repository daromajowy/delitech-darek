import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { PDFPageProxy } from 'pdfjs-dist';
import { type FloorPlan, type Project, type Room } from './model';
import { samePlan } from './floors';
import { roomVertices } from './room-geometry';
import { pdfLines } from './pdf-lines';
import { scanFinder } from './scan-lines';
import { LineIndex, type FindLines } from './snap-lines';

const cache = new WeakMap<PDFPageProxy, Promise<ReturnType<typeof pdfLines>>>();
function read(page: PDFPageProxy) {
  let job = cache.get(page);
  if (!job) {
    job = Promise.all([page.getOperatorList(),import('./pdf')])
      .then(([list,{OPS}]) => pdfLines(page.getViewport({scale:1}),list,OPS))
      .catch(() => ({index:new LineIndex(),image:true}));
    cache.set(page,job);
  }
  return job;
}

export function useRoomGuides(page: PDFPageProxy | undefined, canvas: RefObject<HTMLCanvasElement|null>,
  plan: FloorPlan, project: Project, rooms: Room[], roomId?: string) {
  const [pdf,setPdf] = useState<{page: PDFPageProxy; near:FindLines}>();
  useEffect(() => {
    if (!page || pdf?.page === page) return;
    let cancelled=false;
    void read(page).then(({index,image})=>{
      if (cancelled) return;
      let scan: FindLines | undefined;
      if ((image || !index.count) && canvas.current) {
        try { scan=scanFinder(canvas.current); } catch { /* Geometry and manual placement still work. */ }
      }
      setPdf({page, near(...args) {
        const lines=index.near(...args);
        return scan ? lines.concat(scan(...args)) : lines;
      }});
    });
    return () => {cancelled=true;};
  }, [page,canvas,pdf]);
  return useMemo(() => {
    if (!page) return;
    const index=new LineIndex();
    for (const r of rooms) {
      if (r.id===roomId || !r.planArea) continue;
      const vs=roomVertices(r.planArea);
      vs.forEach((a,i)=>index.add({a,b:vs[(i+1)%vs.length],source:'Obrys'}));
    }
    const design=project.architecture;
    if (design) {
      if (!design.hidden?.includes('Wymiary'))
        for (const m of design.measurements) if (samePlan(plan,m)) index.add({a:m.a,b:m.b,source:'Wymiar'});
      for (const wall of design.walls) if (wall.axis && samePlan(plan,wall.axis) && rooms.some(r=>r.id===wall.roomId))
        index.add({a:wall.axis.a,b:wall.axis.b,source:'Ściana'});
    }
    const near:FindLines = (...args) => {
      const local=index.near(...args);
      return pdf?.page===page ? local.concat(pdf.near(...args)) : local;
    };
    return near;
  }, [page,pdf,rooms,roomId,project.architecture,plan.documentId,plan.page]);
}
