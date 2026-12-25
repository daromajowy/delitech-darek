import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleProject, uid, newCircuit, newPoint } from '../src/model';
import {
  design,
  installationDocuments,
  noteFor,
  items,
  mount,
  reverseWall,
  projected,
  nodeAt,
  reconcile,
  knownScale,
  setPageScale,
  unit,
  type Sheet,
} from '../src/architecture';
import { nearestPair, pairedMarks, pairRoom, pairedPosition } from '../src/boundary-pair';
import { commitWall, dimensionPair, pointArrows, dimensionPoint, foot, isLine, lightAngle, measuredLine, roomBoundaries, segment, segmentError, snapDevice } from '../src/wall-geometry';
import { mountingSides, assignMount, roomSides, saveSide } from '../src/mounting';
import { fitSheets, measure, pageInUse, replaced } from '../src/architecture-geometry';
import { captureKit, insertKit, shopping, concerns, lsSocketParts } from '../src/architecture-sets';
import { cadPoint, dxf, installationDxf } from '../src/architecture-dxf';
import { removePlanItem } from '../src/plan-removal';
import { putIntegrationPin } from '../src/access-points';
import { addHomeDevice } from '../src/home-devices';
import { lightCount } from '../src/installation';

const src = [
  { x: 0.1, y: 0.3 },
  { x: 0.7, y: 0.3 },
  { x: 0.2, y: 0.6 },
];
const dst = src.map((v) => ({ x: 0.9 - v.y * 0.4, y: 0.1 + v.x * 0.8 }));
function sample() {
  const p = exampleProject(),
    r = p.rooms[0],
    s: Sheet = { documentId: uid(), page: 1, width: 800, height: 400 };
  p.attachments.push({ id: s.documentId, name: 'Próba.pdf', size: 2000, mime: 'application/pdf' });
  const c = newCircuit('Oświetlenie'),
    pt = newPoint(r.id);
  r.circuits = [c];
  p.points = [pt];
  r.planArea = { documentId: s.documentId, page: 1, x: 0.1, y: 0.25, width: 0.7, height: 0.55 };
  c.placement = { ...s, x: 0.4, y: 0.31 };
  c.planNumber = 55;
  pt.code = 'P80';
  pt.placement = { ...s, x: 0.5, y: 0.25 };
  pt.bindings[0].target = c.id;
  const scale = { ...s, cm: 480, a: src[0], b: src[1] };
  const a = design(p);
  a.scales.push(scale);
  const w = {
    id: uid(),
    axis: { ...s, a: src[0], b: src[1] },
    roomId: r.id,
    length: 480,
    height: 270,
    name: 'Północ',
  };
  a.walls.push(w);
  return { p, r, s, c, pt, scale, w, a };
}
test('Skala zależy od strony i proporcji PDF. Pomiar z budowy ma pierwszeństwo', () => {
  const { p, s, r, scale } = sample();
  const m = { id: uid(), roomId: r.id, label: '', ...s, a: { x: 0.5, y: 0.1 }, b: { x: 0.5, y: 0.6 } };
  assert.equal(unit(scale), 1);
  assert.equal(measure(p, m), '200 cm · PDF');
  assert.equal(knownScale(p, { ...s, page: 2 }), undefined);
  assert.match(measure(p, { ...m, page: 2 }), /Ustal skalę/);
  assert.equal(measure(p, { ...m, page: 2, manual: 45, checked: true }), '45 cm · budowa');
});
test('Rzut i ściana to jedna oprawa, odwrócenie osi nie przesuwa urządzeń', () => {
  const { p, c, w, pt } = sample();
  assert.equal(projected(w, c.placement), 240);
  mount(p, c.id, { wall: w.id, offset: 160, height: 111, origin: 'Z rzutu' });
  mount(p, pt.id, { wall: w.id, offset: 70, height: 125 });
  const first = structuredClone(c.placement);
  assert.equal(lightCount(c), 1);
  assert.equal(pt.height, 125);
  assert.equal(c.details?.height, '111');
  reverseWall(p, w.id);
  assert.equal(items(p).find((i) => i.c === c)?.d.offset, 320);
  assert.deepEqual(first, c.placement);
  const prev = structuredClone(p);
  c.placement!.x = 0.4;
  reconcile(prev, p);
  assert.equal(items(p).find((i) => i.c === c)?.d.offset, 240);
  const snap = structuredClone(p);
  design(p).walls = [];
  reconcile(snap, p);
  assert.equal(items(p).find((i) => i.c === c)?.d.wall, undefined);
  assert.equal(lightCount(c), 1);
});
test('Zmiana punktu ponownie otwiera tylko powiązane pytanie', () => {
  const { p, c, pt, a } = sample();
  for (const key of [c.id, pt.id]) a.tasks.push({ key, id: uid(), text: 'Gdzie?', done: true, due: '', who: '' });
  const snap = structuredClone(p);
  mount(p, c.id, { height: 120 });
  reconcile(snap, p);
  assert.deepEqual(
    a.tasks.map((t) => t.done),
    [false, true],
  );
});
test('Trzy punkty dają transformację z obrotem. Niepewna lub niepełna próba nie zmienia danych', () => {
  const { p, r, c, s, scale } = sample(),
    to = { ...s, width: 1000, height: 1000, page: 2 };
  const old = structuredClone(p);
  assert.equal(fitSheets(s, to, src, src.slice(0, 2)), undefined);
  assert.throws(() => replaced(p, s, to, src, [...dst.slice(0, 2), { x: 0.1, y: 0.1 }]));
  assert.throws(() =>
    replaced(
      p,
      s,
      to,
      src,
      dst.map((t) => ({ ...t, x: t.x + 0.5 })),
    ),
  );
  const copy = replaced(p, s, to, src, dst);
  assert.deepEqual(p, old);
  assert.equal(copy.rooms[0].planArea?.vertices?.length, 4);
  const row = items(copy).find((i) => i.key === c.id)!;
  assert.equal(row.pos!.page, 2);
  assert.equal(row.d.check, true);
  assert.equal(copy.rooms[0].id, r.id);
  assert.deepEqual(cadPoint(knownScale(copy, to)!, row.pos!), cadPoint(scale, c.placement!));
});
test('Szablon w odbiciu ma świeże identyfikatory i żadne z dawnych przypisań', () => {
  const { p, r, pt, c, s } = sample();
  const kit = captureKit(
    'Łóżko',
    items(p).filter((o) => o.c === c || o.pt === pt),
    s,
    p,
  );
  const keys = insertKit(p, r.id, kit, s, { x: 0.7, y: 0.5 }, true);
  assert.equal(keys.length, 2);
  assert.ok(keys.every((k) => k !== pt.id && k !== c.id));
  const other = p.points.find((o) => keys.includes(o.id))!;
  assert.equal(other.bindings[0].target, '');
  assert.notEqual(other.code, pt.code);
  assert.ok(Math.abs(other.placement!.x - 0.6) < 0.00001);
  assert.deepEqual(insertKit(p, r.id, kit, s, { x: 0.99, y: 0.5 }, false), []);
});
test('Zakupy liczą tylko nowe elementy z kodami i grupują lokalizacje', () => {
  const { p, pt, c } = sample();
  for (const key of [pt.id, c.id])
    mount(p, key, {
      family: 'Próba',
      finish: 'Biel',
      parts: [
        { name: 'Ramka', sku: 'A', qty: 1 },
        { name: 'Mechanizm', sku: 'B', qty: 2 },
      ],
    });
  assert.equal(shopping(p).rows.find((o) => o.sku === 'B')!.qty, 4);
  mount(p, pt.id, { phase: 'Pozostaje' });
  assert.equal(shopping(p).rows[0].qty, 1);
  mount(p, c.id, { parts: [{ name: 'Ramka', sku: '', qty: 2 }] });
  assert.equal(shopping(p).rows.length, 0);
});
test('Koordynacja LED, wykrycie bliskich punktów i eksport z osią X w mm', () => {
  const { p, c, r, s, scale, pt } = sample();
  nodeAt(p, r.id, 'Profil LED', c.placement!, src[2], c.id);
  nodeAt(p, r.id, 'Nawiewnik', c.placement!);
  assert.equal(concerns(p, r.id).length, 3);
  assert.deepEqual(cadPoint(scale, src[1]), [4800, 0]);
  const cad = dxf(p, scale, [r.id]);
  assert.match(cad, /OPRAWA/);
  assert.match(cad, /KOORD/);
  assert.ok(cad.includes(pt.code!));
  assert.equal(cad.split('INSERT').length - 1, 4);
});
test('Uproszczone karty i DXF zachowują wymiary od B i pomijają dane koordynacji bez modyfikacji projektu', () => {
  const {p, r, w, c, pt, scale} = sample();
  nodeAt(p, r.id, 'Nawiewnik', c.placement!);
  mount(p, pt.id, {wall:w.id, offset:50, height:120, phase:'Nowe'});
  assert.equal(dimensionPoint(p, c.id, 'edge:0', 'B', 108, 80), true);
  const before = structuredClone(p);
  assert.deepEqual(roomBoundaries(p, r).map(s => s.id), ['edge:0', 'edge:1', 'edge:2', 'edge:3']);
  const view = installationDocuments(p);
  const rows = items(view);
  assert.equal(rows.length, 2);
  assert.match(noteFor(view, rows[0]), /Granica 1 · od B 108 cm · H 80 cm/);
  assert.equal(noteFor(view, rows[1]), 'H 120 cm');
  const output = installationDxf(p, scale, [r.id], r.floorId ?? 'floor');
  assert.equal(output.split('INSERT').length-1, 2);
  assert.doesNotMatch(output, /KOORD/);
  assert.deepEqual(p, before);
});

