import { Field } from './components';
import { circuitLimit } from './circuit-plan';
import { keepPosition, moveRoomDevice } from './device-room';
import { roomFloor } from './floors';
import { zoneName } from './home-devices';
import type { Circuit, Point, Project, Room } from './model';

export function RoomSelect({ project, value, label, empty, circuit, change }: {
  project: Project; value: string; label: string; empty?: string; circuit?: boolean; change: (id: string) => void;
}) {
  const names = project.rooms.map(r => zoneName(r));
  const options = names.map((name, i) => names.indexOf(name) === names.lastIndexOf(name)
    ? name : `${name} (${names.slice(0, i + 1).filter(n => n === name).length})`);
  return <Field label={label}>
    <select className="device-room-select" aria-label={label} value={value}
      title={options[project.rooms.findIndex(r => r.id === value)] || empty}
      onChange={event => change(event.currentTarget.value)}>
      {empty && <option value="">{empty}</option>}
      {project.rooms.map((r, i) => {
        const full = circuit && value !== r.id && r.circuits.length >= circuitLimit;
        return <option key={r.id} value={r.id} disabled={full}>{options[i]}{full ? ' · limit obwodów' : ''}</option>;
      })}
    </select>
  </Field>;
}

export function DeviceRoomField({ project, device, room, edit, moved }: {
  project: Project; device: Point | Circuit; room: Room; edit: (fn: (p: Project) => void) => void;
  moved: (to: Room, reposition: boolean) => void;
}) {
  const circuit = !('roomId' in device);
  function change(id: string) {
    const to = project.rooms.find(r => r.id === id);
    if (!to || to.id === room.id || (circuit && to.circuits.length >= circuitLimit)) return;
    const clear = !keepPosition(project, room, to, device.placement, circuit && device.kind === 'Zewnętrzne') ||
      (circuit && !!device.extraPlacements?.some(pos=>!keepPosition(project,room,to,pos,device.kind==='Zewnętrzne')));
    const plan = to.planArea ?? roomFloor(project, to)?.plan;
    if (clear) {
      const hint = plan ? 'Wskaż nowe miejsce na rzucie.' : 'Na tej kondygnacji nie ma jeszcze rzutu.';
      if (!confirm(`Przenieść „${device.name}” do „${zoneName(to)}”? Poprzednia pozycja nie pasuje do tego pomieszczenia. Zdejmiemy znaczniki tej pozycji z rzutu. Ustawienia i powiązania pozostaną. ${hint}`)) return;
    }
    edit(p => { moveRoomDevice(p, device.id, room.id, to.id, clear); });
    moved(to, clear && !!plan);
  }
  return <RoomSelect label="Pomieszczenie" project={project} value={room.id} circuit={circuit} change={change}/>;
}
