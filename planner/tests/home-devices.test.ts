import { test } from 'node:test';
import { guideTasks } from '../src/guide-progress';
import assert from 'node:assert/strict';
import { addControlPoint, detachDocument, exampleProject, newScene, normalizeProject, removeTargets, targets } from '../src/model';
import { conflictingPlacements, roomFloor, setFloorPlan } from '../src/floors';
import { accessPointRoom, accessPoints, putAccessPoint } from '../src/access-points';
import { circuitChoices, humiditySource, multiSource, resolveCircuitDrop, roomSensorSource } from '../src/circuit-plan';
import { homeTitle, integrationKind, moveIntegrationToProject, pointReadings, projectWide, projectIntegrations, setReadingRule } from '../src/home-devices';
import { addHomeDevice, assignMountingRoom, canWrite, defaultRule, homeCatalog, homeDetails, homePorts, homeQuestions, retainMountingPosition, type HomeKind } from '../src/home-devices';
import { actionProblem, reviewItems, simulate } from '../src/behavior';
import { simulateDetector, simulateManual, simulateReading, type DetectorSimulation } from '../src/detector-behavior';
import { newDetectorRule } from '../src/detector-config';
import { orbitModel, orbitOptions } from '../src/orbit-model';
import { projectAgreements, sceneLaunchLabels } from '../src/agreements';
import { affectedRoomIds, sceneRoomsLabel } from '../src/scene-rooms';

test('the fourteen KNX integrations always belong to the project, even with an active room', () => {
  const p = normalizeProject(exampleProject());
  const kinds = Object.keys(homeCatalog).filter(k => integrationKind(k as HomeKind)) as HomeKind[];
  assert.deepEqual(kinds.sort(), ['ac','alarm','charger','circulation','heatPump','lan','meter','monitoring','solar','storage','tablet','ventilation','weather','wifi']);
  for (const kind of kinds) {
    const device = addHomeDevice(p, kind, p.rooms[0]);
    assert.ok(projectWide(device));
    assert.equal(device.locationRoomId, null);
    assert.deepEqual(device.roomIds, []);
    if (kind === 'tablet') assert.equal(device.name, 'Sterowanie domem z tabletu');
    else assert.match(device.name, /^Integracja ze? /);
    assert.ok(!homeQuestions(p, device).some(question => /strefy|pomieszczenie montażu/i.test(question)));
  }
  for (const port of homePorts(p).filter(o => ['alarm','monitoring'].includes(o.device.kind))) {
    assert.equal(port.field.commands, undefined);
    assert.equal(canWrite(port), false);
  }
  assert.equal(projectAgreements(p).find(group => group.id === 'integrations')!.entries.length, kinds.length);
});

test('tablet controls describe the visualization without adding targets or room sensors', () => {
  const p = normalizeProject(exampleProject());
  const commands = targets(p);
  const device = addHomeDevice(p, 'tablet', p.rooms[0]);
  const before = guideTasks(p, 1)[1];
  assert.deepEqual(homeQuestions(p,device), ['wybierz funkcje dostępne na tablecie']);
  device.tabletFunctions = ['scenes','lighting','blinds'];
  device.connection = 'Wi-Fi';
  device.gateway = 'Serwer testowy';
  assert.equal(guideTasks(p, 1)[1].done, before.done + 1);
  assert.deepEqual(homeQuestions(p,device), []);
  const copy = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(copy.homeDevices, p.homeDevices);
  assert.deepEqual(targets(copy), commands);
  assert.deepEqual(homePorts(copy), []);
  const fields = projectAgreements(copy).find(group => group.id === 'integrations')!.entries[0].fields;
  assert.ok(fields.some(field => field.label === 'Funkcje na tablecie' && field.value === 'Oświetlenie, Sceny, Osłony'));
  assert.ok(fields.some(field => field.value === 'Serwer testowy'));
  assert.ok(fields.some(field => field.value === 'Wi-Fi'));
});

