import test from 'node:test';
import assert from 'node:assert/strict';
import { addHomeDevice, defaultRule, homePorts } from '../src/home-devices';
import { simulate } from '../src/behavior';
import { addControlPoint, emptyRoom, newProject, exampleProject, newCircuit, newScene, normalizeProject, selectSensor, targets } from '../src/model';
import { lockShades, newDetectorRule, pauseClimate, restoreClimate, unlockShades } from '../src/detector-config';
import { simulateDetector, simulateManual, type DetectorContext } from '../src/detector-behavior';
import { orbitModel, orbitOptions, orbitRoomGroups } from '../src/orbit-model';

test('a multi-target key shows actual transitions and the pending command for an unknown circuit', () => {
  const project = exampleProject(), room = project.rooms[0];
  const [light, led, socket] = ['Lampa nad stołem', 'Sufitowe LED', 'Gniazdo floorbox'].map((name, i) => ({
    ...newCircuit(i === 2 ? 'Pozostałe' : 'Oświetlenie'), name,
    control: ['Włącz / wyłącz', 'Ściemnianie', 'Gniazdo sterowane'][i],
  }));
  room.circuits.push(light, led, socket);
  const commands = [
    {target: light.id, action: 'Włącz / wyłącz'},
    {target: led.id, action: 'Rozjaśnij'},
    {target: socket.id, action: 'Włącz / wyłącz'},
  ];
  project.points[0].bindings[0] = {id: 'demo', ...commands[0], extra: commands.slice(1)};
  const options = orbitOptions(project), key = options.find(o => o.bindingId === 'demo')!;
  const previous = { [light.id]: 'Wyłączone', [led.id]: '20%' };
  const result = simulate(project, commands, previous);
  const model = orbitModel(project, options, key, result, previous);
  const effects = model.rooms.flatMap(r => r.effects);
  assert.deepEqual(effects.map(e => [e.label, e.before, e.value, e.pendingAction]), [
    [light.name, 'Wyłączone', 'Włączone', undefined],
    [led.name, '20%', '30%', undefined],
    [socket.name, undefined, 'Stan nieustalony', 'Włącz / wyłącz'],
  ]);
  assert.equal(result.values[socket.id], undefined);
  assert.deepEqual(result.changed, [light.id, led.id]);
  assert.deepEqual(previous, { [light.id]: 'Wyłączone', [led.id]: '20%' });
  const preview = orbitModel(project, options, key, undefined, previous);
  assert.ok(preview.rooms.flatMap(r => r.effects).every(e => !e.before && !e.pendingAction));
});

test('scene cards separate the numbered name and room list for direct and key selections', () => {
  const p = exampleProject();
  const [first, second] = p.scenes;
  first.name = second.name = 'Wyjście · Dom';
  const [living, kitchen, hall] = p.rooms;
  living.name = 'Salon';
  kitchen.name = 'Kuchnia';
  hall.name = 'Hol';
  second.roomIds = [kitchen.id, hall.id];
  second.actions = [{ id: 'exit', target: living.circuits[0].id, action: 'Wyłącz' }];
  const key = p.points[0].bindings[3];
  Object.assign(key, { target: second.id, action: 'Uruchom scenę' });
  const choices = orbitOptions(p);
  const choice = choices.find(o => o.id === second.id)!;
  const press = choices.find(o => o.bindingId === key.id && !o.hold)!;
  const card = { title: 'Wyjście · Dom (2)', rooms: 'Salon, Kuchnia, Hol' };
  const firstChoice = choices.find(o => o.id === first.id);
  assert.ok(firstChoice?.kind === 'scene');
  assert.equal(firstChoice.tileTitle, 'Wyjście · Dom (1)');
  assert.ok(choice.kind === 'scene');
  assert.equal(choice.tileTitle, card.title);
  assert.equal(choice.title, card.title + ' · ' + card.rooms);
  assert.deepEqual(orbitModel(p, choices, choice).scene, card);
  assert.deepEqual(orbitModel(p, choices, press).scene, card);
  assert.equal(orbitModel(p, choices, choice).rooms.length, 1);
});

