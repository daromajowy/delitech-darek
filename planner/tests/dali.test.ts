import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleProject, duplicateRoom, newCircuit, uid } from '../src/model';
import { daliSpec, daliWarnings, fadeValue, fitLook, fixtureCount, forgetFixture, freeAddresses, freeGroup,
  groupConfig, hclKelvin, lightState, membership, readLook, reconcileDali } from '../src/dali';
import { simulate, resolveKeyCommands, suggestedScene } from '../src/behavior';
import { advanceLights } from '../src/scene-timing';
import { assignCommands, commandsOf, detachCommands } from '../src/key-commands';
import { buildXlsx } from '../src/exports';
import ExcelJS from 'exceljs';

function setUp(){
  const p=exampleProject(), room=p.rooms[0], lamp=room.circuits[1];
  lamp.control='DALI';
  lamp.dali={type:'TW',line:1,minK:2200,maxK:5000,addresses:[0,1,2],hcl:true};
  lamp.details={fixtures:'8'};
  const g=newCircuit('Oświetlenie');
  g.control='DALI';
  g.name='Jadalnia';
  g.offPlan=true;
  g.dali=groupConfig(room,[0,2,7].map(pin=>({target:lamp.id,pin})),0)!;
  room.circuits.push(g);
  return {p,room,lamp,g};
}

test('existing DALI projects have a working brightness control without a rewrite',()=>{
  const {p,lamp}=setUp();
  delete lamp.dali;
  assert.equal(daliSpec(lamp).type,'DT6');
  assert.equal(simulate(p,{target:lamp.id,action:'53%'}).values[lamp.id],'53%');
  assert.equal(lamp.dali,undefined);
});

test('three of eight fixtures can be grouped, removing one shifts addresses and references exactly once',()=>{
  const {p,lamp,room,g}=setUp();
  assert.equal(fixtureCount(g),0);
  assert.deepEqual(membership(room,lamp.id,1),[]);
  assert.deepEqual(membership(room,lamp.id,2),[g]);
  forgetFixture(p,lamp,0);
  reconcileDali(p);
  assert.equal(fixtureCount(lamp),7);
  assert.deepEqual(lamp.dali!.addresses,[1,2]);
  assert.deepEqual(g.dali!.members!.map(m=>m.pin),[1,6]);
  room.circuits=room.circuits.filter(c=>c!==lamp);
  reconcileDali(p);
  assert.equal(daliWarnings(p)[0].circuitId,g.id);
  assert.match(simulate(p,{target:g.id,action:'37%'}).warnings[0],/nie ma opraw/);
});

test('DALI line and group numbers are independent and reused only on different lines',()=>{
  const {p,lamp,g,room}=setUp(), other=room.circuits[2];
  other.control='DALI';
  other.dali={type:'DT6',line:1,addresses:[3]};
  assert.deepEqual(freeAddresses(p,lamp),[0,1,2,4,5,6,7,8]);
  assert.equal(freeGroup(p,1),1);
  assert.equal(freeGroup(p,2),0);
  assert.equal(groupConfig(room,[...g.dali!.members!,{target:other.id,pin:0}],1)?.type,'DT6');
  other.dali.line=2;
  assert.equal(groupConfig(room,[...g.dali!.members!,{target:other.id,pin:0}],1),undefined);
  assert.equal(groupConfig(room,[{target:lamp.id,pin:8}],1),undefined);
  assert.equal(groupConfig(room,[{target:lamp.id,pin:0},{target:lamp.id,pin:0}],1),undefined);
  lamp.details={fixtures:'65'};
  assert.equal(freeAddresses(p,lamp)[64],null);
  assert.equal(daliWarnings(p).length,1);
});

test('duplicating a room keeps group membership within the new room and clears physical addresses',()=>{
  const {p,room,lamp}=setUp(), copy=duplicateRoom(p,room.id);
  const added=copy.rooms.at(-1)!;
  const source=added.circuits[1], group=added.circuits.at(-1)!;
  assert.notEqual(source.id,lamp.id);
  assert.equal(daliSpec(source).line,2);
  assert.equal(daliSpec(source).addresses,undefined);
  assert.equal(daliSpec(group).line,2);
  assert.deepEqual(daliSpec(group).members,[0,2,7].map(pin=>({target:source.id,pin})));
  assert.deepEqual(lamp.dali!.addresses,[0,1,2]);
});

