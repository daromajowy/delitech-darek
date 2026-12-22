import type { Point, Project } from './model';
import { detectorConnections } from './detector-config';
import { pointReadings } from './home-devices';
import { roomFloor, roomLabels } from './floors';
import { sensorLabel } from './sensor-layout';

export function briefPoint(p: Project, pt: Point) {
  const detector = pt.detector;
  const readings = detector ? pointReadings(p, pt) : [];
  const model = sensorLabel(pt);
  const name = pt.name?.trim() || model || '';
  const details = [pt.deviceType || 'Sensor KNX'];
  if (model && model.trim().toLowerCase() !== name.toLowerCase()) details.push(model);
  const pending: string[] = [];
  if (!pt.finish || pt.finish === 'Do ustalenia') pending.push('wykończenie');
  else details.push('Wykończenie: ' + pt.finish);
  if (pt.height == null) pending.push('wysokość montażu');
  else details.push('Montaż: ' + pt.height + ' cm');
  if (detector) {
    if (detector.connection === 'undecided') pending.push('podłączenie');
    else details.push('Podłączenie: ' + detectorConnections[detector.connection]);
    if (!detector.rules.length && !readings.some(port => port.channel.rule)) pending.push('reakcje');
    details.push('Ręczne pierwszeństwo: ' + (detector.manualOverride ? 'tak' : 'nie'));
  }
  const placement = pt.placement;
  const plan = placement && p.attachments.find(a => a.id === placement.documentId);
  if (placement && plan) details.push('Rzut: ' + plan.name + ' · strona ' + placement.page);
  else pending.push('pozycja na rzucie');

  const measurements = readings.filter(port => !port.channel.rule)
    .map(port => port.field.name + ' (' + port.field.unit + ')');
  if (measurements.length) details.push('Odczyt: ' + measurements.join(', '));
  return { name, details, pending, rules: readings.filter(port => port.channel.rule) };
}

export function briefPointGroups(p: Project) {
  const labels = roomLabels(p, 'floor');
  const byRoom = new Map<string, Point[]>();
  for (const point of p.points) {
    if (!byRoom.has(point.roomId)) byRoom.set(point.roomId, []);
    byRoom.get(point.roomId)!.push(point);
  }

  // Follow the floor strip, including older rooms that only have a floor name.
  type Group = { floor: string; room: string; points: Point[]; localTargets: Map<string, string> };
  const floors = new Map<string, Group[]>((p.floors ?? []).map(f => [f.name, []]));
  for (const room of p.rooms) {
    const points = byRoom.get(room.id);
    if (!points) continue;
    const floor = roomFloor(p, room)?.name || room.floor || 'Bez kondygnacji';
    if (!floors.has(floor)) floors.set(floor, []);
    floors.get(floor)!.push({
      floor, room: labels.get(room.id) || 'Bez nazwy', points,
      localTargets: new Map(room.circuits.map(c => [c.id, c.name])),
    });
    byRoom.delete(room.id);
  }
  const groups = [...floors.values()].flat();
  if (byRoom.size) groups.push({
    floor: 'Bez kondygnacji', room: 'Bez przypisania do pomieszczenia',
    points: [...byRoom.values()].flat(), localTargets: new Map(),
  });
  return groups;
}
