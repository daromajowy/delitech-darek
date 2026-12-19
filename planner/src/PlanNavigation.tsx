import { useLayoutEffect, useRef } from 'react';
import { Icon } from './components';
import { roomIcon, type Room } from './model';
import { roomColorStyle } from './room-colors';
import { useHorizontalWheel } from './useHorizontalWheel';

export function RoomStrip({ rooms, current, select, inScene, addRoom, hover }: {
  hover?: string;
  rooms: Room[]; current?: string; select: (id: string) => void; inScene: string[]; addRoom?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useHorizontalWheel(ref);
  useLayoutEffect(() => {
    const strip = ref.current;
    const active = strip?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!strip || !active) return;
    const outer = strip.getBoundingClientRect(), item = active.getBoundingClientRect();
    if (item.left < outer.left) strip.scrollLeft += item.left - outer.left - 6;
    if (item.right > outer.right) strip.scrollLeft += item.right - outer.right + 6;
  }, [current]);
  return <div ref={ref} className="room-strip work-strip" role="group" aria-label="Pomieszczenia na kondygnacji">
    {rooms.map(room => {
      const included = inScene.includes(room.id);
      const label = [room.name, room.area != null && room.area.toLocaleString('pl') + ' m²', included && 'W wybranej scenie'].filter(Boolean).join(' · ');
      return <button key={room.id} type="button" aria-label={label} title={label} style={roomColorStyle(room)}
        aria-pressed={room.id === current} data-drop-room={room.id} data-drop-active={room.id === hover} data-in-scene={included} onClick={() => select(room.id)}>
        <Icon name={roomIcon(room.name)} size={19}/><span>{room.name}</span>
      </button>;
    })}
    <button className="add-room-shortcut" type="button" onClick={() => addRoom?.()} disabled={!addRoom}
      aria-label="Dodaj pomieszczenie" title={addRoom ? 'Dodaj pomieszczenie' : 'Osiągnięto limit pomieszczeń w projekcie'}>
      <Icon name="Plus"/>{!rooms.length && <span>Dodaj pomieszczenie</span>}
    </button>
  </div>;
}
