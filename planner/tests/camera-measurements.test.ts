import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, detachDocument, exampleProject, normalizeProject, removeTargets } from '../src/model';
import { addHomeDevice, defaultRule, homePorts, measurementText, pointReadings, portInUse, readingCommand,
  setReadingRule, setupBoost, zoneStateId } from '../src/home-devices';
import { cameraBearing, cameraRadius, cameraRay, cameraSector } from '../src/camera-geometry';
import { accessPointRoom, cameras, putAccessPoint, putIntegrationPin } from '../src/access-points';
import { conflictingPlacements, roomFloor, setFloorPlan } from '../src/floors';
import { simulateReading } from '../src/detector-behavior';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { reviewPlanTargets } from '../src/review-plan';
import { reviewItems } from '../src/behavior';

function fixture() {
  const p = normalizeProject(exampleProject());
  const room = p.rooms[0], floor = roomFloor(p,room)!;
  p.attachments = [{id:'test',name:'Rzut.pdf',mime:'application/pdf',size:10}];
  const plan = {documentId:'test',page:1};
  floor.plan = plan;
  room.planArea = {...plan,x:.12,y:.12,width:.6,height:.6};
  const monitoring = addHomeDevice(p,'monitoring',room);
  const source = {deviceId:monitoring.id,kind:'camera' as const};
  const position = {...plan,x:.3,y:.42};
  return {p,room,floor,monitoring,source,position,plan};
}

test('camera bearings follow the displayed plan without changing with aspect ratio or zoom', () => {
  assert.equal(cameraRadius(1200,900),cameraRadius(900,1200));
  for (const [deg,x,y] of [[0,0,-1],[90,1,0],[180,0,1],[270,-1,0],[359,-.01745,-.99985]]) {
    const ray = cameraRay(deg,1);
    assert.ok(Math.abs(ray.x-x)<.00001 && Math.abs(ray.y-y)<.00001);
    assert.equal(cameraBearing(ray.x,ray.y),deg);
  }
  const arc = cameraSector({direction:0,fov:90},100);
  assert.deepEqual(arc[0],{x:0,y:0});
  assert.equal(cameraBearing(arc[1].x,arc[1].y),315);
  assert.equal(cameraBearing(arc.at(-1)!.x,arc.at(-1)!.y),45);
  assert.ok(cameraSector({direction:33,fov:360},100).every(v=>Math.abs(Math.hypot(v.x,v.y)-100)<.001));
});

test('moving a monitoring camera keeps its independent lens and the AP numbering remains unchanged', () => {
  const {p,room,floor,source,position} = fixture();
  const network = addHomeDevice(p,'lan');
  assert.equal(putIntegrationPin(p,{...source,deviceId:network.id}),undefined);
  assert.equal(putIntegrationPin(p,source,floor,{...position,page:2}),undefined);
  assert.equal(putIntegrationPin(p,source,floor,{...position,x:1.04}),undefined);
  assert.equal(putIntegrationPin(p,source,floor,position)?.code,'K-01');
  assert.equal(putAccessPoint(p,{networkId:network.id})?.code,'AP-01');
  const [camera] = cameras(p);
  assert.equal(accessPointRoom(p,camera),room);
  Object.assign(camera,{direction:304,fov:110,model:'PoE'});
  putIntegrationPin(p,{...source,pinId:camera.id},floor,{...position,x:.8});
  assert.equal(camera.placement?.x,.8);
  assert.equal(camera.direction,304);
  assert.equal(camera.fov,110);
  assert.equal(putIntegrationPin(p,{...source,deviceId:addHomeDevice(p,'monitoring').id})?.code,'K-02');
  assert.deepEqual(cameras(normalizeProject(JSON.parse(JSON.stringify(p)))),cameras(p));
});

test('switching plan pages or detaching the PDF only releases camera positions', () => {
  const {p,source,position,floor,plan} = fixture();
  putIntegrationPin(p,source,floor,position);
  const detached = structuredClone(p);
  assert.equal(conflictingPlacements(p,[],plan,floor.id),0);
  assert.equal(conflictingPlacements(p,[],{...plan,page:2},floor.id),1);
  setFloorPlan(p,floor.id,{...plan,page:2});
  detachDocument(detached,plan.documentId);
  for (const draft of [p,detached]) {
    const [camera] = cameras(draft);
    assert.equal(camera.code,'K-01');
    assert.equal(camera.placement,undefined);
    assert.equal(camera.direction,90);
    assert.equal(camera.fov,90);
  }
});

