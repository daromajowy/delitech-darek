import assert from 'node:assert/strict';
import test from 'node:test';
import { bubblePosition } from '../src/guide-layout';

test('the guide points to the control at the edges of desktop and mobile screens',()=>{
  for (const [width,height] of [[320,640],[390,844],[844,390],[1440,900]]) {
    const view={left:0,top:0,right:width,bottom:height};
    for (const left of [4,width/2-16,width-36]) {
      for (const top of [4,height/2-16,height-36]) {
        const target={left,top,right:left+32,bottom:top+32};
        const {x,y,side,tip}=bubblePosition(target,view,282,136,true);
        assert.ok(x>=8 && y>=8 && x+282<=width-8 && y+136<=height-8);
        if(side==='above'||side==='below'){
          assert.ok(left<=x+tip && x+tip<=target.right);
          assert.equal(side==='above'?top-y-136:y-target.bottom,22);
        }else{
          assert.ok(top<=y+tip && y+tip<=target.bottom);
          assert.equal(side==='left'?left-x-282:x-target.right,22);
        }
      }
    }
  }
});

test('the guide uses the free side of the panel and keeps the projects list visible',()=>{
  const view={left:0,top:0,right:1440,bottom:900};
  const place=(left:number)=>bubblePosition({left,right:left+120,top:340,bottom:385},view,282,160,false);
  assert.equal(place(20).side,'right');
  assert.equal(place(1000).side,'left');
  assert.equal(bubblePosition({left:455,right:603,top:372,bottom:414},view,282,170,true,'above').side,'above');
  assert.equal(bubblePosition({left:408,right:717,top:363,bottom:425},view,282,170,true,'left').side,'left');
});

test('the tip and card follow the visible viewport when zoomed',()=>{
  const view={left:300,top:210,right:690,bottom:554};
  const {x,y,tip,side}=bubblePosition({left:625,right:659,top:478,bottom:520},view,282,138,true);
  assert.equal(side,'above');
  assert.equal(x+tip,642);
  assert.ok(x>=308&&x+282<=682&&y>=218&&y+138<478);
});