test('scene sources reflect actual press and hold assignments across rooms; generic triggers and detectors are not keys', () => {
  const project = normalizeProject(exampleProject());
  const scene = project.scenes.find(s => s.name === 'Kino')!;
  const secondRoom = project.rooms[1];
  const lamp = { ...newCircuit('Oświetlenie'), name: 'Lampa nad wyspą', control: 'Włącz / wyłącz' };
  secondRoom.circuits.push(lamp);
  scene.actions.push({id:'extra-effect',target:lamp.id,action:'Włącz'});
  const point = project.points[1];
  point.roomId = secondRoom.id;
  point.bindings[0] = {id:'two-gestures',target:lamp.id,action:'Włącz / wyłącz',hold:{target:scene.id,action:'Uruchom scenę'}};
  project.points[2].bindings[0] = {id:'incomplete',target:scene.id,action:'Do ustalenia'};
  project.points.push({...point, id:'detector',deviceType:'Czujnik'});
  const before = JSON.stringify(project);
  const options = orbitOptions(project);
  const choice = options.find(o => o.id === scene.id)!;
  const view = orbitModel(project, options, choice);
  assert.equal(view.inputs.length,2);
  assert.ok(view.inputs.some(s => s.place.includes('Kuchnia') && s.gesture === 'Przytrzymanie'));
  assert.deepEqual(view.rooms.map(r => r.name),['Salon','Kuchnia']);
  assert.deepEqual(view.rooms.map(r => r.id),[project.rooms[0].id,secondRoom.id]);
  assert.equal(view.inputs.find(s => s.gesture === 'Przytrzymanie')?.device, point.sensor);
  const keyChoice = options.find(o => o.bindingId === 'two-gestures' && !o.hold)!;
  assert.ok(keyChoice.kind === 'key');
  assert.notEqual(keyChoice.id,options.find(o => o.bindingId === 'two-gestures' && o.hold)!.id);
  assert.equal(new Set(options.map(o=>o.id)).size,options.length);
  const direct = orbitModel(project, options, keyChoice);
  assert.equal(direct.scene, undefined);
  assert.equal(direct.via,null);
  assert.deepEqual(direct.rooms[0].effects,[{ownerId:lamp.id,label:lamp.name,category:lamp.kind,value:'Włącz / wyłącz',icon:'Lightbulb'}]);
  assert.equal(orbitModel(project,options,keyChoice,simulate(project,keyChoice.command)).rooms[0].effects[0].value,'Stan nieustalony');
  assert.equal(orbitModel(project,options,keyChoice,simulate(project,keyChoice.command)).rooms[0].effects[0].executed,false);
  assert.equal(orbitModel(project,options,keyChoice,simulate(project,keyChoice.command,{[lamp.id]:'Wyłączone'})).rooms[0].effects[0].value,'Włączone');
  const viaKey = options.find(o => o.bindingId === 'two-gestures' && o.hold)!;
  const via = orbitModel(project,options,viaKey);
  assert.deepEqual(via.scene, { title: 'Kino', rooms: 'Salon, Kuchnia' });
  assert.equal(via.sceneId,scene.id);
  assert.equal(via.via,'Kino');
  assert.deepEqual(via.inputs.map(i=>i.id),[viaKey.id]);
  assert.deepEqual(via.rooms,view.rooms);
  assert.equal(JSON.stringify(project),before);
});

test('bindings use actual LS TOUCH pages and slots, including functions outside favourites', () => {
  const p = exampleProject(), panel = p.points[0];
  panel.sensor = 'JUNG LS TOUCH';
  const binding = panel.bindings[3];
  panel.panelPages = [
    {id:'p1',name:'Salon',bindingIds:[panel.bindings[0].id,binding.id]},
    {id:'p2',name:'Sceny',bindingIds:[binding.id]},
  ];
  const options = orbitOptions(p);
  const entry = options.find(o=>o.bindingId===binding.id)!;
  assert.equal(entry.source?.slotIndex,1);
  assert.equal(entry.source?.slotCount,2);
  assert.equal(entry.source?.touch,true);
  assert.equal(entry.source?.key,'Salon · pole 2 / Sceny · pole 1');
  const offPage = options.find(o=>o.bindingId === panel.bindings[1].id)!;
  assert.match(offPage.source!.key,/poza ulubionymi/);
  assert.equal(offPage.source!.slotIndex,undefined);
  assert.equal(options.filter(o => o.bindingId === binding.id).length,1);
});

