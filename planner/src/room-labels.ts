import type { PlanVertex, RoomPlanArea } from './model';
import { pointInPolygon, roomLabelPosition, roomVertices } from './room-geometry';

type Size = { width: number; height: number };
export type LabelBox = PlanVertex & Size; // Centre and dimensions in screen pixels relative to the sheet.

/** Find the closest free centre. The floor plan itself and the pin positions never change. */
export function placeRoomLabel(label: LabelBox, room: PlanVertex[], sheet: Size, occupied: LabelBox[]) {
  const { x, y, width, height } = label;
  const gap = 7;
  const forbidden = occupied.map(box => {
    const dx = (width + box.width) / 2 + gap, dy = (height + box.height) / 2 + gap;
    return { left: box.x - dx, right: box.x + dx, top: box.y - dy, bottom: box.y + dy };
  });
  if (!forbidden.some(b => x > b.left && x < b.right && y > b.top && y < b.bottom)) {
    return { x, y, leader: false };
  }

  // On each row the nearest free position is either x itself or the end of a
  // blocked interval. Scan the edges in distance order, including stacked pins.
  const rows = [...new Set([y, height / 2, sheet.height - height / 2, ...forbidden.flatMap(b => [b.top, b.bottom])])];
  rows.sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
  forbidden.sort((a, b) => a.left - b.left);
  let best = { x, y, leader: false }, score = Infinity;
  function consider(cx: number, cy: number) {
    const distance = Math.hypot(cx - x, cy - y);
    if (distance >= score) return;
    const leader = !pointInPolygon({ x: cx, y: cy }, room);
    const clipped = cx < width / 2 || cy < height / 2 || cx + width / 2 > sheet.width || cy + height / 2 > sheet.height;
    const cost = distance + (leader ? height * 2 : 0) + (clipped ? width + height : 0);
    if (cost < score) {
      score = cost;
      best = { x: cx, y: cy, leader };
    }
  }
  function freeInterval(start: number, end: number, cy: number) {
    if (start > end) return;
    const cx = Math.min(end, Math.max(start, x));
    consider(cx, cy);
    // At a sheet edge, try keeping the entire caption on the page as well.
    const inset = Math.min(sheet.width - width / 2, Math.max(width / 2, cx));
    if (inset !== cx && inset >= start && inset <= end) consider(inset, cy);
  }
  for (const cy of rows) {
    if (Math.abs(cy - y) >= score) break;
    let start = -Infinity;
    for (const b of forbidden) {
      if (cy <= b.top || cy >= b.bottom) continue;
      freeInterval(start, b.left, cy);
      start = Math.max(start, b.right);
    }
    freeInterval(start, Infinity, cy);
  }
  return best;
}

/** Measure the visible controls, including narrow-screen pins and two-line scene labels. */
export function layoutRoomLabels(sheet: HTMLElement, areas: RoomPlanArea[]) {
  const frame = sheet.getBoundingClientRect();
  if (!frame.width || !frame.height) return;
  const pixels = (p: PlanVertex) => ({ x: p.x * frame.width, y: p.y * frame.height });
  const occupied = Array.from(sheet.querySelectorAll('.plan-marker, .circuit-pin, .camera-handle, .cad-value, .wall-edge[data-active=true] circle'), pin => {
    const r = pin.getBoundingClientRect();
    const outline = pin.matches('.selected, [data-affected=true]') ? 4 : 0;
    return {
      x: r.left + r.width / 2 - frame.left, y: r.top + r.height / 2 - frame.top,
      width: r.width + 2 * outline, height: r.height + 2 * outline,
    };
  });
  const lines = sheet.querySelectorAll<SVGLineElement>('.room-leader');
  // Read all sizes before changing any positions. Always start at the room's
  // original anchor so zooming out and back cannot accumulate a displacement.
  const labels = Array.from(sheet.querySelectorAll<HTMLElement>('.room-label'), (node, i) => {
    const { width, height } = node.getBoundingClientRect();
    const area = areas[i];
    const anchor = pixels(roomLabelPosition(area));
    const position = placeRoomLabel({ ...anchor, width, height }, roomVertices(area).map(pixels), frame, occupied);
    occupied.push({ ...position, width, height });
    return { node, line: lines[i], position, anchor };
  });
  const left = (x: number) => `${100 * x / frame.width}%`;
  const top = (y: number) => `${100 * y / frame.height}%`;
  for (const { node, line, position, anchor } of labels) {
    node.style.left = left(position.x);
    node.style.top = top(position.y);
    line.style.display = position.leader ? '' : 'none';
    if (position.leader) {
      line.setAttribute('x1', left(anchor.x));
      line.setAttribute('y1', top(anchor.y));
      line.setAttribute('x2', left(position.x));
      line.setAttribute('y2', top(position.y));
    }
  }
}
