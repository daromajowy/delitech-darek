import type { PlanVertex } from './model';

type Rect = Pick<DOMRect, 'left'|'top'|'width'|'height'>;

// All distances here are in screen pixels. Only travel towards content that
// is actually beyond the viewport, and decelerate as the cursor moves inward.
export function edgePanStep(view: Rect, page: Rect, at: PlanVertex, elapsed: number): PlanVertex {
  const x = at.x-view.left, y = at.y-view.top;
  if (x<0 || y<0 || x>view.width || y>view.height) return {x:0,y:0};
  const travel = 540 * Math.min(40,Math.max(0,elapsed)) / 1000;
  function step(pos:number, span:number, start:number, length:number) {
    const band = Math.min(54,span*.12);
    if (length <= span+1 || band<=0) return 0;
    const sign = pos < span/2 ? 1 : -1;
    const extra = sign>0 ? -start : start+length-span;
    const depth = 1-Math.min(pos,span-pos)/band;
    if (extra < .5 || depth <= 0) return 0;
    return sign*Math.min(extra,travel*depth*depth);
  }
  const dx = step(x,view.width,page.left-view.left,page.width);
  const dy = step(y,view.height,page.top-view.top,page.height);
  const divisor = travel ? Math.max(1,Math.hypot(dx,dy)/travel) : 1;
  return {x:dx/divisor,y:dy/divisor};
}