test('a saved touch field appears on its assigned exit scene, including when names repeat', () => {
  for (const sensor of ['JUNG LS TOUCH', 'JUNG Smart Control 5″']) {
    const project = exampleProject(), panel = project.points[0];
    selectSensor(panel, sensor);
    const [exit, otherExit] = project.rooms.slice(0, 2).map(room => ({
      ...newScene(), name: 'Wyjście', roomIds: [room.id],
    }));
    project.scenes = [otherExit, exit];
    const binding = panel.bindings[1];
    Object.assign(binding, { target: exit.id, action: 'Uruchom scenę' });
    const saved = normalizeProject(JSON.parse(JSON.stringify(project)));
    const options = orbitOptions(saved);
    const chosen = options.find(o => o.id === exit.id)!;
    const other = options.find(o => o.id === otherExit.id)!;
    assert.notEqual(chosen.title, other.title);
    assert.equal(targets(saved).find(t => t.id === exit.id)?.label, 'Scena · ' + chosen.title);
    const [source] = orbitModel(saved, options, chosen).inputs;
    assert.equal(source.panel?.id, panel.id);
    assert.equal(source.panel?.sensor, sensor);
    assert.equal(source.gesture, 'Dotknięcie');
    assert.match(source.key, /pole 2/i);
    assert.deepEqual(orbitModel(saved, options, other).inputs, []);
  }
});

test('legacy nested scenes, cycles, duplicate room names and repeated circuit commands are resolved without phantom devices', () => {
  const p = exampleProject();
  const outer = p.scenes.find(s=>s.name === 'Kino')!, inner = newScene();
  const first = p.rooms[0], second = p.rooms[1];
  first.name = second.name = 'Pokój'; first.floor = 'Piętro'; second.floor = 'Parter';
  second.circuits = [{ ...newCircuit('Oświetlenie'), name:'Stół',control:'Włącz / wyłącz' }];
  const bind = (target: string,action: string) => ({id:crypto.randomUUID(),target,action});
  outer.roomIds = [first.id]; outer.actions = [bind(inner.id,'Uruchom scenę'),bind(first.circuits[0].id,'Wyłącz')];
  inner.actions = [bind(outer.id,'Uruchom scenę'),bind(first.circuits[0].id,'Włącz'),bind(second.circuits[0].id,'Wyłącz'),bind('retired-circuit','Włącz')];
  p.scenes.push(inner);
  const options = orbitOptions(p), selected = options.find(o=>o.id === outer.id)!;
  assert.ok(selected.kind === 'scene');
  const result = simulate(p,selected.command);
  assert.ok(result.warnings.some(w=>w.includes('Zapętlenie')));
  const view = orbitModel(p,options,selected,result);
  assert.deepEqual(view.rooms.map(r => r.name),['Pokój (Piętro)','Pokój (Parter)']);
  assert.deepEqual(view.rooms.map(r=>r.effects.map(e=>e.value)),[['Wyłączone'],['Wyłączone']]);
});

test('a scene without actions or key bindings stays selectable and empty', () => {
  const p = exampleProject(), scene = newScene();
  scene.actions = []; scene.triggers = ['Przycisk'];
  p.scenes.push(scene);
  const options = orbitOptions(p), view = orbitModel(p,options,options.find(o=>o.id === scene.id)!);
  assert.deepEqual(view.inputs,[]);
  assert.deepEqual(view.rooms,[]);
});

const daytime: DetectorContext = { period: 'day', lux: 120, elapsedSeconds: 0, manual: false };
const assignment = (target: string, action: string) => ({id: crypto.randomUUID(), target, action});

