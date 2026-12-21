import { hasRoomFunction } from './behavior';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from './components';
import { FloorEditor } from './FloorEditor';
import { MAX_FLOORS, namedRoom, roomFloor, samePlan } from './floors';
import { roomIcon, type Attachment, type Floor, type Project, type Room } from './model';
import { roomColorStyle } from './room-colors';
import { useHorizontalWheel } from './useHorizontalWheel';
import './room-strip.css';

export function RoomStrip({ project, floor, room, select, selectFloor, inScene = [], addRoom, hover, edit, upload, busy, step }: {
  project: Project; floor?: Floor; room?: Room; step: number; select: (id: string) => void; selectFloor: (id: string) => void;
  hover?: string; inScene?: string[]; addRoom?: (name?: string) => void;
  edit: (fn: (p: Project) => void) => void; upload: (file: File) => Promise<Attachment | undefined>; busy: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<Floor | 'new'>();
  useHorizontalWheel(ref);
  useLayoutEffect(() => {
    const strip = ref.current;
    const active = strip?.querySelector<HTMLElement>('.floor-cluster[data-current=true] .floor-rooms [aria-pressed=true]');
    if (!strip || !active) return;
    const reveal = () => {
      const outer = strip.getBoundingClientRect(), item = active.getBoundingClientRect();
      if (item.left < outer.left) strip.scrollLeft += item.left - outer.left - 4;
      else if (item.right > outer.right) strip.scrollLeft += item.right - outer.right + 4;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [room?.id, floor?.id, project.rooms.length, project.floors?.length, step]);
  const floors = project.floors ?? [];
  const grouped = new Map<string, Room[]>();
  for (const r of project.rooms) {
    const id = roomFloor(project,r)?.id;
    if (id) {
      if (!grouped.has(id)) grouped.set(id,[]);
      grouped.get(id)!.push(r);
    }
  }
  const full = floors.length >= MAX_FLOORS;
  return <div className="work-strip room-dock">
    <div ref={ref} className="room-strip" role="region" aria-label="Pomieszczenia według kondygnacji" tabIndex={0}>
      {floors.map(f => {
        const rooms = grouped.get(f.id) ?? [];
        const current = floor?.id === f.id;
        const plan = project.attachments.find(a => a.id === f.plan?.documentId);
        const info = f.plan ? `${plan?.name ?? 'PDF'} · str. ${f.plan.page} · ${f.roomsConfirmed ? 'potwierdzono' : 'sprawdź obrysy'}` : 'Dodaj rzut PDF';
        return <section className="floor-cluster" aria-label={f.name} key={f.id} data-current={current}
          style={{ '--room-slots': Math.max(1, rooms.length) } as CSSProperties}>
          <div className="floor-rooms">
            {rooms.map(r => {
              const included = inScene.includes(r.id);
              const incomplete = f.plan && (!namedRoom(r) || !samePlan(f.plan,r.planArea));
              const label = [r.name || 'Bez nazwy', f.name, r.area != null ? r.area.toLocaleString('pl') + ' m²' : 'Powierzchnia do ustalenia',
                incomplete && (!namedRoom(r) ? 'Brak nazwy' : 'Brak obrysu'), included && 'W wybranej scenie'].filter(Boolean).join(' · ');
              return <button key={r.id} type="button" aria-label={label} title={label} style={roomColorStyle(r)}
                aria-pressed={r.id === room?.id} data-drop-room={r.id} data-drop-active={r.id === hover}
                data-pending={incomplete || (step === 1 && !hasRoomFunction(project,r))} data-in-scene={included} onClick={() => select(r.id)}>
                <Icon name={roomIcon(r.name)} size={19}/><span>{r.name || 'Bez nazwy'}</span>
              </button>;
            })}
            {!rooms.length && <button type="button" aria-pressed={current} onClick={()=>selectFloor(f.id)} title={f.name}>
              <Icon name="Building2" size={18}/><span>Brak pomieszczeń</span>
            </button>}
          </div>
          <div className="floor-caption">
            <button type="button" className="floor-select" title={f.name+' · '+info} aria-label={'Kondygnacja '+f.name}
              aria-pressed={current} onClick={()=>selectFloor(f.id)}><span>{f.name}</span></button>
            <button type="button" aria-label={'Ustawienia kondygnacji '+f.name} title={'Ustawienia · '+info} onClick={()=>setEditing(f)}>
              <Icon name="Pencil" size={13}/>
            </button>
          </div>
        </section>;
      })}
    </div>
    <div className="strip-actions">
      <div>
        <button type="button" className="add-room-shortcut" data-guide="add-room" aria-label="Dodaj pomieszczenie" onClick={()=>addRoom?.()} disabled={!addRoom}
          title={addRoom ? 'Dodaj pomieszczenie · '+floor?.name : 'Osiągnięto limit pomieszczeń'}>
          <Icon name="Plus" size={16}/>
        </button>
        <label title="Dodaj pomieszczenie z szablonu"><Icon name="ChevronDown" size={15}/>
          <select value="" aria-label="Dodaj pomieszczenie z szablonu" disabled={!addRoom}
            onChange={e=>{ if(e.target.value) addRoom?.(e.target.value); }}>
            <option value="" disabled>Z szablonu…</option>
            {['Salon','Kuchnia','Sypialnia','Łazienka','Gabinet','Taras'].map(n=><option key={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <button type="button" className="add-floor-shortcut" data-guide="add-floor" aria-label="Dodaj kondygnację" disabled={busy || full}
        title={full ? 'Osiągnięto limit kondygnacji' : 'Dodaj kondygnację'} onClick={()=>setEditing('new')}>
        <Icon name="Plus" size={16}/><Icon name="Layers" size={15}/>
      </button>
    </div>
    {editing && <FloorEditor project={project} floor={editing === 'new' ? undefined : editing} edit={edit} upload={upload} busy={busy}
      close={()=>setEditing(undefined)} saved={id=>{ if (id !== floor?.id) selectFloor(id); }}/>}
  </div>;
}
