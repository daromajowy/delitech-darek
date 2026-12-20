import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestion, helpTopics, steps } from '../src/assistant';
import { emptyRoom, exampleProject, newCircuit, newProject } from '../src/model';
import { guideTopics, rememberHint, topicOf, type Hint } from '../src/training';
import { reviewItems } from '../src/behavior';

test('guide separates PDF import, rooms and circuits before scenes, controls, simulation and export',()=>{
  assert.deepEqual([0,1,2,7,10,17,19].map(index=>guideTopics[topicOf(index)].label),
    ['Rzut PDF','Pomieszczenia','Obwody','Sceny','Sterowanie','Działanie domu','Dokumentacja']);
  assert.equal(topicOf(6),topicOf(2));
  assert.equal(topicOf(21),topicOf(19));
});

test('back visits each actual instruction even when the saved lesson and target are the same',()=>{
  const first={index:1,selector:'.plan-sheet',title:'Wskaż pierwszy narożnik',text:'Pierwszy',target:{},skip:'more'};
  const previous=rememberHint([],first);
  assert.deepEqual(Object.keys(previous[0]).sort(),['index','selector','text','title']);
  assert.equal(rememberHint(previous,{...first}),previous);
  const corners=rememberHint(previous,{...first,title:'Wskaż przeciwległy narożnik'});
  assert.equal(corners.length,2);
  assert.equal(corners.at(-2)?.title,first.title);
  assert.equal(previous.length,1);
});

test('history retains recent instructions, including returning to an earlier workspace',()=>{
  let history:Hint[]=[];
  for(let i=0;i<120;i++) history=rememberHint(history,{index:i%2,selector:'button',title:'Krok',text:String(i)});
  assert.equal(history.length,100);
  assert.equal(history[0].text,'20');
  assert.equal(history.at(-1)?.text,'119');
});

test('guidance follows missing rooms, outlines and confirmations on the current screen',()=>{
  const project=newProject();
  assert.equal(suggestion(project,0,'','').title,'Zaimportuj PDF');
  const plan={documentId:'pdf',page:1};
  project.floors=[{id:'floor',name:'Parter',plan}];
  assert.equal(suggestion(project,0,'','').title,'Oznacz i nazwij wszystkie pomieszczenia');
  const room={...emptyRoom(),floorId:'floor'};
  project.rooms.push(room);
  assert.equal(suggestion(project,0,room.id,'').short,'Nazwij pokój');
  assert.notEqual(suggestion(project,0,room.id,'').to,'circuits');
  room.name='Kuchnia';
  room.planArea={...plan,x:.1,y:.1,width:.4,height:.3};
  assert.notEqual(suggestion(project,0,room.id,'').to,'circuits');
  project.floors[0].roomsConfirmed=true;
  assert.equal(suggestion(project,0,room.id,'').title,'Dodaj obwody');
  room.circuits.push(newCircuit('Oświetlenie'));
  project.floors.push({id:'floor-2',name:'Piętro',plan:{...plan,page:2}});
  assert.notEqual(suggestion(project,0,room.id,'').to,'circuits');
});

test('assistant allows starting without a plan and guides the active room through its first circuit', () => {
  const p = newProject();
  assert.equal(suggestion(null, 0, '', '').to, undefined);
  assert.equal(suggestion(p, 0, '', '').to, 'rooms');
  const r = emptyRoom('Pracownia', 'Parter');
  p.rooms.push(r);
  assert.equal(suggestion(p, 0, r.id, '').to, 'circuits');
  assert.match(suggestion(p, 1, r.id, '').title, /Pracownia/);
  assert.equal(suggestion(p, 2, r.id, '').to, 'circuits');
  assert.equal(suggestion(p, 1, '', '').to, 'home');
  r.floorId = 'floor';
  p.floors = [{ id: 'floor', name: 'Parter', plan: { documentId: 'pdf', page: 1 } }];
  assert.equal(suggestion(p, 0, r.id, '').short, 'Oznacz pokój');
  assert.match(suggestion(p, 1, r.id, '').text, /Przeciągnij/);
});

test('assistant suggests simulation, then an open issue from the summary without changing the project', () => {
  const p = exampleProject();
  const original = structuredClone(p);
  const at = (step: number) => suggestion(p, step, p.rooms[0].id, p.points[0]?.id ?? '');
  assert.equal(at(1).to, 'simulation');
  assert.equal(at(2).to, 'simulation');
  assert.equal(at(3).to, 'summary');
  assert.deepEqual(at(4).to, reviewItems(p)[0] ?? 'documents');
  assert.deepEqual(p, original);
  p.scenes = [];
  assert.equal(at(1).to, 'scenes');
  p.points = [];
  assert.equal(at(2).to, 'controls');
});

test('assistant offers relevant questions at every stage and searches across stages without Polish accents', () => {
  steps.forEach((_, step) => {
    const topics = helpTopics(step, '');
    assert.ok(topics.length >= 2 && topics.every(t => t.step === step));
  });
  assert.equal(helpTopics(0, '  WILGOTNOSC  czujnik ')[0].to, 'circuits');
  assert.equal(helpTopics(3, 'kilka obwodow')[0].to, 'controls');
  assert.equal(helpTopics(1, 'excel')[0].to, 'documents');
  assert.equal(helpTopics(4, 'nieistniejącapozycja').length, 0);
});
