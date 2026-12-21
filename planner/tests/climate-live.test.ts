import test from 'node:test';
import assert from 'node:assert/strict';
import { actionOptions, actionProblem, initialStateOptions, simulate, reviewItems } from '../src/behavior';
import { temperatureControl, temperatureDown, temperatureUp } from '../src/circuit-catalog';
import { addControlPoint, controls, exampleProject, newProject, emptyRoom, normalizeProject, uid, newScene } from '../src/model';
import { changeCircuitControl, circuitChoices, createRoomCircuit } from '../src/circuit-plan';
import { roomChecks, setFloorPlan, updateRoomChecks } from '../src/floors';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { simulateManual, simulateReading } from '../src/detector-behavior';
import { measurementFunctions } from '../src/home-devices';
import { buildXlsx } from '../src/exports';
import ExcelJS from 'exceljs';

test('climate defaults to temperature control and keeps explicit choices after reopening', () => {
  const p = newProject(), room = emptyRoom('Salon');
  p.rooms.push(room);
  assert.equal(circuitChoices('Klimat')[0], temperatureControl);
  const added = createRoomCircuit(room, 'Klimat');
  assert.equal(added.control, temperatureControl);
  assert.equal(added.name, 'Temperatura');
  room.circuits.push(added, createRoomCircuit(room, 'Klimat', 'Ogrzewanie podłogowe'));
  assert.equal(createRoomCircuit(room, 'Klimat').name, 'Temperatura 2');
  const reopened = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(reopened.rooms[0].circuits.map(c => c.control), [temperatureControl, 'Ogrzewanie podłogowe']);
});

test('three fan speeds work in scenes, keys, sensor reactions and initial states without changing thermostats', () => {
  const p = exampleProject(), room = p.rooms[0], scene = newScene();
  const fan = createRoomCircuit(room, 'Klimat', 'Wentylacja');
  const thermostat = createRoomCircuit(room, 'Klimat', temperatureControl);
  room.circuits.push(fan, thermostat);
  p.scenes = [scene];
  for (const action of ['Bieg 1','Bieg 2','Bieg 3','Komfort','Eco']) {
    const cmd = {target:fan.id,action};
    assert.ok(initialStateOptions(fan).includes(action));
    for (const [inScene, detector] of [[true,false],[false,true],[false,false]]) {
      assert.ok(actionOptions(p, fan.id, inScene, detector).includes(action));
      assert.equal(actionProblem(p, cmd, detector, inScene), undefined);
    }
    scene.actions = [{id:uid(),...cmd}];
    const saved = normalizeProject(JSON.parse(JSON.stringify(p)));
    const result = simulate(saved,{target:scene.id, action:'Uruchom scenę'});
    assert.equal(result.values[fan.id], action);
    assert.equal(simulate(saved,[cmd]).values[fan.id], action);
    const options = orbitOptions(saved);
    assert.ok(JSON.stringify(orbitModel(saved,options,options[0],result)).includes(action));
  }
  assert.ok(actionProblem(p,{target:fan.id,action:'Bieg 4'}));
  assert.ok(actionProblem(p,{target:thermostat.id,action:'Bieg 2'}));
});

test('humidity can raise the room fan speed and restore the previous speed', () => {
  const p = newProject(), room = emptyRoom('Łazienka');
  p.rooms.push(room);
  const fan = createRoomCircuit(room,'Klimat','Wentylacja');
  room.circuits.push(fan);
  const sensor = addControlPoint(p,room.id,undefined,'multi');
  sensor.detector!.humidity = {direction:'above',threshold:70,hold:20,hysteresis:5,clear:'restore',
    sceneId:'',command:{target:fan.id,action:'Bieg 3'}};
  const initial = simulate(p,{target:fan.id,action:'Bieg 1'});
  const high = simulateReading(p,sensor.id+'/humidity',{value:75,seconds:20,manual:false},initial);
  assert.equal(high.values[fan.id],'Bieg 3');
  const low = simulateReading(p,sensor.id+'/humidity',{value:60,seconds:60,manual:false},high);
  assert.equal(low.values[fan.id],'Bieg 1');
});