function climate() {
  const {p,room,position} = fixture();
  p.scenes = [];
  const point = addControlPoint(p,room.id,undefined,'multi');
  point.placement = position;
  const [humidity,temp] = pointReadings(p,point);
  setupBoost(p,humidity,{...defaultRule(humidity,''),hold:30});
  const mode = point.detector!.humidity!.command!.target;
  const base = {values:{[mode]:'Eco'},changed:[] as string[],warnings:[] as string[]};
  const fire = (id:string,value:number,seconds:number,previous=base,manual=false) =>
    simulateReading(p,id,{value,seconds,manual},previous);
  return {p,point,room,mode,humidity,temp,base,fire};
}

test('a direct humidity trigger holds, boosts once, waits for hysteresis and restores the original mode', () => {
  const {p,mode,humidity,point,fire,base} = climate();
  assert.ok(portInUse(p,mode));
  assert.deepEqual(fire(humidity.id,72,29).changed,[]);
  assert.deepEqual(fire(humidity.id,72,30,base,true).changed,[]);
  const active = fire(humidity.id,70,30);
  assert.equal(active.values[mode],'Przewietrzanie · 15 min');
  assert.deepEqual(fire(humidity.id,80,40,active).changed,[]);
  assert.deepEqual(fire(humidity.id,66,960,active).changed,[]);
  assert.deepEqual(fire(humidity.id,65,899,active).changed,[]);
  assert.equal(fire(humidity.id,65,900,active).values[mode],'Eco');
  assert.match(measurementText(p,pointReadings(p,point)[0]),/Przewietrzanie.*Cała centrala/);
  const cleared = removeTargets(p,[mode]).points.find(pt=>pt.id===point.id)!.detector!.humidity!;
  assert.equal(cleared.command,undefined);
  assert.equal(cleared.threshold,70);
});

test('a second measurement can keep a shared boost active until both readings clear', () => {
  const {p,mode,humidity,temp,fire} = climate();
  setReadingRule(p,temp,{...defaultRule(temp,''),command:{target:mode,action:'Przewietrzanie'}});
  const active = fire(temp.id,28,5,fire(humidity.id,75,30));
  const warm = fire(humidity.id,50,960,active);
  assert.equal(warm.values[mode],'Przewietrzanie · 15 min');
  assert.equal(fire(temp.id,19,920,warm).values[mode],'Eco');
});

test('a zoned ventilation request affects only the sensor room on the diagram and plan', () => {
  const {p,point,room,mode,humidity,fire} = climate();
  point.detector!.humidity!.command!.scope='room';
  const state = fire(humidity.id,71,30);
  const key = zoneStateId(mode,room.id);
  assert.deepEqual(state.changed,[key]);
  assert.equal(state.values[mode],'Eco');
  const options = orbitOptions(p);
  const source = options.find(o=>o.kind==='reading')!;
  const model = orbitModel(p,options,source,state);
  assert.deepEqual(model.rooms[0].zones,[room.id]);
  assert.ok(model.rooms[0].effects[0].label.includes('Strefa ' + room.name));
  assert.match(model.rooms[0].effects[0].value,/Przewietrzanie/);
  assert.deepEqual(reviewPlanTargets(p,state,point.id).pages[0].roomIds,[room.id]);
  assert.match(measurementText(p,pointReadings(p,point)[0]),/sterowania strefowego/);
  assert.ok(reviewItems(p).some(item=>item.label.includes('potwierdź niezależne przewietrzanie')));
});

test('temperature can control a compatible function, while a read-only channel cannot be upgraded by the shortcut', () => {
  const {p,point,temp,fire} = climate();
  const ac = addHomeDevice(p,'ac');
  const target = ac.channels[0].id;
  ac.channels[0].access = 'write';
  setReadingRule(p,temp,{...defaultRule(temp,''),threshold:25,command:{target,action:'Chłodzenie'}});
  assert.deepEqual(fire(temp.id,24,0).changed,[]);
  assert.deepEqual(fire(temp.id,25,0).changed,[target]);
  ac.channels[0].access='read';
  assert.equal(readingCommand(p,pointReadings(p,point)[1]),undefined);
  const fan = homePorts(p).find(o=>o.device.kind==='ventilation' && o.channel.key==='mode')!;
  fan.channel.access = 'read';
  setupBoost(p,temp,defaultRule(temp,''));
  assert.equal(fan.channel.access,'read');
  assert.equal(point.detector?.temp?.command?.target,target);
});