test('Przed dopasowaniem nowego PDF strona z zaznaczoną kamerą jest zajęta', () => {
  const {p, s} = sample();
  const to = {...s, page: 2};
  assert.equal(pageInUse(p, to), false);
  const device = addHomeDevice(p, 'monitoring');
  const pin = putIntegrationPin(p, {deviceId: device.id, kind:'camera'});
  assert.ok(pin);
  pin.placement = {documentId: to.documentId, page: to.page, floorId: uid(), x:.2, y:.2};
  assert.equal(pageInUse(p, to), true);
  const scale = {...to, a:src[0], b:src[1], cm:480};
  assert.ok(installationDxf(p, scale, [], pin.placement.floorId).includes(pin.code));
  assert.throws(() => installationDxf(p, scale, [], uid()), /umieść punkty/);
  assert.throws(() => replaced(p, s, to, src, src), /używana/);
});

test('Ramka LS z dwoma gniazdami pozostaje jednym kompletem, mieszana wymaga doboru', () => {
  const { p, c } = sample();
  c.wallSet = { direction: 'vertical', slots: [{ type: 'Gniazdo 230 V' }, { type: 'Gniazdo 230 V' }] };
  mount(p, c.id, lsSocketParts(c)!);
  assert.deepEqual(
    shopping(p).rows.map((r) => [r.sku, r.qty]),
    [
      ['LS 982 WW', 1],
      ['LS 1520 FKI WW', 2],
    ],
  );
  c.wallSet.slots[0].type = 'RJ45';
  assert.equal(lsSocketParts(c), undefined);
  assert.equal(shopping(p).rows.length, 0);
});
test('Po usunięciu pierwszego znacznika kolejny zachowuje wysokość i pytania', () => {
  const { p, c, r, a } = sample();
  c.extraPlacements = [{ ...c.placement!, x: 0.73 }];
  mount(p, c.id, { height: 120 });
  mount(p, c.id + '.2', { height: 240 });
  a.tasks.push({ key: c.id + '.2', id: uid(), text: 'Oś', who: '', due: '', done: false });
  removePlanItem(p, { kind: 'circuit', id: c.id, roomId: r.id, pin: 0 });
  assert.equal(c.placement!.x, 0.73);
  assert.equal(a.tasks[0].key, c.id);
  assert.equal(c.details?.height, '240');
});

