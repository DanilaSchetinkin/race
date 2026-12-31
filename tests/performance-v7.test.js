import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {bindVehicleDetail} from '../src/vehicleDetail.js';
import {wheelFace} from '../src/finishes.js';
import {mergeStaticRoots} from '../src/staticMergeV7.js';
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

import {makeNearest,segmentIndex} from '../src/routeIndex.js';
import {createDriftCurve,sampleDriftCurve} from '../src/driftZone.js';
import {addCones} from '../src/clipMarkers.js';
import {renderPreference,readSavedRenderQuality} from '../src/mobileRender.js';
import {setQuality,applySceneQuality,updateLocalLights} from '../src/renderSettings.js';

test('route index matches exhaustive search at seams, ramps, stacked floors and terrain samples',()=>{
  const samples=sampleDriftCurve(createDriftCurve(),820);
  const nearest=makeNearest(samples),flat=segmentIndex(samples,0);
  const points=samples.filter((_,i)=>i%11===0).map(s=>s.point);
  for(let i=0;i<600;i++){
    points.push({x:Math.sin(i*12.23)*116,z:Math.cos(i*21.59)*89,y:i%19-3});
  }
  for(const {x,y,z} of points){
    let best=Infinity,index=0,bestFlat=Infinity,flatIndex=0;
    for(let i=0;i<samples.length;i++){
      const a=samples[i].point,b=samples[(i+1)%samples.length].point;
      const dx=b.x-a.x,dz=b.z-a.z;
      const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
      const d=(a.x+dx*t-x)**2+(a.z+dz*t-z)**2;
      const cost=d+((a.y+(b.y-a.y)*t-y)*3.1)**2;
      if(cost<best){best=cost;index=i;}
      if(d<bestFlat){bestFlat=d;flatIndex=i;}
    }
    const hit=nearest(x,z,y);
    assert.equal(hit.index,index);
    assert.equal(hit.sample.normal,samples[index].normal);
    assert.equal(flat(x,z).index,flatIndex);
    assert.equal(flat(x,z).cost,bestFlat);
  }
});

test('batched clip markers retain locations and independently dim and reset',()=>{
  const scene=new T.Scene();
  const markers=Array.from({length:71},(_,i)=>({x:i,y:(i%3)*6,z:-i}));
  addCones(scene,markers);
  function check(dim){
    const active=scene.children.filter(m=>m.visible);
    assert.ok(active.length<=12);
    const locations=[];
    for(const mesh of active.filter(m=>m.geometry.type==="BoxGeometry")){
      mesh.computeBoundingSphere();
      assert.ok(mesh.boundingSphere.radius>0);
      for(let i=0;i<mesh.count;i++){
        const matrix=new T.Matrix4();
        mesh.getMatrixAt(i,matrix);
        const [x,y,z]=new T.Vector3().setFromMatrixPosition(matrix).toArray();
        assert.ok(y===markers[x].y&&z===markers[x].z);
        assert.equal(mesh.name==="Collected clip markers",dim.has(x));
        locations.push(x);
      }
    }
    assert.equal(new Set(locations).size,markers.length);
    assert.equal(locations.length,markers.length);
  }
  check(new Set());
  markers[18].setTaken(true);markers[70].setTaken(true);
  check(new Set([18,70]));
  markers.forEach(m=>m.setTaken(true));
  check(new Set(markers.map(m=>m.x)));
  markers.forEach(m=>m.setTaken(false));
  check(new Set());
});

test('automatic graphics preserve explicit settings and bound resolution under load',()=>{
  assert.equal(renderPreference(undefined),'auto');
  for(const quality of ['auto','low','medium','high']){
    const stored=readSavedRenderQuality({getItem:()=>JSON.stringify({quality})});
    assert.equal(stored,quality);
    assert.equal(renderPreference(stored),quality);
  }
  const auto=adaptiveQuality('medium','medium');
  for(let i=0;i<1200;i++)auto.sample(10);
  assert.equal(auto.tier,'medium');
  for(let i=0;i<500;i++)auto.sample(35);
  assert.equal(auto.tier,'low');
  assert.equal(auto.scale,.7);
  for(let i=0;i<4000;i++)auto.sample(10);
  assert.equal(auto.scale,1);
  assert.equal(auto.tier,'medium');
  auto.reset('low');
  assert.equal(auto.scale,1);
});