test('motion and presence expose distinct real events; a nested multiroom reaction honors conditions and delay', () => {
  const project = exampleProject(), [living, kitchen] = project.rooms;
  const light = living.circuits[0], ceiling = { ...newCircuit('Oświetlenie'), name: 'Sufit kuchni' };
  ceiling.control = 'Włącz / wyłącz';
  kitchen.circuits.push(ceiling);
  const inner = newScene(), outer = newScene();
  inner.actions = [assignment(light.id, 'Włącz'), assignment(ceiling.id, 'Włącz')];
  outer.name = 'Powrót'; outer.actions = [assignment(inner.id, 'Uruchom scenę')];
  project.scenes.push(inner, outer);
  const motion = addControlPoint(project, kitchen.id, undefined, 'motion');
  const rule = newDetectorRule('detected');
  rule.condition = 'night'; rule.delaySeconds = 12; rule.actions = [assignment(outer.id, 'Uruchom scenę')];
  motion.detector!.rules = [rule];
  const presence = addControlPoint(project, living.id, undefined, 'presence');
  const options = orbitOptions(project);
  assert.ok(options.some(o=>o.kind === 'sensor' && o.pointId === presence.id && o.eventLabel === 'Brak obecności'));
  const source = options.find(o=>o.kind === 'sensor' && o.pointId === motion.id && o.event === 'detected')!;
  assert.ok(source.kind === 'sensor');
  const preview = orbitModel(project, options, source);
  assert.equal(preview.title,'Wykrycie ruchu'); assert.equal(preview.via,'Powrót');
  assert.equal(preview.scene, undefined);
  assert.equal(preview.inputs[0].icon,'Radar');
  assert.deepEqual(preview.rooms.map(r=>r.name),[living.name,kitchen.name]);
  assert.deepEqual(orbitModel(project,options,options.find(o=>o.id === outer.id)!).inputs.map(i=>i.id),[source.id]);
  const skipped = simulateDetector(project,motion,source.event,{...daytime,period:'night',elapsedSeconds:0});
  const result = orbitModel(project,options,source,skipped);
  assert.deepEqual(result.rooms.flatMap(r=>r.effects.map(e=>[e.executed,e.value])),[[false,'Pominięto'],[false,'Pominięto']]);
  const active = simulateDetector(project,motion,source.event,{...daytime,period:'night',elapsedSeconds:13});
  assert.ok(orbitModel(project,options,source,active).rooms.every(r=>r.effects.every(e=>e.executed && e.value === 'Włączone')));
  const absent = options.find(o=>o.kind === 'sensor' && o.pointId === motion.id && o.event === 'absent')!;
  assert.deepEqual(orbitModel(project,options,absent).rooms,[]);
});

