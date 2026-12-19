import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, exampleProject, newScene, normalizeProject, removeTargets, targets } from '../src/model';
import { addHomeDevice, canWrite, defaultRule, homeCatalog, homeDetails, homePorts, homeQuestions, type HomeKind } from '../src/home-devices';
import { actionProblem, reviewItems, simulate } from '../src/behavior';
import { simulateDetector, simulateManual, simulateReading, type DetectorSimulation } from '../src/detector-behavior';
import { newDetectorRule } from '../src/detector-config';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { projectAgreements, sceneLaunchLabels } from '../src/agreements';
import { affectedRoomIds } from '../src/scene-rooms';

const command = (target: string, action: string) => ({ id: crypto.randomUUID(), target, action });
function fixture() {
  const p = normalizeProject(exampleProject());
  const fan = addHomeDevice(p, 'ventilation', p.rooms[0]);
  fan.roomIds.push(p.rooms[1].id);
  fan.channels[0].access = 'both';
  const meter = addHomeDevice(p, 'humidity', p.rooms[0]);
  meter.channels[0].access = 'read';
  const port = homePorts(p).find(o => o.device === meter)!;
  const mode = fan.channels[0].id;
  const scene = newScene(['Prysznic','Droplets','Dom']);
  scene.actions = [command(mode,'Przewietrzanie')];
  p.scenes.push(scene);
  port.channel.rule = {...defaultRule(port, scene.id), hold: 30};
  const baseline = simulate(p, command(mode, 'Eco'));
  const check = (value: number | null, seconds = 30, previous: DetectorSimulation = baseline, manual = false) =>
    simulateReading(p, port.id, {value,seconds,manual}, previous);
  return { p, fan, meter, port, mode, scene, baseline, check };
}

test('older projects stay unchanged and unconfirmed ports never enter the command list', () => {
  const p = normalizeProject(exampleProject());
  assert.equal(Object.hasOwn(p, 'homeDevices'), false);
  const old = structuredClone(p.integrations);
  const before = targets(p);
  assert.equal(Object.keys(homeCatalog).length,14);
  for (const kind of Object.keys(homeCatalog) as HomeKind[]) addHomeDevice(p, kind, p.rooms[0]);
  assert.equal(new Set(p.homeDevices?.map(d => d.code)).size,14);
  assert.deepEqual(targets(p),before);
  assert.deepEqual(p.integrations,old);
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(p))).homeDevices,p.homeDevices);
  assert.ok(reviewItems(p).some(item => item.homeId));
});

test('one multi-zone device produces one command and a reading stays a trigger', () => {
  const {p,port,mode,fan,scene,check} = fixture();
  assert.ok(!canWrite(port));
  assert.ok(actionProblem(p,command(port.id,'Eco')));
  assert.ok(actionProblem(p,command(mode,'Ogrzewanie')));
  assert.equal(targets(p).filter(t => t.id===mode).length,1);
  assert.deepEqual(affectedRoomIds(p,scene),fan.roomIds);
  const options = orbitOptions(p);
  const source = options.find(o => o.kind === 'reading')!;
  const model = orbitModel(p,options,source,check(71));
  assert.equal(model.via,'Prysznic');
  assert.equal(model.rooms.length,1);
  assert.deepEqual(model.rooms[0].zones,fan.roomIds);
  assert.match(model.rooms[0].effects[0].value,/15 min/);
  assert.match(sceneLaunchLabels(p).get(scene.id)!,/Wilgotność/);
  assert.equal(projectAgreements(p).find(s => s.id==='home')!.entries.length,2);
  assert.match(homeDetails(p,fan).find(f => f.label==='Strefy')!.value,/, /);
});

test('humidity requires a sustained threshold, a clear condition and a completed boost', () => {
  const {check,mode,baseline,p} = fixture();
  const original = structuredClone(p);
  for (const value of [null,69,101,NaN]) assert.deepEqual(check(value).changed,[]);
  assert.deepEqual(check(75,29).changed,[]);
  const active = check(70,30);
  assert.deepEqual(active.changed,[mode]);
  assert.deepEqual(check(80,35,active).changed,[]);
  assert.deepEqual(check(66,950,active).changed,[]);
  assert.deepEqual(check(null,990,active).changed,[]);
  const waiting = check(65,899,active);
  assert.equal(waiting.values[mode],'Przewietrzanie · 15 min');
  assert.equal(check(65,900,waiting).values[mode],'Eco');
  assert.equal(baseline.values[mode],'Eco');
  assert.deepEqual(p,original);
});

