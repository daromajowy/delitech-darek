import type { Placement, PlanVertex } from './model';

type PointerSample = Pick<PointerEvent, 'pointerId' | 'timeStamp' | 'clientX' | 'clientY' | 'type'>;

// Use the actual viewport position, even when the source panel scrolled or
// the grab started at the edge of a wide marker.
export function dragPosition(origin: PointerSample, delta: PlanVertex, last: PointerSample | null) {
  if (last && last.pointerId === origin.pointerId && last.timeStamp >= origin.timeStamp) {
    return { x: last.clientX, y: last.clientY };
  }
  return { x: origin.clientX + delta.x, y: origin.clientY + delta.y };
}

// A browser click can be rounded to an integer, unlike its pointerup.
export function clickPosition(click: Pick<MouseEvent, 'clientX' | 'clientY' | 'timeStamp' | 'detail'>, last: PointerSample | null) {
  if (last?.type === 'pointerup' && click.detail > 0 && click.timeStamp >= last.timeStamp &&
      click.timeStamp - last.timeStamp < 700 && Math.abs(click.clientX - last.clientX) < 1 &&
      Math.abs(click.clientY - last.clientY) < 1 &&
      (!('pointerId' in click) || click.pointerId === last.pointerId)) {
    return { x: last.clientX, y: last.clientY };
  }
  return { x: click.clientX, y: click.clientY };
}

export const nudgeHint = 'Strzałki przesuwają o 1 px, Shift ze strzałką o 10 px';

type Size = { width: number; height: number };

export function nudgePlacement(pos: Placement, size: Size, key: string, fast: boolean): Placement | null {
  const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (!delta || !Array.isArray(delta) || !size.width || !size.height) return null;
  const step = fast ? 10 : 1;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return { ...pos, x: clamp(pos.x + delta[0] * step / size.width), y: clamp(pos.y + delta[1] * step / size.height) };
}

export function closesOutline(vertices: PlanVertex[], pos: PlanVertex, size: Size, touch: boolean) {
  return vertices.length >= 3 && Math.hypot((pos.x - vertices[0].x) * size.width,
    (pos.y - vertices[0].y) * size.height) <= (touch ? 12 : 5);
}
