import test from 'node:test';
import assert from 'node:assert/strict';
import { edgePanStep } from '../src/edge-pan';

const view = { left:100, top:125, width:800, height:500 };
const page = { left:-300, top:-125, width:1600, height:1000 };
const stop = {x:0,y:0};
const travel = (x:number,y:number) => edgePanStep(view,page,{x,y},20);

test('Ruch widoku przy wszystkich krawędziach i po przekątnej',()=>{
  assert.ok(travel(101,310).x>0);
  assert.ok(travel(899,310).x<0);
  assert.ok(travel(511,126).y>0);
  assert.ok(travel(411,624).y<0);
  const diagonal=travel(900,125);
  assert.ok(diagonal.x<0 && diagonal.y>0);
  assert.ok(Math.hypot(diagonal.x,diagonal.y)<=10.81);
  assert.ok(travel(105,320).x>travel(136,320).x);
  assert.deepEqual(travel(200,350),stop);
  assert.deepEqual(travel(940,320),stop);
});

test('Autoprzewijanie nie odsłania pustego miejsca i zatrzymuje się na obu końcach arkusza',()=>{
  const edge={x:897,y:620};
  assert.deepEqual(edgePanStep(view,view,edge,16),stop);
  assert.deepEqual(edgePanStep(view,{...page,left:-700,top:-375},edge,16),stop);
  assert.deepEqual(edgePanStep(view,{...page,left:100,top:125},{x:100,y:125},16),stop);
  assert.deepEqual(edgePanStep(view,{...page,left:-698,top:-372},edge,2000),{x:-2,y:-3});
  assert.equal(edgePanStep(view,{...page,width:650},edge,50).x,0);
});

test('Szybkość nie zależy od częstotliwości monitora i nie skacze po uśpieniu karty',()=>{
  assert.equal(travel(111,310).x,2*edgePanStep(view,page,{x:111,y:310},10).x);
  assert.ok(edgePanStep(view,page,{x:100,y:310},5000).x<=21.61);
});
