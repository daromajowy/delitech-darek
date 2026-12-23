import type { OPS } from 'pdfjs-dist';
import type { PlanVertex as XY } from './model';
import { LineIndex } from './snap-lines';

type Matrix = ArrayLike<number>;
type Codes = Pick<typeof OPS, 'save'|'restore'|'transform'|'paintFormXObjectBegin'|'paintFormXObjectEnd'|
  'constructPath'|'endPath'|'paintImageXObject'|'paintInlineImageXObject'|'beginAnnotation'|'endAnnotation'>;

function transform(m: Matrix, t: Matrix) {
  return [
    m[0]*t[0]+m[2]*t[1], m[1]*t[0]+m[3]*t[1],
    m[0]*t[2]+m[2]*t[3], m[1]*t[2]+m[3]*t[3],
    m[0]*t[4]+m[2]*t[5]+m[4], m[1]*t[4]+m[3]*t[5]+m[5],
  ];
}

// Clip to the visible sheet before indexing; coordinates in a cropped PDF can
// extend well outside the page. The viewport includes the crop and rotation.
function clip(a: XY, b: XY) {
  let lo=0, hi=1;
  for (const axis of ['x','y'] as const) {
    const d=b[axis]-a[axis];
    if (!d) { if (a[axis]<0 || a[axis]>1) return; continue; }
    const l=-a[axis]/d, r=(1-a[axis])/d;
    lo=Math.max(lo,Math.min(l,r)); hi=Math.min(hi,Math.max(l,r));
    if (lo>=hi) return;
  }
  const at=(t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  return {a:lo ? at(lo) : a,b:hi===1 ? b : at(hi)};
}

export function pdfLines(view: {width:number;height:number;transform:Matrix},
  list: {fnArray:ArrayLike<number>;argsArray:ArrayLike<any>}, op:Codes) {
  const index = new LineIndex(), stack:Matrix[]=[];
  let m=view.transform, image=false, annotation=false;
  const point = (x:number,y:number) => ({
    x:(x*m[0]+y*m[2]+m[4])/view.width, y:(x*m[1]+y*m[3]+m[5])/view.height,
  });
  const put = (a:XY,b:XY) => {
    if (Math.hypot((a.x-b.x)*view.width,(a.y-b.y)*view.height) < Math.min(view.width,view.height)*.004) return;
    const edge=clip(a,b);
    if (edge) index.add({...edge,source:'PDF'});
  };
  for (let i=0; i<list.fnArray.length && index.count<60000; i++) {
    const fn=list.fnArray[i], args=list.argsArray[i];
    if (fn===op.beginAnnotation) annotation=true;
    if (fn===op.endAnnotation) annotation=false;
    if (annotation) continue;
    if (fn===op.save || fn===op.paintFormXObjectBegin) {
      stack.push(m);
      if (fn===op.paintFormXObjectBegin && args?.[0]) m=transform(m,args[0]);
    } else if (fn===op.restore || fn===op.paintFormXObjectEnd) m=stack.pop() ?? view.transform;
    else if (fn===op.transform) m=transform(m,args);
    else if (fn===op.paintImageXObject || fn===op.paintInlineImageXObject) {
      if (Math.abs(m[0]*m[3]-m[1]*m[2])>.03*view.width*view.height) image=true;
    } else if (fn===op.constructPath && args?.[0]!==op.endPath) {
      // pdfjs-dist 6.4 DrawOPS in the public operator list. Curves only move
      // the pen; treating a curve's chord as a wall would attract false hits.
      const data: ArrayLike<number> | undefined=args?.[1]?.[0];
      if (!data?.length) continue;
      let start:XY|undefined, prev:XY|undefined;
      for (let k=0;k<data.length && index.count<60000;) {
        const cmd=data[k++];
        if (cmd===4) {
          if (start && prev) put(prev,start);
          prev=start;
          continue;
        }
        if (cmd===2) k+=4;
        else if (cmd===3) k+=2;
        else if (cmd!==0 && cmd!==1) break;
        if (k+1>=data.length) break;
        const next=point(data[k++],data[k++]);
        if (cmd===0) start=next;
        if (cmd===1 && prev) put(prev,next);
        prev=next;
      }
    }
  }
  return {index,image};
}
