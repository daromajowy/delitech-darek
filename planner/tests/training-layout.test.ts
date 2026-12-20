import test from 'node:test';
import assert from 'node:assert/strict';
import { autoStart, trainingComplete, resumeStep } from '../src/training';
import { frameLayout, panelArtwork, panelKeyZones } from '../src/panel-artwork';
import { addControlPoint, exampleProject, newPoint, normalizeProject } from '../src/model';
import { assembleFrame, emptyBinding, f40, f50, f50Display, ff, frameConflicts, isScreen, keyLabel, moduleAt, modules, sensorLabel, splitFrame, variants, type JungModule } from '../src/sensor-layout';
import { buildXlsx } from '../src/exports';
import ExcelJS from 'exceljs';

test('only an unclaimed account starts automatically; closing or finishing does not repeat the tour',()=>{
  assert.equal(autoStart(null),true);
  for (const n of [undefined,0,9,22]) assert.equal(autoStart(n),false);
  assert.equal(trainingComplete,22);
  for(let n=1;n<trainingComplete;n++) assert.equal(resumeStep(n),n);
  assert.equal(resumeStep(9),9);
  for (const n of [null,NaN,1.3,22,47,-2]) assert.equal(resumeStep(n),0);
});
test('each physical module offers only catalogue layouts and all clickable areas are disjoint',()=>{
  for (const [sensor,counts] of [[f40,[1,2,3,4]],[f50,[2,4,6,8]],[f50Display,[4,8]],[ff,[4,8,8]]] as const) {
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
test('all keys in vertical JUNG frames match their insert and keep their own binding', () => {
  for (const [sensor, counts] of [[f50, [6, 2, 8, 4, 6]], [f40, [1, 3, 2, 4, 1]]] as const) {
    for (let length = 2; length <= 5; length++) {
      const point = newPoint('room');
      assembleFrame(point, counts.slice(0, length).map(keys => ({
        sensor, keys, bindings: Array.from({length: keys}, emptyBinding),
      })));
      const layout = frameLayout(point)!;
      const zones = panelKeyZones(point);
      assert.equal(zones.length, point.bindings.length);
      assert.equal(layout.inserts.length, length);
      let n = 0;
      layout.inserts.forEach((part, i) => {
        assert.ok(part.y + part.size < layout.height);
        for (let k = 0; k < part.keys; k++, n++) {
          const a = zones[n];
          assert.equal(keyLabel(point, n), `M${i + 1} · K${k + 1}`);
          assert.ok(a.x >= part.x && a.y >= part.y && a.x + a.width <= part.x + part.size && a.y + a.height <= part.y + part.size);
          for (const b of zones.slice(0, n)) {
            assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);
          }
        }
      });
    }
  }
});
test('LS 990 leaves only a key seam between F40 inserts and uses flat finishes',()=>{
  const point=newPoint('room');
  assembleFrame(point,[4,4,3].map(keys=>({sensor:f40,keys,bindings:Array.from({length:keys},emptyBinding)})));
  const layout=frameLayout(point)!;
  assert.ok(Math.abs((layout.height-64)*81/256-223)<1e-8);
  const zones=panelKeyZones(point);
  const gap=(i:number,j:number)=>zones[j].y-zones[i].y-zones[i].height;
  assert.ok(Math.abs(gap(0,2)-gap(2,4))<1e-8);
  assert.ok(Math.abs(gap(0,2)-gap(6,8))<1e-8);
  assert.equal(zones[8].x,zones[10].x);
  assert.ok(zones[9].height>2*zones[8].height);
  for(const finish of ['Biały','Czarny','Mosiądz antyczny']){
    const svg=decodeURIComponent(panelArtwork({...point,finish})!);
    assert.doesNotMatch(svg,/gradient|pattern|<image/i);
  }
});
test('F50 LCD preserves key identity beside a standard F50, with no central touch zone',()=>{
  for(const keys of [4,8]){
    const project=normalizeProject(exampleProject());
    const point=project.points[0];
    const normal=splitFrame(point)[0];
    const lcd={sensor:f50Display,keys,bindings:Array.from({length:keys},emptyBinding)} as const;
    lcd.bindings[keys-1].target=project.scenes[0].id;
    assembleFrame(point,[normal,lcd]);
    assert.deepEqual(frameConflicts(point.frame),[]);
    assert.match(sensorLabel(point),/F50 LCD/);
    const saved=normalizeProject(JSON.parse(JSON.stringify(project))).points[0];
    const part=moduleAt(saved,normal.keys);
    assert.equal(isScreen(part),false);
    assert.equal(part.sensor,f50Display);
    assert.deepEqual(part.bindings,lcd.bindings);
    const zones=panelKeyZones(part);
    assert.ok(zones.every(z=>z.x+z.width<106 || z.x>214));
    const svg=decodeURIComponent(panelArtwork(saved)!);
    assert.match(svg,/#101516/);
    assert.doesNotMatch(svg,/gradient|pattern/i);
    assembleFrame(saved,splitFrame(saved).reverse());
    assert.equal(saved.sensor,f50Display);
    assert.deepEqual(saved.bindings.slice(0,keys),lcd.bindings);
    assert.deepEqual(saved.bindings.slice(keys),normal.bindings);
    assert.throws(()=>assembleFrame(saved,[lcd,{...normal,sensor:f40}]),/tej samej serii/);
    assert.throws(()=>assembleFrame(saved,[{...lcd,keys:6,bindings:Array.from({length:6},emptyBinding)}]));
  }
});
test('moving an insert keeps commands with the physical module through save, copy and export',async()=>{
  const project=normalizeProject(exampleProject());
  const point=project.points[0];
  const before=structuredClone(point.bindings);
  const part=(sensor:JungModule['sensor'],keys:number)=>({sensor,keys,bindings:Array.from({length:keys},emptyBinding)});
  assembleFrame(point,[...splitFrame(point),part(f50,2),part(f50,8)]);
  const parts=splitFrame(point);
  assembleFrame(point,[parts[1],parts[0],parts[2]]);
  const restored=normalizeProject(JSON.parse(JSON.stringify(project)));
  const p=restored.points[0];
  assert.deepEqual(modules(p).map(m=>m.keys),[2,4,8]);
  assert.deepEqual(moduleAt(p,2).bindings,before);
  assert.equal(keyLabel(p,2),'M2 · K1');
  assert.equal(keyLabel(p,13),'M3 · K8');
  assert.match(sensorLabel(p),/F50 \(2\) \+ F50 \(4\) \+ F50 \(8\)/);
  assert.ok(panelArtwork(p));
  const clone=addControlPoint(restored,p.roomId,p);
  assert.deepEqual(modules(clone),modules(p));
  assert.ok(clone.bindings.every(b=>!p.bindings.some(old=>old.id===b.id)));
  const workbook=new ExcelJS.Workbook();
  await workbook.xlsx.load(await (await buildXlsx(restored)).arrayBuffer());
  const rows=JSON.stringify(workbook.worksheets.map(s=>s.getSheetValues()));
  assert.ok(rows.includes('ramka pionowa ×3') && rows.includes('M3 · K8'));
  const five=Array.from({length:5},()=>part(f50,8));
  assembleFrame(clone,five);
  assert.equal(clone.bindings.length,40);
  assert.throws(()=>assembleFrame(p,[...five,part(f40,2)]));
});
