import { useEffect, type RefObject } from 'react';

export function useHorizontalWheel(ref: RefObject<HTMLElement | null>, context?: string) {
  useEffect(() => {
    const viewport = ref.current;
    if (!viewport) return;
    const scrollStrip = (event: WheelEvent) => {
      // Keep browser zoom gestures intact. Ordinary wheel input stays in the strip,
      // including its ends and strips whose items already fit without scrolling.
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientWidth : 1;
      viewport.scrollLeft += delta * unit;
    };
    viewport.addEventListener('wheel', scrollStrip, { passive: false });
    return () => viewport.removeEventListener('wheel', scrollStrip);
  }, [ref, context]);
}
