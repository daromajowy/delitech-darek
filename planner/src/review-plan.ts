import type { DetectorSimulation } from './detector-behavior';
import { pendingLight } from './scene-timing';
import { coverage, homePorts, zoneStateId } from './home-devices';
import { roomFloor } from './floors';
import type { FloorPlan, Project, Room } from './model';

export interface ReviewPlanPage extends FloorPlan {
  id: string;
  label: string;
  floorId?: string;
  roomIds: string[];
  pointIds: string[];
  circuitIds: string[];
  roomEffects: Record<string, string[]>;
}

export interface ReviewPlanTargets {
  pages: ReviewPlanPage[];
  unplacedRoomIds: string[];
  sourceUnplaced: boolean;
}

/** Use this trial's actual results. Previous values and other devices that can
 * launch the same scene are not participants in the current action. */
export function reviewPlanTargets(project: Project, result?: DetectorSimulation, sourcePointId?: string): ReviewPlanTargets {
  const targets: ReviewPlanTargets = { pages: [], unplacedRoomIds: [], sourceUnplaced: false };
  if (!result) return targets;
  const plans = new Map(project.attachments.filter(a => a.mime === 'application/pdf').map(a => [a.id, a.name]));
  const validPage = (plan?: FloorPlan): plan is FloorPlan =>
    !!plan && plans.has(plan.documentId) && Number.isInteger(plan.page) && plan.page > 0;
  const pages = new Map<string, ReviewPlanPage>();
  const locatedRoomCounts = new Map<string, number>();
  function pageFor(room: Room | undefined, plan: FloorPlan) {
    const floor = roomFloor(project, room);
    const id = JSON.stringify([floor?.id ?? room?.floor ?? '', plan.documentId, plan.page]);
    let page = pages.get(id);
    if (!page) {
      const name = floor?.name || room?.floor;
      page = { id, floorId: floor?.id, documentId: plan.documentId, page: plan.page,
        label: [name, plans.get(plan.documentId), `str. ${plan.page}`].filter(Boolean).join(' · '),
        roomIds: [], pointIds: [], circuitIds: [], roomEffects: Object.create(null) };
      pages.set(id, page);
    }
    return page;
  }

  const changed = new Set(result.changed);
  const executed = new Set([...changed, ...Object.keys(result.controlEffects ?? {}), ...(result.scheduled ?? []).map(e => e.target)]);
  const ports = homePorts(project);
  const shared = ports.filter(port => executed.has(port.id));
  const zoned = ports.filter(port => port.device.kind === 'ventilation' && port.channel.key === 'mode');
  for (const room of project.rooms) {
    const circuits = [
      ...room.circuits.filter(circuit => executed.has(circuit.id)),
      ...zoned.filter(port => executed.has(zoneStateId(port.id,room.id)))
        .map(port => ({id:zoneStateId(port.id,room.id),name:'Rekuperacja · ' + port.device.code})),
      ...shared.filter(port => coverage(port.device).includes(room.id)).map(port => ({ id: port.id, name: port.label })),
    ];
    if (!circuits.length) continue;
    const area = room.planArea;
    const hasOutline = validPage(area) && Number.isFinite(area.x) && Number.isFinite(area.y)
      && area.width > 0 && area.height > 0 && Number.isFinite(area.width) && Number.isFinite(area.height);
    if (!hasOutline) targets.unplacedRoomIds.push(room.id);
    const plan = hasOutline ? area : roomFloor(project, room)?.plan;
    if (!validPage(plan)) continue;
    const page = pageFor(room, plan);
    page.roomIds.push(room.id);
    page.circuitIds.push(...circuits.map(c => c.id));
    page.roomEffects[room.id] = circuits.map(c =>
      [c.name, changed.has(c.id) && result.values[c.id], pendingLight(result, c.id), result.controlEffects?.[c.id]].filter(Boolean).join(' · '));
    if (hasOutline) locatedRoomCounts.set(page.id, (locatedRoomCounts.get(page.id) ?? 0) + 1);
  }

  if (sourcePointId) {
    const point = project.points.find(p => p.id === sourcePointId);
    const room = project.rooms.find(r => r.id === point?.roomId);
    const placement = point?.placement;
    if (validPage(placement) && Number.isFinite(placement.x) && Number.isFinite(placement.y)) {
      pageFor(room, placement).pointIds.push(sourcePointId);
    } else {
      targets.sourceUnplaced = true;
      const plan = validPage(room?.planArea) ? room.planArea : roomFloor(project, room)?.plan;
      if (validPage(plan)) pageFor(room, plan);
    }
  }
  // Show the page with the most visible recipients first. For equally useful
  // pages prefer the one containing the source, then keep the project order.
  targets.pages = [...pages.values()].sort((a, b) =>
    (locatedRoomCounts.get(b.id) ?? 0) - (locatedRoomCounts.get(a.id) ?? 0)
    || b.roomIds.length - a.roomIds.length || b.pointIds.length - a.pointIds.length);
  return targets;
}
