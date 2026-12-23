import test from 'node:test';
import assert from 'node:assert/strict';
import { LineIndex } from '../src/snap-lines';
import { pdfLines } from '../src/pdf-lines';
import { roomCursor } from '../src/room-snap';

const size = {width:1000,height:500};
const pt = (x:number,y:number) => ({x:x/size.width,y:y/size.height});
const a=pt(100,100), b=pt(300,100), c=pt(300,250);

test('snap uses screen distances, right angles and closes squarely', () => {
  assert.deepEqual(roomCursor(pt(300,104),[a],size,false,[]).point,b);
  assert.deepEqual(roomCursor(pt(304,250),[a,b],size,false,[]).point,c);
  assert.deepEqual(roomCursor(pt(104,252),[a,b,c],size,false,[]).point,pt(100,250));
  assert.equal(roomCursor(pt(102,102),[a,b,c],size,false,[]).closing,true);
});

test('common diagonal directions use the actual PDF aspect ratio', () => {
  for (const degrees of [30,45,60,120,135,150]) {
    const t=degrees*Math.PI/180;
    const cursor=roomCursor(pt(300+90*Math.cos(t),100+90*Math.sin(t)+2),[b],size,false,[]);
    assert.equal(cursor.hint,degrees+'°');
    const {x,y}=cursor.point;
    assert.ok(Math.abs((x-b.x)*1000*Math.sin(t)-(y-b.y)*500*Math.cos(t))<1e-8);
  }
});

test('a rotated wall offers its own perpendicular and final corner', () => {
  const v=pt(300,140);
  const end=roomCursor(pt(282,239),[a,v],size,false,[]);
  assert.equal(end.hint,'90°');
  const corner=roomCursor(pt(83,201),[a,v,pt(280,240)],size,false,[]);
  assert.ok(Math.abs(corner.point.x-.08)<1e-8 && Math.abs(corner.point.y-.4)<1e-8);
});

test('magnet respects zoom, touch, freehand and existing room corners', () => {
  const raw=pt(303,104);
  assert.deepEqual(roomCursor(raw,[a],size,false,[b]).point,b);
  assert.deepEqual(roomCursor(raw,[a],size,false,undefined).point,raw);
  assert.deepEqual(roomCursor(raw,[a],{width:2000,height:1000},false,[b]).point,raw);
  assert.deepEqual(roomCursor(raw,[],{width:2000,height:1000},true,[b]).point,b);
  assert.deepEqual(roomCursor(raw,[],size,false,undefined).point,raw);
  assert.equal(roomCursor(pt(108,102),[a],size,false,[]).hint,undefined);
});

test('Rzut przyciąga do środka odcinka i do przecięcia, Alt oraz zmiana skali są respektowane', () => {
  const idx=new LineIndex();
  idx.add({a,b,source:'Obrys'});
  idx.add({a:pt(180,45), b:pt(180,260), source:'PDF'});
  const p=pt(244,105);
  assert.deepEqual(roomCursor(p,[],size,false,[],idx.near).point,pt(244,100));
  const cross=roomCursor(pt(184,103),[],size,false,[],idx.near);
  assert.equal(cross.guides?.length,2);
  assert.deepEqual(cross.point,pt(180,100));
  assert.deepEqual(roomCursor(p,[],size,false,undefined,idx.near).point,p);
  assert.deepEqual(roomCursor(p,[],{width:2000,height:1000},false,[],idx.near).point,p);
  assert.equal(roomCursor(pt(320,103),[],size,true,[],idx.near).hint,undefined);
});

test('Linia PDF zachowuje prostopadłość wielokąta i działa także na skosie',()=>{
  const idx=new LineIndex();
  idx.add({a:pt(240,60),b:pt(240,280),source:'PDF'});
  assert.deepEqual(roomCursor(pt(243,104),[a],size,false,[],idx.near).point,pt(240,100));
  idx.add({a:pt(300,100),b:pt(600,400),source:'PDF'});
  const v=roomCursor(pt(399,201),[],size,false,[],idx.near);
  assert.equal(v.hint,'PDF');
  assert.ok(Math.hypot(v.point.x-.4,v.point.y-.4)<1e-8);
  assert.equal(roomCursor(pt(104,102),[a,b,c],size,false,[],idx.near).closing,true);
});

test('Wektory PDF uwzględniają obrót, transformację i obcięcie. Krzywe i ścieżki bez rysunku są pomijane',()=>{
  const op={save:10,restore:11,transform:12,paintFormXObjectBegin:74,paintFormXObjectEnd:75,constructPath:91,
    endPath:28,paintImageXObject:85,paintInlineImageXObject:86,beginAnnotation:80,endAnnotation:81} as const;
  const draw=(...ops:number[])=>[20,[new Float32Array(ops)]];
  const {index}=pdfLines({width:1000,height:500,transform:[0,1,-1,0,1000,0]},{
    fnArray:[10,12,91,11,91,91,91,74,91,75],
    argsArray:[null,[2,0,0,2,100,100],draw(0,0,0,1,100,0),null,
      draw(0,0,400,2,100,90,120,700,400,300),[28,[[0,0,150,1,500,150]]],
      draw(0,50,900,1,50,1200),[[1,0,0,1,30,0]],draw(0,0,100,1,0,200),null]
  },op);
  assert.equal(index.count,3);
  assert.equal(roomCursor(pt(904,190),[],size,false,[],index.near).point.x,.9);
  assert.equal(roomCursor(pt(14,48),[],size,false,[],index.near).point.y,.1);
  assert.equal(roomCursor(pt(870,34),[],size,false,[],index.near).point.y,.06);
  assert.equal(roomCursor(pt(851,180),[],size,false,[],index.near).hint,undefined);
});

test('Wymiar i skala trafiają w przecięcie kreski wymiarowej, także przy krótkich znacznikach',()=>{
  const index=new LineIndex();
  index.add({a:pt(30,100),b:pt(960,100),source:'PDF'});
  for(const x of [100,300]) index.add({a:pt(x,95),b:pt(x,105),source:'PDF'});
  const first=roomCursor(pt(103,104),[],size,false,[],index.near,true);
  const second=roomCursor(pt(297,96),[first.point],size,false,[],index.near,true);
  assert.ok(Math.abs(first.point.x-.1)<1e-10 && Math.abs(first.point.y-.2)<1e-10);
  assert.ok(Math.abs(second.point.x-.3)<1e-10 && Math.abs(second.point.y-.2)<1e-10);
  assert.equal(first.guides?.length,2);
  assert.equal(second.hint,'Narożnik');
});

test('Pomiar bez linii pod kursorem i pomiar z Alt zachowują rzeczywiste współrzędne',()=>{
  const idx=new LineIndex();
  idx.add({a,b,source:'PDF'});
  const raw=pt(272,104);
  assert.deepEqual(roomCursor(raw,[a],size,false,undefined,idx.near,true).point,raw);
  assert.deepEqual(roomCursor(raw,[a],size,false,[],()=>[],true).point,raw);
  assert.equal(roomCursor(raw,[a],size,false,[],idx.near,true).point.y,a.y);
  assert.deepEqual(roomCursor(raw,[a],{width:2000,height:1000},false,[],idx.near,true).point,raw);
});
