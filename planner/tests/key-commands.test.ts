import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { assignCommands, commandsOf, keyPressId } from '../src/key-commands';
import { actionProblem, reviewItems, simulate } from '../src/behavior';
import { simulateManual } from '../src/detector-behavior';
import { addHomeDevice, portInUse } from '../src/home-devices';
import { duplicateRoom, exampleProject, newCircuit, newScene, normalizeProject, removeTargets, selectSensor } from '../src/model';
import { orbitCommands, orbitModel, orbitOptions } from '../src/orbit-model';
import { projectAgreements, sceneLaunchLabels } from '../src/agreements';
import { buildXlsx } from '../src/exports';

const command = (target: string, action: string) => ({target, action});
const start = (id: string) => command(id,'Uruchom scenę');
const effect = (target: string, action: string) => ({...command(target,action), id:crypto.randomUUID()});
function fixture() {
  const p = normalizeProject(exampleProject());
  const pt = p.points[0];
  const room = p.rooms.find(r=>r.id===pt.roomId)!;
  const lamp = {...newCircuit('Oświetlenie'), name:'Stół', control:'Włącz / wyłącz'};
  const shade = {...newCircuit('Osłony'), name:'Taras', control:'Rolety'};
  const other = {...newCircuit('Oświetlenie'), name:'Lampa zewnętrzna', control:'Włącz / wyłącz'};
  room.circuits.push(lamp,shade);
  p.rooms.find(r => r!==room)!.circuits.push(other);
  const a = newScene(['Scena pierwsza','Sun','Dom']);
  const b = newScene(['Scena druga','Moon','Dom']);
  a.actions = [effect(lamp.id,'Włącz')];
  b.actions = [effect(shade.id,'Otwórz')];
  p.scenes.push(a,b);
  const key = pt.bindings[0];
  key.label = 'Ogród';
  key.notes = 'Próba kilku celów';
  assignCommands(key,[command(other.id,'Włącz'),start(a.id),start(b.id)]);
  key.hold = command(lamp.id,'Wyłącz');
  assignCommands(key.hold,[key.hold,command(other.id,'Wyłącz')]);
  return {p,pt,room,lamp,shade,other,a,b,key};
}

test('one press runs multiple scenes and a direct output without changing the saved project', () => {
  const {p,pt,key,a,b,other,lamp,shade}=fixture();
  const before=structuredClone(p);
  const options=orbitOptions(p);
  const rows=options.filter(o=>o.bindingId===key.id);
  assert.equal(rows.length,2);
  assert.equal(rows[0].id,keyPressId(pt.id,key.id,false));
  assert.equal(rows[1].id,keyPressId(pt.id,key.id,true));
  const result=simulate(p,orbitCommands(rows[0]));
  assert.deepEqual(result.changed,[other.id,lamp.id,shade.id]);
  assert.equal(result.values[shade.id],'Otwarte');
  const model=orbitModel(p,options,rows[0],result);
  assert.equal(model.inputs.length,1);
  assert.deepEqual(model.group?.scenes,[a.name,b.name]);
  assert.equal(model.rooms.flatMap(r=>r.effects).length,3);
  assert.ok([a,b].every(s=>orbitModel(p,options,options.find(o=>o.id===s.id)!).inputs.some(i=>i.id===rows[0].id)));
  const held=simulateManual(p,orbitCommands(rows[1]),result);
  assert.deepEqual(held.changed,[lamp.id,other.id]);
  assert.equal(held.values[lamp.id],'Wyłączone');
  assert.equal(held.values[shade.id],'Otwarte');
  assert.deepEqual(p,before);
});

test('same command runs once, conflicting commands leave only the disputed receiver untouched', () => {
  const {p,a,b,lamp,shade,key,other}=fixture();
  b.actions.push(effect(lamp.id,'Włącz'));
  const all=commandsOf(key);
  const same=simulate(p,all);
  assert.deepEqual(same.changed,[other.id,lamp.id,shade.id]);
  assert.deepEqual(same.warnings,[]);
  b.actions[1].action='Wyłącz';
  const result=simulate(p,all,{[lamp.id]:'Stan poprzedni'});
  assert.equal(result.values[lamp.id],'Stan poprzedni');
  assert.deepEqual(result.changed,[other.id,shade.id]);
  assert.ok(result.warnings.some(w=>w.includes('sprzeczne polecenia')));
  assert.ok(reviewItems(p).some(r=>r.label.includes('sprzeczne polecenia')));
  b.actions.push(effect(a.id,'Uruchom scenę'));
  a.actions.push(effect(b.id,'Uruchom scenę'));
  assert.ok(simulate(p,all).warnings.some(w=>w.includes('Zapętlenie')));
});