test('Boki obrysu są zgodne z proporcjami PDF i kierunkiem patrzenia od środka', () => {
  const { p, r, a } = sample();
  a.walls = [];
  const [light] = items(p);
  const sides = mountingSides(p, light);
  assert.deepEqual(sides.map(s => s.length), [560, 220, 560, 220]);
  assert.deepEqual(sides.map(s => s.offset), [240, 24, 320, 196]);
  assert.equal(sides[0].gap, 24);
  r.planArea!.vertices = [
    {x: 0.1, y: 0.25}, {x: 0.1, y: 0.8}, {x: 0.8, y: 0.8}, {x: 0.8, y: 0.25},
  ];
  assert.deepEqual(mountingSides(p, light).map(s => s.offset), [240,24,320,196]);
  a.scales[0].page = 2;
  assert.deepEqual(mountingSides(p, light), []);
  a.scales[0].page = 1;
  light.pos!.page = 2;
  assert.deepEqual(mountingSides(p, light), []);
});

test('Montaż obwodu i sensora tworzy jedno rozwinięcie i zachowuje numery oraz przypisania', () => {
  const { p, c, pt, a } = sample();
  a.walls = [];
  const [light, button] = items(p);
  const [top] = mountingSides(p, light);
  const args = { id: uid(), length: 560, wallHeight: 275, height: 110, offset: 120, checked: true };
  assignMount(p, light, top, args);
  assert.equal(c.details?.height, '110');
  assert.equal(c.placement?.y, 0.25);
  assert.equal(c.planNumber, 55);
  const choices = mountingSides(p,button);
  assert.equal(choices.length, 4);
  assert.equal(choices[0].wall?.id, args.id);
  assignMount(p, button, choices[0], { ...args, id: uid(), offset: 225, height: 135 });
  assert.equal(a.walls.length, 1);
  assert.equal(pt.height, 135);
  assert.equal(pt.bindings[0].target,c.id);
  const reopened = JSON.parse(JSON.stringify(p));
  assert.deepEqual(items(reopened).map(i => [i.d.wall,i.d.offset,i.height]), [[args.id,120,110],[args.id,225,135]]);
  reverseWall(p,args.id);
  assert.equal(mountingSides(p,button).length,4);
  assert.equal(a.details[1].offset,335);
});

