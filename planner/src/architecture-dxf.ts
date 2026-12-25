import type { Project } from './model';
import { accessPoints, cameras } from './access-points';
import { samePlan } from './floors';
import { installationDocuments, distance, items, unit, type Item, type Scale, type XY } from './architecture';

export function cadPoint(s: Scale, v: XY) {
  const dx = (s.b.x - s.a.x) * s.width,
    dy = (s.b.y - s.a.y) * s.height;
  const x = (v.x - s.a.x) * s.width,
    y = (v.y - s.a.y) * s.height;
  const factor = (10 * unit(s)) / distance(s, s.a, s.b);
  return [factor * (dx * x + dy * y), factor * (dy * x - dx * y)].map((n) => Math.round(n * 1000) / 1000);
}
type CadItem = Pick<Item, 'key' | 'code' | 'pos' | 'd' | 'layers' | 'c' | 'pt' | 'node'>;

function symbol(i: CadItem) {
  return i.c?.kind === 'Oświetlenie'
    ? 'OPRAWA'
    : i.pt
      ? 'SENSOR'
      : i.c?.wallSet
        ? 'RAMKA'
        : i.node
          ? 'KOORD'
          : 'PUNKT';
}
const layerName = (i: CadItem) =>
  i.node ? 'KOORD' : i.layers[0] === 'Sieć' ? 'SIEC' : i.layers[0]?.toUpperCase() || 'INNE';
function planRows(p: Project, s: Scale, roomIds: string[]) {
  return items(p).filter(i => roomIds.includes(i.room.id) && i.pos && samePlan(i.pos, s));
}

export function installationDxf(p: Project, s: Scale, roomIds: string[], floorId: string) {
  const rows: CadItem[] = planRows(installationDocuments(p), s, roomIds);
  const included = new Set(rows.map(i => i.key));
  // A camera or access point may be on this floor but outside all room outlines.
  for (const [pins, layer] of [[cameras(p), 'Ochrona'], [accessPoints(p), 'Sieć']] as const) {
    for (const pin of pins) {
      const pos = pin.placement;
      if (pos?.floorId === floorId && samePlan(pos, s) && !included.has(pin.id)) {
        rows.push({key: pin.id, code: pin.code, pos, d:{key: pin.id}, layers:[layer]});
      }
    }
  }
  if (!rows.length) throw Error('Aby pobrać DXF, umieść punkty na rzucie tej kondygnacji.');
  return writeDxf(s, rows);
}

export function dxf(p: Project, s: Scale, roomIds: string[]) {
  return writeDxf(s, planRows(p, s, roomIds));
}

function writeDxf(s: Scale, rows: CadItem[]) {
  const out: (string | number)[] = [];
  const put = (...args: (string | number)[]) => {
    out.push(...args);
  };
  const section = (name: string) => put(0, 'SECTION', 2, name);
  const end = () => put(0, 'ENDSEC');
  const line = (layer: string, x: number, y: number, u: number, v: number) =>
    put(0, 'LINE', 8, layer, 10, x, 20, y, 30, 0, 11, u, 21, v, 31, 0);
  section('HEADER');
  put(9, '$ACADVER', 1, 'AC1015', 9, '$INSUNITS', 70, 4, 9, '$MEASUREMENT', 70, 1);
  end();
  section('TABLES');
  put(
    0,
    'TABLE',
    2,
    'LTYPE',
    5,
    '10',
    100,
    'AcDbSymbolTable',
    70,
    1,
    0,
    'LTYPE',
    2,
    'CONTINUOUS',
    70,
    0,
    3,
    'Solid',
    72,
    65,
    73,
    0,
    40,
    0,
    0,
    'ENDTAB',
  );
  const layers = ['0', 'KNX', 'ELEKTRYKA', 'AV', 'SIEC', 'OCHRONA', 'INNE', 'OPIS'];
  if (rows.some(i => i.node)) layers.push('KOORD');
  put(0, 'TABLE', 2, 'LAYER', 5, '20', 100, 'AcDbSymbolTable', 70, layers.length);
  layers.forEach((name, k) => put(0, 'LAYER', 2, name, 70, 0, 62, [7, 3, 1, 4, 5, 6, 8, 7, 2][k], 6, 'CONTINUOUS'));
  put(0, 'ENDTAB');
  end();
  section('BLOCKS');
  for (const name of new Set(rows.map(symbol))) {
    put(0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, 0, 20, 0, 30, 0, 3, name);
    if (name === 'RAMKA' || name === 'SENSOR') {
      line('0', -50, 50, 50, 50);
      line('0', 50, 50, 50, -50);
      line('0', 50, -50, -50, -50);
      line('0', -50, -50, -50, 50);
      if (name === 'RAMKA') line('0', 0, 50, 0, -50);
    } else {
      put(0, 'CIRCLE', 8, '0', 10, 0, 20, 0, 30, 0, 40, name === 'KOORD' ? 25 : 50);
      if (name === 'OPRAWA') {
        line('0', -35, -35, 35, 35);
        line('0', -35, 35, 35, -35);
      }
    }
    put(0, 'ENDBLK', 8, '0');
  }
  end();
  section('ENTITIES');
  const angle = (Math.atan2((s.b.y - s.a.y) * s.height, (s.b.x - s.a.x) * s.width) * 180) / Math.PI;
  for (const i of rows) {
    const [x, y] = cadPoint(s, i.pos!),
      layer = layerName(i);
    put(0, 'INSERT', 8, layer, 2, symbol(i), 10, x, 20, y, 30, 0, 50, angle - (i.d.angle ?? 0));
    put(0, 'TEXT', 8, 'OPIS', 10, x + 65, 20, y - 20, 30, 0, 40, 45, 1, i.code.replace(/[^A-Za-z0-9._-]/g, '_'));
    if (i.node?.end) {
      const [a, b] = cadPoint(s, i.node.end);
      line(layer, x, y, a, b);
    }
  }
  end();
  put(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}