test('moving an older ventilation system preserves the device ID, user text, commands and circuits', () => {
  const {p, fan, scene, mode} = fixture();
  fan.locationRoomId = p.rooms[0].id;
  fan.location = 'Przy drzwiach';
  fan.name = 'Rekuperator';
  fan.circuitIds = [p.rooms[0].circuits[0].id];
  const before = structuredClone(fan);
  assert.equal(projectWide(fan), false);
  assert.deepEqual(affectedRoomIds(p, scene), fan.roomIds);
  moveIntegrationToProject(p, fan);
  assert.equal(projectWide(fan), true);
  assert.match(fan.location, /Przy drzwiach/);
  assert.ok(fan.location.includes(p.rooms[0].name));
  assert.deepEqual(fan, {...before, location: fan.location, locationRoomId: null, roomIds: []});
  assert.equal(homeTitle(fan), 'Integracja z rekuperacją');
  assert.equal(scene.actions[0].target, mode);
  assert.equal(sceneRoomsLabel(p,scene), 'Integracje projektu');
  assert.deepEqual(affectedRoomIds(p,scene), []);
  assert.equal(targets(p).filter(t => t.id === mode).length, 1);
});

test('retired items remain readable with positions and controls but cannot be chosen from the palette', () => {
  const {p, a} = planFixture();
  assert.deepEqual(projectIntegrations.slice(-4), ['weather','meter','ac','tablet']);
  for (const kind of ['temperature','humidity','leak','co2','valve'] as const) {
    assert.equal(projectIntegrations.includes(kind), false);
    const device = addHomeDevice(p,kind,a);
    device.channels[0].access = kind === 'valve' ? 'write' : 'read';
  }
  addControlPoint(p, a.id, undefined, 'motion');
  const copy = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(copy.homeDevices, p.homeDevices);
  assert.ok(copy.points.some(pt => pt.detector?.kind === 'motion'));
  assert.ok(homePorts(copy).some(port => port.device.kind === 'valve' && canWrite(port)));
});

test('access point codes are shared across networks and a pin follows room geometry without a room dependency', () => {
  const {p, a, b, floor, position} = planFixture();
  const wifi = addHomeDevice(p, 'wifi', a);
  const lan = addHomeDevice(p, 'lan', b);
  const pin = putAccessPoint(p, {networkId:wifi.id}, floor, position)!;
  assert.equal(accessPointRoom(p, pin), b);
  assert.equal(pin.code, 'AP-01');
  assert.equal(putAccessPoint(p, {networkId:wifi.id, apId:pin.id}, floor, {...position,x:.3}), pin);
  assert.equal(accessPointRoom(p, pin), a);
  assert.equal(putAccessPoint(p, {networkId:lan.id})!.code, 'AP-02');
  assert.equal(accessPoints(p).length, 2);
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(p))).homeDevices, p.homeDevices);
  wifi.accessPoints = [];
  assert.equal(putAccessPoint(p, {networkId:lan.id})!.code, 'AP-03');
  assert.deepEqual(lan.roomIds,[]);
});

test('a different plan or PDF detachment keeps AP details, never accepting a position on another page', () => {
  const {p, a, floor, position, plan, meter} = planFixture();
  const source = {networkId:addHomeDevice(p, 'wifi', a).id};
  const page2 = {...plan,page:2};
  assert.equal(putAccessPoint(p, source, floor, {...position,page:2}), undefined);
  assert.equal(putAccessPoint(p, source, floor, {...position,y:1.02}), undefined);
  assert.equal(putAccessPoint(p, {networkId:meter.id}, floor, position), undefined);
  assert.equal(putAccessPoint(p, {...source,apId:'missing'}, floor, position), undefined);
  assert.equal(accessPoints(p).length, 0);
  const ap = putAccessPoint(p, source, floor, position)!;
  ap.model = 'AP Test';
  const detached = structuredClone(p);
  detachDocument(detached,plan.documentId);
  const removed = removeTargets(p,[a.id]);
  assert.deepEqual(accessPoints(removed),[ap]);
  assert.equal(conflictingPlacements(p,[],page2,floor.id), 1);
  assert.equal(conflictingPlacements(p,[],plan,floor.id), 0);
  setFloorPlan(p,floor.id,page2);
  for (const draft of [p,detached]) {
    const [item] = accessPoints(draft);
    assert.equal(item.placement, undefined);
    assert.equal(item.model, 'AP Test');
    assert.equal(item.code, 'AP-01');
  }
});

