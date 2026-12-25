import {
  numberPlacedCircuits,
  uid,
  type Circuit,
  type FloorPlan,
  type Placement,
  type PlanVertex,
  type Point,
  type Project,
  type Room,
} from './model';
import { pairedMarks, type EdgePair } from './boundary-pair';
import { clockwiseVertices } from './room-geometry';
import { boxSummary } from './box-modules';
import { circuitCodes } from './circuit-plan';
import { layersOf, pinCode, pins, scopeNames, scopeOf, type Layer } from './installation';
import { samePlan } from './floors';
import { accessPointRoom, accessPoints, cameras } from './access-points';

export type XY = PlanVertex;
export type Edit = (recipe: (p: Project) => void) => void;
export type Sheet = FloorPlan & { width: number; height: number };
export type Scale = Sheet & { a: XY; b: XY; cm: number };
export type Wall = {
  id: string;
  roomId: string;
  name: string;
  length: number;
  height: number;
  axis?: Sheet & { a: XY; b: XY };
  background?: FloorPlan;
};
export const phases = ['Nowe', 'Pozostaje', 'Do przeniesienia', 'Do usunięcia'] as const;
export type Part = { name: string; sku: string; qty: number };
export type Detail = {
  key: string;
  wall?: string;
  offset?: number;
  dimension?: 'A' | 'B';
  boundary?: string;
  edgePair?: EdgePair;
  height?: number;
  origin?: string;
  reference?: string;
  phase?: (typeof phases)[number];
  previous?: Placement;
  family?: string;
  finish?: string;
  parts?: Part[];
  floor?: string;
  depth?: number;
  cover?: string;
  opening?: string;
  inserts?: string;
  fixtureId?: string;
  angle?: number;
  note?: string;
  check?: boolean;
  xCm?: number;
  yCm?: number;
};
export type Luminaire = {
  id: string;
  symbol: string;
  model: string;
  finish: string;
  kelvin: string;
  power: string;
  method: string;
  photoId?: string;
};
export const trades = [
  'Nawiewnik',
  'Wywiewnik',
  'Rewizja',
  'Woda',
  'Odpływ',
  'Ogrzewanie podłogowe',
  'Zabudowa',
  'Otwarcie frontu',
  'Mediaport',
  'Gniazdo w szufladzie',
  'Zasilanie lustra',
  'Napęd mebla',
  'Profil LED',
  'Wypust LED',
  'Zasilacz LED',
  'Inny punkt',
] as const;
export type Trade = (typeof trades)[number];
export type Node = {
  id: string;
  code: string;
  roomId: string;
  kind: Trade;
  name: string;
  placement: Placement;
  end?: XY;
  target?: string;
  service?: string;
  who?: string;
};
export type Task = {
  id: string;
  key: string;
  text: string;
  who: string;
  due: string;
  done: boolean;
  photoId?: string;
};
export type Measure = FloorPlan & {
  id: string;
  roomId: string;
  a: XY;
  b: XY;
  manual?: number;
  checked?: boolean;
  label: string;
};
export type Architecture = {
  measurements: Measure[];
  scales: Scale[];
  walls: Wall[];
  details: Detail[];
  fixtures: Luminaire[];
  nodes: Node[];
  tasks: Task[];
  hidden?: string[];
  next?: number;
};
export function blankDesign(): Architecture {
  return { measurements: [], scales: [], walls: [], details: [], fixtures: [], nodes: [], tasks: [] };
}
// Only project a simplified copy for documents. Never replace the saved design
// or remove legacy records when a project is reopened or exported.
export function installationDocuments(p:Project):Project {
  const a=p.architecture;
  if (!a) return p;
  const details:Detail[]=[];
  for(const d of a.details) {
    const next:Detail={key:d.key};
    if (d.edgePair) next.edgePair=[...d.edgePair];
    if (d.boundary && d.dimension && d.offset!=null)
      Object.assign(next,{boundary:d.boundary,dimension:d.dimension,offset:d.offset});
    for(const field of ['height','floor','xCm','yCm','depth','cover','opening','inserts','reference'] as const) {
      if(d[field]!=null && d[field]!=='') Object.assign(next,{[field]:d[field]});
    }
    if(Object.keys(next).length>1) details.push(next);
  }
  return {...p,architecture:{...blankDesign(),measurements:a.measurements,scales:a.scales,details}};
}

