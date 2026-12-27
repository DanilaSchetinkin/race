import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {bloomBudget,bloomSource,NightBloomPass,lampHalo} from '../src/nightBloom.js';
import {nightSignTextures,nightSignMaterial} from '../src/nightSigns.js';
test('HDR bloom isolates bright emitters incl red and keeps dim asphalt/markings dark',()=>{
 assert.deepEqual(bloomSource([.64,.72,.69]),[0,0,0]);
 assert.deepEqual(bloomSource([.12,.15,.23]),[0,0,0]);
 const red=bloomSource([2.4,.025,.02]);
 assert.ok(red[0]>2 && red[1]<.04);
 assert.ok(Math.max(...bloomSource([24,14,7]))<=3.8+1e-8);
 assert.ok(bloomSource([1.45,1.3,1.10])[0]>0);
});
test('bloom budget caps both orientations and Low has four passes, no broad halo buffer',()=>{
 for(const [w,h] of [[873,393],[393,873],[3840,2160]])for(const q of ['low','medium','high']){
   const b=bloomBudget(q,w,h,true);assert.ok(Math.max(b.width,b.height)<=384);
   if(q==='low'){assert.ok(Math.max(b.width,b.height)<=192);assert.equal(b.wide,false);}
 }
 const pass=new NightBloomPass(true,true);pass.setSize(873,393);pass.setProfile('low');
 assert.equal(pass.stats().passes,4);assert.equal(pass.stats().width,192);assert.equal(pass.wide.width,1);
 pass.setProfile('high');assert.equal(pass.stats().passes,6);assert.ok(pass.stats().width<=384);
 pass.dispose();
 const ldr=new NightBloomPass(false,true);assert.equal(ldr.stats().passes,0);assert.equal(ldr.bright.texture.type,T.UnsignedByteType);ldr.dispose();
});
test('sign letter radiance is a separate canvas, dark backgrounds stay black in mask',()=>{
 const old=globalThis.document;const canvases=[];
 globalThis.document={createElement:()=>{const calls=[],ctx={fillRect:(...a)=>calls.push(['fill',ctx.fillStyle,...a]),strokeRect:(...a)=>calls.push(['stroke',ctx.strokeStyle,...a]),fillText:(...a)=>calls.push(['text',ctx.fillStyle,...a])};const c={width:0,height:0,getContext:()=>ctx,calls};canvases.push(c);return c;}};
 try{
  const a=nightSignTextures({title:'湾岸駅',sub:'STATION',bg:'#12383a',ink:'#f0f3db',accent:'#50eab0'});
  assert.notEqual(a.map,a.emission);assert.equal(a.bright,false);
  assert.equal(canvases[1].calls[0][1],'#000000');assert.ok(canvases[1].calls.some(x=>x[0]==='text'&&x[1]==='#b0b0b0'));
  const m=nightSignMaterial(a);assert.equal(m.emissiveMap,a.emission);assert.equal(m.map,a.map);
  const b=nightSignTextures({title:'24H',bg:'#ebeddf',ink:'#16352f',accent:'#ffa050'});
  assert.equal(b.bright,true);assert.ok(canvases[3].calls.some(x=>x[0]==='text'&&x[1]==='#070707'));
 }finally{globalThis.document=old;}
});
test('only non-HDR path gets depth-tested local lamp sprite; HDR relies on post bloom',()=>{
 const s=new T.Scene();s.userData.hdrAvailable=true;
 assert.equal(lampHalo(s,new T.Vector3(),0xffaa74),null);
 s.userData.hdrAvailable=false;const sprite=lampHalo(s,new T.Vector3(1,2,3),0xffaa74);
 assert.ok(sprite.isSprite&&sprite.material.depthTest&&!sprite.material.depthWrite);
 assert.deepEqual(sprite.position.toArray(),[1,2,3]);sprite.material.map.dispose();sprite.material.dispose();
});