test('a combined sensor can be dropped across rooms and uses one physical point for three independent triggers', () => {
  const {p,a,b,position,scene} = planFixture();
  const source = multiSource(a);
  assert.deepEqual(resolveCircuitDrop([a,b],source,position,p), {room:b,position});
  const sensor = addControlPoint(p,b.id,undefined,'multi');
  sensor.placement = position;
  const [humidity,temp] = pointReadings(p,sensor);
  assert.deepEqual([humidity.field.unit,temp.field.unit],['%','°C']);
  assert.ok('error' in resolveCircuitDrop([a,b],multiSource(a,sensor.id),position,p));
  assert.deepEqual(resolveCircuitDrop([a,b],multiSource(b,sensor.id),position,p), {room:b,position});
  const rule = newDetectorRule('detected');
  rule.actions = [command(scene.id,'Uruchom')];
  sensor.detector!.rules.push(rule);
  setReadingRule(p,humidity,{...defaultRule(humidity,scene.id),threshold:72});
  setReadingRule(p,temp,{...defaultRule(temp,scene.id),threshold:24});
  const copy = normalizeProject(JSON.parse(JSON.stringify(p)));
  const [point] = copy.points.filter(pt => pt.detector?.kind === 'multi');
  assert.deepEqual(point, sensor);
  assert.equal(orbitOptions(copy).filter(o => o.kind === 'reading' && o.port.ownerId === point.id).length, 2);
  const run = (id:string,value:number) => simulateReading(copy,id,{value,seconds:0,manual:false},{values:{},warnings:[],changed:[]}).changed;
  for (const [id,n] of [[humidity.id,72],[temp.id,24]] as const) {
    assert.deepEqual(run(id,n-1),[]);
    assert.deepEqual(run(id,n),[scene.actions[0].target]);
  }
  const clean = removeTargets(copy,[scene.id]).points.find(pt => pt.id === sensor.id)!;
  assert.equal(clean.detector!.temp?.sceneId,'');
  assert.equal(clean.detector!.humidity?.sceneId,'');
  assert.equal(clean.detector!.humidity?.threshold,72);
  assert.deepEqual(clean.placement,position);
});

function planFixture() {
  const { p, meter, scene } = fixture();
  const [a, b] = p.rooms;
  const floor = roomFloor(p, a)!;
  b.floor = a.floor;
  b.floorId = a.floorId;
  p.attachments = [{ id: 'pdf', name: 'Rzut.pdf', mime: 'application/pdf', size: 10 }];
  const plan = { documentId: 'pdf', page: 1 };
  floor.plan = plan;
  a.planArea = { ...plan, x: 0, y: 0, width: .5, height: 1 };
  b.planArea = { ...plan, x: .5, y: 0, width: .5, height: 1 };
  const position = { ...plan, x: .75, y: .25 };
  return { p, a, b, floor, meter, scene, plan, position };
}

test('a leak tile creates a reading rather than a generic circuit and legacy circuits are still editable', () => {
  const { p, a, b, meter, position } = planFixture();
  for (const category of ['Ochrona i dostęp', 'Pozostałe'] as const) {
    assert.ok(!circuitChoices(category).includes('Czujnik zalania'));
    assert.ok(circuitChoices(category, 'Czujnik zalania').includes('Czujnik zalania'));
  }
  const source = roomSensorSource(a, 'leak');
  assert.deepEqual(resolveCircuitDrop([a,b],source,position,p), { room: b, position });
  assert.ok('error' in resolveCircuitDrop([a,b],{...source,kind:'Klimat'},position,p));
  assert.ok('error' in resolveCircuitDrop([a,b],roomSensorSource(a,'leak',meter.id),a.planArea!,p));
  const device = addHomeDevice(p,'leak',b);
  const existing = roomSensorSource(b,'leak',device.id);
  assert.deepEqual(resolveCircuitDrop([a,b],existing,position,p), {room:b,position});
  assert.ok('error' in resolveCircuitDrop([a,b],existing,{...position,x:.3},p));
  assert.ok('error' in resolveCircuitDrop([a,b],existing,{...position,page:2},p));
  assert.ok('error' in resolveCircuitDrop([a,b],humiditySource(b,device.id),position,p));
  const full = { ...p, homeDevices: Array(250).fill(device) };
  assert.ok('error' in resolveCircuitDrop([a,b],source,position,full));
  assert.ok('room' in resolveCircuitDrop([a,b],existing,position,full));
});

test('leak placement and scene rule survive reopening, and removing the PDF clears only the pin', () => {
  const { p, b, position, scene } = planFixture();
  const d = addHomeDevice(p, 'leak', b);
  d.channels[0].access = 'read';
  const port = homePorts(p).find(c => c.device === d)!;
  d.channels[0].rule = defaultRule(port, scene.id);
  d.placement = position;
  const saved = normalizeProject(p);
  const leak = saved.homeDevices!.find(device => device.id === d.id)!;
  assert.deepEqual(leak, d);
  detachDocument(saved, position.documentId);
  assert.equal(leak.placement, undefined);
  assert.equal(leak.locationRoomId, b.id);
  assert.equal(leak.channels[0].rule?.sceneId, scene.id);
});

