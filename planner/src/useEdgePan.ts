import { useLayoutEffect, type RefObject } from 'react';
import type { ReactZoomPanPinchRef } from 'react-zoom-pan-pinch';
import { edgePanStep } from './edge-pan';

export function useEdgePan(enabled: boolean, transform: RefObject<ReactZoomPanPinchRef|null>,
  sheet: RefObject<HTMLDivElement|null>, pointer: RefObject<{refresh?:()=>void}>) {
  useLayoutEffect(() => {
    if (!enabled) return;
    let frame=0, previous=0, x=0, y=0;
    function stop() {
      cancelAnimationFrame(frame);
      frame=previous=0;
    }
    function tick(now:number) {
      frame=0;
      const camera=transform.current, node=sheet.current, view=camera?.instance.wrapperComponent;
      if (!view || !camera || !node || !view.contains(document.elementFromPoint(x,y))) return stop();
      const bounds=view.getBoundingClientRect();
      const left=Math.max(0,bounds.left), top=Math.max(0,bounds.top);
      const width=Math.min(window.innerWidth,bounds.right)-left;
      const height=Math.min(window.innerHeight,bounds.bottom)-top;
      const step=edgePanStep({left,top,width,height},node.getBoundingClientRect(),{x,y},previous ? now-previous : 16);
      if (!step.x && !step.y) return stop();
      const state=camera.state;
      void camera.setTransform(state.positionX+step.x,state.positionY+step.y,state.scale,0);
      previous=now;
      // The page moves underneath a stationary pointer. Recompute the same
      // snapped point that clickPosition will use when placing the next corner.
      pointer.current.refresh?.();
      frame=requestAnimationFrame(tick);
    }
    function move(e:PointerEvent) {
      if (!e.isPrimary || e.pointerType==='touch' || e.buttons ||
          !transform.current?.instance.wrapperComponent?.contains(e.target as Node)) return stop();
      x=e.clientX; y=e.clientY;
      if (!frame) {
        // The RAF timestamp can precede this event when both run in the same frame.
        previous=0;
        frame=requestAnimationFrame(tick);
      }
    }
    function leave(e:PointerEvent) { if (!e.relatedTarget) stop(); }
    window.addEventListener('pointermove',move,true);
    window.addEventListener('pointerout',leave,true);
    // Stop before the pointerup/click pair to keep the chosen point still.
    window.addEventListener('pointerdown',stop,true);
    window.addEventListener('pointercancel',stop,true);
    window.addEventListener('wheel',stop,{capture:true,passive:true});
    window.addEventListener('blur',stop);
    document.addEventListener('visibilitychange',stop);
    return () => {
      stop();
      window.removeEventListener('pointermove',move,true);
      window.removeEventListener('pointerout',leave,true);
      window.removeEventListener('pointerdown',stop,true);
      window.removeEventListener('pointercancel',stop,true);
      window.removeEventListener('wheel',stop,true);
      window.removeEventListener('blur',stop);
      document.removeEventListener('visibilitychange',stop);
    };
  },[enabled,transform,sheet,pointer]);
}