test('Nieprawidłowa pozycja nie tworzy ściany. Zmiana skali sygnalizuje weryfikację, zachowuje pomiar z budowy', () => {
  const {p, a, scale} = sample();
  a.walls = [];
  const [light] = items(p);
  const [top] = mountingSides(p, light);
  const args = { id: uid(), length: 560, wallHeight: 275, height: 110, offset: 570, checked: true };
  assignMount(p,light,top,args);
  assignMount(p,light,top,{ ...args, offset: 0, height: 280 });
  assert.equal(a.walls.length,0);
  assert.equal(a.details.length,0);
  assignMount(p,light,top,{ ...args, offset: 0 });
  setPageScale(p,{...scale,page:2,cm:900});
  assert.equal(a.details[0].check,false);
  setPageScale(p,{...scale,cm:560});
  assert.equal(a.details[0].check,true);
  assert.equal(a.details[0].offset,0);
  assert.equal(a.details[0].origin,'Budowa');
  assert.equal(a.scales.length,2);
});

test('Wybór ściany bez skali przyjmuje ręczny wymiar i ponownie wykorzystuje tę samą oś po odwróceniu', () => {
  const {p, r, a, scale} = sample();
  a.walls=[]; a.scales=[];
  const [side]=roomSides(p,r);
  assert.equal(side.length,0);
  const input={id:uid(), name:'Przy wejściu', length:420, height:280};
  assert.equal(saveSide(p,r.id,side,{...scale,page:3},input),undefined);
  assert.equal(saveSide(p,r.id,side,scale,{...input,height:0}),undefined);
  const wall=saveSide(p,r.id,side,scale,input)!;
  reverseWall(p,wall.id);
  assert.equal(saveSide(p,r.id,side,scale,{...input,id:uid()}),wall);
  assert.equal(a.walls.length,1);
  assert.equal(mountingSides(p,items(p)[0])[0].id,wall.id);
  assert.equal(wall.axis!.b.x,side.a!.x);
  assert.deepEqual(Object.keys(wall.axis!).sort(),['a','b','documentId','height','page','width']);
});

