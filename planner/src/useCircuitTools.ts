import { useEffect, useState } from 'react';
import { circuitCodes, createRoomCircuit, resolveCircuitDrop, type CircuitSource } from './circuit-plan';
import { numberPlacedCircuits, type Placement, type Project, type Room } from './model';

type Selection = CircuitSource & { rename?: boolean; parameters?: boolean };
type Edit = (fn: (project: Project) => void) => void;

export function useCircuitTools(project: Project, rooms: Room[], room: Room | undefined, edit: Edit,
  chooseRoom: (id: string) => void, reveal: () => void, enabled: boolean) {
  const [selection, setSelection] = useState<Selection>();
  const [drag, setDrag] = useState<CircuitSource>();
  const [hover, setHover] = useState('');
  const [placing, setPlacing] = useState(false);
  const [notice, setNotice] = useState('');
  const current = selection?.roomId === room?.id ? selection : undefined;
  const item = room?.circuits.find(c => c.id === current?.circuitId);
  const codes = circuitCodes(project);

  function cancel() {
    setPlacing(false);
    setDrag(undefined);
    setHover('');
    setNotice('');
  }
  useEffect(() => {
    if (!enabled || !current) cancel();
    if (!enabled || !current || (current.circuitId && !item)) setSelection(undefined);
  }, [enabled, room?.id, current?.circuitId, item?.id]);
  useEffect(() => {
    if (!placing) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [placing]);

  function select(source?: Selection) {
    cancel();
    if (source && source.roomId !== room?.id) chooseRoom(source.roomId);
    setSelection(source);
    if (source) reveal();
  }

  function put(source: CircuitSource, target: Placement | string) {
    const result = resolveCircuitDrop(rooms, source, target);
    setHover('');
    setDrag(undefined);
    if ('error' in result) {
      setNotice(result.error);
      return;
    }
    const { room: destination, position } = result;
    const created = !source.circuitId ? createRoomCircuit(destination, source.kind) : undefined;
    const circuitId = created?.id ?? source.circuitId;
    edit(p => {
      const r = p.rooms.find(r => r.id === destination.id);
      if (!r) return;
      if (created) r.circuits.push({ ...created });
      const circuit = r.circuits.find(c => c.id === circuitId);
      if (circuit && position) {
        circuit.placement = position;
        if (!circuit.planNumber) numberPlacedCircuits(p);
      }
    });
    select({ roomId: destination.id, kind: source.kind, circuitId, rename: !!created });
    setNotice(`${created ? 'Dodano' : 'Ustawiono na rzucie'} · ${destination.name}`);
  }

  function startPlacing() {
    setNotice('');
    setPlacing(true);
    const canvas = document.querySelector<HTMLElement>('.flow-step-1 .plan-canvas');
    canvas?.focus({ preventScroll: true });
    canvas?.scrollIntoView({ block: 'nearest' });
  }

  return { current, item, codes, select, put, cancel, notice, setNotice, placing, startPlacing, drag, setDrag, hover, setHover };
}

export type CircuitTools = ReturnType<typeof useCircuitTools>;
