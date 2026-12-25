import type { FloorPlan, Placement, Project } from './model';
import { samePlan } from './floors';
import { polygonRoomArea, roomVertices } from './room-geometry';
import {
  cm,
  design,
  detail,
  distance,
  inside,
  items,
  knownScale,
  unit,
  type Measure,
  type Sheet,
  type XY,
} from './architecture';

export function measure(p: Project, m: Measure) {
  const scale = knownScale(p, m);
  const length = m.manual ?? (scale ? cm(distance(scale, m.a, m.b) * unit(scale)) : undefined);
  return (
    (length == null ? 'Ustal skalę' : length + ' cm') +
    ' · ' +
    (m.checked ? 'budowa' : m.manual != null ? 'ręcznie' : 'PDF')
  );
}

// Coordinates in projects are fractions of a page. Rotate and compare in PDF points.
export function fitSheets(from: Sheet, to: Sheet, src: XY[], dst: XY[]) {
  if (src.length !== 3 || dst.length !== 3) return;
  const dx = (src[1].x - src[0].x) * from.width,
    dy = (src[1].y - src[0].y) * from.height;
  const tx = (dst[1].x - dst[0].x) * to.width,
    ty = (dst[1].y - dst[0].y) * to.height;
  if (Math.hypot(dx, dy) < from.width * 0.05 || Math.hypot(tx, ty) < to.width * 0.05) return;
  if (
    Math.abs(dx * (src[2].y - src[0].y) * from.height - dy * (src[2].x - src[0].x) * from.width) <
    0.015 * from.width * from.height
  )
    return;
  const k = (dx * tx + dy * ty) / (dx * dx + dy * dy),
    l = (dx * ty - dy * tx) / (dx * dx + dy * dy);
  const map = (v: XY) => {
    const x = (v.x - src[0].x) * from.width,
      y = (v.y - src[0].y) * from.height;
    return { x: dst[0].x + (k * x - l * y) / to.width, y: dst[0].y + (l * x + k * y) / to.height };
  };
  const error = distance(to, map(src[2]), dst[2]);
  return { map, error, ok: error <= Math.hypot(to.width, to.height) * 0.003 };
}

export function pageInUse(project: Project, to: FloorPlan): boolean {
  const occupied = (o?: FloorPlan) => !!o && samePlan(to, o);
  const a = project.architecture;
  return !!(project.floors?.some(f => occupied(f.plan)) ||
    project.rooms.some(r => occupied(r.planArea)) ||
    items(project).some(i => occupied(i.pos)) ||
    project.homeDevices?.some(d => [d, ...(d.cameras ?? []), ...(d.accessPoints ?? [])].some(n => occupied(n.placement))) ||
    knownScale(project, to) || a?.measurements.some(occupied) || a?.walls.some(w => occupied(w.axis)));
}

export function replaced(p: Project, from: Sheet, to: Sheet, src: XY[], dst: XY[]) {
  const fit = fitSheets(from, to, src, dst);
  if (!fit?.ok || samePlan(from, to)) throw Error('Sprawdź dopasowanie trzech punktów.');
  const copy = structuredClone(p),
    a = design(copy);
  const source = (o?: FloorPlan) => !!o && samePlan(from, o);
  if (pageInUse(p, to)) throw Error('Docelowa strona jest już używana.');
  const scale = knownScale(copy, from);
  if (scale && (fit.error * unit(scale) * distance(from, src[0], src[1])) / distance(to, dst[0], dst[1]) > 2)
    throw Error('Odchyłka przekracza 2 cm. Popraw punkty kontrolne.');
  const map = (v: XY) => {
    const pos = fit.map(v);
    if (!inside(pos)) throw Error('Część projektu wykracza poza nowy arkusz.');
    return pos;
  };
  const ref = { documentId: to.documentId, page: to.page };
  function move(pos?: Placement) {
    if (pos && source(pos)) Object.assign(pos, ref, map(pos));
  }
  for (const f of copy.floors ?? [])
    if (source(f.plan)) {
      f.plan = { ...ref };
      f.roomsConfirmed = false;
    }
  for (const r of copy.rooms)
    if (r.planArea && source(r.planArea))
      r.planArea = polygonRoomArea(ref.documentId, ref.page, roomVertices(r.planArea).map(map));
  for (const row of items(copy))
    if (source(row.pos)) {
      move(row.pos);
      if (row.node?.end) row.node.end = map(row.node.end);
      detail(copy, row.key).check = true;
    }
  // A camera or access point can sit outside any marked room.
  for (const d of copy.homeDevices ?? []) {
    for (const n of [d, ...(d.cameras ?? []), ...(d.accessPoints ?? [])]) move(n.placement);
  }
  for (const d of a.details) move(d.previous);
  for (const s of [...a.scales, ...a.walls.map((w) => w.axis), ...a.measurements]) {
    if (s && source(s)) {
      s.a = map(s.a);
      s.b = map(s.b);
      Object.assign(s, 'width' in s ? to : ref);
    }
  }
  if (source(copy.planView)) delete copy.planView;
  return copy;
}