test('Wspólna krawędź dwóch pokoi dostaje własny kierunek i rozwinięcie po obu stronach', () => {
  const {p, r, a, scale}=sample();
  a.walls=[];
  const other={...r,id:uid(),circuits:[],planArea:{...r.planArea!,x:.8,width:.1}};
  p.rooms.push(other);
  const right=roomSides(p,r)[1], left=roomSides(p,other)[3];
  const input={id:uid(), name:'Wspólna',length:right.length,height:270};
  const u=saveSide(p,r.id,right,scale,input)!;
  const v=saveSide(p,other.id,left,scale,{...input,id:uid()})!;
  assert.equal(a.walls.length,2);
  assert.notEqual(u.roomId,v.roomId);
  for (const [a,b] of [[u.axis!.a,v.axis!.b], [u.axis!.b,v.axis!.a]])
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-12);
});

test('Dwie części granicy, przerwa na okno i wymiar od B zachowują geometrię po zapisie', () => {
  const {p,r,a,s,pt,w}=sample();
  a.walls=[];
  const [base]=roomSides(p,r).filter(isLine);
  assert.equal(base.length,560);
  assert.equal(segment(base,560,400,170,'B'),undefined);
  const first={...w,length:180,axis:{...s,...segment(base,560,40,180,'A')!}};
  const last={...w,id:uid(),length:180,axis:{...s,...segment(base,560,40,180,'B')!}};
  assert.ok(Math.abs(first.axis.a.x-.15)<1e-8 && Math.abs(last.axis.a.x-.525)<1e-8);
  assert.equal(commitWall(p,r.id,base,s,first),first.id);
  assert.equal(commitWall(p,r.id,base,s,last),last.id);
  assert.ok(!mountingSides(p,items(p)[0]).some(s=>s.id===base.id));
  assert.equal(saveSide(p,r.id,base,s,{id:uid(),name:'Cała ściana',height:270,length:560}),undefined);
  assert.ok(segmentError(p,r,base,segment(base,560,130,100,'A')!,s));
  assert.equal(dimensionPoint(p,pt.id,first.id,'B',181),false);
  assert.equal(dimensionPoint(p,pt.id,first.id,'B',108,120),true);
  assert.ok(Math.abs(pt.placement!.x-.24)<1e-8);
  assert.equal(pt.height,120);
  assert.equal(items(p).find(i=>i.pt===pt)!.d.offset,72);
  assert.ok(segmentError(p,r,base,segment(base,560,40,65,'A')!,s,first));
  const next=JSON.parse(JSON.stringify(p));
  reconcile(p,next);
  const saved=measuredLine(next,items(next).find(i=>i.key===pt.id)!)!;
  assert.equal(saved.from,'B');
  assert.equal(saved.offset,72);
  assert.equal(saved.line.id,first.id);
  reverseWall(p,first.id);
  assert.equal(a.details[0].dimension,'A');
  assert.equal(a.details[0].offset,108);
  assert.ok(Math.abs(pt.placement!.x-.24)<1e-8);
  const sides=roomSides(p,r).filter(isLine);
  assert.equal(lightAngle(r,sides,{x:.44,y:.25},s),undefined);
  assert.equal(lightAngle(r,sides,{x:.24,y:.25},s)!%360,0);
  assert.equal(lightAngle(r,sides,{x:.67,y:.25},s),0);
});

