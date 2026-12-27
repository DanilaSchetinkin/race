import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createCaptureBudget} from '../src/frameBudgetV7.js';
import {staticSectors,sectorGroups} from '../src/sectorBatchV7.js';
import {adaptiveQuality} from '../src/adaptiveV7.js';
import {disposeTrees,protectResource,boundedPromiseCache} from '../src/resourcesV7.js';
import {normalizeCareer,normalizeRecord,normalizeOptions} from '../src/saveV7.js';
import {cleanPose,cleanProfile,cleanSession} from '../src/netValidationV7.js';
import {format} from '../src/paddock.js';
test('race clock rounds to a whole minute before splitting the digits', () => {
  assert.equal(format(0), '0:00.00');
  assert.equal(format(59.99), '0:59.99');
  assert.equal(format(59.999), '1:00.00');
  assert.equal(format(119.999), '2:00.00');
  assert.equal(format(601.23), '10:01.23');
});
test('auxiliary camera budget is single and fair over simultaneous demand',()=>{
 const b=createCaptureBudget(),wins=[];
 for(let i=0;i<9;i++){b.begin();const got=['rear','side','road'].filter(k=>b.claim(k));assert.equal(got.length,1);wins.push(got[0]);}
 for(const k of ['rear','side','road'])assert.equal(wins.filter(x=>x===k).length,3);
 b.reset();b.begin();assert.ok(b.claim('road'));
});
test('static cells retain exactly every transform and allow frustum culling',()=>{
 const mats=Array.from({length:300},(_,i)=>new T.Matrix4().makeTranslation(i*1.1,0,Math.sin(i)*10)),tints=mats.map(()=>new T.Color(0xffffff));
 const s=new T.Scene(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial(),cells=staticSectors(s,g,m,mats,tints,'test',{cell:35});
 assert.ok(cells.length>1);assert.equal(cells.reduce((n,x)=>n+x.count,0),mats.length);
 const found=[];const a=new T.Matrix4();for(const mesh of cells){assert.ok(mesh.boundingSphere.radius>0);for(let i=0;i<mesh.count;i++){mesh.getMatrixAt(i,a);found.push(a.elements[12]);}}
 assert.deepEqual(found.map(v=>v.toFixed(3)).sort(),mats.map(a=>a.elements[12].toFixed(3)).sort());
});
test('resource cleanup deduplicates and never destroys shared or retained objects',()=>{
 const g=new T.BoxGeometry(),m=new T.MeshStandardMaterial(),t=new T.Texture();m.map=protectResource(t);
 const root=new T.Group();root.add(new T.Mesh(g,m),new T.Mesh(g,m));const keep=new T.Group();keep.add(new T.Mesh(g,new T.MeshBasicMaterial()));
 let disposed={g:0,m:0,t:0};g.addEventListener('dispose',()=>disposed.g++);m.addEventListener('dispose',()=>disposed.m++);t.addEventListener('dispose',()=>disposed.t++);
 disposeTrees([root],[keep]);assert.deepEqual(disposed,{g:0,m:1,t:0});
});
test('car promise cache reuses the same model on repeat and retries rejected load',async()=>{
 const c=boundedPromiseCache(4);let count=0;const f=()=>({n:++count});const a=await c.get('s15',f);
 for(let i=0;i<20;i++){await c.get('rx7',f);assert.equal(await c.get('s15',f),a);}
 assert.equal(count,2);await assert.rejects(c.get('bad',()=>Promise.reject(Error('load'))));await c.get('bad',f);assert.equal(count,3);
});
test('auto quality changes only after sustained pressure or headroom',()=>{
 const a=adaptiveQuality('high');for(let i=0;i<20;i++)assert.equal(a.sample(40),null);
 for(let i=0;i<65;i++)a.sample(40);assert.equal(a.tier,'medium');
 for(let i=0;i<70;i++)a.sample(40);assert.equal(a.tier,'low');
 for(let i=0;i<500;i++)a.sample(12);assert.equal(a.tier,'low'); // less than 3 intervals
 for(let i=0;i<500;i++)a.sample(12);assert.equal(a.tier,'medium');
});
test('career and record migration repair malformed data without discarding valid credit/tuning',()=>{
 assert.deepEqual(normalizeCareer({}),{cash:1200,cars:{kaze:{}}});
 assert.deepEqual(normalizeCareer({cash:8200,cars:{s15:{power:15,powerSetting:10,curve:'balanced'}}}),{cash:8200,cars:{kaze:{},s15:{power:15,powerSetting:10,curve:'balanced'}}});
 assert.deepEqual(normalizeRecord({time:10,score:400,frames:[[0,1],[1,2]]}),{time:10,score:400});
 assert.equal(normalizeOptions({quality:'auto'}).quality,'auto');
});
test('network schema rejects invalid pose and locks server-owned profile fields',()=>{
 assert.equal(cleanPose({x:0,y:0,z:0,yaw:Infinity,speed:0,slip:0}),null);
 assert.deepEqual(cleanProfile({car:'rx7',slot:0,host:true,id:'fake',score:40}),{car:'rx7',score:40});
 assert.deepEqual(cleanSession({map:'unknown',hostId:'bot',mode:'once',wet:true}),{mode:'once',wet:true});
});
test('static merge keeps named/dynamic meshes and exact triangle count',async()=>{
 const {mergeStaticRoots}=await import('../src/staticMergeV7.js');
 const scene=new T.Scene(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial();
 for(let i=0;i<8;i++){const o=new T.Mesh(g,m);o.position.x=i;scene.add(o);}
 const named=new T.Mesh(g,m);named.name='road';scene.add(named);
 const result=mergeStaticRoots(scene);assert.equal(result.removed,8);assert.equal(result.created,1);
 assert.ok(scene.getObjectByName('road'));const merged=scene.getObjectByName('V7 static merged sector');assert.equal(merged.geometry.index.count,8*g.index.count);
});
test('shadow refresh preserves immediate large motion and caches adjacent stationary frames',async()=>{
 const {createShadowBudget}=await import('../src/frameBudgetV7.js');const b=createShadowBudget(),w={};
 assert.ok(b.claim(0,'high',w,{x:0,y:0,z:0},0));
 assert.equal(b.claim(16,'high',w,{x:0,y:0,z:0},0),false);
 assert.ok(b.claim(20,'high',w,{x:1,y:0,z:0},0));
 assert.equal(b.claim(30,'high',w,{x:1,y:0,z:0},0),false);
 assert.ok(b.claim(54,'high',w,{x:1,y:0,z:0},0));
 assert.ok(b.claim(55,'high',w,{x:1,y:0,z:0},Math.PI));
 assert.equal(b.claim(56,'high',w,{x:1,y:0,z:0},-Math.PI),false);
});
