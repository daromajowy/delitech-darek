import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addControlPoint, emptyRoom, newCircuit, newProject, newScene, normalizeProject, removeTargets } from '../src/model';
import { addHomeDevice, assignMountingRoom, homeDetails, homeLocation, mountingRoom } from '../src/home-devices';
import { circuitLimit } from '../src/circuit-plan';
import { moveRoomDevice } from '../src/device-room';
import { sceneRoomIds } from '../src/scene-rooms';
import { newDetectorRule } from '../src/detector-config';

function fixture() {
  const p = normalizeProject(newProject());
  const floor = p.floors![0];
  const plan = floor.plan = { documentId: 'plan', page: 1 };
  p.rooms = ['Salon','Kuchnia','Gabinet'].map(name => ({ ...emptyRoom(name, floor.name), floorId: floor.id }));
  const [a,b,c] = p.rooms;
  a.planArea = { ...plan, x: .1, y: .1, width: .3, height: .7 };
  b.planArea = { ...plan, x: .5, y: .1, width: .4, height: .7 };
  const lamp = newCircuit('Oświetlenie'), other = newCircuit('Oświetlenie');
  lamp.planNumber = 31;
  lamp.placement = { ...plan, x: .2, y: .5 };
  a.circuits.push(lamp, other);
  const scene = newScene();
  scene.roomIds = [a.id]; scene.roomId = a.id;
  const command = {id: 'press', target: lamp.id, action: 'Włącz'};
  scene.actions = [{ ...command }];
  p.scenes.push(scene);
  const point = addControlPoint(p, a.id);
  point.placement = { ...plan, x: .65, y: .2 };
  point.bindings = [{ ...command, extra:[{target:scene.id,action:'Uruchom scenę'}], hold:{target:lamp.id,action:'Wyłącz'} }];
  const sensor = addControlPoint(p, a.id, undefined, 'motion');
  const rule = newDetectorRule('detected');
  rule.actions = [{ ...command, id: 'sensor-action' }];
  sensor.detector!.rules = [rule];
  const fan = addHomeDevice(p, 'ventilation', a);
  // Recover the old per-room layout to exercise existing projects.
  fan.locationRoomId = a.id;
  fan.roomIds = [a.id];
  fan.circuitIds.push(lamp.id);
  return { p,a,b,c,lamp,other,scene,point:p.points[0],sensor,fan,plan };
}

test('reassignment keeps device identity, codes, settings, multiple key targets and detector rules', () => {
  const {p,a,b,lamp,scene,point,sensor,fan} = fixture();
  const before = structuredClone(p);
  assert.equal(moveRoomDevice(p,lamp.id,a.id,b.id), false);
  assert.deepEqual(p,before);
  assert.ok(moveRoomDevice(p,lamp.id,a.id,b.id,true));
  assert.equal(a.circuits.some(c=>c.id===lamp.id),false);
  assert.equal(b.circuits[0],lamp);
  assert.equal(lamp.planNumber,31);
  assert.equal(lamp.placement,undefined);
  assert.deepEqual(scene.actions,before.scenes[0].actions);
  assert.deepEqual(scene.roomIds,[b.id]); assert.equal(scene.roomId,b.id);
  assert.deepEqual(sceneRoomIds(p,scene),[b.id]);
  assert.deepEqual(fan.circuitIds,[lamp.id]);
  assert.deepEqual(p.points,before.points);
  for (const pt of [point,sensor]) assert.ok(moveRoomDevice(p,pt.id,a.id,b.id));
  const saved = normalizeProject(JSON.parse(JSON.stringify(p)));
  for (const [i,pt] of saved.points.entries()) assert.deepEqual(pt,{...before.points[i],roomId:b.id});
  assert.equal(saved.rooms[1].circuits[0].planNumber,31);
});

