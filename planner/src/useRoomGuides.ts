import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { PDFPageProxy } from 'pdfjs-dist';
import { type FloorPlan, type Project, type Room } from './model';
import { samePlan } from './floors';
import { roomVertices } from './room-geometry';
import { sheetGuides } from './pdf-guides';
import { LineIndex, type FindLines } from './snap-lines';

export function useRoomGuides(page: PDFPageProxy | undefined, canvas: RefObject<HTMLCanvasElement|null>,
  plan: FloorPlan, project: Project, rooms: Room[], roomId?: string, pdfOnly = false) {
  const [pdf,setPdf] = useState<{page: PDFPageProxy; near:FindLines}>();
  useEffect(() => {
    if (!page || pdf?.page === page || !canvas.current) return;
    let cancelled=false;
    void sheetGuides(page,canvas.current).then(near => {
      if (!cancelled) setPdf({page,near});
    });
    return () => {cancelled=true;};
  }, [page,canvas,pdf]);
  return useMemo(() => {
    if (!page) return;
    if (pdfOnly) return pdf?.page===page ? pdf.near : undefined;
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
  }, [page,pdf,pdfOnly,rooms,roomId,project.architecture,plan.documentId,plan.page]);
}
