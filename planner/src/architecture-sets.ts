import {
  addControlPoint,
  numberPlacedCircuits,
  uid,
  type Circuit,
  type Point,
  type Project,
  type Placement,
} from './model';
import { samePlan } from './floors';
import {
  cm,
  distance,
  inside,
  items,
  knownScale,
  mount,
  unit,
  type Detail,
  type Item,
  type Sheet,
  type XY,
} from './architecture';

export type Kit = {
  id: string;
  name: string;
  entries: { c?: Circuit; pt?: Point; meta: Partial<Detail>; dx: number; dy: number }[];
};
export function captureKit(name: string, rows: Item[], page: Sheet, p: Project): Kit {
  const scale = knownScale(p, page);
  const a = rows[0]?.pos;
  return {
    id: uid(),
    name,
    entries: rows.map((row, index) => {
      const { c, pt, d } = structuredClone(row);
      if (c) {
        c.id = '';
        delete c.cabinetId;
        delete c.placement;
        delete c.extraPlacements;
        delete c.planNumber;
        delete c.offPlan;
        c.spec = '';
        for (const s of c.wallSet?.slots ?? []) {
          delete s.target;
          delete s.target2;
          delete s.label;
          delete s.second;
        }
        if (c.details) {
          const data = Object.fromEntries(
            Object.entries(c.details).filter(([field]) =>
              [
                'height',
                'fixture',
                'method',
                'function',
                'sockets',
                'switched',
                'finish',
                'mount',
                'drive',
                'write',
                'supply',
                'lan',
                'powerSockets',
              ].includes(field),
            ),
          );
          c.details = Object.keys(data).length ? data : undefined;
        }
      }
      if (pt) {
        pt.id = '';
        pt.roomId = '';
        pt.notes = '';
        delete pt.placement;
        delete pt.photoId;
        delete pt.code;
        pt.bindings = pt.bindings.map((b, k) => ({ id: String(k), target: '', action: 'Włącz / wyłącz' }));
        delete pt.panelPages;
        if (pt.detector)
          pt.detector = {
            kind: pt.detector.kind,
            connection: pt.detector.connection,
            manualOverride: pt.detector.manualOverride,
            rules: [],
          };
      }
      const position = a && row.pos && scale && samePlan(row.pos, page) && samePlan(a, page);
      const dx = position ? (row.pos!.x - a!.x) * page.width * unit(scale!) : index * 18;
      const dy = position ? (row.pos!.y - a!.y) * page.height * unit(scale!) : 0;
      return {
        c,
        pt,
        meta: { height: row.height, family: d.family, finish: d.finish, parts: d.parts, reference: d.reference },
        dx,
        dy,
      };
    }),
  };
}
export function insertKit(p: Project, id: string, kit: Kit, page: Sheet, origin: XY, mirror: boolean) {
  const room = p.rooms.find((r) => r.id === id),
    s = knownScale(p, page);
  if (!room) return [];
  const locations: Placement[] = kit.entries.map(({ dx, dy }, index) => ({
    documentId: page.documentId,
    page: page.page,
    x: origin.x + (mirror ? -1 : 1) * (s ? dx / unit(s) / page.width : index * 0.035),
    y: origin.y + (s ? dy / unit(s) / page.height : 0),
  }));
  if (locations.some((pos) => !inside(pos))) return [];
  const keys: string[] = [];
  kit.entries.forEach((entry, index) => {
    const { pt, c, meta } = structuredClone(entry);
    const placement = locations[index];
    if (pt) {
      const point = addControlPoint(p, room.id, pt);
      point.name = pt.name;
      point.placement = placement;
      keys.push(point.id);
    } else if (c) {
      if (mirror && c.wallSet?.direction === 'horizontal') c.wallSet.slots.reverse();
      c.id = uid();
      c.placement = placement;
      room.circuits.push(c);
      keys.push(c.id);
    }
    mount(p, keys[index], { ...meta, phase: 'Nowe' });
  });
  numberPlacedCircuits(p);
  return keys;
}

