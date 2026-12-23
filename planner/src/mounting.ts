import { cm, design, distance, interpolate, knownScale, mount, projected, unit, type Item, type Sheet, type Wall, type XY } from './architecture';
import { clockwiseVertices, onSegment } from './room-geometry';
import { roomFloor, samePlan } from './floors';
import type { Placement, Project, Room } from './model';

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

function containsWall(side:Side,sides:Side[]) {
  const {a,b}=side;
  return !!a && !!b && sides.some(s=>s.wall && s.a && s.b && onSegment(s.a,a,b) && onSegment(s.b,a,b));
}

const matches = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y) < .000001;

export function mountingSides(p: Project, item: Item) {
  const sides=roomSides(p,item.room,item.pos);
  // A full wall behind a shorter fragment would incorrectly fill the window opening.
  return sides.filter(s => s.length>0 && (s.wall || !containsWall(s,sides)));
}

// A room can be picked before calibration. Its length must then be supplied by hand.
// Clockwise traversal in PDF screen coordinates puts A on the left as seen from inside.
export function roomSides(p: Project, room: Room, pos?: Placement, includeCovered = false): Side[] {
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
  const vertices = clockwiseVertices(area);
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    const found = existing.some(({ axis }) => axis && samePlan(axis, area) && (
      (matches(axis.a, a) && matches(axis.b, b)) || (matches(axis.b, a) && matches(axis.a, b))));
    if ((!includeCovered && found) || matches(a, b)) continue;
    const label = !area.vertices ? ['górna', 'prawa', 'dolna', 'lewa'][i] : '';
    const name = 'Ściana ' + (i + 1) + (label ? ' · ' + label : '');
    const length = scale ? cm(distance(scale, a, b) * unit(scale)) : 0;
    result.push({ id: 'edge:' + i, a, b, name, length });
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

export function saveSide(p: Project, roomId: string, side: Side, sheet: Sheet, input: {
  id: string; name: string; length: number; height: number;
}): Wall | undefined {
  const room = p.rooms.find(r => r.id === roomId);
  const { a, b } = side;
  const { documentId, page, width, height } = sheet;
  if (!room || !a || !b || !samePlan(room.planArea, sheet) || matches(a, b)) return;
  const sides=roomSides(p,room);
  const current = sides.find(s => s.a && s.b && (
    (matches(s.a, a) && matches(s.b, b)) || (matches(s.b, a) && matches(s.a, b))));
  if (!current || current.wall) return current?.wall;
  if (containsWall(current,sides)) return;
  if (![input.height, input.length, width, height].every(v => Number.isFinite(v) && v > 0)
      || input.height > 10000) return;
  const wall: Wall = {
    ...input, roomId, name: input.name.trim() || current.name,
    axis: { documentId, page, width, height, a, b },
  };
  design(p).walls.push(wall);
  return wall;
}

export function assignMount(p: Project, item: Item, side: Side, values: {
  id: string; length: number; wallHeight: number; offset: number; height: number; checked: boolean; from?: 'A'|'B';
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
    if (saveSide(p, item.room.id, side, scale, {
      id, name: side.name, length, height: wallHeight,
    })?.id !== id) return;
  }
  mount(p, item.key, {
    wall: wall?.id ?? id, offset, height, dimension: values.from ?? 'A',
    origin: checked ? 'Budowa' : offset === side.offset ? 'Z rzutu' : 'Ręcznie',
    check: false,
  });
}
