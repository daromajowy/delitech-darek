// Angles use the displayed page. Zero degrees points up and increases clockwise.
// The radius illustrates direction and horizontal field of view, not physical range.
export type Lens = { direction: number; fov: number };
export const cameraRadius = (width: number, height: number) => Math.min(width, height) * .2;

export function cameraRay(degrees: number, distance: number) {
  const rad = degrees * Math.PI / 180;
  return { x: distance * Math.sin(rad), y: -distance * Math.cos(rad) };
}

export function cameraBearing(dx: number, dy: number) {
  return (Math.round(Math.atan2(dx, -dy) * 180 / Math.PI) + 360) % 360;
}

export function cameraSector({ direction, fov }: Lens, radius: number) {
  const segments = Math.max(2, Math.ceil(fov / 4));
  const arc = Array.from({length: segments + 1}, (_,i) =>
    cameraRay(direction - fov / 2 + i * fov / segments, radius));
  return fov === 360 ? arc : [{ x: 0, y: 0 }, ...arc];
}

export function sectorPath(lens: Lens, radius: number) {
  return 'M' + cameraSector(lens, radius).map(v => v.x.toFixed(4) + ' ' + v.y.toFixed(4)).join('L') + 'Z';
}