test('humidity can be dropped into another room only when creating a sensor', () => {
  const { p, a, b, meter, position } = planFixture();
  const add = humiditySource(a);
  const existing = humiditySource(a, meter.id);
  assert.deepEqual(resolveCircuitDrop([a, b], add, position, p), { room: b, position });
  assert.ok('error' in resolveCircuitDrop([a, b], existing, position, p));
  assert.ok('error' in resolveCircuitDrop([a, b], existing, a.id, p));
  assert.ok('error' in resolveCircuitDrop([a, b], humiditySource(b, meter.id), position, p));
  assert.ok('error' in resolveCircuitDrop([a, b], humiditySource(a, 'missing'), position, p));
  const inside = { ...position, x: .2 };
  assert.deepEqual(resolveCircuitDrop([a, b], existing, inside, p), { room: a, position: inside });
  assert.ok('error' in resolveCircuitDrop([a, b], existing, { ...inside, page: 2 }, p));
  assert.equal(meter.placement, undefined);
});

test('the device quota never blocks positioning a humidity sensor already in the project', () => {
  const { p, a, meter, position } = planFixture();
  while (p.homeDevices!.length < 250) addHomeDevice(p, 'temperature', a);
  assert.ok('error' in resolveCircuitDrop([a], humiditySource(a), a.id, p));
  assert.ok('room' in resolveCircuitDrop([a], humiditySource(a, meter.id), { ...position, x: .2 }, p));
});

test('moving a sensor retains a compatible pin and never changes the zones or the humidity rule', () => {
  const { p, a, b, meter, position } = planFixture();
  const before = structuredClone(meter);
  meter.placement = position;
  assert.ok(retainMountingPosition(p, meter, b.id));
  assignMountingRoom(p, meter, b.id);
  assert.deepEqual(meter, { ...before, locationRoomId: b.id, placement: position });
  assert.deepEqual(normalizeProject(JSON.parse(JSON.stringify(p))).homeDevices, p.homeDevices);
  assert.equal(retainMountingPosition(p, meter, a.id), false);
  assignMountingRoom(p, meter, a.id);
  assert.deepEqual(meter, before);
});

test('unmounting, removing a room, replacing its plan or removing the PDF clears only the applicable pin', () => {
  const { p, a, floor, meter, position, plan } = planFixture();
  meter.placement = { ...position, x: .2 };
  const original = structuredClone(meter.channels);
  const detached = structuredClone(p);
  detachDocument(detached, plan.documentId);
  const unmounted = structuredClone(p);
  assignMountingRoom(unmounted, unmounted.homeDevices![1], '');
  const removed = removeTargets(p, [a.id]);
  assert.equal(conflictingPlacements(p, [a.id], plan), 0);
  assert.equal(conflictingPlacements(p, [a.id], { ...plan, page: 2 }), 2);
  setFloorPlan(p, floor.id, { ...plan, page: 2 });
  for (const draft of [detached, unmounted, removed, p]) {
    const sensor = draft.homeDevices!.find(d => d.id === meter.id)!;
    assert.equal(sensor.placement, undefined);
    assert.deepEqual(sensor.channels, original);
  }
});

const command = (target: string, action: string) => ({ id: crypto.randomUUID(), target, action });
function fixture() {
  const p = normalizeProject(exampleProject());
  const fan = addHomeDevice(p, 'ventilation', p.rooms[0]);
  // A ventilation system saved before project-wide integrations.
  fan.roomIds = [p.rooms[0].id, p.rooms[1].id];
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
  assert.equal(Object.keys(homeCatalog).length,19);
  for (const kind of Object.keys(homeCatalog) as HomeKind[]) addHomeDevice(p, kind, p.rooms[0]);
  assert.equal(new Set(p.homeDevices?.map(d => d.code)).size,Object.keys(homeCatalog).length);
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
  assert.equal(projectAgreements(p).find(s => s.id==='home')!.entries.length,1);
  assert.ok(projectAgreements(p).find(s => s.id==='integrations')!.entries.some(item => item.title.includes('Integracja z rekuperacją')));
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