export function design(p: Project) {
  return (p.architecture ??= blankDesign());
}
export function detail(p: Project, key: string) {
  const rows = design(p).details;
  let d = rows.find((o) => o.key === key);
  if (!d) rows.push((d = { key }));
  return d;
}
export type Item = {
  key: string;
  code: string;
  name: string;
  room: Room;
  pos?: Placement;
  scope: string;
  layers: Layer[];
  c?: Circuit;
  index?: number;
  pt?: Point;
  node?: Node;
  d: Detail;
  height?: number;
};
export function items(p: Project): Item[] {
  const a = p.architecture,
    details = new Map(a?.details.map((d) => [d.key, d])),
    codes = circuitCodes(p);
  const rows: Item[] = [];
  function add(row: Omit<Item, 'd'>) {
    const d = details.get(row.key) ?? { key: row.key };
    const h = row.pt
      ? (row.pt.height ?? undefined)
      : !row.index && row.c?.details?.height
        ? Number(row.c.details.height)
        : d.height;
    rows.push({ ...row, d, height: h });
  }
  for (const room of p.rooms) {
    for (const c of room.circuits) {
      const ps = pins(c);
      for (let i = 0; i < Math.max(1, ps.length); i++) {
        const key = i ? c.id + '.' + (i + 1) : c.id;
        add({
          key,
          room,
          c,
          index: i,
          pos: ps[i],
          name: c.name,
          code: pinCode(codes.get(c.id) ?? '—', i),
          scope: scopeNames[scopeOf(c)],
          layers: layersOf(c),
        });
      }
    }
    for (const pt of p.points.filter((t) => t.roomId === room.id))
      add({
        key: pt.id,
        room,
        pt,
        pos: pt.placement,
        name: pt.name || pt.sensor,
        code: pt.code || '—',
        scope: scopeNames.knx,
        layers: ['KNX'],
      });
    for (const n of a?.nodes ?? [])
      if (n.roomId === room.id)
        add({
          key: n.id,
          room,
          node: n,
          pos: n.placement,
          name: n.name,
          code: n.code,
          scope: 'Koordynacja · poza KNX',
          layers: [],
        });
  }
  for (const n of [...cameras(p), ...accessPoints(p)]) {
    const room = accessPointRoom(p, n);
    if (room)
      add({
        key: n.id,
        room,
        pos: n.placement,
        name: n.name,
        code: n.code,
        scope: scopeNames.integration,
        layers: [cameras(p).some((o) => o.id === n.id) ? 'Ochrona' : 'Sieć'],
      });
  }
  for (const n of p.homeDevices ?? []) {
    const room = p.rooms.find((r) => r.id === n.locationRoomId);
    if (room && n.placement)
      add({
        key: n.id,
        room,
        pos: n.placement,
        name: n.name,
        code: n.code,
        scope: scopeNames.integration,
        layers: ['KNX'],
      });
  }
  return rows;
}
export function cm(n: number) {
  return Math.round(n * 10) / 10;
}
// The cursor and saved mounting position must use the same units and rounding.
export function wallPosition(wall: Pick<Wall,'length'|'height'>, v: XY) {
  const offset = Math.min(wall.length, Math.max(0, cm(wall.length * v.x)));
  const height = Math.round((1 - v.y) * wall.height);
  return {offset, height, fromB: cm(wall.length - offset)};
}
export function distance(s: Sheet, a: XY, b: XY) {
  return Math.hypot((a.x - b.x) * s.width, (a.y - b.y) * s.height);
}
export const unit = (s: Scale) => s.cm / distance(s, s.a, s.b);
export const knownScale = (p: Project, page?: FloorPlan) => p.architecture?.scales.find((s) => samePlan(s, page));
// Both the plan and the advanced drawing tools calibrate a single PDF page.
export function setPageScale(p: Project, scale: Scale) {
  const a = design(p);
  a.scales = [...a.scales.filter(s => !samePlan(s, scale)), scale];
  const walls = new Set(a.walls.filter(w => samePlan(w.axis, scale)).map(w => w.id));
  for (const d of a.details) if (d.wall && walls.has(d.wall)) d.check = true;
}
export const inside = (v: XY) => [v.x, v.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1);
export const interpolate = (a: XY, b: XY, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export function projected(w: Wall, pos?: Placement) {
  if (!w.axis || !pos || !samePlan(pos, w.axis)) return;
  const { width, height, a, b } = w.axis,
    dx = (b.x - a.x) * width,
    dy = (b.y - a.y) * height;
  const t = ((pos.x - a.x) * width * dx + (pos.y - a.y) * height * dy) / (dx * dx + dy * dy);
  if (t >= 0 && t <= 1) return cm(w.length * t);
}
export function mount(p: Project, key: string, change: Partial<Detail>) {
  const row = items(p).find((r) => r.key === key);
  if (!row) return;
  const d = Object.assign(detail(p, key), change);
  if (change.wall || change.boundary) delete d.edgePair;
  if (change.edgePair) {
    delete d.wall;
    delete d.boundary;
    delete d.offset;
    delete d.dimension;
  }
  if ('wall' in change && !change.boundary) {
    delete d.boundary;
    if (!d.wall) delete d.dimension;
  }
  if ('height' in change) {
    if (row.pt) row.pt.height = change.height ?? null;
    if (row.c && !row.index) {
      const c = row.c;
      c.details ??= {};
      if (change.height == null) delete c.details.height;
      else c.details.height = String(Math.round(change.height));
      if (!Object.keys(c.details).length) delete c.details;
    }
  }
  const w = p.architecture?.walls.find((w) => w.id === d.wall);
  if ('offset' in change && w?.axis && d.offset != null && d.offset <= w.length) {
    const { a, b, documentId, page } = w.axis;
    const pos = { documentId, page, ...interpolate(a, b, d.offset / w.length) };
    if (row.pos && samePlan(row.pos, pos)) {
      if (row.node?.end) {
        const moved = { x: row.node.end.x + pos.x - row.pos.x, y: row.node.end.y + pos.y - row.pos.y };
        if (!inside(moved)) {
          d.check = true;
          return;
        }
        row.node.end = moved;
      }
      Object.assign(row.pos, pos);
    } else if (!row.pos && row.pt) row.pt.placement = pos;
    else if (!row.pos && row.c && !row.c.offPlan) {
      row.c.placement = pos;
      numberPlacedCircuits(p);
    }
  }
}
export function reverseWall(p: Project, id: string) {
  const a = design(p),
    w = a.walls.find((w) => w.id === id);
  if (!w) return;
  if (w.axis) [w.axis.a, w.axis.b] = [w.axis.b, w.axis.a];
  for (const d of a.details) if (d.wall === id && d.offset != null) {
    d.offset = cm(w.length - d.offset);
    if (d.dimension) d.dimension = d.dimension === 'A' ? 'B' : 'A';
  }
}
// Extra light positions have numbered suffixes. When one disappears its successor
// inherits the label, while its own measurements and questions follow it.
export function removePinDetails(p: Project, id: string, pin: number) {
  const a = p.architecture;
  if (!a) return;
  function keep(r: { key: string }) {
    if (r.key !== id && !r.key.startsWith(id + '.')) return true;
    const index = r.key === id ? 0 : Number(r.key.slice(id.length + 1)) - 1;
    if (index === pin) return false;
    if (index > pin) r.key = index === 1 ? id : id + '.' + index;
    return true;
  }
  a.details = a.details.filter(keep);
  a.tasks = a.tasks.filter(keep);
  if (!pin) {
    const c = p.rooms.flatMap((r) => r.circuits).find((c) => c.id === id);
    const h = a.details.find((d) => d.key === id)?.height;
    if (c && h != null) {
      c.details ??= {};
      c.details.height = String(h);
    } else if (c?.details) {
      delete c.details.height;
      if (!Object.keys(c.details).length) delete c.details;
    }
  }
}

function boundaryAxis(p:Project, item:Item) {
  const area=item.room.planArea;
  if (!area || !item.d.boundary || !samePlan(item.pos,area)) return;
  const scale=knownScale(p,area), vertices=clockwiseVertices(area);
  const index=Number(item.d.boundary.slice(5));
  const a=vertices[index], b=vertices[(index+1)%vertices.length];
  if (!scale || !a || !b) return;
  return {...scale,a,b,length:cm(distance(scale,a,b)*unit(scale))};
}

function detachDimension(d:Detail) {
  delete d.edgePair;
  delete d.wall;
  delete d.boundary;
  delete d.dimension;
  delete d.offset;
  delete d.origin;
}

export function reconcile(before: Project, p: Project) {
  const a = p.architecture;
  if (!a) return;
  const old = new Map(items(before).map((i) => [i.key, i]));
  const roomIds = new Set(p.rooms.map((r) => r.id));
  const files = new Set(p.attachments.map((x) => x.id));
  const missing = (f?: FloorPlan) => f && !files.has(f.documentId);
  a.measurements = a.measurements.filter((m) => roomIds.has(m.roomId) && !missing(m));
  a.scales = a.scales.filter((s) => !missing(s));
  a.walls = a.walls.filter((w) => roomIds.has(w.roomId));
  for (const w of a.walls) {
    if (missing(w.axis)) delete w.axis;
    if (missing(w.background)) delete w.background;
  }
  for (const f of [...a.fixtures, ...a.tasks]) if (f.photoId && !files.has(f.photoId)) delete f.photoId;
  a.nodes = a.nodes.filter((n) => roomIds.has(n.roomId) && !missing(n.placement));
  const byKey = new Map(items(p).map((i) => [i.key, i]));
  for (const n of a.nodes) if (n.target && byKey.get(n.target)?.c?.kind !== 'Oświetlenie') delete n.target;
  a.details = a.details.filter((d) => byKey.has(d.key));
  a.tasks = a.tasks.filter((t) => byKey.has(t.key));
  for (const d of a.details) {
    const item = byKey.get(d.key)!,
      prev = old.get(d.key);
    if (missing(d.previous)) delete d.previous;
    if (d.fixtureId && item.c?.kind !== 'Oświetlenie') delete d.fixtureId;
    const w = a.walls.find((w) => w.id === d.wall && w.roomId === item.room.id);
    if (d.wall && !w) {
      delete d.wall;
      delete d.offset;
      delete d.dimension;
      d.check = true;
    }
    if ((d.edgePair || d.boundary) && prev && prev.room.id!==item.room.id) detachDimension(d);
    if (d.edgePair && !pairedMarks(item,knownScale(p,item.pos))) detachDimension(d);
    if (!d.wall && !d.boundary) delete d.dimension;
    // Keep an on-plan dimension in sync with a drag. A site measurement is never silently overwritten.
    if (d.dimension && (item.pos || prev?.pos)) {
      const axis=w?.axis ? {...w.axis,length:w.length} : boundaryAxis(p,item);
      if (axis && item.pos && samePlan(axis,item.pos)) {
        const station=distance(axis,axis.a,item.pos);
        const ratio=station/distance(axis,axis.a,axis.b);
        const onLine=ratio<=1.000001 && distance(axis,item.pos,interpolate(axis.a,axis.b,ratio))<.001;
        if (d.origin==='Budowa') {
          if (!onLine || cm(axis.length*ratio)!==d.offset) d.check=true;
        } else if (onLine) d.offset=Math.min(axis.length,cm(axis.length*ratio));
        else detachDimension(d);
      } else if (d.boundary || (w?.axis && d.origin!=='Budowa')) detachDimension(d);
    }
    if (w && item.height != null && item.height > w.height) d.check = true;
    if (
      w?.axis &&
      prev?.pos &&
      JSON.stringify(prev.pos) !== JSON.stringify(item.pos) &&
      d.offset === prev.d.offset &&
      d.wall === prev.d.wall
    ) {
      const next = projected(w, item.pos);
      if (next != null && d.origin !== 'Budowa') d.offset = next;
      if (next == null || next !== d.offset) d.check = true;
    }
  }
  const changed = new Set(
    [...byKey.values()]
      .filter((i) => {
        const b = old.get(i.key);
        return (
          b &&
          JSON.stringify([
            i.pos,
            i.d,
            i.height,
            i.name,
            i.c?.control,
            i.pt?.bindings,
            i.c?.wallSet, i.c && boxSummary(i.c),
            i.node,
            i.pt?.frame,
            p.architecture?.fixtures.find((f) => f.id === i.d.fixtureId),
          ]) !==
            JSON.stringify([
              b.pos,
              b.d,
              b.height,
              b.name,
              b.c?.control,
              b.pt?.bindings,
              b.c?.wallSet, b.c && boxSummary(b.c),
              b.node,
              b.pt?.frame,
              before.architecture?.fixtures.find((f) => f.id === b.d.fixtureId),
            ])
        );
      })
      .map((i) => i.key),
  );
  for (const t of a.tasks)
    if (t.done && changed.has(t.key) && before.architecture?.tasks.find((o) => o.id === t.id)?.done) t.done = false;
}
export const noteFor = (p: Project, i: Item) => {
  const w = p.architecture?.walls.find((w) => w.id === i.d.wall);
  const f = p.architecture?.fixtures.find((f) => f.id === i.d.fixtureId);
  const length = w?.length ?? boundaryAxis(p,i)?.length;
  const led = i.node?.end && i.pos && knownScale(p, i.pos);
  const linked = i.node?.target && p.rooms.flatMap((r) => r.circuits).find((c) => c.id === i.node?.target);
  return [
    w && w.name,
    pairedMarks(i,knownScale(p,i.pos))?.map(m=>'Od granicy '+(m.edge+1)+' · '+m.cm.toLocaleString('pl-PL')+' cm').join(' · '),
    i.d.boundary && 'Granica '+(Number(i.d.boundary.slice(5))+1),
    i.d.offset != null && (i.d.dimension === 'B' && length
      ? 'od B ' + cm(length-i.d.offset) + ' cm' : 'od A ' + i.d.offset + ' cm'),
    i.height != null ? 'H ' + i.height + ' cm' : 'H do ustalenia',
    i.d.reference,
    i.d.origin,
    i.d.check && 'Sprawdź położenie',
    i.d.phase,
    i.d.xCm != null && 'X ' + i.d.xCm + ' cm',
    i.d.yCm != null && 'Y ' + i.d.yCm + ' cm',
    f &&
      [f.symbol, f.model, f.finish, f.kelvin && f.kelvin + ' K', f.power && f.power + ' W', f.method]
        .filter(Boolean)
        .join(' '),
    i.d.angle != null && 'obrót ' + i.d.angle + '°',
    i.d.family,
    i.d.finish,
    i.d.floor,
    i.d.depth != null && i.d.depth + ' mm',
    i.d.cover,
    i.d.opening,
    i.c && boxSummary(i.c),
    i.d.inserts,
    linked && linked.name,
    led && i.node?.end && i.pos && cm(distance(led, i.pos, i.node.end) * unit(led)) + ' cm',
    i.node?.service,
    i.node?.who,
    i.d.note,
  ]
    .filter(Boolean)
    .join(' · ');
};
export function nodeAt(p: Project, roomId: string, kind: Trade, placement: Placement, end?: XY, target?: string) {
  const a = design(p),
    id = uid();
  a.next = (a.next ?? 0) + 1;
  a.nodes.push({
    id,
    roomId,
    code: 'K' + String(a.next).padStart(2, '0'),
    kind,
    name: kind,
    placement,
    end,
    target,
  });
  return id;
}
