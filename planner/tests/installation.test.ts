import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { createRoomCircuit, circuitCodes, expandedChoices } from '../src/circuit-plan';
import { addControlPoint, detachDocument, duplicateRoom, emptyRoom, newProject, newScene, normalizeProject, removeTargets, targets, summary } from '../src/model';
import { actionOptions, availableSceneCircuits, reviewItems, simulate, suggestedScene } from '../src/behavior';
import { canCommand, cabinetRows, inAutomation, layerOf, lightingRows, planGroups, responsibilityRows, switchedCount } from '../src/installation';
import { buildXlsx } from '../src/exports';
import { removePlanItem } from '../src/plan-removal';
import { addHomeDevice, defaultRule, homePorts, pointReadings, readingCommand, readingDestination, setupBoost, zoneStateId } from '../src/home-devices';
import { simulateReading } from '../src/detector-behavior';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { affectedRoomIds } from '../src/scene-rooms';
import { projectAgreements } from '../src/agreements';

function fixture() {
  const p=newProject(), room=emptyRoom('Hol');
  p.rooms.push(room,emptyRoom('Gabinet'),emptyRoom('Salon'));
  return {p,room};
}

test('each installation template is descriptive only, even when it shares a KNX control name', () => {
  const {p,room}=fixture();
  for(const [,kind,options] of planGroups) for(const control of options){
    const c=createRoomCircuit(room,kind,control,'plan');
    assert.equal(c.control,control);
    assert.ok(!canCommand(c) && !inAutomation(c));
    room.circuits.push(c);
  }
  assert.equal(summary(p).circuits,0);
  assert.deepEqual(targets(p),[]);
  assert.deepEqual(availableSceneCircuits(room,newScene()),[]);
  assert.deepEqual(suggestedScene(room,'Wieczór','Moon').actions,[]);
  assert.ok(!reviewItems(p).some(issue=>issue.circuitId));
  assert.deepEqual(simulate(p,{target:room.circuits[0].id,action:'Włącz'}).changed,[]);
  assert.equal(switchedCount(room.circuits[0]),0);
  const c=createRoomCircuit(room,'Energia i ładowanie','Gniazdo ścienne','knx');
  c.details={sockets:'4',switched:'2'};
  room.circuits.push(c);
  assert.equal(switchedCount(c),2);
  assert.equal(targets(p).length,1);
  assert.ok(availableSceneCircuits(room,newScene()).includes(c));
});

test('one actuator, three fixtures, distinct markers and cabinet links survive save, copy and export',async()=>{
  const {p,room}=fixture();
  const c=createRoomCircuit(room,'Oświetlenie','Ściemnianie');
  const rack=createRoomCircuit(room,'Zewnętrzne','Szafa RACK','plan');
  const tv=createRoomCircuit(room,'Muzyka i kino','Punkt TV','plan');
  tv.cabinetId=rack.id;
  tv.details={powerSockets:'3',lan:'2',antenna:'Tak'};
  p.work={'Szafy RACK':{Montaż:'Elektryk'}};
  const pos={x:.2,y:.6,page:1,documentId:'pdf'};
  c.placement=pos;c.extraPlacements=[{...pos,x:.4},{...pos,x:.7}];
  c.details={fixture:'LED w meblu',method:'1–10 V'};
  tv.placement={...pos,x:.9};
  room.circuits.push(c,rack,tv);
  const saved=normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.equal(summary(saved).circuits,1);
  assert.deepEqual(lightingRows(saved),[['Parter · Hol','Automatyka',1,3]]);
  assert.equal(circuitCodes(saved).get(tv.id),'I-02');
  assert.match(cabinetRows(saved)[0][1],/Punkt TV/);
  assert.ok(responsibilityRows(saved)[0].includes('Elektryk'));
  assert.ok(JSON.stringify(projectAgreements(saved)).includes('Poza KNX'));
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await (await buildXlsx(saved)).arrayBuffer());
  assert.equal(book.getWorksheet('Obwody')?.rowCount,2);
  assert.equal(book.getWorksheet('Poza KNX')?.rowCount,3);
  assert.equal(book.getWorksheet('Znaczniki obwodów')?.getCell('A4').value,'O-01.3');
  assert.equal(book.getWorksheet('Oświetlenie')?.getCell('D2').value,3);
  assert.equal(duplicateRoom(saved,room.id).rooms.at(-1)?.circuits[0].extraPlacements,undefined);
  assert.equal(removeTargets(saved,[rack.id]).rooms[0].circuits[2].cabinetId,undefined);
  removePlanItem(saved,{kind:'circuit',roomId:room.id,id:c.id,pin:0});
  assert.equal(saved.rooms[0].circuits[0].placement?.x,.4);
  assert.equal(saved.rooms[0].circuits[0].extraPlacements?.length,1);
  detachDocument(saved,'pdf');
  assert.equal(saved.rooms[0].circuits[0].extraPlacements,undefined);
});

test('zone boost applies to all and only rooms on the same branch, never to the whole unit',()=>{
  const {p,room}=fixture();
  const point=addControlPoint(p,room.id,undefined,'multi');
  const [humidity]=pointReadings(p,point);
  setupBoost(p,humidity,{...defaultRule(humidity,''),hold:30});
  const cmd=point.detector!.humidity!.command!;
  cmd.scope='room';
  const unit=p.homeDevices![0];
  unit.details={distribution:'Wielostrefowa'};
  unit.zones=[{name:'Dzień',rooms:[room.id,p.rooms[1].id]},{name:'Noc',rooms:[p.rooms[2].id]}];
  const state=simulateReading(p,humidity.id,{value:75,seconds:35,manual:false},{values:{[cmd.target]:'Eco'},changed:[],warnings:[]});
  assert.deepEqual(state.changed,unit.zones[0].rooms.map(id=>zoneStateId(cmd.target,id)));
  assert.equal(state.values[cmd.target],'Eco');
  assert.match(readingDestination(p,pointReadings(p,point)[0]),/Dzień.*Hol.*Gabinet/);
  const opts=orbitOptions(p);
  const view=orbitModel(p,opts,opts.find(o=>o.kind==='reading')!,state);
  assert.deepEqual(view.rooms[0].zones,unit.zones[0].rooms);
  unit.zones[0].rooms=[];
  assert.equal(readingCommand(p,pointReadings(p,point)[0]),undefined);
});

test('read-only signals cannot be operated, controlled passages and supported AC modes can',()=>{
  const {p,room}=fixture();
  const gate=createRoomCircuit(room,'Ochrona i dostęp','Przejście');
  const gas=createRoomCircuit(room,'Ochrona i dostęp','Gaz ziemny');
  room.circuits.push(gate,gas);
  assert.deepEqual(targets(p),[]);
  gate.details={write:'Tak'};
  assert.ok(actionOptions(p,gate.id).includes('Zwolnij elektrozaczep'));
  assert.equal(layerOf(gas),'Ochrona');
  assert.ok(expandedChoices('Osłony').includes('Pergola · dach'));
  const ac=addHomeDevice(p,'ac');
  ac.details={unit:'Split',Ogrzewanie:'Nie'};
  ac.zones=[{name:'Jednostka',rooms:[room.id]}];
  const mode=homePorts(p).find(o=>o.channel.key==='mode')!;
  mode.channel.access='write';
  assert.ok(!actionOptions(p,mode.id).includes('Ogrzewanie'));
  const scene=newScene();
  scene.actions.push({id:'m',target:mode.id, action:'Chłodzenie',label:'',notes:''});
  assert.deepEqual(affectedRoomIds(p,scene),[room.id]);
});
