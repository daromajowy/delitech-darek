import test from 'node:test';
import assert from 'node:assert/strict';
import { autoStart, chapterStart, lessons, practicePosition, resumeStep } from '../src/training';
import { panelArtwork, panelKeyZones } from '../src/panel-artwork';
import { addControlPoint, exampleProject, newPoint, normalizeProject } from '../src/model';
import { assembleFrame, emptyBinding, f40, f50, ff, keyLabel, moduleAt, modules, sensorLabel, splitFrame, variants, type JungModule } from '../src/sensor-layout';
import { buildXlsx } from '../src/exports';
import ExcelJS from 'exceljs';

test('only an unclaimed account starts automatically; closing or finishing does not repeat the tour',()=>{
  assert.equal(autoStart(null),true);
  for (const n of [undefined,0,9,22]) assert.equal(autoStart(n),false);
  assert.equal(lessons.length,22);
  assert.deepEqual([0,1,2,3,4].map(chapterStart),[0,3,11,18,20]);
  assert.equal(resumeStep(9),9);
  for (const n of [null,NaN,1.3,22,47,-2]) assert.equal(resumeStep(n),0);
  assert.equal(practicePosition(.75,.11,false),null);
  const a=practicePosition(.2,.2,false)!, b=practicePosition(142/300,92/267,true)!;
  assert.ok(a.every((v,i)=>Math.abs(v-b[i])<.001));
});
test('each physical module offers only catalogue layouts and all clickable areas are disjoint',()=>{
  for (const [sensor,counts] of [[f40,[1,2,3,4]],[f50,[2,4,6,8]],[ff,[4,8,8]]] as const) {
    const models=variants.filter(v=>v.sensor===sensor);
    assert.deepEqual(models.map(v=>v.keys),counts);
    const art = new Set();
    for(const v of models) {
      const p={...v,bindings:Array(v.keys),finish:'Biały'};
      const zones=panelKeyZones(p);
      assert.equal(zones.length,v.keys);
      art.add(panelArtwork(p));
      for (const a of zones) {
        assert.ok(a.x>0&&a.y>0&&a.x+a.width<320&&a.y+a.height<320);
        for(const b of zones)if(a!==b)assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);
      }
    }
    assert.equal(art.size,models.length);
  }
  assert.equal(panelKeyZones({...newPoint('a'),bindings:Array(3)}).length,0);
});
test('moving an insert keeps commands with the physical module through save, copy and export',async()=>{
  const project=normalizeProject(exampleProject());
  const point=project.points[0];
  const before=structuredClone(point.bindings);
  const part=(sensor:JungModule['sensor'],keys:number)=>({sensor,keys,bindings:Array.from({length:keys},emptyBinding)});
  assembleFrame(point,[...splitFrame(point),part(f40,3),part(f50,8)]);
  const parts=splitFrame(point);
  assembleFrame(point,[parts[1],parts[0],parts[2]]);
  const restored=normalizeProject(JSON.parse(JSON.stringify(project)));
  const p=restored.points[0];
  assert.deepEqual(modules(p).map(m=>m.keys),[3,4,8]);
  assert.deepEqual(moduleAt(p,3).bindings,before);
  assert.equal(keyLabel(p,3),'M2 · K1');
  assert.equal(keyLabel(p,14),'M3 · K8');
  assert.match(sensorLabel(p),/F40 \(3\) \+ F50 \(4\) \+ F50 \(8\)/);
  assert.ok(panelArtwork(p));
  const clone=addControlPoint(restored,p.roomId,p);
  assert.deepEqual(modules(clone),modules(p));
  assert.ok(clone.bindings.every(b=>!p.bindings.some(old=>old.id===b.id)));
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await (await buildXlsx(restored)).arrayBuffer());
  const rows=JSON.stringify(workbook.worksheets.map(s=>s.getSheetValues()));
  assert.ok(rows.includes('ramka pozioma ×3') && rows.includes('M3 · K8'));
  const five=Array.from({length:5},()=>part(f50,8));
  assembleFrame(clone,five);
  assert.equal(clone.bindings.length,40);
  assert.throws(()=>assembleFrame(p,[...five,part(f40,2)]));
});
