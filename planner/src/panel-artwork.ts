import { mixFinish, panelFinish } from './panel-finishes';

import { f40, f50, ff, knownLayout, modules, type Panel as PanelIdentity } from './sensor-layout';
export type KeyZone = { x: number; y: number; width: number; height: number };

// Each insert crops the 230-unit face of a single sensor into a 220-unit slot.
// The drawing and its clickable keys must use the same offsets and pitch.
const face = 230, inset = 45, slot = 220, pitch = 256 * 71 / 81;
export function frameLayout(point: PanelIdentity) {
  const row = modules(point);
  if (row.length < 2) return undefined;
  return {
    height: 320 + pitch * (row.length - 1),
    inserts: row.map((m, i) => ({ ...m, x: 50, y: 50 + i * pitch, size: slot })),
  };
}

export function panelKeyZones(point: PanelIdentity): KeyZone[] {
  const frame = frameLayout(point);
  if (frame) return frame.inserts.flatMap(m => {
    const ratio = m.size / face;
    return panelKeyZones({sensor:m.sensor,finish:point.finish,bindings:Array(m.keys)}).map(z => ({
      x: m.x + (z.x - inset) * ratio, y: m.y + (z.y - inset) * ratio,
      width: z.width * ratio, height: z.height * ratio,
    }));
  });
  if (point.frame || !knownLayout(point)) return [];
  const count = point.bindings.length;
  const zone = (x: number,y: number,width: number,height: number) => ({x,y,width,height});
  if (point.sensor === f50) {
    const pitch = 229 / (count / 2);
    return Array.from({length: count}, (_,i) => zone(i%2 ? 219 : 47,47+Math.floor(i/2)*pitch,54,pitch-3));
  }
  if (point.sensor === f40) {
    if (count === 1) return [zone(47,47,226,226)];
    return Array.from({length: count}, (_,i) => zone(i%2 ? 161 : 47,i<2 ? 47 : 161,112,count === 2 || (count === 3 && i === 1) ? 226 : 111));
  }
  if (point.sensor === ff) return Array.from({length: count}, (_,i) => {
    if (count === 4) return zone(i%2 ? 162 : 40,i<2 ? 40 : 160,118,120);
    const k = Math.floor(i/2);
    return point.rockers === 'horizontal' ? zone(40+i%2*120,40+k*61,120,57)
      : zone(k%2 ? 162 : 40,40+Math.floor(k/2)*122+i%2*59,118,59);
  });
  return [];
}

// A vector finish preview, not a product photo. The same artwork is used in the PDF.
// No project strings are interpolated into XML: only known geometry and palette colours.
export function panelArtwork(point: PanelIdentity): string | null {
  if (!['JUNG F40', 'JUNG F50', 'JUNG LS TOUCH', 'Ekinex FF · bez ramki (NF)'].includes(point.sensor)) return null;
  const layout = frameLayout(point);
  if (layout) {
    const { height } = layout;
    const colour = panelFinish(point.sensor,point.finish).color;
    const inserts = layout.inserts.map(m => {
      const part = panelArtwork({sensor:m.sensor,finish:point.finish,bindings:Array(m.keys)})!;
      return `<svg x="${m.x}" y="${m.y}" width="${m.size}" height="${m.size}" viewBox="${inset} ${inset} ${face} ${face}"><image href="${part}" width="320" height="320"/></svg>`;
    }).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${height}" viewBox="0 0 320 ${height}"><rect x="32" y="32" width="256" height="${height-64}" rx="3" fill="${colour}" stroke="#777"/>${inserts}</svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const f = panelFinish(point.sensor, point.finish);
  const shine = f.material === 'polished' ? .46 : f.material === 'metal' ? .22 : f.material === 'gloss' ? .14 : .045;
  const light = mixFinish(f.color, '#ffffff', shine), dark = mixFinish(f.color, '#000000', shine * .5);
  const rect = (x: number, y: number, width: number, height: number, fill = 'url(#surface)', radius = 1.4) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${mixFinish(f.color, '#000000', .3)}" stroke-width=".7"/>`;
  const key = (x: number, y: number, width: number, height: number) => rect(x, y, width, height) + `<path d="M${x + 1} ${y + height - 1}V${y + 1}H${x + width - 1}" fill="none" stroke="white" stroke-opacity="${f.material === 'matte' ? .14 : .4}"/>`;
  const frame = rect(32, 32, 256, 256, 'url(#frame)', 2) + `<path d="M33 286V33H286" stroke="white" stroke-opacity=".6" fill="none"/>` + rect(45, 45, 230, 230, '#202626', 1);
  let body: string;
  const zones = panelKeyZones(point);
  if (point.sensor === ff) {
    const caps = point.rockers === 'horizontal' ? Array.from({length:4},(_,i) => key(40,40+i*61,240,57))
      : point.bindings.length === 8 ? [40,162].flatMap(y => [40,162].map(x => key(x,y,118,118)))
      : [key(40,40,118,240),key(162,40,118,240)];
    body = rect(39,39,242,242,'#242b2c',1) + caps.join('')
      + [40,278].flatMap(x => [62,123,185,246].map(y => rect(x,y,2,12,'#a4d3d9'))).join('');
  } else if (point.sensor === f50 || point.sensor === f40) {
    const keys = zones.length ? zones : panelKeyZones({sensor:point.sensor,finish:point.finish,bindings:Array(4)});
    body = frame + (point.sensor === f50 ? key(104,47,112,226) : '')
      + keys.map(z => key(z.x,z.y,z.width,z.height)).join('')
      + (point.sensor === f50 ? keys.map(z => rect(z.x<160 ? 98 : 219,z.y+z.height/2-4,3,8,'#b4d3d4')).join('') : '');
  } else {
    const screen = mixFinish(f.color, '#ffffff', .06);
    body = frame + rect(48, 48, 224, 224, '#171a1b', 1) + rect(61, 61, 198, 198, screen, 0)
      + `<path d="M61 92H259M61 175H259M160 92V245M61 245H259" stroke="${dark}" stroke-opacity=".6" fill="none"/>`
      + [106, 210].flatMap(x => [134, 211].map(y => `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="${dark}" stroke-width="2"/>`)).join('');
  }
  const texture = f.material === 'metal' ? `<rect x="32" y="32" width="256" height="256" rx="2" fill="url(#brush)" opacity=".07" style="mix-blend-mode:soft-light"/>` : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320"><defs>
    <linearGradient id="surface" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${light}"/><stop offset=".44" stop-color="${f.color}"/><stop offset=".73" stop-color="${dark}"/><stop offset="1" stop-color="${light}"/></linearGradient>
    <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${light}"/><stop offset=".48" stop-color="${f.color}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <pattern id="brush" width="3" height="2" patternUnits="userSpaceOnUse"><path d="M0 .5H3" stroke="white" stroke-width=".5"/></pattern>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#23323a" flood-opacity=".16"/></filter>
    </defs><g filter="url(#shadow)">${body}</g>${texture}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
