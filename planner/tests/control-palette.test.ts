import test from 'node:test';
import assert from 'node:assert/strict';
import { groups, choiceLabel, insertControl } from '../src/control-palette';
import { normalizeProject, emptyRoom, newProject, uid } from '../src/model';
import { deviceLayout, variants, assembleFrame, frameConflicts, splitFrame, f40, f50, emptyBinding, keyLabel, sensorLabel } from '../src/sensor-layout';
import { panelArtwork } from '../src/panel-artwork';
import { touchPages } from '../src/touch-pages';

function example() {
  const p=normalizeProject(newProject());
  const plan={documentId:uid(),page:1};
  const floor=p.floors![0];
  floor.plan=plan;
  const second={id:uid(),name:'Piętro',plan:{...plan,page:2}};
  p.floors!.push(second);
  const a={...emptyRoom('Salon'),floorId:floor.id,planArea:{...plan,x:.05,y:.05,width:.35,height:.65}};
  const b={...emptyRoom('Kuchnia'),floorId:floor.id,planArea:{...plan,x:.5,y:.05,width:.43,height:.65}};
  p.rooms.push(a,b,{...emptyRoom('Hol',second.name),floorId:second.id,planArea:{...b.planArea,page:2}});
  return {p,a,b,plan};
}

test('the four control groups expose every supported variant and the active detectors once',()=>{
  const {p,a}=example();
  const choices=groups.flatMap(g=>g.choices);
  assert.equal(groups.length,4);
  assert.equal(new Set(choices.map(choiceLabel)).size,variants.length+4);
  assert.deepEqual(choices.flatMap(c=>'kind' in c ? [c.kind] : []), ['multi','presence','window','door']);
  assert.deepEqual(choices.flatMap(c=>'layout' in c ? [c.layout] : []),variants);
  for(const choice of choices){
    const pt=insertControl(p,a.id,choice)!;
    assert.equal(pt.roomId,a.id);
    assert.equal(pt.placement,undefined);
    if('kind' in choice){
      assert.equal(pt.detector?.kind,choice.kind);
      assert.equal(pt.bindings.length,0);
    } else {
      assert.deepEqual(deviceLayout(pt),choice.layout);
      if(pt.sensor==='JUNG LS TOUCH') assert.equal(touchPages(pt).flatMap(page=>page.bindingIds).length,pt.bindings.length);
    }
  }
  assert.equal(new Set(p.points.map(pt=>pt.code)).size,choices.length);
});

test('a new control uses pointer position, floor, neighbouring outline or selected room on a wall',()=>{
  const {p,a,b,plan}=example();
  const choice=groups[0].choices[0];
  const pos={...plan,x:.7123,y:.3222};
  const point=insertControl(p,a.id,choice,pos)!;
  assert.equal(point.roomId,b.id);
  assert.deepEqual(point.placement,pos);
  const detector=insertControl(p,a.id,{kind:'multi'},{...pos,y:.9})!;
  assert.equal(detector.roomId,a.id);
  assert.equal(detector.detector?.kind,'multi');
  const before=structuredClone(p);
  for(const bad of [{...pos,page:2},{...pos,documentId:uid()},{...pos,x:NaN},{...pos,y:-.04}])
    assert.equal(insertControl(p,a.id,choice,bad),undefined);
  assert.equal(insertControl(p,'absent',choice,pos),undefined);
  assert.deepEqual(p,before);
  p.points=Array(500).fill(point);
  assert.equal(insertControl(p,a.id,choice),undefined);
  assert.equal(p.points.length,500);
});

test('vertical JUNG frame keeps its keys upright, in module order, including after reload',()=>{
  const {p,a}=example();
  const pt=insertControl(p,a.id,groups[0].choices[0])!;
  const top=splitFrame(pt)[0];
  top.bindings[0].label='Góra';
  const next: ReturnType<typeof splitFrame>[number]={sensor:f50,keys:6,bindings:Array.from({length:6},emptyBinding)};
  assembleFrame(pt,[top,next]);
  const result=normalizeProject(JSON.parse(JSON.stringify(p))).points[0];
  assert.deepEqual(splitFrame(result).map(x=>x.sensor),[f50,f50]);
  assert.equal(result.bindings[0].label,'Góra');
  assert.equal(keyLabel(result,2),'M2 · K1');
  assert.match(sensorLabel(result),/ramka pionowa ×2/);
  const svg=decodeURIComponent(panelArtwork(result)!);
  const dimensions=svg.match(/viewBox="0 0 (\d+) ([\d.]+)"/)!;
  assert.ok(+dimensions[2]>+dimensions[1]);
  const inserts=[...svg.matchAll(/<svg x="([\d.]+)" y="([\d.]+)"/g)];
  assert.equal(inserts.length,2);
  assert.equal(inserts[0][1],inserts[1][1]);
  assert.ok(+inserts[0][2]<+inserts[1][2]);
  assert.ok(!svg.includes('rotate('));
});

test('JUNG frames stay in a single series, legacy frames retain their original assignments',()=>{
  const {p,a}=example();
  for (const sensor of [f50,f40] as const) {
    const other=sensor===f50 ? f40 : f50;
    const pt=insertControl(p,a.id,{layout:{sensor,keys:2}})!;
    const top=splitFrame(pt)[0];
    const next: typeof top={...top,sensor:other,bindings:Array.from({length:2},emptyBinding)};
    const previous=structuredClone(pt);
    assert.throws(()=>assembleFrame(pt,[top,next]),/tej samej serii/);
    assert.deepEqual(pt,previous);
    pt.frame=[{sensor,keys:2},{sensor:other,keys:2},{sensor,keys:2},{sensor:other,keys:2}];
    pt.bindings.push(...Array.from({length:6},emptyBinding));
    pt.bindings[6].label='Klawisz dolny';
    const legacy=normalizeProject(JSON.parse(JSON.stringify(p))).points.at(-1)!;
    assert.deepEqual(frameConflicts(legacy.frame),[2,4]);
    const before=structuredClone(legacy.bindings);
    assembleFrame(legacy,splitFrame(legacy).map(m=>({...m,sensor})));
    assert.deepEqual(frameConflicts(legacy.frame),[]);
    assert.deepEqual(legacy.bindings,before);
  }
});