test('Wymiar od granicy bez tworzenia ściany podąża za przeciągnięciem i znika po odsunięciu',()=>{
  const {p,r,a,s,c}=sample();
  a.walls=[];
  assert.equal(dimensionPoint(p,c.id,'edge:1','B',100),true);
  assert.equal(a.walls.length,0);
  assert.equal(a.details[0].boundary,'edge:1');
  assert.equal(a.details[0].offset,120);
  assert.ok(Math.abs(c.placement!.y-.55)<1e-8);
  const before=structuredClone(p);
  c.placement!.y=.5;
  reconcile(before,p);
  assert.equal(a.details[0].offset,100);
  const line=measuredLine(p,items(p)[0])!;
  assert.equal(line.from,'B');
  assert.equal(line.offset,100);
  const saved=structuredClone(p);
  c.placement!.x=.6;
  reconcile(saved,p);
  assert.equal(a.details[0].dimension,undefined);
  assert.equal(a.details[0].offset,undefined);
  assert.equal(a.details[0].boundary,undefined);
  assert.equal(lightAngle(r,roomSides(p,r).filter(isLine),c.placement!,s),undefined);
});

test('Przyciąganie liczy piksele ekranu, uwzględnia proporcje PDF i orientację kinkietu',()=>{
  const {p,r,a,s}=sample();
  a.walls=[];
  const lines=roomSides(p,r).filter(isLine);
  const room=[{room:r,lines}];
  const near={x:.4,y:.27};
  assert.equal(snapDevice(room,near,s)?.pos.y,.25);
  assert.equal(snapDevice(room,near,{width:1600,height:800}),undefined);
  assert.equal(snapDevice(room,{x:.4,y:.28},s,r.id,true)?.pos.y,.25);
  assert.equal(snapDevice(room,{x:.4,y:.5},s),undefined);
  assert.equal(lightAngle(r,lines,{x:.8,y:.4},s),90);
  assert.equal(lightAngle(r,lines,{x:.2,y:.8},s),180);
  const diagonal={...lines[0],a:{x:0,y:0},b:{x:1,y:1}};
  assert.equal(foot(diagonal,{x:.5,y:0},s).t,.4);
  a.scales=[];
  assert.equal(snapDevice([{room:r,lines:roomSides(p,r).filter(isLine)}],near,s)?.pos.y,.25);
  assert.equal(dimensionPoint(p,p.points[0].id,'edge:0','A',12),false);
});

test('Dwie granice ustawiają lampę we wnętrzu, a karta i strzałki korzystają z zapisanej pozycji',()=>{
  const {p, r, c, scale, a, s}=sample();
  const original=structuredClone(a.walls);
  dimensionPoint(p,c.id,'edge:0','A',140);
  assert.equal(dimensionPair(p,c.id,[0,3],[80,120],260),true);
  assert.deepEqual(a.walls,original);
  const reopened=JSON.parse(JSON.stringify(p));
  const [lamp]=items(reopened);
  assert.deepEqual(lamp.d.edgePair,[0,3]);
  assert.equal(lamp.d.boundary,undefined);
  assert.equal(lamp.d.dimension,undefined);
  assert.equal(lamp.d.offset,undefined);
  assert.equal(lamp.height,260);
  assert.ok(Math.abs(lamp.pos!.x-.25)<1e-8 && Math.abs(lamp.pos!.y-.45)<1e-8);
  assert.equal(lightAngle(r,roomBoundaries(p,r),lamp.pos!,s),undefined);
  assert.deepEqual(pairedMarks(lamp,scale)?.map(m=>m.cm),[80,120]);
  assert.deepEqual(pointArrows(reopened,lamp).map(m=>m.offset),[80,120]);
  const view=installationDocuments(reopened);
  assert.match(noteFor(view,items(view)[0]),/80 cm.*120 cm.*H 260 cm/);
  const moved=replaced(p,s,{...s,width:1000,height:1000,page:2},src,dst);
  reconcile(p,moved);
  assert.deepEqual(pointArrows(moved,items(moved)[0]).map(m=>m.offset),[80,120]);
  assert.equal(dimensionPoint(p,c.id,'edge:1','B',45),true);
  assert.equal(items(p)[0].d.edgePair,undefined);
  assert.equal(pointArrows(p,items(p)[0]).length,1);
});

