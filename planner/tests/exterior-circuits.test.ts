import test from 'node:test';
import assert from 'node:assert/strict';
import { newProject, emptyRoom, normalizeProject, newCircuit, numberPlacedCircuits } from '../src/model';
import { actionOptions, actionProblem, initialStateOptions, simulate, suggestedScene } from '../src/behavior';
import { changeCircuitControl, circuitCodes, createRoomCircuit, resolveCircuitDrop } from '../src/circuit-plan';
import { exteriorControls, roofWindow, circuitIcon } from '../src/circuit-catalog';
import { touchBindingIcon } from '../src/touch-pages';
import { moveRoomDevice } from '../src/device-room';

const plan = { documentId: 'pdf', page: 1 };
const outside = { ...plan, x: .77, y: .87 };
function setup() {
  const p = newProject();
  p.rooms = [emptyRoom('Garaż'), emptyRoom('Hol')];
  p.attachments = [{id:'pdf', name:'Parter.pdf',mime:'application/pdf',size:10}];
  p.rooms[0].planArea = {...plan,x:.12,y:.12,width:.32,height:.48};
  p.rooms[1].planArea = {...plan,x:.53,y:.12,width:.32,height:.48};
  const project = normalizeProject(p);
  const [room,hall] = project.rooms;
  const items = exteriorControls.map(control => createRoomCircuit(room,'Zewnętrzne',control));
  const window = createRoomCircuit(room,'Osłony',roofWindow);
  room.circuits.push(...items,window);
  return {project,room,hall,items,window};
}

test('all outdoor presets and the roof actuator are distinct on the plan and keys', () => {
  const {project,room,items,window} = setup();
  assert.deepEqual(items.map(c => c.name), ['Podgrzewanie podjazdu','Podgrzewanie schodów','Brama wjazdowa','Furtka','Brama garażowa']);
  assert.equal(window.kind,'Osłony');
  assert.equal(window.name,'Siłownik okna dachowego');
  assert.equal(new Set(room.circuits.map(circuitIcon)).size,6);
  for (const c of room.circuits)
    assert.equal(touchBindingIcon(project,{id:'key',target:c.id,action:''}),circuitIcon(c));
});

test('outdoor heating supports toggles on keys and deterministic switching from scenes', () => {
  const {project,items} = setup();
  for (const c of items.slice(0,2)) {
    assert.deepEqual(initialStateOptions(c),['Wyłączone','Włączone']);
    const cmd = {target:c.id,action:'Włącz / wyłącz'};
    assert.equal(actionProblem(project,cmd),undefined);
    assert.ok(actionProblem(project,cmd,false,true));
    assert.deepEqual(actionOptions(project,c.id,true),['Włącz','Wyłącz','Do ustalenia']);
    assert.equal(simulate(project,cmd,{[c.id]:'Wyłączone'}).values[c.id],'Włączone');
    assert.ok(actionProblem(project,{...cmd,action:'21°C'}));
  }
});

test('a wicket emits a pulse without implying that the entrance is open', () => {
  const {project,items} = setup();
  const c = items[3];
  assert.deepEqual(initialStateOptions(c),[]);
  assert.deepEqual(actionOptions(project,c.id),['Otwórz furtkę (impuls)','Do ustalenia']);
  assert.equal(simulate(project,{target:c.id,action:'Otwórz furtkę (impuls)'}).values[c.id],'Wysłano impuls otwarcia');
  assert.ok(actionProblem(project,{target:c.id,action:'Zamknij'}));
});

test('both gates and roof windows allow open, close and stop, without assuming the stop position', () => {
  const {project,items,window} = setup();
  for (const c of [items[2],items[4],window]) {
    assert.deepEqual(actionOptions(project,c.id,true),['Otwórz','Zamknij','Stop','Do ustalenia']);
    assert.equal(simulate(project,{target:c.id,action:'Otwórz'}).values[c.id],'Otwarte');
    assert.equal(simulate(project,{target:c.id,action:'Zamknij'}).values[c.id],'Zamknięte');
    assert.match(simulate(project,{target:c.id,action:'Stop'}).values[c.id],/pozycja nieznana/);
  }
});

test('only an explicitly configured scene may include gates, windows and heating', () => {
  const {room,items,window,project} = setup();
  const shade=newCircuit('Osłony');
  room.circuits.push(shade);
  for (const name of ['Poranek','Kino','Wieczór','Noc','Relax']) {
    const s = suggestedScene(room,name,'Sun');
    assert.deepEqual(s.actions.map(a => a.target),[shade.id]);
  }
  const scene=suggestedScene(room,'Poranek','Sun');
  const actions=['Włącz','Wyłącz','Otwórz','Otwórz furtkę (impuls)','Zamknij','Otwórz'];
  scene.actions=[...items,window].map((c,i)=>({id:crypto.randomUUID(),target:c.id,action:actions[i]}));
  project.scenes.push(scene);
  const result=simulate(project,{target:scene.id,action:'Uruchom scenę'});
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.changed.length,6);
  assert.equal(result.values[window.id],'Otwarte');
});

test('outdoor pins can sit outside walls but still respect the sheet and other rooms', () => {
  const {project,room,hall,items} = setup();
  const source={kind:items[0].kind,roomId:room.id,control:items[0].control};
  const pin={...source,circuitId:items[0].id};
  const resolve=(to:typeof outside)=>resolveCircuitDrop(project.rooms,pin,to,project);
  assert.deepEqual(resolve(outside),{room,position:outside});
  for (const invalid of [{...outside,x:1.04},{...outside,page:2},{...outside,documentId:'other'},{...outside,floorId:'other'},{...outside,y:.27}])
    assert.ok('error' in resolve(invalid));
  const slot = {...outside,y:.27};
  assert.deepEqual(resolveCircuitDrop(project.rooms,source,slot,project),{room:hall,position:slot});
  assert.ok('error' in resolveCircuitDrop(project.rooms,{roomId:room.id,kind:'Oświetlenie'},outside,project));
});

test('a newly assigned outdoor circuit keeps its position and number on the same plan', () => {
  const {project,room,hall,items} = setup();
  items[2].placement=outside;
  numberPlacedCircuits(project);
  const code=circuitCodes(project).get(items[2].id);
  assert.ok(code);
  assert.ok(moveRoomDevice(project,items[2].id,room.id,hall.id));
  const after=normalizeProject(JSON.parse(JSON.stringify(project)));
  assert.equal(circuitCodes(after).get(items[2].id),code);
  assert.deepEqual(after.rooms[1].circuits[0].placement,outside);
});

test('quick add numbers repeated controls and selector changes keep custom names',()=>{
  const {room,window} = setup();
  const item=createRoomCircuit(room,'Zewnętrzne');
  room.circuits.push(item);
  changeCircuitControl(room,item,'Podgrzewanie podjazdu');
  assert.equal(item.name,'Podgrzewanie podjazdu 2');
  item.name='Rampa północna';
  changeCircuitControl(room,item,'Podgrzewanie schodów');
  assert.equal(item.name,'Rampa północna');
  const other=createRoomCircuit(room,'Osłony');
  changeCircuitControl(room,other,roofWindow);
  assert.equal(other.name,window.name+' 2');
});

test('access circuits in earlier projects retain their saved control names and actions',()=>{
  const {room,project}=setup();
  for(const control of ['Brama wjazdowa','Brama garażowa','Furtka']){
    const c={...newCircuit('Ochrona i dostęp'),control};
    room.circuits.push(c);
    assert.equal(actionOptions(project,c.id)[0],control==='Furtka'?'Zwolnij elektrozaczep':'Otwórz');
  }
});