// Sources checked against the JUNG LS 990 WW product pages. Mixed frames need manual verification.
// https://www.jung-group.com/de-DE/p/Steckdose-franzoesisch-belgisches-System-Safety-Plus-Duroplast-alpinweiss/LS-1520-FKI-WW
// https://www.jung-group.com/fr-FR/p/Cadre-de-finition-2-postes-Blanc/LS-982-WW
const jungFrames = ['LS 981 WW', 'LS 982 WW', 'LS 983 WW', 'LS 984 WW', 'LS 985 WW'];
export function lsSocketParts(c?: Circuit): Partial<Detail> | undefined {
  const slots = c?.wallSet?.slots;
  if (!slots?.length || slots.length > 5 || slots.some((s) => s.type !== 'Gniazdo 230 V')) return;
  return {
    family: 'JUNG LS 990',
    finish: 'Biel alpejska · duroplast',
    parts: [
      { name: 'Ramka', sku: jungFrames[slots.length - 1], qty: 1 },
      { name: 'Gniazdo z bolcem', sku: 'LS 1520 FKI WW', qty: slots.length },
    ],
  };
}

export function shopping(p: Project) {
  const grouped = new Map<string, { name: string; sku: string; finish: string; qty: number; places: string[] }>();
  const missing: string[] = [];
  for (const i of items(p)) {
    if (i.d.phase && i.d.phase !== 'Nowe') continue;
    const { parts, family, finish } = i.d,
      place = [i.room.floor, i.room.name, i.code, i.name].join(' · ');
    const slots = i.c?.wallSet?.slots.length ?? (i.pt?.frame?.length || 1);
    const frame = !!(i.c?.wallSet || i.pt?.frame?.length || i.pt?.sensor.startsWith('JUNG F'));
    const qty = parts?.filter((t) => t.name !== 'Ramka').reduce((n, t) => n + t.qty, 0) ?? 0;
    const expected = lsSocketParts(i.c);
    const mismatch =
      parts?.some((t) => t.sku === 'LS 1520 FKI WW') &&
      (!expected ||
        expected.finish !== finish ||
        expected.family !== family ||
        parts.length !== expected.parts?.length ||
        parts.some((t) => !expected.parts?.some((f) => t.sku === f.sku && t.qty === f.qty && t.name === f.name)));
    if (
      (frame || parts?.length) &&
      (mismatch ||
        !family ||
        !finish ||
        !parts?.length ||
        parts.some((t) => !t.sku.trim()) ||
        (frame && (!parts.some((t) => t.name === 'Ramka') || qty < slots)))
    ) {
      missing.push(place);
      continue;
    }
    for (const t of parts ?? []) {
      const key = JSON.stringify([family, finish, t.sku.trim()]);
      const row = grouped.get(key) ?? {
        name: [family, t.name].join(' · '),
        finish: finish ?? '',
        sku: t.sku.trim(),
        qty: 0,
        places: [] as string[],
      };
      row.qty += t.qty;
      row.places.push(place + ' × ' + t.qty);
      grouped.set(key, row);
    }
  }
  return { rows: [...grouped.values()], missing };
}

export function concerns(p: Project, roomId: string) {
  const list = items(p).filter((i) => i.room.id === roomId);
  const issues: { key: string; text: string }[] = [];
  for (const i of list) {
    const add = (what: string) => issues.push({ key: i.key, text: i.code + ' · ' + i.name + ' · ' + what });
    if (i.d.check) add('Sprawdź położenie po zmianie');
    if (i.node?.kind.endsWith(' LED')) {
      if (!i.node.target) add('Wybierz obwód oświetlenia');
      else if (i.node.kind === 'Profil LED') {
        for (const kind of ['Wypust LED', 'Zasilacz LED'])
          if (!list.some((o) => o.node?.target === i.node!.target && o.node?.kind === kind))
            add('Brak elementu „' + kind + '”');
      } else if (i.node.kind === 'Zasilacz LED' && !i.node.service) add('Opisz dostęp serwisowy');
    }
    const a = i.pos,
      s = knownScale(p, a);
    if (!a || !i.node) continue;
    const b = i.node.end;
    for (const row of list) {
      const pos = row.pos;
      if (!pos || row.node || !samePlan(pos, a)) continue;
      if (
        b &&
        ['Zabudowa', 'Otwarcie frontu'].includes(i.node.kind) &&
        (pos.x - a.x) * (pos.x - b.x) <= 0 &&
        (pos.y - a.y) * (pos.y - b.y) <= 0
      )
        add('Sprawdź miejsce dla ' + row.code);
      if (s && ['Nawiewnik', 'Wywiewnik', 'Rewizja'].includes(i.node.kind) && row.c?.kind === 'Oświetlenie') {
        const delta = cm(distance(s, pos, a) * unit(s));
        if (delta < 20) add(row.code + ' w odległości ' + delta + ' cm · sprawdź kolizję');
      }
    }
  }
  return issues;
}