test('deleting one target promotes the next and preserves the key, notes and independent hold', () => {
  const {p,key,other,lamp,a,b}=fixture();
  const clean=removeTargets(p,[other.id,b.id]);
  const next=clean.points[0].bindings[0];
  assert.deepEqual(commandsOf(next),[start(a.id)]);
  assert.deepEqual(commandsOf(next.hold),[command(lamp.id,'Wyłącz')]);
  assert.equal(next.id,key.id);
  assert.equal(next.label,key.label);
  assert.equal(next.notes,key.notes);
  assert.equal(next.extra,undefined);
  assert.equal(key.extra?.length,2);
  assignCommands(next,[]);
  assert.equal(next.target,'');
  assert.equal(next.hold?.target,lamp.id);
});

test('cloning a room remaps local keys on both gestures and keeps shared targets and LS TOUCH pages', () => {
  const {p,pt,key,room,lamp,other,a}=fixture();
  selectSensor(pt,'JUNG LS TOUCH');
  assignCommands(key,[start(a.id),command(lamp.id,'Włącz'),command(other.id,'Włącz')]);
  const copy=duplicateRoom(p,room.id);
  const newRoom=copy.rooms.at(-1)!;
  const point=copy.points.find(item=>item.roomId===newRoom.id)!;
  const newLamp=newRoom.circuits[room.circuits.indexOf(lamp)];
  const next=point.bindings[0];
  assert.notEqual(next.id,key.id);
  assert.equal(point.panelPages![0].bindingIds[0],next.id);
  assert.deepEqual(commandsOf(next),[start(a.id),command(newLamp.id,'Włącz'),command(other.id,'Włącz')]);
  assert.deepEqual(commandsOf(next.hold),[command(newLamp.id,'Wyłącz'),command(other.id,'Wyłącz')]);
});

test('house equipment used as a secondary target survives reopening and cannot become a read-only command', () => {
  const {p,key,lamp}=fixture();
  const fan=addHomeDevice(p,'ventilation');
  fan.channels[0].access='both';
  const id=fan.channels[0].id;
  assignCommands(key,[command(lamp.id,'Włącz'),command(id,'Eco')]);
  const saved=normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.equal(portInUse(saved,id),true);
  assert.deepEqual(saved.points[0].bindings[0],key);
  assert.equal(simulate(saved,commandsOf(key)).values[id],'Eco');
  saved.homeDevices![0].channels[0].access='read';
  assert.ok(actionProblem(saved,commandsOf(key)[1]));
  assert.equal(simulate(saved,commandsOf(key)).values[id],undefined);
});

test('agreements, scene sources and both spreadsheet views retain every command', async () => {
  const {p,key,pt,a,b}=fixture();
  selectSensor(pt,'JUNG LS TOUCH');
  const data=projectAgreements(p);
  const info=JSON.stringify(data.find(s=>s.id==='rooms'));
  assert.ok(info.includes('3/3')&&info.includes('2/2'));
  assert.ok(sceneLaunchLabels(p).get(a.id)!.includes('Ogród'));
  assert.ok(sceneLaunchLabels(p).get(b.id)!.includes('Ogród'));
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await (await buildXlsx(p)).arrayBuffer());
  const sheet=book.getWorksheet('Sterowanie')!;
  assert.match(String(sheet.getCell('G4').value),/3\/3/);
  assert.match(String(sheet.getCell('G6').value),/Długie.*2\/2/);
  assert.match(String(sheet.getCell('H4').value),/Scena druga/);
  const touch=book.getWorksheet('Podstrony LS TOUCH')!;
  assert.equal(touch.getCell('E4').value,key.label);
  assert.match(String(touch.getCell('F4').value),/Scena druga/);
});