test('light budgets retain headlights and follow the camera at every tier',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera();
  const lamps=Array.from({length:20},(_,i)=>{
    const l=new T.SpotLight();
    l.position.x=i*10;scene.add(l);return l;
  });
  const lamp=new T.SpotLight();lamp.userData.headlight=true;
  lamp.userData.baseIntensity=10;lamp.position.x=400;scene.add(lamp);
  for(const [tier,count] of [['low',6],['medium',8],['high',12]]){
    setQuality(tier);
    applySceneQuality(scene);
    camera.position.x=0;updateLocalLights(scene,camera,0);
    assert.equal(lamps.filter(l=>l.visible).length,count);
    assert.equal(lamps[0].visible,true);
    assert.equal(lamps[19].visible,false);
    camera.position.x=190;updateLocalLights(scene,camera,200);
    assert.equal(lamps[19].visible,true);
    assert.equal(lamps[0].visible,false);
    assert.equal(lamp.visible,true);
  }
});

function testCar(){
  const group=new T.Group(),rig=new T.Group();
  group.add(rig);
  const tyre=new T.Mesh(),face=new T.Mesh(wheelFace('rx7','wire')),bolt=new T.Mesh(),pad=new T.Mesh();
  tyre.material.name='Tyre';
  face.userData.spokeProfile='rx7';
  face.add(new T.Mesh());
  bolt.name='wheel_fl_Alloy_14_14';
  pad.userData.fineWheelPart=true;
  const glass=new T.Mesh(new T.PlaneGeometry(),new T.MeshPhysicalMaterial({transparent:true,opacity:.25,transmission:1}));
  group.add(glass);
  rig.add(tyre,face,bolt,pad);
  return {group,wheels:[rig],appearance:{spokes:'wire'},tyre,face,bolt,pad,glass};
}

test('driving detail retains rim customization, close view restores optics and hardware',()=>{
  const car=testCar(),original=car.face.geometry;
  car.pad.visible=false;
  const detail=bindVehicleDetail(car,'rx7');
  detail.update(3.5);
  assert.equal(detail.stats().level,'full');
  detail.update(7);
  assert.equal(car.glass.material.transmission,0);
  assert.equal(car.glass.material.opacity,.25);
  assert.equal(car.bolt.visible,false);
  assert.equal(car.face.children[0].visible,true);
  assert.equal(car.face.geometry,wheelFace('rx7','wire',true));
  assert.ok(car.face.geometry.index.count<original.index.count);
  detail.update(3.5);
  assert.equal(detail.stats().level,'drive');
  detail.update(2);
  assert.equal(car.face.geometry,original);
  assert.equal(car.glass.material.transmission,1);
  assert.equal(car.bolt.visible,true);
  assert.equal(car.pad.visible,false);
});

test('far opponent wheels revert without affecting another vehicle',()=>{
  const car=testCar(),other=testCar(),tyre=car.tyre.geometry;
  const detail=bindVehicleDetail(car,'rx7',true);
  detail.update(25);
  assert.equal(detail.stats().level,'far');
  assert.notEqual(car.tyre.geometry,tyre);
  assert.equal(car.pad.visible,false);
  assert.equal(other.pad.visible,true);
  detail.update(20);
  assert.equal(detail.stats().level,'far');
  detail.update(15);
  assert.equal(car.tyre.geometry,tyre);
  assert.equal(car.pad.visible,false);
  detail.update(20);
  assert.equal(detail.stats().level,'drive');
  detail.restore();
  assert.equal(car.face.geometry,other.face.geometry);
  assert.equal(car.pad.visible,true);
  assert.equal(car.glass.material.transmission,1);
});

test('cockpit batching keeps pivots separate and leaves shared sources intact',()=>{
  const group=new T.Group(),pivot=new T.Group(),source=new T.BoxGeometry(),mat=new T.MeshStandardMaterial();
  let disposed=false;
  source.addEventListener('dispose',()=>{disposed=true;});
  for(let i=0;i<6;i++)group.add(new T.Mesh(source,mat));
  const needle=new T.Mesh(source,mat);
  pivot.add(needle);
  group.add(pivot);
  assert.deepEqual(mergeStaticRoots(group,Infinity,{release:false}),{removed:6,created:1});
  assert.equal(needle.parent,pivot);
  assert.equal(pivot.parent,group);
  assert.equal(disposed,false);
});