test('legacy radiators keep their names and actions when opened and the new palette offers a thermostat',()=>{
  const p=exampleProject(), room=p.rooms[0];
  const old = {...createRoomCircuit(room,'Klimat'),control:'Grzejnik',name:'Gabinet północ'};
  room.circuits.push(old);
  const b=p.points[0].bindings[0];
  Object.assign(b,{target:old.id,action:'21°C'});
  const loaded=normalizeProject(p);
  assert.equal(loaded.rooms[0].circuits.at(-1)?.control,temperatureControl);
  assert.equal(loaded.rooms[0].circuits.at(-1)?.name,old.name);
  assert.deepEqual(loaded.points[0].bindings[0],b);
  assert.equal(old.control,'Grzejnik');
  assert.ok(!controls.Klimat.includes('Grzejnik') && controls.Klimat.includes(temperatureControl));
  const preset=createRoomCircuit(room,'Klimat',temperatureControl);
  room.circuits.push(preset);
  assert.equal(preset.name,'Temperatura');
  assert.equal(createRoomCircuit(room,'Klimat',temperatureControl).name,'Temperatura 2');
  changeCircuitControl(room,old,temperatureControl);
  assert.equal(old.name,'Gabinet północ');
});
test('only manual thermostat commands may change a setpoint by one degree',()=>{
  const p=exampleProject(),room=p.rooms[0];
  for(const control of controls.Klimat){
    const c=createRoomCircuit(room,'Klimat',control);
    room.circuits.push(c);
    const valid=![ 'Wentylacja','Do ustalenia' ].includes(control);
    assert.equal(initialStateOptions(c).includes('21°C'),valid);
    for(const action of [temperatureUp,temperatureDown]){
      const cmd={action,target:c.id};
      assert.equal(actionOptions(p,c.id).includes(action),valid);
      assert.equal(!actionProblem(p,cmd),valid);
      assert.ok(actionProblem(p,cmd,true) && actionProblem(p,cmd,false,true));
      assert.ok(!actionOptions(p,c.id,true).includes(action) && !actionOptions(p,c.id,false,true).includes(action));
      assert.ok(!measurementFunctions(p).find(f=>f.target===c.id)?.actions.includes(action));
    }
  }
});
test('manual changes accumulate once per gesture without guessing, exceeding range or changing sensor readings',()=>{
  const p=exampleProject(),room=p.rooms[0],c=createRoomCircuit(room,'Klimat',temperatureControl);
  room.circuits.push(c);
  const up={action:temperatureUp,target:c.id},down={action:temperatureDown,target:c.id};
  for(const initial of ['', 'Komfort','Eco','30°C','29.5°C','8°C']){
    const s=simulate(p,up,{[c.id]:initial});
    assert.equal(s.values[c.id],initial);assert.equal(s.changed.length,0);assert.ok(s.warnings.length);
  }
  assert.equal(simulate(p,down,{[c.id]:'10°C'}).changed.length,0);
  assert.equal(simulate(p,[up,down],{[c.id]:'19°C'}).changed.length,0);
  const before=simulate(p,{target:c.id,action:'21.5°C'});
  const a=simulateManual(p,[up,up],before);
  const b=simulateManual(p,up,a);
  const d=simulateManual(p,down,b);
  assert.deepEqual([before,a,b,d].map(row=>row.values[c.id]),['21.5°C','22.5°C','23.5°C','22.5°C']);
});
test('temperature controls survive reload, diagram and workbook with separate tap and hold',async()=>{
  const p=exampleProject(),room=p.rooms[0],c=createRoomCircuit(room,'Klimat',temperatureControl);
  room.circuits.push(c);
  const k=p.points[0].bindings[0];
  Object.assign(k,{target:c.id,action:temperatureUp,hold:{target:c.id,action:temperatureDown}});
  const r=normalizeProject(JSON.parse(JSON.stringify(p)));
  const options=orbitOptions(r);
  const matches=options.filter(o=>o.bindingId===k.id);
  assert.equal(matches.length,2);
  assert.deepEqual(matches.map(o=>orbitModel(r,options,o).rooms.flatMap(room=>room.effects).find(e=>e.label===c.name)?.value),[temperatureUp,temperatureDown]);
  assert.ok(!reviewItems(r).some(x=>x.label.includes('Działanie nie pasuje')));
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await (await buildXlsx(r)).arrayBuffer());
  const text=JSON.stringify(book.worksheets.map(s=>s.getSheetValues()));
  for(const key of [temperatureControl,temperatureUp,temperatureDown]) assert.ok(text.includes(key));
});
test('a PDF requires a named and marked room on every assigned floor, confirmed only after the last room',()=>{
  const p=normalizeProject(newProject()), first=p.floors![0], second={id:uid(),name:'Piętro'};
  p.floors!.push(second);
  assert.equal(roomChecks(p).length,0);
  const doc=uid();
  setFloorPlan(p,first.id,{documentId:doc,page:1});
  setFloorPlan(p,second.id,{documentId:doc,page:2});
  assert.equal(roomChecks(p).filter(c=>c.ready).length,0);
  const a={...emptyRoom(),floorId:first.id,planArea:{documentId:doc,page:2,x:.1,y:.1,width:.4,height:.3}};
  p.rooms.push(a);
  assert.ok(roomChecks(p)[0].missing);
  a.name='Salon';assert.ok(roomChecks(p)[0].missing);
  a.planArea.page=1;
  assert.ok(roomChecks(p)[0].ready && !roomChecks(p)[0].complete);
  first.roomsConfirmed=true;
  const previous=structuredClone(p);
  assert.equal(roomChecks(p).filter(c=>c.complete).length,1);
  p.rooms.push({...emptyRoom('Hol'),floorId:first.id});
  updateRoomChecks(previous,p);
  assert.equal(first.roomsConfirmed,undefined);
  first.roomsConfirmed=true;
  setFloorPlan(p,first.id,{documentId:doc,page:3});
  assert.equal(first.roomsConfirmed,undefined);
  assert.equal(p.rooms[0].planArea,undefined);
});