test('a later manual choice survives return, including a new choice of the same mode', () => {
  const {check,mode,p,scene,baseline} = fixture();
  scene.exception = true;
  assert.deepEqual(check(76,31,baseline,true).changed,[]);
  for (const selected of ['Bieg 1','Przewietrzanie']) {
    const manual = simulateManual(p, command(mode,selected), check(80));
    const cleared = check(40,1000,manual);
    assert.deepEqual(cleared.changed,[]);
    assert.equal(cleared.values[mode],manual.values[mode]);
  }
});

test('lower threshold and hysteresis also work for heating and motion can start an appliance', () => {
  const {p,port,scene,check,mode} = fixture();
  const heat = addHomeDevice(p,'heatPump',p.rooms[1]);
  const output = heat.channels.find(c => c.key === 'heat')!;
  output.access = 'write';
  scene.actions = [command(output.id,'Komfort')];
  Object.assign(port.channel.rule!,{direction:'below',clear:'restore'});
  const first = simulate(p,command(output.id,'Eco'));
  assert.equal(check(71,30,first).values[output.id],'Eco');
  const low = check(70,30,first);
  assert.equal(check(74,45,low).values[output.id],'Komfort');
  assert.equal(check(75,45,low).values[output.id],'Eco');
  const point = addControlPoint(p,p.rooms[0].id,undefined,'presence');
  const rule = newDetectorRule('detected');
  rule.actions=[command(mode,'Automatyczny')];
  point.detector!.rules=[rule];
  const result = simulateDetector(p,point,'detected',{period:'day',lux:100,elapsedSeconds:86400,manual:false});
  assert.equal(result.values[mode],'Automatyczny');
});

test('a leak generates a closure request only and clearing it does not reopen a valve', () => {
  const {p,scene} = fixture();
  const valve = addHomeDevice(p,'valve'), leak = addHomeDevice(p,'leak');
  valve.channels[0].access='write';
  leak.channels[0].access='read';
  const input = homePorts(p).find(port => port.device===leak)!;
  input.channel.rule = {...defaultRule(input,scene.id),clear:'restore'};
  const id = valve.channels[0].id;
  scene.actions=[command(id,'Zamknij')];
  assert.ok(actionProblem(p,command(id,'Otwórz')));
  const start = simulateReading(p,input.id,{value:1,seconds:0,manual:false});
  assert.equal(start.values[id],'Polecenie zamknięcia');
  assert.equal(start.values[valve.channels[1].id],undefined);
  assert.equal(simulateReading(p,input.id,{value:0,seconds:60,manual:false},start).values[id],start.values[id]);
  assert.ok(homeQuestions(p,valve).some(text=>text.includes('otwarcia')));
});

test('deleting project references keeps unrelated zones and flags missing assignments', () => {
  const {p,fan,mode,port,scene} = fixture();
  const meter=addHomeDevice(p,'meter');
  meter.channels[0].access='read';
  const car=addHomeDevice(p,'charger');
  car.sourceId=meter.channels[0].id;
  assert.ok(homeDetails(p,car).some(f=>f.value.includes('Moc z sieci')));
  fan.circuitIds=[p.rooms[0].circuits[0].id];
  const clean=removeTargets(p,[p.rooms[0].id,fan.circuitIds[0],mode,scene.id,car.sourceId]);
  assert.deepEqual(clean.homeDevices![0].roomIds,[fan.roomIds[1]]);
  assert.deepEqual(clean.homeDevices![0].circuitIds,[]);
  assert.equal(clean.homeDevices!.at(-1)!.sourceId,'');
  assert.equal(clean.scenes.at(-1)!.actions[0].target,'');
  assert.equal(homePorts(clean).find(c=>c.id===port.id)!.channel.rule!.sceneId,'');
});
