import { forgetFixture } from './dali';
import { removePinDetails } from './architecture';
import { switchUses } from './wall-set';
import type { CircuitSource } from './circuit-plan';
import { integrationPins } from './access-points';
import { isRoomSensor, portInUse } from './home-devices';
import { removeTargets, type Project } from './model';

export type PlanItem =
  | { kind: 'circuit'; id: string; roomId: string; pin?: number }
  | { kind: 'point' | 'sensor'; id: string }
  | { kind: 'camera' | 'ap'; id: string; deviceId: string };

export function circuitItem(source?: CircuitSource): PlanItem | undefined {
  if (source?.circuitId) return {kind:'circuit', id:source.circuitId, roomId:source.roomId, ...(source.pin !== undefined ? {pin:source.pin} : {})};
  if (source?.sensor?.id) return {kind:isRoomSensor(source.sensor.kind) ? 'sensor' : 'point', id:source.sensor.id};
}

export function findPlanItem(p: Project, target: PlanItem) {
  switch (target.kind) {
    case 'circuit': return p.rooms.find(r => r.id === target.roomId)?.circuits.find(c => c.id === target.id);
    case 'point': return p.points.find(pt => pt.id === target.id);
    case 'sensor': return p.homeDevices?.find(d => d.id === target.id && isRoomSensor(d.kind));
    case 'camera':
    case 'ap': {
      const owner = p.homeDevices?.find(d => d.id === target.deviceId);
      if (owner && (owner.kind === 'monitoring') === (target.kind === 'camera'))
        return integrationPins(owner).find(pin => pin.id === target.id);
    }
  }
}

// Called on the editor's draft. Keep sequence numbers and other devices intact.
export function removePlanItem(p: Project, target: PlanItem) {
  const item = findPlanItem(p,target);
  if (!item) return;
  switch (target.kind) {
    case 'circuit': {
      if (target.pin !== undefined && 'extraPlacements' in item && item.extraPlacements?.length) {
        forgetFixture(p,item,target.pin);
        removePinDetails(p,target.id,target.pin);
        if (target.pin) item.extraPlacements.splice(target.pin-1,1);
        else item.placement=item.extraPlacements.shift();
        return;
      }
      const next = removeTargets(p,[target.id]);
      const owner = next.rooms.find(r => r.id === target.roomId)!;
      owner.circuits = owner.circuits.filter(c => c.id !== target.id);
      Object.assign(p,next);
      break;
    }
    case 'sensor':
      if (!('channels' in item)) return;
      Object.assign(p,removeTargets(p,item.channels.map(c => c.id)));
      p.homeDevices = p.homeDevices!.filter(d => d.id !== target.id);
      break;
    case 'point':
      p.points = p.points.filter(pt => pt.id !== target.id);
      break;
    case 'camera':
    case 'ap': {
      const owner = p.homeDevices!.find(d => d.id === target.deviceId)!;
      if (target.kind === 'camera') owner.cameras = owner.cameras?.filter(pin => pin.id !== target.id);
      else owner.accessPoints = owner.accessPoints?.filter(pin => pin.id !== target.id);
    }
  }
}

export function requestRemoval(project: Project, target: PlanItem, edit: (fn: (p:Project) => void) => void) {
  const item = findPlanItem(project,target);
  if (!item) return false;
  const room = target.kind === 'circuit' && project.rooms.find(r => r.id === target.roomId);
  const label = ['code' in item && item.code, item.name || 'Bez nazwy', room && room.name, room && room.floor].filter(Boolean).join(' · ');
  if (target.kind==='circuit' && target.pin!==undefined && 'extraPlacements' in item && item.extraPlacements?.length) {
    if(!confirm('Usunąć tylko ten znacznik z rzutu? Pozostałe punkty i sterowanie zostaną.')) return false;
    edit(p=>removePlanItem(p,target));
    return true;
  }
  const impact = target.kind==='circuit' && switchUses(project,target.id)
    ? ' Usuniesz również przypisanie do włącznika analogowego.'
    : target.kind === 'circuit' && portInUse(project,target.id)
    ? ' Powiązane sceny, klawisze lub reguły mogą wymagać uzupełnienia.'
    : target.kind === 'point' || target.kind === 'sensor' ? ' Usuniesz również ustawienia i przypisania tego urządzenia.' : '';
  if (!confirm('Usunąć „' + label + '” z projektu' + (item.placement ? ' i rzutu' : '') + '?' + impact)) return false;
  edit(p => removePlanItem(p,target));
  return true;
}
