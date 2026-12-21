import test from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, emptyRoom, newCircuit, newProject, newScene, normalizeProject } from '../src/model';
import { addHomeDevice } from '../src/home-devices';
import { putIntegrationPin } from '../src/access-points';
import { circuitItem, removePlanItem } from '../src/plan-removal';
import { updateSceneTrials } from '../src/scene-trials';

test('removing a circuit detaches only its commands and invalidates only affected tests', () => {
  const p = newProject(), room = emptyRoom('Hol');
  const a = newCircuit('Oświetlenie'), b = newCircuit('Oświetlenie');
  room.circuits.push(a,b);
  p.rooms.push(room);
  const key = addControlPoint(p,room.id);
  const left = {target:a.id,action:'Włącz'}, right = {target:b.id,action:'Wyłącz'};
  key.bindings[0] = {id:'one',...left,extra:[right],hold:{...right,extra:[left]}};
  const scene = newScene(), other = newScene();
  scene.actions = [{id:'a',...left,delaySeconds:10,offAfterSeconds:30},{id:'b',...right}];
  scene.trial = {testedAt:1, ok:true, initial:[[a.id,'Włączone']]};
  other.actions = [{id:'keep',...right}];
  other.trial = {testedAt:2,ok:true};
  p.scenes.push(scene,other);
  addHomeDevice(p,'ventilation').circuitIds=[a.id,b.id];
  const next=structuredClone(p);
  removePlanItem(next,{kind:'circuit',roomId:room.id,id:a.id});
  updateSceneTrials(p,next);
  const saved=normalizeProject(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(saved.rooms[0].circuits,[b]);
  assert.deepEqual(saved.points[0].bindings[0],{id:'one',...right,hold:right});
  assert.deepEqual(saved.homeDevices![0].circuitIds,[b.id]);
  assert.equal(saved.scenes[0].actions[0].target,'');
  assert.equal(saved.scenes[0].actions[0].delaySeconds,undefined);
  assert.equal(saved.scenes[0].actions[0].offAfterSeconds,undefined);
  assert.deepEqual(saved.scenes[0].trial,{testedAt:1,ok:true,stale:true});
  assert.deepEqual(saved.scenes[1],other);
});

test('the bin rejects new palette tiles, unrelated rooms and whole project integrations', () => {
  const p=newProject(), room=emptyRoom('Kuchnia');
  p.rooms.push(room);
  const light=newCircuit('Oświetlenie');
  room.circuits.push(light);
  const wifi=addHomeDevice(p,'wifi');
  const before=structuredClone(p);
  assert.equal(circuitItem({roomId:room.id,kind:'Klimat'}),undefined);
  assert.equal(circuitItem({roomId:room.id,kind:'Klimat',sensor:{kind:'multi'}}),undefined);
  removePlanItem(p,{kind:'circuit',roomId:'other',id:light.id});
  removePlanItem(p,{kind:'sensor',id:wifi.id});
  assert.deepEqual(p,before);
});

test('a detector or leak sensor is removed without touching other points or recycling codes', () => {
  const p=newProject(), room=emptyRoom('Hol');
  p.rooms.push(room);
  const point=addControlPoint(p,room.id), detector=addControlPoint(p,room.id,undefined,'multi');
  const leak=addHomeDevice(p,'leak',room);
  const next=p.nextPointNumber;
  for (const [kind,id] of [['multi',detector.id],['leak',leak.id]] as const) {
    const target=circuitItem({kind:'Klimat',roomId:room.id,sensor:{kind,id}})!;
    removePlanItem(p,target);
    removePlanItem(p,target);
  }
  assert.deepEqual(p.points,[point]);
  assert.equal(p.homeDevices!.length,0);
  assert.equal(p.nextPointNumber,next);
});

test('camera and AP removal preserves the integration, its other pins and counters', () => {
  const p=newProject();
  for (const kind of ['camera','ap'] as const) {
    const device=addHomeDevice(p,kind==='camera'?'monitoring':'wifi');
    const source={deviceId:device.id,kind};
    const pin=putIntegrationPin(p,source)!, keep=putIntegrationPin(p,source)!;
    const before=[p.nextCameraNumber,p.nextAccessPointNumber];
    removePlanItem(p,{...source,id:pin.id});
    assert.deepEqual(device.cameras ?? device.accessPoints,[keep]);
    assert.deepEqual([p.nextCameraNumber,p.nextAccessPointNumber],before);
  }
  assert.equal(p.homeDevices!.length,2);
});
