import test from 'node:test';
import assert from 'node:assert/strict';
import { addControlPoint, emptyRoom, newCircuit, newPoint, newProject, newScene, normalizeProject } from '../src/model';
import { createRoomCircuit } from '../src/circuit-plan';
import { linkKey, linkScene, shortcutActions } from '../src/project-shortcuts';
import { menuFor, type MenuActions } from '../src/menu-options';
import { MAX_SCENE_ACTIONS } from '../src/behavior';
import { commandsOf, MAX_KEY_TARGETS } from '../src/key-commands';
import { boxSummary, boxSymbols, changeCount } from '../src/box-modules';
import { circuitInfo, layers } from '../src/installation';
import { items, mount, noteFor, wallPosition } from '../src/architecture';

function sample(){
  const p=newProject(), room=emptyRoom('Kuchnia'), lounge=emptyRoom('Salon');
  p.rooms=[room,lounge];
  const lamp=newCircuit('Oświetlenie'), key=newPoint(room.id), scene=newScene();
  room.circuits.push(lamp);
  p.points.push(key);
  scene.roomIds=[lounge.id];
  p.scenes.push(scene);
  const ctx:MenuActions={project:p,visible:layers,step:1,room,pending:false,edit:fn=>fn(p),navigate:()=>{},drawing:()=>{}};
  return {p,room,lounge,lamp,key,scene,ctx};
}

test('Wall sight uses the saved precision at the top, bottom and both ends',()=>{
  const wall={length:400,height:280};
  assert.deepEqual(wallPosition(wall,{x:.59,y:.43}),{offset:236,fromB:164,height:160});
  assert.deepEqual(wallPosition(wall,{x:1,y:0}),{offset:400,fromB:0,height:280});
  assert.deepEqual(wallPosition(wall,{x:0,y:1}),{offset:0,fromB:400,height:0});
  assert.deepEqual(wallPosition({length:323.7,height:279},{x:.125,y:.69}),{offset:40.5,fromB:283.2,height:86});
});

test('Adding light from another room is idempotent and keeps existing scene scope',()=>{
  const {p,room,lounge,lamp,scene}=sample();
  const cmd={id:'a',target:lamp.id,action:'Włącz'};
  assert.equal(linkScene(p,lounge.id,scene.id,cmd),false);
  assert.equal(linkScene(p,room.id,scene.id,cmd),true);
  assert.equal(linkScene(p,room.id,scene.id,{...cmd,id:'other',action:'Wyłącz'}),false);
  assert.deepEqual(scene.actions,[cmd]);
  assert.deepEqual(new Set(scene.roomIds),new Set([room.id,lounge.id]));
  const next=newScene();
  assert.ok(linkScene(p,room.id,next.id,cmd,next));
  assert.equal(next.actions.length,0);
  assert.equal(p.scenes[1].actions.length,1);
});

test('Scene and key shortcuts preserve assigned actions, hold and reserved keys',()=>{
  const {p,lamp,key,scene}=sample();
  const k=key.bindings[0], tap={target:lamp.id,action:'Włącz'}, hold={target:lamp.id,action:'Wyłącz'};
  Object.assign(k,tap,{hold,label:'Przy wejściu'});
  const next={target:scene.id,action:'Uruchom scenę'};
  assert.ok(linkKey(p,key.id,k.id,next));
  assert.ok(!linkKey(p,key.id,k.id,next));
  assert.deepEqual(commandsOf(k),[tap,next]);
  assert.deepEqual(k.hold,hold);
  assert.equal(k.label,'Przy wejściu');
  const reserve=key.bindings[1]; reserve.reserved=true;
  assert.ok(!linkKey(p,key.id,reserve.id,next));
  assert.equal(reserve.reserved,true);
});

test('Limits, passive devices and layer visibility also apply to right-click actions',()=>{
  const {ctx,p,room,lamp,key,scene}=sample();
  const tap={target:lamp.id,action:'Włącz'};
  const k=key.bindings[0];
  Object.assign(k,{target:'first',extra:Array.from({length:MAX_KEY_TARGETS-1},(_,i)=>({target:String(i),action:'Włącz'}))});
  assert.ok(!linkKey(p,key.id,k.id,tap));
  scene.actions=Array.from({length:MAX_SCENE_ACTIONS},(_,i)=>({id:String(i),target:String(i),action:'Włącz'}));
  assert.ok(!linkScene(p,room.id,scene.id,{id:'extra',...tap}));
  lamp.scope='plan';
  assert.deepEqual(shortcutActions(p,lamp.id,true),[]);
  assert.ok(!menuFor(ctx,{id:lamp.id})!.options.some(o=>/sceny|klawisza/.test(o.label)));
  assert.equal(menuFor({...ctx,visible:['KNX']},{id:lamp.id}),undefined);
  const sensor=addControlPoint(p,room.id,undefined,'multi');
  const actions=menuFor(ctx,{id:sensor.id})!.options.map(o=>o.label);
  assert.ok(actions.includes('Reguły czujki') && !actions.includes('Zaprogramuj klawisz'));
  assert.ok(!menuFor({...ctx,pending:true},{id:key.id})!.options.some(o=>o.label==='Połącz ze sceną'));
});

test('Socket boxes preserve mixed inserts, floor and legacy notes on reload',()=>{
  for (const kind of ['Floorbox','Gniazdo blatowe']){
    const {p,room,ctx}=sample();
    const c=createRoomCircuit(room,'Energia i ładowanie',kind);
    room.circuits.push(c);
    c.details={sockets:'3',switched:'3'};
    changeCount(c,'sockets',2); changeCount(c,'boxLan',1); changeCount(c,'boxHdmi',1);
    changeCount(c,'boxUsb',1);changeCount(c,'boxTypeC',1);changeCount(c,'boxLan',-8);
    mount(p,c.id,{floor:'Mikrocement',depth:82,inserts:'Dodatkowy moduł'});
    const restored=normalizeProject(JSON.parse(JSON.stringify(p)));
    const row=items(restored).find(o=>o.key===c.id)!;
    assert.equal(row.c!.details?.switched,'2');
    assert.equal(boxSymbols(row.c!).length,6);
    assert.deepEqual(boxSymbols(row.c!).map(i=>i.label),['230 V','230 V','RJ45','USB-A','USB-C','HDMI']);
    assert.match(noteFor(restored,row),/Mikrocement.*82 mm.*HDMI.*Dodatkowy moduł/);
    assert.ok(circuitInfo(row.c!,new Map()).includes(boxSummary(c)));
    assert.deepEqual(shortcutActions(p,c.id,true),['Włącz','Wyłącz']);
    changeCount(c,'boxTv',4);
    assert.equal(boxSymbols(c).length,6);
    assert.equal(boxSymbols(c).at(-1)?.count,4);
    assert.ok(!menuFor(ctx,{id:c.id})!.options.some(o=>o.label==='Montaż na ścianie'));
  }
});
