import { cm, design, distance, interpolate, knownScale, mount, projected, unit, type Item, type Wall, type XY } from './architecture';
import { roomVertices } from './room-geometry';
import { roomFloor, samePlan } from './floors';
import type { Project } from './model';

export interface Side {
  id: string;
  name: string;
  wall?: Wall;
  a?: XY;
  b?: XY;
  length: number;
  offset?: number;
  gap?: number;
}

const matches = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y) < .000001;

// In PDF screen coordinates clockwise traversal puts the start of each side
// on the viewer's left when looking out from the room.
export function mountingSides(p: Project, item: Item) {
  const { room, pos } = item;
  const area = room.planArea;
  const scale = knownScale(p, area);
  const page = area ?? roomFloor(p, room)?.plan ?? pos;
  const existing = (p.architecture?.walls ?? []).filter(w => w.roomId === room.id &&
    (!w.axis || samePlan(page, w.axis)) && (!pos || !w.axis || samePlan(pos, w.axis)));
  const result: Side[] = existing.map(w => ({
    id: w.id, wall: w, name: w.name, a: w.axis?.a, b: w.axis?.b, length: w.length,
    offset: projected(w, pos),
  }));
  if (!area || (pos && !samePlan(pos, area))) return result;
  const pts = roomVertices(area);
  const signed = pts.reduce((sum, v, i) => {
    const next = pts[(i + 1) % pts.length];
    return sum + v.x * next.y - v.y * next.x;
  }, 0);
  const vertices = signed < 0 ? [pts[0], ...pts.slice(1).reverse()] : pts;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    const found = existing.some(({ axis }) => axis && samePlan(axis, area) && (
      (matches(axis.a, a) && matches(axis.b, b)) || (matches(axis.b, a) && matches(axis.a, b))));
    if (!scale || found || matches(a, b)) continue;
    const label = !area.vertices ? ['górna', 'prawa', 'dolna', 'lewa'][i] : '';
    const name = 'Ściana ' + (i + 1) + (label ? ' · ' + label : '');
    const length = cm(distance(scale, a, b) * unit(scale));
    if (length > 0) result.push({ id: 'edge:' + i, a, b, name, length });
  }
  if (pos && scale && samePlan(pos, scale)) {
    for (const side of result) {
      const { a, b, length, wall } = side;
      if (!a || !b || !length || (wall && !samePlan(wall.axis, area))) continue;
      const dx = (b.x-a.x)*scale.width, dy = (b.y-a.y)*scale.height;
      const t = Math.max(0, Math.min(1, ((pos.x-a.x)*scale.width*dx + (pos.y-a.y)*scale.height*dy) / (dx*dx + dy*dy)));
      side.gap = distance(scale, pos, interpolate(a,b,t)) * unit(scale);
      side.offset = Math.min(length, cm(length*t));
    }
  }
  return result;
}

export function assignMount(p: Project, item: Item, side: Side, values: {
  id: string; length: number; wallHeight: number; offset: number; height: number; checked: boolean;
}) {
  const { id, length, wallHeight, offset, height, checked } = values;
  if (![length, wallHeight, offset, height].every(Number.isFinite) || length <= 0 || wallHeight <= 0 ||
      offset < 0 || offset > length || height < 0 || height > Math.min(wallHeight, item.pt ? 500 : 10000)) return;
  const area = item.room.planArea;
  const scale = knownScale(p, area);
  const wall = side.wall;
  if (wall && (wall.roomId !== item.room.id || wall.height !== wallHeight || wall.length !== length)) return;
  if (!wall) {
    if (!area || !side.a || !side.b || !scale) return;
    const { documentId, page, width, height: sheetHeight } = scale;
    design(p).walls.push({
      id, name: side.name, roomId: item.room.id, length, height: wallHeight,
      axis: { documentId, page, width, height: sheetHeight, a: side.a, b: side.b },
    });
  }
  mount(p, item.key, {
    wall: wall?.id ?? id, offset, height,
    origin: checked ? 'Budowa' : offset === side.offset ? 'Z rzutu' : 'Ręcznie',
    check: false,
  });
}
