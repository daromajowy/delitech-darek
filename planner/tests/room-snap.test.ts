import test from 'node:test';
import assert from 'node:assert/strict';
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
