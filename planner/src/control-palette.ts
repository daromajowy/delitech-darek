import { detectorKinds } from './detector-config';
import { roomFloor, samePlan } from './floors';
import { addControlPoint, selectSensor, type DetectorKind, type Placement, type Project, type Room } from './model';
import { pointInPolygon, roomVertices } from './room-geometry';
import { emptyBinding, ff, isJung, isScreen, layoutName, variants, type DeviceLayout } from './sensor-layout';

export type ControlChoice = { layout: DeviceLayout } | { kind: DetectorKind };
export const groups: { title: string; choices: ControlChoice[] }[] = [
  { title: 'JUNG', choices: variants.filter(v=>isJung(v.sensor)).map(layout=>({layout})) },
  { title: 'Ekinex', choices: variants.filter(v=>v.sensor===ff).map(layout=>({layout})) },
  { title: 'Panele', choices: variants.filter(v=>isScreen(v) || v.sensor==='Inny sensor / panel').map(layout=>({layout})) },
  { title: 'Czujniki', choices: (['multi','presence','window','door'] as const).map(kind=>({kind})) },
];

export function choiceLabel(value:ControlChoice) {
  if ('kind' in value) return detectorKinds[value.kind].label;
  const v=value.layout;
  return isJung(v.sensor) || v.sensor===ff ? v.sensor+' · '+layoutName(v) : v.sensor;
}

// A new device dropped in a neighbouring room follows the outline. On a wall or
// outside the outlines use the selected room. Moving an existing pin never reassigns it.
export function mountingRoomForDrop(p:Project, selected:Room, position:Placement) {
  const floor=roomFloor(p,selected);
  if (!floor || !samePlan(floor.plan,position) ||
    ![position.x,position.y].every(v=>Number.isFinite(v) && v>=0 && v<=1)) return;
  const hits=p.rooms.filter(r=>roomFloor(p,r)?.id===floor.id && r.planArea && samePlan(r.planArea,position)
    && pointInPolygon(position,roomVertices(r.planArea)));
  return hits.length===1 ? hits[0] : selected;
}

export function insertControl(p:Project, roomId:string, value:ControlChoice, position?:Placement) {
  const room=p.rooms.find(r=>r.id===roomId);
  if (!room || p.points.length>=500) return;
  const owner=position ? mountingRoomForDrop(p,room,position) : room;
  if (!owner) return;
  const point=addControlPoint(p,owner.id,undefined,'kind' in value ? value.kind : undefined);
  if ('layout' in value) {
    const {sensor,keys,rockers}=value.layout;
    point.bindings=Array.from({length:keys},emptyBinding);
    selectSensor(point,sensor);
    if (rockers) point.rockers=rockers;
  }
  if (position) point.placement=position;
  return point;
}
