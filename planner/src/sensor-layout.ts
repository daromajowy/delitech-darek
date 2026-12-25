import type { Point } from './model';
import { panelFinishes } from './panel-finishes';

export function moduleAt(p: Point, index: number) {
  const pos = keyPosition(p,index);
  const part = modules(p)[pos.module];
  if (!p.frame || !part) return p;
  return { ...p, frame:undefined, sensor:part.sensor, bindings:p.bindings.slice(pos.start,pos.start+part.keys) };
}
export const f40 = 'JUNG F40', f50 = 'JUNG F50', ff = 'Ekinex FF · bez ramki (NF)';
export const f50Display = 'JUNG F50 z wyświetlaczem';
export type JungModule = { sensor: typeof f40 | typeof f50 | typeof f50Display; keys: number };
export type Rockers = 'vertical' | 'square' | 'horizontal';
export type DeviceLayout = { sensor: string; keys: number; rockers?: Rockers };
export type Panel = Pick<Point, 'sensor' | 'finish' | 'frame' | 'rockers'> & { bindings: unknown[] };
// LS 5292 D 1ST and LS 5294 D 1ST have two and four pairs of physical keys.
export const slots = (sensor: string) => sensor === f40 ? [1, 2, 3, 4] : sensor === f50 ? [2, 4, 6, 8] : sensor === f50Display ? [4, 8] : [];
export const isJung = (s: string): s is JungModule['sensor'] => s === f40 || s === f50 || s === f50Display;
export const series = (sensor: string) => sensor === f50Display ? f50 : sensor;
export const moduleName = (sensor: JungModule['sensor']) => sensor === f50Display ? 'F50 LCD' : sensor.slice(5);
export const isSmartControl = (p: Pick<Point,'sensor'>) => p.sensor === 'JUNG Smart Control 5″';
export const isScreen = (p: Pick<Point,'sensor'>) => p.sensor === 'JUNG LS TOUCH' || isSmartControl(p);

// JUNG LS 429x / 529x. A gang on F50 is a pair of physical buttons.
// Ekinex EK-ED2-TP-NF, application manual Fig. 1A. Each rocker has A and B ends.
export const variants: DeviceLayout[] = [
  ...[f50, f40, f50Display].flatMap(sensor => slots(sensor).map(keys => ({ sensor, keys }))),
  { sensor: ff, rockers: 'vertical', keys: 4 },
  { sensor: ff, rockers: 'square', keys: 8 },
  { sensor: ff, rockers: 'horizontal', keys: 8 },
  { sensor: 'JUNG LS TOUCH', keys: 6 },
  { sensor: 'JUNG Smart Control 5″', keys: 6 },
  { sensor: 'Inny sensor / panel', keys: 4 },
];

export function layoutName(layout: DeviceLayout) {
  const { sensor, keys } = layout;
  if (sensor === ff) return layout.rockers === 'horizontal' ? '4 poziome · 8 pól'
    : layout.rockers === 'square' ? '4 kwadratowe · 8 pól' : '2 pionowe · 4 pola';
  if (isJung(sensor)) return keys + (keys === 1 ? ' klawisz' : keys < 5 ? ' klawisze' : ' klawiszy');
  return isScreen(layout) ? 'Ekran dotykowy' : 'Własny model';
}
export function deviceLayout(p: Panel): DeviceLayout {
  return {sensor: p.sensor, keys: p.bindings.length,
    ...(p.sensor === ff ? {rockers: p.rockers ?? (p.bindings.length === 8 ? 'square' : 'vertical')} : {})};
}
export function knownLayout(p: Panel) {
  const layout = deviceLayout(p);
  return variants.find(v => v.sensor === layout.sensor && v.rockers === layout.rockers && v.keys === layout.keys);
}
export function modules(p: Panel): JungModule[] {
  const frame = p.frame;
  if (Array.isArray(frame) && frame.length >= 2 && frame.length <= 5 && frame[0]?.sensor === p.sensor &&
      frame.every(m => m && isJung(m.sensor) && slots(m.sensor).includes(m.keys)) &&
      frame.reduce((n,m) => n + m.keys, 0) === p.bindings.length) return frame;
  return isJung(p.sensor) && slots(p.sensor).includes(p.bindings.length) ? [{sensor: p.sensor, keys: p.bindings.length}] : [];
}
export function finishOptions(p: Panel) {
  const row = modules(p);
  return panelFinishes(row.some(m => m.sensor === f40) ? f40 : p.sensor);
}
export function sensorLabel(p: Point) {
  const row = modules(p);
  if (row.length > 1) return 'JUNG LS 990 · ramka pionowa ×' + row.length + ' · ' + row.map(m => moduleName(m.sensor) + ' (' + m.keys + ')').join(' + ');
  if (!isJung(p.sensor) && p.sensor !== ff) return p.model || p.sensor;
  const variant = knownLayout(p);
  return p.sensor + ' · ' + (variant ? layoutName(variant) : 'układ do sprawdzenia');
}
export function keyPosition(p: Point, index: number) {
  const row = modules(p);
  let start = 0;
  for (const [i, m] of row.entries()) {
    if (index < start + m.keys) return {module: i, start, key: index - start};
    start += m.keys;
  }
  return {module: 0, start: 0, key: index};
}
export function keyLabel(p: Point, i: number) {
  const pos = keyPosition(p, i);
  if (p.frame) return `M${pos.module+1} · K${pos.key+1}`;
  if (p.sensor === ff && knownLayout(p)) {
    const vertical = p.bindings.length === 4;
    const rocker = vertical ? i % 2 : Math.floor(i / 2);
    return `${rocker+1}${(vertical ? i >= 2 : i % 2) ? 'B' : 'A'}`;
  }
  return String(i+1);
}
export const emptyBinding = () => ({ id: crypto.randomUUID(), target: '', action: 'Włącz / wyłącz' });
// Old projects can contain mixed frames. Keep them readable without silently
// changing the physical key count or the saved bindings.
export function frameConflicts(frame: JungModule[] = []) {
  return frame.flatMap((m,i)=>series(m.sensor)===series(frame[0].sensor) ? [] : [i+1]);
}
export function splitFrame(p: Point) {
  let offset = 0;
  return modules(p).map(m => {
    const bindings = p.bindings.slice(offset, offset+m.keys);
    offset += m.keys;
    return { ...m, bindings };
  });
}
export function assembleFrame(p: Point, parts: ReturnType<typeof splitFrame>) {
  if (!parts.length || parts.length > 5 || parts.some(m => !slots(m.sensor).includes(m.keys) || m.keys !== m.bindings.length)) throw new Error('Nieprawidłowa ramka');
  if (frameConflicts(parts).length) throw new Error('W jednej ramce można łączyć tylko sensory tej samej serii JUNG.');
  p.sensor = parts[0].sensor;
  p.bindings = parts.flatMap(m => m.bindings);
  if (parts.length > 1) p.frame = parts.map(({sensor, keys}) => ({sensor, keys}));
  else delete p.frame;
  delete p.photoId;
  delete p.model;
  delete p.rockers;
  p.deviceType = 'Sensor KNX';
  const options = finishOptions(p);
  if (!options.some(f => f.id === p.finish)) p.finish = options[0].id;
}
