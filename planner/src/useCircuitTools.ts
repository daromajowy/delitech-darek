import { daliSpec, groupOf, isFixture, lampKey, type Fixture } from './dali';
import { usePlanLayers } from './LayerContext';
import { defaultInsert } from './wall-set';
import { categoryLayer, visibleCircuit } from './installation';
import { pins } from './installation';
import { samePlan } from './floors';
import { useEffect, useState } from 'react';
import { addHomeDevice, assignMountingRoom, isRoomSensor, mountingRoom } from './home-devices';
import { circuitCodes, createRoomCircuit, roomSensorSource, resolveCircuitDrop, type CircuitSource } from './circuit-plan';
import { addControlPoint, numberPlacedCircuits, type Placement, type Project, type Room } from './model';

type Selection = CircuitSource & { rename?: boolean; parameters?: boolean };
type Edit = (fn: (project: Project) => void) => void;

export function useCircuitTools(project: Project, rooms: Room[], room: Room | undefined, edit: Edit,
  chooseRoom: (id: string) => void, reveal: () => void, enabled: boolean) {
  const [groupDraft, setGroupDraft] = useState<Fixture[]>();
  const [selection, setSelection] = useState<Selection>();
  const [drag, setDrag] = useState<CircuitSource>();
  const [hover, setHover] = useState('');
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState('');
  const visible = usePlanLayers();
  const candidate = selection?.roomId === room?.id ? selection : undefined;
  const selected = candidate?.circuitId ? room?.circuits.find(c=>c.id===candidate.circuitId) : undefined;
  const current = candidate && (selected ? visibleCircuit(selected,visible) :
    visible.includes(candidate.sensor?'KNX':categoryLayer(candidate.kind))) ? candidate : undefined;
  const item = current ? selected : undefined;
  const sensor = current?.sensor && !isRoomSensor(current.sensor.kind)
    ? project.points.find(pt => pt.id === current.sensor?.id && pt.detector?.kind === current.sensor?.kind && pt.roomId === room?.id)
    : project.homeDevices?.find(d => d.kind === current?.sensor?.kind && d.id === current?.sensor?.id && mountingRoom(project, d)?.id === room?.id);
  const codes = circuitCodes(project);

  function cancel() {
    setGroupDraft(undefined);
    setPlacing(false);
    setDrag(undefined);
    setHover('');
    setNotice('');
  }
  useEffect(() => {
    if (!enabled || !current) cancel();
    if (!enabled || !current || (current.circuitId && !item) || (current.sensor?.id && !sensor)) setSelection(undefined);
  }, [enabled, room?.id, current?.circuitId, item?.id, current?.sensor?.id, sensor?.id]);
  useEffect(() => {
    if (!placing && !groupDraft) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [placing, groupDraft]);

  function select(source?: Selection) {
    cancel();
    if (source && source.roomId !== room?.id) chooseRoom(source.roomId);
    setSelection(source);
    if (source) reveal();
  }

  function resolve(source: CircuitSource, target: Placement | string) {
    // The strip spans all floors. PDF hit testing must stay on the displayed floor.
    return resolveCircuitDrop(typeof target === 'string' ? project.rooms : rooms, source, target, project);
  }

  function put(source: CircuitSource, target: Placement | string) {
    const result = resolve(source, target);
    setHover('');
    setDrag(undefined);
    if ('error' in result) {
      setNotice(result.error);
      return;
    }
    const { room: destination, position } = result;
    if (source.sensor && !isRoomSensor(source.sensor.kind)) {
      const { id, kind } = source.sensor;
      const draft = { ...project, points: [...project.points] };
      const point = id ? project.points.find(pt => pt.id === id) : addControlPoint(draft, destination.id, undefined, kind);
      if (!point) return;
      edit(p => {
        if (!id) { p.points.push(structuredClone(point)); p.nextPointNumber = draft.nextPointNumber; }
        const current = p.points.find(pt => pt.id === point.id);
        if (current && position) current.placement = position;
      });
      select({ kind: source.kind, roomId: destination.id, sensor: { kind, id: point.id } });
      setNotice(`${point.code} · ${destination.name} · ${position ? 'Ustawiono na rzucie' : point.name}`);
      return;
    }
    if (source.sensor && isRoomSensor(source.sensor.kind)) {
      const { id, kind } = source.sensor;
      const draft = { ...project, homeDevices: [...(project.homeDevices ?? [])] };
      const device = id ? draft.homeDevices.find(d => d.id === id) : addHomeDevice(draft, kind, destination);
      if (!device) return;
      if (!id) device.channels[0].access = 'read';
      edit(p => {
        if (!id) {
          (p.homeDevices ??= []).push(structuredClone(device));
          p.nextHomeNumber = draft.nextHomeNumber;
        }
        const sensor = p.homeDevices?.find(d => d.id === device.id);
        if (sensor && position) {
          assignMountingRoom(p, sensor, destination.id);
          sensor.placement = position;
        }
      });
      select(roomSensorSource(destination, kind, device.id));
      setNotice(`${device.code} · ${destination.name} · ${position ? 'Ustawiono na rzucie' : 'Dodano czujnik'}`);
      return;
    }
    const created = !source.circuitId ? createRoomCircuit(destination, source.kind, source.control, source.scope) : undefined;
    if (created?.wallSet && !visible.includes('Elektryka')) {
      for (const slot of created.wallSet.slots) slot.type=defaultInsert(visible);
    }
    const circuitId = created?.id ?? source.circuitId;
    edit(p => {
      const r = p.rooms.find(r => r.id === destination.id);
      if (!r) return;
      if (created) r.circuits.push({ ...created });
      const circuit = r.circuits.find(c => c.id === circuitId);
      if (circuit && position) {
        if (source.pin) {
          if (!samePlan(circuit.placement,position) || source.pin>pins(circuit).length || source.pin>=500) return;
          (circuit.extraPlacements??=[])[source.pin-1]=position;
        } else {
          if (circuit.extraPlacements?.length && !samePlan(circuit.placement,position)) return;
          circuit.placement = position;
        }
        delete circuit.offPlan;
        if (!circuit.planNumber) numberPlacedCircuits(p);
      }
    });
    select({ roomId: destination.id, kind: source.kind, circuitId, pin: source.pin, rename: !!created });
    setNotice(`${created ? 'Dodano' : 'Ustawiono na rzucie'} · ${destination.name}`);
  }

  function toggleFixture(fixture:Fixture) {
    const lamp = room?.circuits.find(c => c.id === fixture.target);
    if (!groupDraft || !item || !lamp || !isFixture(lamp) || daliSpec(item).line !== daliSpec(lamp).line) {
      setNotice('Wybierz oprawę DALI z tego pomieszczenia i tej samej linii.'); return;
    }
    const selected = groupDraft.some(m => lampKey(m) === lampKey(fixture));
    if (!selected && groupDraft.length >= 64) { setNotice('Na jednej linii można wybrać do 64 opraw.'); return; }
    setGroupDraft(selected ? groupDraft.filter(m => lampKey(m) !== lampKey(fixture)) : [...groupDraft, fixture]);
    setNotice('');
  }
  function startGroup() {
    cancel();
    if (item) setGroupDraft(groupOf(item)?.slice() ?? []);
  }

  function startPlacing(pin?:number) {
    setGroupDraft(undefined);
    setSelection(s=>s && {...s,pin,rename:false});
    setNotice('');
    setPlacing(true);
    const canvas = document.querySelector<HTMLElement>('.plan-stage .plan-canvas');
    canvas?.focus({ preventScroll: true });
    canvas?.scrollIntoView({ block: 'nearest' });
  }

  return { groupDraft, toggleFixture, startGroup, current, item, sensor, codes, select, put, resolve, cancel, notice, setNotice, placing, startPlacing, drag, setDrag, hover, setHover };
}

export type CircuitTools = ReturnType<typeof useCircuitTools>;