test('Zmiana skali i przesunięcie przeliczają obie odległości tylko dla właściwego znacznika',()=>{
  const {p,c,scale}=sample();
  const first=structuredClone(c.placement);
  c.extraPlacements=[{...c.placement!}];
  const key=c.id+'.2';
  assert.equal(dimensionPair(p,key,[3,0],[121.5,50],230),true);
  assert.deepEqual(c.placement,first);
  const before=structuredClone(p);
  c.extraPlacements[0].y=.4;
  reconcile(before,p);
  const pin=()=>items(p).find(i=>i.key===key)!;
  assert.deepEqual(pointArrows(p,pin()).map(m=>m.offset),[121.5,60]);
  const previous=structuredClone(p);
  setPageScale(p,{...scale,cm:960});
  reconcile(previous,p);
  assert.deepEqual(pointArrows(p,pin()).map(m=>m.offset),[243,120]);
  const placed=structuredClone(p);
  c.extraPlacements[0].x=.9;
  reconcile(placed,p);
  assert.equal(pin().d.edgePair,undefined);
  assert.equal(pin().height,230);
});

test('Przeciwległe, powtórzone, błędne lub nieosiągalne granice nie zmieniają projektu',()=>{
  const {p,c,r,scale,pt}=sample();
  const room=pairRoom(r.planArea,scale)!;
  assert.deepEqual(nearestPair(room,{x:.44,y:.26}),[0,3]);
  const before=structuredClone(p);
  for(const [a,b,x,y] of [[0,2,20,20],[1,1,20,30],[2,8,2,5],[0,3,240,100],[0,1,0,-1],[0,1,NaN,120]]) {
    assert.equal(dimensionPair(p,c.id,[a,b],[x,y]),false);
  }
  assert.equal(dimensionPair(p,pt.id,[0,3],[70,100],501),false);
  assert.deepEqual(p,before);
  assert.equal(dimensionPair(p,pt.id,[0,3],[0,100],110),true);
  assert.deepEqual(pointArrows(p,items(p).find(i=>i.key===pt.id)!).map(d=>d.offset),[0,100]);
  p.architecture!.scales=[];
  assert.equal(dimensionPair(p,c.id,[0,3],[10,100]),false);
});

test('Odległość jest prostopadła do skośnego boku z uwzględnieniem proporcji arkusza i kolejności wierzchołków',()=>{
  const {r,scale}=sample();
  const vertices=[{x:.1,y:.1},{x:.1,y:.9},{x:.8,y:.9},{x:.7,y:.4}];
  const room=pairRoom({...r.planArea!,vertices},scale)!;
  const result=pairedPosition(room,[0,3],[97,120]);
  assert.ok('point' in result);
  assert.ok(Math.abs(result.point.x-.25)<.00001);
  assert.ok(Math.abs(result.point.y-(.1+(30+97*Math.hypot(1,.25))/400))<.00001);
  assert.deepEqual(result.marks.map(m=>m.cm),[97,120]);
});

test('W pokoju w kształcie litery L nie wymiarujemy od przedłużenia zbyt krótkiego boku ani przez wnękę',()=>{
  const {r,scale}=sample();
  const vertices=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.4},{x:.4,y:.4},{x:.4,y:.9},{x:.1,y:.9}];
  const room=pairRoom({...r.planArea!,vertices},scale)!;
  assert.ok('error' in pairedPosition(room,[0,1],[190,540]));
  assert.ok('error' in pairedPosition(room,[0,5],[190,340]));
  assert.ok('point' in pairedPosition(room,[0,5],[190,130]));
  const recess=[{x:.1,y:.1},{x:.9,y:.1},{x:.9,y:.9},{x:.7,y:.9},{x:.7,y:.3},{x:.3,y:.3},{x:.3,y:.9},{x:.1,y:.9}];
  assert.ok('error' in pairedPosition(pairRoom({...r.planArea!,vertices:recess},scale)!,[0,7],[200,560]));
});