test('window open and close show actual climate and shade interlock results, including during other events', () => {
  const p = exampleProject(), living = p.rooms[0];
  const shade = living.circuits.find(c=>c.kind === 'Osłony')!;
  const climate = {...newCircuit('Klimat'),name:'Podłoga', control:'Ogrzewanie podłogowe'};
  living.circuits.push(climate);
  const window = addControlPoint(p,living.id,undefined,'window');
  const opened = newDetectorRule('opened'), closed = newDetectorRule('closed');
  opened.actions = [assignment(climate.id,pauseClimate), assignment(shade.id,lockShades)];
  closed.actions = [assignment(climate.id,restoreClimate), assignment(shade.id,unlockShades)];
  window.detector!.rules = [opened,closed];
  const door = addControlPoint(p,living.id,undefined,'door');
  const lower = newDetectorRule('opened'); lower.actions = [assignment(shade.id,'Zamknij')];
  door.detector!.rules = [lower];
  const options = orbitOptions(p), source = options.find(o=>o.kind === 'sensor' && o.pointId === window.id && o.event === 'opened')!;
  const previous = {values:{[climate.id]:'21°C',[shade.id]:'Otwarte'},warnings:[],changed:[]};
  const state = simulateDetector(p,window,'opened',daytime,previous);
  const effects = orbitModel(p,options,source,state).rooms[0].effects;
  assert.equal(effects.find(e=>e.label === shade.name)?.value,'Automatyczne zamykanie zablokowane');
  assert.equal(effects.find(e=>e.label === climate.name)?.value,'Wstrzymane przez kontaktron');
  assert.ok(effects.every(e=>e.executed));
  const doorOpen = options.find(o=>o.kind === 'sensor' && o.pointId === door.id && o.event === 'opened')!;
  assert.equal(orbitModel(p,options,doorOpen).title,'Otwarcie drzwi');
  const blocked = simulateDetector(p,door,'opened',daytime,state);
  assert.deepEqual(orbitModel(p,options,doorOpen,blocked).rooms[0].effects.map(e=>[e.executed,e.value]),[[false,'Bez zmiany · Otwarte']]);
  const closedSource = options.find(o=>o.kind === 'sensor' && o.pointId === window.id && o.event === 'closed')!;
  const restored = simulateDetector(p,window,'closed',daytime,blocked);
  const after = orbitModel(p,options,closedSource,restored).rooms[0].effects;
  assert.equal(after.find(e=>e.label === shade.name)?.value,'Automatyczne zamykanie odblokowane');
  assert.equal(after.find(e=>e.label === climate.name)?.value,'21°C');
  assert.equal(simulateManual(p,assignment(shade.id,'Otwórz'),restored).controlEffects,undefined);
});

test('room groups repeat shared scenes once per destination and retain separate gestures', () => {
  const p = newProject();
  const a = emptyRoom('Salon','Piętro'), b = emptyRoom('Salon','Parter');
  p.floors = [{id:'ground',name:'Parter'},{id:'first',name:'Piętro'}];
  p.rooms.push(a,b);
  const x = newCircuit('Oświetlenie'), y = newCircuit('Oświetlenie');
  a.circuits.push(x); b.circuits.push(y);
  const scene = newScene();
  scene.roomIds = [a.id];
  scene.actions = [{id:'b', target:y.id, action:'Włącz'}];
  p.scenes.push(scene);
  const key = addControlPoint(p,a.id);
  key.bindings[0] = {id:'one',target:scene.id,action:'Uruchom scenę',extra:[{target:x.id,action:'Włącz'}]};
  key.bindings[1] = {id:'two',target:y.id,action:'Włącz',hold:{target:y.id,action:'Wyłącz'}};
  const options = orbitOptions(p);
  const rooms = orbitRoomGroups(p,options);
  assert.deepEqual(rooms.map(r=>r.title),['Salon · Parter','Salon · Piętro']);
  assert.deepEqual(rooms.map(r=>r.items.map(o=>o.bindingId)),[['one','two','two'],['one']]);
  assert.equal(rooms[0].items[0],rooms[1].items[0]);
  assert.deepEqual(rooms[0].items.slice(1).map(o=>o.hold),[false,true]);
  assert.equal(options.filter(o=>o.kind==='key').length,3);
});

test('measurements and sensors use their mounting room, unassigned entries remain visible', () => {
  const p = newProject(), a = emptyRoom('Kuchnia');
  p.rooms.push(a);
  addControlPoint(p,a.id,undefined,'presence');
  const sensor = orbitOptions(p).find(o=>o.kind==='sensor')!;
  const meter = addHomeDevice(p,'humidity',a);
  meter.channels[0].access = 'read';
  const port = homePorts(p)[0], scene = newScene();
  p.scenes.push(scene);
  port.channel.rule = defaultRule(port,scene.id);
  const reading = orbitOptions(p).find(o=>o.kind==='reading')!;
  const groups = orbitRoomGroups(p,[sensor,reading,{...sensor,pointId:'missing'}]);
  assert.deepEqual(groups.map(r=>r.title),['Kuchnia','Cały projekt']);
  assert.deepEqual(groups[0].items,[sensor,reading]);
  assert.deepEqual(orbitRoomGroups(p,[]),[]);
});