test('scenes retain other active rooms, explicit choices, whole house and legacy room fields', () => {
  const {p,a,b,c,lamp,other,scene} = fixture();
  scene.roomIds!.push(c.id);
  scene.actions.push({id:'other', target:other.id, action:'Wyłącz'});
  const whole = {...structuredClone(scene),id:'whole',roomIds:[a.id,b.id,c.id]};
  const legacy = {...structuredClone(scene),id:'legacy',roomIds:undefined,actions:[scene.actions[0]]};
  const untouched = {...structuredClone(scene),id:'unused',actions:[]};
  const before = structuredClone([whole,untouched]);
  p.scenes.push(whole,legacy,untouched);
  assert.ok(moveRoomDevice(p,lamp.id,a.id,b.id,true));
  assert.deepEqual(sceneRoomIds(p,scene),[a.id,b.id,c.id]);
  assert.deepEqual([whole,untouched],before);
  assert.equal(legacy.roomId,b.id);
  assert.deepEqual(sceneRoomIds(p,legacy),[b.id]);
  assert.ok(moveRoomDevice(p,other.id,a.id,b.id));
  assert.deepEqual(scene.roomIds,[b.id,c.id]);
});

test('a different floor or PDF page requires explicit removal of the old pin', () => {
  const {p,point,a,b,c,plan} = fixture();
  b.planArea!.page=2;
  c.floorId='upper'; c.floor='Piętro';
  p.floors!.push({id:'upper',name:'Piętro',plan});
  for (const room of [b,c]) assert.equal(moveRoomDevice(p,point.id,a.id,room.id),false);
  assert.ok(point.placement);
  assert.ok(moveRoomDevice(p,point.id,a.id,c.id,true));
  assert.equal(point.placement,undefined);
  assert.equal(point.roomId,c.id);
  assert.ok(moveRoomDevice(p,point.id,c.id,b.id));
});

test('concave destination uses its real outline and keeps an exact compatible pin', () => {
  const {p,a,b,lamp,point} = fixture();
  b.planArea!.vertices=[{x:.5,y:.1},{x:.9,y:.1},{x:.9,y:.3},{x:.6,y:.3},{x:.6,y:.8},{x:.5,y:.8}];
  lamp.placement!.x=.65;
  assert.equal(moveRoomDevice(p,lamp.id,a.id,b.id),false);
  lamp.placement!.y=.2;
  const pos=structuredClone(lamp.placement);
  assert.ok(moveRoomDevice(p,lamp.id,a.id,b.id));
  assert.deepEqual(lamp.placement,pos);
  assert.ok(moveRoomDevice(p,point.id,a.id,b.id));
  assert.deepEqual(point.placement,pos);
});

test('invalid room, stale selection and full destination never detach an existing item', () => {
  const {p,a,b,c,lamp} = fixture();
  b.circuits=Array.from({length:circuitLimit},()=>newCircuit('Klimat'));
  const before=structuredClone(p);
  for (const [from,to] of [[a.id,'missing'],[a.id,a.id],[c.id,a.id],[a.id,b.id]]) {
    assert.equal(moveRoomDevice(p,lamp.id,from,to,true),false);
  }
  assert.deepEqual(p,before);
});

test('installation room follows renames without changing zones, ports or custom location text', () => {
  const {p,a,b,c,fan}=fixture();
  fan.roomIds.push(c.id); fan.location='Szafa 1';
  const before=structuredClone(fan);
  assignMountingRoom(p,fan,b.id);
  assert.deepEqual(fan,{...before,locationRoomId:b.id});
  b.name='Kuchnia z jadalnią';
  assert.equal(homeLocation(p,fan),'Kuchnia z jadalnią · Parter · Szafa 1');
  assert.equal(homeDetails(p,fan).find(f=>f.label==='Lokalizacja')!.value,homeLocation(p,fan));
  assert.deepEqual(fan.roomIds,[a.id,c.id]);
  const clean=removeTargets(p,[b.id]);
  assert.equal(clean.homeDevices![0].locationRoomId,null);
  assert.equal(clean.homeDevices![0].location,'Szafa 1');
});

test('legacy location can be reassigned without guessing duplicate rooms or overwriting notes', () => {
  const {p,a,b,c,fan}=fixture();
  delete fan.locationRoomId;
  fan.location=a.name;
  assert.equal(mountingRoom(p,fan),a);
  c.name=a.name;
  assert.equal(mountingRoom(p,fan),undefined);
  fan.location='Przy drzwiach';
  assignMountingRoom(p,fan,b.id);
  assert.equal(homeLocation(p,fan),'Kuchnia · Parter · Przy drzwiach');
  assignMountingRoom(p,fan,'');
  assert.equal(homeLocation(p,fan),'Przy drzwiach');
  c.name='Gabinet';
  fan.location=a.name;
  assert.equal(mountingRoom(p,fan),undefined);
  assert.equal(homeLocation(p,fan),a.name);
});
