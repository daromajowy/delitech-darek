import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { circuitCodes, circuitLimit, createRoomCircuit, resolveCircuitDrop, type CircuitSource } from '../src/circuit-plan';
import { conflictingPlacements, moveRoomToFloor, setFloorPlan } from '../src/floors';
import { detachDocument, duplicateRoom, emptyRoom, newCircuit, newProject, normalizeProject, numberPlacedCircuits } from '../src/model';
import { polygonRoomArea } from '../src/room-geometry';
import { buildXlsx } from '../src/exports';

const plan = { documentId: 'pdf', page: 1 };
const position = { ...plan, x: .25, y: .32 };
function setup() {
  const p = newProject();
  p.rooms = [emptyRoom('Salon'), emptyRoom('Hol')];
  p.attachments = [{ id: 'pdf', name: 'Parter.pdf', mime: 'application/pdf', size: 20 }];
  p.rooms[0].planArea = polygonRoomArea('pdf', 1, [
    { x: 0, y: 0 }, { x: .8, y: 0 }, { x: .8, y: .2 }, { x: .4, y: .2 }, { x: .4, y: 1 }, { x: 0, y: 1 },
  ]);
  p.rooms[1].planArea = { ...plan, x: .4, y: .2, width: .4, height: .8 };
  p.rooms[0].circuits.push(newCircuit('Osłony'));
  p.rooms[1].circuits.push(newCircuit('Klimat'));
  return normalizeProject(p);
}

test('a function lands in the room under the pointer, not the bounding box of an L-shaped neighbour', () => {
  const { rooms } = setup();
  const tile: CircuitSource = { roomId: rooms[0].id, kind: 'Oświetlenie' };
  const inHall = { ...position, x: .55 };
  assert.deepEqual(resolveCircuitDrop(rooms, tile, inHall), { room: rooms[1], position: inHall });
  assert.deepEqual(resolveCircuitDrop(rooms, tile, position), { room: rooms[0], position });
  assert.deepEqual(resolveCircuitDrop(rooms, tile, rooms[1].id), { room: rooms[1] });
  for (const bad of [{ ...position, x: .92 }, { ...position, page: 2 }, { ...position, x: NaN }, { ...position, y: -1 }]) {
    assert.ok('error' in resolveCircuitDrop(rooms, tile, bad));
  }
});

test('moving an existing circuit cannot silently change its room or create a copy', () => {
  const { rooms } = setup(), circuit = rooms[0].circuits[0];
  const source = { roomId: rooms[0].id, circuitId: circuit.id, kind: circuit.kind };
  const before = structuredClone(rooms);
  assert.deepEqual(resolveCircuitDrop(rooms, source, position), { room: rooms[0], position });
  assert.ok('error' in resolveCircuitDrop(rooms, source, { ...position, x: .62 }));
  assert.ok('error' in resolveCircuitDrop(rooms, source, rooms[0].id));
  assert.ok('error' in resolveCircuitDrop(rooms.slice(1), source, position));
  assert.deepEqual(rooms, before);
});

test('rooms without outlines allow a selected destination and the limit applies to additions only', () => {
  const room = emptyRoom('Salon');
  const tile: CircuitSource = { roomId: room.id, kind: 'Oświetlenie' };
  assert.deepEqual(resolveCircuitDrop([room], tile, position), { room, position });
  room.circuits.push(createRoomCircuit(room, tile.kind), { ...newCircuit(tile.kind), name: ' ŚWIATŁO 2 ' });
  assert.equal(createRoomCircuit(room, tile.kind).name, 'Światło 3');
  while (room.circuits.length < circuitLimit) room.circuits.push(newCircuit(tile.kind));
  assert.ok('error' in resolveCircuitDrop([room], tile, position));
  assert.deepEqual(resolveCircuitDrop([room], { ...tile, circuitId: room.circuits[0].id }, position), { room, position });
});

test('circuit numbers remain stable across earlier placements, save, copy and export', async () => {
  const p = setup(), [a, b] = p.rooms.map(r => r.circuits[0]);
  b.placement = { ...position, x: .55 };
  numberPlacedCircuits(p);
  assert.equal(circuitCodes(p).get(b.id), 'O-01');
  a.placement = position;
  numberPlacedCircuits(p);
  assert.equal(circuitCodes(p).get(a.id), 'O-02');
  assert.equal(circuitCodes(p).get(b.id), 'O-01');
  const saved = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(saved, p);
  const copy = duplicateRoom(p, p.rooms[0].id).rooms.at(-1)!.circuits[0];
  assert.equal(copy.placement, undefined);
  assert.equal(copy.planNumber, undefined);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await (await buildXlsx(saved)).arrayBuffer());
  const row = book.getWorksheet('Obwody')!.getRow(2);
  assert.deepEqual([7, 8, 9].map(n => row.getCell(n).value), ['O-02', 'Parter.pdf', 1]);
});

test('floor and file changes clear only the positions affected, never the circuits', () => {
  const p = setup(), [r, other] = p.rooms;
  r.circuits[0].placement = position;
  other.circuits[0].placement = { ...position, x: .55 };
  assert.equal(conflictingPlacements(p, [r.id], plan), 0);
  assert.equal(conflictingPlacements(p, [r.id], { ...plan, page: 2 }), 2);
  p.floors!.push({ id: 'up', name: 'Piętro' });
  moveRoomToFloor(p, r.id, 'up');
  assert.equal(r.circuits[0].placement, undefined);
  assert.ok(other.circuits[0].placement);
  const q = structuredClone(p);
  setFloorPlan(p, other.floorId!, { ...plan, page: 2 });
  assert.equal(other.circuits[0].placement, undefined);
  detachDocument(q, 'pdf');
  assert.equal(q.rooms[1].circuits[0].placement, undefined);
  assert.equal(q.rooms[1].circuits[0].id, other.circuits[0].id);
});
