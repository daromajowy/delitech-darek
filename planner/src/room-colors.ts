import type { CSSProperties } from 'react';
import type { Room } from './model';

export const roomPalette = [
  { name: 'Miętowy', fill: '#A8DCC8', deep: '#145740', stroke: '#397D65' },
  { name: 'Brzoskwiniowy', fill: '#F3C4A2', deep: '#803F17', stroke: '#A16238' },
  { name: 'Błękitny', fill: '#ACCFEA', deep: '#1C4E76', stroke: '#427DA6' },
  { name: 'Lawendowy', fill: '#CBBCE8', deep: '#553680', stroke: '#7860A4' },
  { name: 'Maślany', fill: '#EDDA91', deep: '#65510D', stroke: '#8E7728' },
  { name: 'Pudrowy róż', fill: '#EDB9CE', deep: '#7C3152', stroke: '#A35D7A' },
  { name: 'Szałwiowy', fill: '#C6D7AB', deep: '#3F571E', stroke: '#6D844B' },
  { name: 'Turkusowy', fill: '#A4DBDB', deep: '#08575C', stroke: '#3F8186' },
  { name: 'Koralowy', fill: '#EFB5AD', deep: '#84362A', stroke: '#A56157' },
  { name: 'Barwinkowy', fill: '#B9C6EB', deep: '#344C82', stroke: '#6079AA' },
  { name: 'Piaskowy', fill: '#DECDB3', deep: '#634A2A', stroke: '#8C7453' },
  { name: 'Liliowy', fill: '#DEBEE0', deep: '#6D3674', stroke: '#95649B' },
] as const;

export function roomColor(room: Pick<Room, 'color'>) {
  return roomPalette.find(color => color.fill === room.color) ?? roomPalette[0];
}

/** Opposite shades keep the two kinds of pin legible on both light and dark drawings. */
export function markerColors(room: Pick<Room, 'color'> | undefined, kind: 'circuit' | 'point') {
  const { fill, deep } = roomColor(room ?? {});
  return kind === 'circuit'
    ? { backgroundColor: fill, borderColor: deep, color: '#152025' }
    : { backgroundColor: deep, borderColor: fill, color: '#FFFFFF' };
}

/** Give uncoloured rooms a persistent, least-used pastel; keep all existing choices. */
export function assignRoomColors(rooms: Room[]) {
  const counts = roomPalette.map(color => rooms.filter(room => room.color === color.fill).length);
  for (const room of rooms) {
    if (roomPalette.some(color => color.fill === room.color)) continue;
    const index = counts.indexOf(Math.min(...counts));
    room.color = roomPalette[index].fill;
    counts[index]++;
  }
}

export function roomColorStyle(room: Pick<Room, 'color'>): CSSProperties {
  const color = roomColor(room);
  return { '--room-fill': color.fill, '--room-stroke': color.stroke } as CSSProperties;
}
