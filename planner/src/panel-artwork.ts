import { mixFinish, panelFinish } from './panel-finishes';

import { f40, f50Display, ff, isJung, knownLayout, modules, type JungModule, type Panel as PanelIdentity } from './sensor-layout';
export type KeyZone = { x: number; y: number; width: number; height: number };

// LS 990: 81 mm outside, 71 mm pitch and a continuous 5 mm rim.
// Each insert occupies a full pitch. Only the key seams separate adjacent modules.
const face = 256 * 71 / 81, inset = (320 - face) / 2;
export function frameLayout(point: PanelIdentity) {
  const row = modules(point);
  if (row.length < 2) return undefined;
  return {
    height: 320 + face * (row.length - 1),
    inserts: row.map((m, i) => ({ ...m, x: inset, y: inset + i * face, size: face })),
  };
}

function jungKeys({sensor, keys}: JungModule, x: number, y: number): KeyZone[] {
  const half = face / 2;
  const seam = 1.6;
  return Array.from({length:keys}, (_,i) => {
    const right = i % 2;
    const width = sensor !== f40 ? face / 4 : keys === 1 ? face : half;
    const fullHeight = keys <= 2 || (keys === 3 && right);
    const height = sensor === f40 ? (fullHeight ? face : half) : face / (keys / 2);
    return {
      x: x + right * (face - width) + seam / 2,
      y: y + Math.floor(i / 2) * height + seam / 2,
      width: width - seam, height: height - seam,
    };
  });
}

export function panelKeyZones(point: PanelIdentity): KeyZone[] {
  const frame = frameLayout(point);
  if (frame) return frame.inserts.flatMap(m => jungKeys(m, m.x, m.y));
  if (point.frame || !knownLayout(point)) return [];
  const count = point.bindings.length;
  const zone = (x: number,y: number,width: number,height: number) => ({x,y,width,height});
  if (isJung(point.sensor)) return jungKeys({sensor:point.sensor,keys:count},inset,inset);
  if (point.sensor === ff) return Array.from({length: count}, (_,i) => {
    if (count === 4) return zone(i%2 ? 162 : 40,i<2 ? 40 : 160,118,120);
    const k = Math.floor(i/2);
    return point.rockers === 'horizontal' ? zone(40+i%2*120,40+k*61,120,57)
      : zone(k%2 ? 162 : 40,40+Math.floor(k/2)*122+i%2*59,118,59);
  });
  return [];
}

// A sample segmented readout. The LCD is a passive indicator, never a key.
const lcd = `<g stroke="#f1faf9" fill="none" stroke-width="2.1" stroke-linecap="round">
  <path d="M75 100h11m2 2v8m-2 2H75m-2 2v8m2 2h11 M99 102v8m0 4v8
    M113 100h11m2 2v8m0 4v8m-2 2h-11m-2-2v-8m0-4v-8"/>
  <circle cx="104.5" cy="123" r="1" fill="#f1faf9"/>
  <circle cx="133" cy="103" r="2.6" stroke-width="1.6"/>
  <path d="M149 101h-6q-4 0-4 4v6q0 4 4 4h6 M68 141h10m67 0h10m-5-5v10" stroke-width="1.8"/>
  <path d="M110 143v-8a2.3 2.3 0 0 1 4.6 0v8a4.2 4.2 0 1 1-4.6 0Z M112.3 140v6" stroke-width="1.5"/>
</g>`;

function jungArtwork(point: PanelIdentity & {sensor: JungModule['sensor']}) {
  const colour = panelFinish(point.sensor,point.finish).color;
  const layout = frameLayout(point);
  const height = layout?.height ?? 320;
  const inserts = layout?.inserts ?? [{sensor:point.sensor,keys:knownLayout(point)?.keys ?? 4,x:inset,y:inset}];
  const edge = mixFinish(colour, '#000000', .32);
  const artwork = inserts.map(m => {
    const buttons = jungKeys(m,0,0).map(k => {
      const led = m.sensor === f40 ? '' : `<rect x="${k.x < face/2 ? k.x+k.width-3.5 : k.x+.5}" y="${k.y + k.height/2 - 4}" width="3" height="8" rx=".8" fill="#a4b9ba"/>`;
      return `<rect x="${k.x}" y="${k.y}" width="${k.width}" height="${k.height}" rx="1.6" fill="${colour}" stroke="${edge}" stroke-width=".6"/>${led}`;
    }).join('');
    const center = m.sensor === f40 ? '' : `<rect x="${face/4+.8}" y=".8" width="${face/2-1.6}" height="${face-1.6}" rx="1.4" fill="${m.sensor===f50Display ? '#101516' : colour}"/>`;
    return `<svg x="${m.x}" y="${m.y}" width="${face}" height="${face}">${center}${m.sensor===f50Display ? lcd : ''}${buttons}</svg>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${height}" viewBox="0 0 320 ${height}">
    <rect x="32" y="32" width="256" height="${height-64}" rx="2.6" fill="${colour}" stroke="${edge}"/>
    <rect x="${inset}" y="${inset}" width="${face}" height="${face*inserts.length}" fill="#15191a" stroke="${edge}" stroke-width="1.1"/>
    ${artwork}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// A vector finish preview, not a product photo. The same artwork is used in the PDF.
// No project strings are interpolated into XML: only known geometry and palette colours.
export function panelArtwork(point: PanelIdentity): string | null {
  if (isJung(point.sensor)) return jungArtwork({...point,sensor:point.sensor});
  if (point.sensor !== 'JUNG LS TOUCH' && point.sensor !== ff) return null;
  const f = panelFinish(point.sensor, point.finish);
  const shine = f.material === 'polished' ? .46 : f.material === 'metal' ? .22 : f.material === 'gloss' ? .14 : .045;
  const light = mixFinish(f.color, '#ffffff', shine), dark = mixFinish(f.color, '#000000', shine * .5);
  const rect = (x: number, y: number, width: number, height: number, fill = 'url(#surface)', radius = 1.4) => `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" fill="${fill}" stroke="${mixFinish(f.color, '#000000', .3)}" stroke-width=".7"/>`;
  const key = (x: number, y: number, width: number, height: number) => rect(x, y, width, height) + `<path d="M${x + 1} ${y + height - 1}V${y + 1}H${x + width - 1}" fill="none" stroke="white" stroke-opacity="${f.material === 'matte' ? .14 : .4}"/>`;
  const frame = rect(32, 32, 256, 256, 'url(#frame)', 2) + `<path d="M33 286V33H286" stroke="white" stroke-opacity=".6" fill="none"/>` + rect(45, 45, 230, 230, '#202626', 1);
  let body: string;
  if (point.sensor === ff) {
    const caps = point.rockers === 'horizontal' ? Array.from({length:4},(_,i) => key(40,40+i*61,240,57))
      : point.bindings.length === 8 ? [40,162].flatMap(y => [40,162].map(x => key(x,y,118,118)))
      : [key(40,40,118,240),key(162,40,118,240)];
    body = rect(39,39,242,242,'#242b2c',1) + caps.join('')
      + [40,278].flatMap(x => [62,123,185,246].map(y => rect(x,y,2,12,'#a4d3d9'))).join('');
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