test('TW only offers the shared range and reconciles controls after a variant change',()=>{
  const {p,lamp,room,g}=setUp(), other=room.circuits[2];
  other.control='DALI';
  other.dali={type:'TW',line:1,minK:3000,maxK:6500};
  g.dali!.members!.push({target:other.id,pin:0});
  p.scenes[0].actions=[{id:uid(),target:g.id,action:'35%',look:{kelvin:2500,fade:3}}];
  reconcileDali(p);
  assert.equal(g.dali!.maxK,5000);
  assert.deepEqual(p.scenes[0].actions[0].look,{kelvin:3000,fade:3});
  other.dali.minK=5100;
  reconcileDali(p);
  assert.equal(g.dali!.type,'DT6');
  assert.deepEqual(p.scenes[0].actions[0].look,{fade:3});
  assert.equal(hclKelvin(lamp.dali!,13),5000);
  assert.equal(hclKelvin(lamp.dali!,4),2200);
  assert.match(lightState(lamp,'42%',{automatic:true}),/HCL · \d+ K/);
});

test('DALI fade starts after delay, reaches target before timer and interpolates RGBW',()=>{
  const {p,g}=setUp();
  const base=simulate(p,{target:g.id,action:'80%',look:{kelvin:4500,fade:4},delaySeconds:5,offAfterSeconds:8},{[g.id]:'20% · 2700 K'});
  assert.equal(advanceLights(base,5).values[g.id],'20% · 2700 K');
  const mid=advanceLights(base,7);
  assert.equal(mid.values[g.id],'50% · 3600 K');
  assert.equal(advanceLights(mid,2).values[g.id],'80% · 4500 K');
  assert.equal(advanceLights(base,17).values[g.id],'Wyłączone');
  assert.equal(fadeValue('0% · #000000 · W 0%','100% · #00ff80 · W 40%',.5),'50% · #008040 · W 20%');
});

test('colour and white survive assignment, removal, persistence and SC5 state',()=>{
  const {p,lamp,g}=setUp(), b=p.points[0].bindings[0];
  const look={color:'#22bb99',white:0};
  lamp.dali!.type='RGBW';
  assignCommands(b,[{target:g.id,action:'17%'},{target:lamp.id,action:'45%',look}]);
  detachCommands(b,new Set([g.id]));
  reconcileDali(p);
  const saved=JSON.parse(JSON.stringify(b));
  const result=simulate(p,commandsOf(saved));
  assert.equal(result.values[lamp.id],'45% · #22bb99 · W 0%');
  assert.equal(readLook(result.values[lamp.id]).white,0);
  lamp.dali!.type='RGB';
  assert.deepEqual(fitLook(look,lamp),{color:look.color});
});

test('overlapping groups and fixtures cannot silently override one another in scenes or on keys',()=>{
  const {p,room,lamp,g}=setUp();
  const actions=[{id:uid(),target:g.id,action:'25%'},{id:uid(),target:lamp.id,action:'70%'}];
  assert.equal(resolveKeyCommands(p,actions).commands.length,0);
  p.scenes[0].actions=actions;
  const result=simulate(p,{target:p.scenes[0].id,action:'Uruchom scenę'});
  assert.equal(result.changed.length,0);
  assert.match(result.warnings[0],/sprzeczne/);
  assert.ok(!suggestedScene(room,'Kino','Film').actions.some(a=>a.target===g.id));
});

test('DALI worksheet lists one row per fixture, preserves address zero and groups only the selected lamps',async()=>{
  const {p}=setUp();
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(await (await buildXlsx(p)).arrayBuffer());
  const sheet=book.getWorksheet('DALI')!;
  const rows=sheet.getRows(1,sheet.rowCount)!.filter(r=>r.getCell(2).value==='Stół');
  assert.equal(rows.length,8);
  assert.equal(String(rows[0].getCell(7).value),'0');
  assert.deepEqual(rows.filter(r=>r.getCell(8).value==='G0 · Jadalnia').map(r=>Number(r.getCell(3).value)),[1,3,8]);
});
