import {surfacePool} from "../src/surfaceTextures.js";
import {panelBatch,canvasAtlas} from "../src/textureAtlas.js";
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
test('solo stalls bound the steering interval without changing ordinary frames or LAN',async()=>{
 const {driveStepDuration}=await import('../src/frameBudgetV7.js');
 for(const hz of [15,30,60,90,120,144])assert.equal(driveStepDuration(1/hz,false),1/hz);
 assert.equal(driveStepDuration(.35,false),1/12);
 assert.equal(driveStepDuration(.35,true),.35);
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

import {cullStaticInstances,tightenStaticBounds} from '../src/staticVisibility.js';
import {addForestBatch} from '../src/vegetationAtlas.js';
import {attachLens} from '../src/lens.js';
import {NightGradeOutputPass} from '../src/nightGrade.js';

function visibilityCase(options={}) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,300);
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),4);
  const matrix=new T.Matrix4(),tint=new T.Color();
  // One object crosses the frustum despite its origin being well outside it.
  for(const [i,[x,z,w]] of [[0,-10,1],[0,20,1],[30,-10,62],[0,-90,1]].entries()){
    mesh.setMatrixAt(i,matrix.makeScale(w,1,.5).setPosition(x,0,z));
    mesh.setColorAt(i,tint.setRGB(i/4,.5,.5));
  }
  scene.add(mesh);
  cullStaticInstances(scene,mesh,{cell:8,fade:150,...options});
  function draw(shadows=false){
    camera.updateMatrixWorld(true);
    scene.updateMatrixWorld(true);
    scene.onBeforeRender({shadowMap:{enabled:shadows,needsUpdate:shadows}},scene,camera);
    return Array.from({length:mesh.count},(_,i)=>{
      mesh.getMatrixAt(i,matrix);mesh.getColorAt(i,tint);
      const id=tint.r*4;
      assert.equal(matrix.elements[14],[-10,20,-10,-90][id]);
      return id;
    }).sort();
  }
  return {scene,mesh,draw,camera};
}

test('static cells retain spanning objects, tints and all cameras without redundant uploads',()=>{
  const {scene,mesh,draw,camera}=visibilityCase();
  assert.deepEqual(draw(),[0,2,3]);
  const version=mesh.instanceMatrix.version;
  assert.deepEqual(draw(),[0,2,3]);
  assert.equal(mesh.instanceMatrix.version,version);
  camera.rotation.y=Math.PI;
  assert.deepEqual(draw(),[1]);
  camera.rotation.y=0;
  assert.deepEqual(draw(),[0,2,3]);
  scene.userData.mobileDecorationScale=.5;
  assert.deepEqual(draw(),[0,2]);
  scene.remove(mesh);
  assert.equal(mesh.count,4);
  camera.rotation.y=Math.PI;
  assert.deepEqual(draw(),[0,1,2,3]);
});

test('forest passes retain primary crowns and select detail independently per camera',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,300);
  // Large enough to exercise instance compaction, not just whole-mesh gating.
  const geo=new T.SphereGeometry(1,32,24),split=geo.index.count/2;
  geo.userData={botanicalSway:true,primaryIndexCount:split};
  const mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial(),4);
  mesh.receiveShadow=true;
  for(const [i,z] of [-15,-55,-100,20].entries()){
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,z));
    mesh.setColorAt(i,new T.Color(i/4,.5,.5));
  }
  addForestBatch(scene,mesh);
  const detail=scene.children.find(o=>o!==mesh);
  assert.deepEqual(mesh.geometry.drawRange,{start:0,count:split});
  assert.deepEqual(detail.geometry.drawRange,{start:split,count:split});
  assert.equal(detail.material,mesh.material);
  assert.equal(detail.receiveShadow,true);
  assert.equal(detail.renderOrder,2);
  function draw(yaw,scale){
    scene.userData.mobileDecorationScale=scale;
    camera.rotation.y=yaw;
    camera.updateMatrixWorld(true);
    scene.onBeforeRender({},scene,camera);
    const ids=batch=>Array.from({length:batch.count},(_,i)=>batch.instanceColor.getX(i)*4).sort();
    assert.ok(mesh.visible);
    assert.deepEqual(ids(mesh),yaw?[3]:[0,1,2]);
    assert.equal(detail.visible,detail.count>0);
    scene.onAfterRender({},scene,camera);
    assert.ok(detail.visible);
    return ids(detail);
  }
  assert.deepEqual(draw(0,1),[0,1]);
  assert.deepEqual(draw(Math.PI,1),[3]);
  assert.deepEqual(draw(0,.5),[0]);
  assert.deepEqual(draw(0,.1),[]);
  assert.deepEqual(draw(0,1),[0,1]);
  scene.remove(mesh,detail);
  assert.equal(mesh.count,4);
  assert.equal(detail.count,4);
});

test('directional shadow updates include casters behind the viewer',()=>{
  const {scene,mesh,draw}=visibilityCase();
  mesh.castShadow=true;
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  sun.target.position.set(0,0,20);sun.position.set(0,20,20);
  scene.add(sun,sun.target);
  assert.deepEqual(draw(),[0,2,3]);
  assert.deepEqual(draw(true),[0,1,2,3]);
  assert.deepEqual(draw(),[0,2,3]);
});

test('shadow-only instances stay outside the colour pass with no repeat upload',()=>{
  const {scene,mesh,draw}=visibilityCase({separateCasters:true});
  mesh.castShadow=true;
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  sun.target.position.set(0,0,20);sun.position.set(0,20,20);
  scene.add(sun,sun.target);
  assert.deepEqual(draw(true),[0,1,2,3]);
  const version=mesh.instanceMatrix.version;
  mesh.onBeforeRender();
  assert.equal(mesh.count,3);
  const color=new T.Color();
  for(let i=0;i<3;i++){mesh.getColorAt(i,color);assert.notEqual(color.r,.25);}
  mesh.onAfterRender();
  assert.equal(mesh.count,4);
  assert.deepEqual(draw(true),[0,1,2,3]);
  assert.equal(mesh.instanceMatrix.version,version);
  assert.deepEqual(draw(false),[0,2,3]);
  scene.remove(mesh);
  mesh.onBeforeRender();
  assert.equal(mesh.count,4);
});

test('static sectors are culled independently for the eye and the light',()=>{
  const mesh=new T.Mesh(new T.BoxGeometry(1,40,1).translate(10,0,-10));
  const eye=new T.PerspectiveCamera(60,1,.1,100);
  const light=new T.OrthographicCamera(-12,12,12,-12,.1,100);
  const frustum=c=>new T.Frustum().setFromProjectionMatrix(c.projectionMatrix);
  assert.ok(mesh.intersectsFrustum(frustum(eye)));
  tightenStaticBounds(mesh);
  assert.equal(mesh.intersectsFrustum(frustum(eye)),false);
  assert.ok(mesh.intersectsFrustum(frustum(light)));
  assert.equal(mesh.intersectsFrustum(frustum(eye)),false);
});

test('lens uses existing output uniforms and precedes tone mapping',()=>{
  const output=new NightGradeOutputPass(),lens=attachLens(output);
  const shader=output.material.fragmentShader;
  lens.wetGlass.value=1;
  assert.equal(output.material.uniforms.wetGlass.value,1);
  assert.ok(shader.includes('if(!lensEnabled)return texture2D(tDiffuse,coord)'));
  assert.ok(shader.indexOf('gl_FragColor = lensColor(vUv)')>0);
  assert.ok(shader.indexOf('gl_FragColor = lensColor(vUv)')<shader.indexOf('gl_FragColor.rgb = ACESFilmicToneMapping'));
  output.dispose();
});

test('auto promotes desktop High in the garage only, with a fallback after a failed trial',()=>{
  const q=adaptiveQuality("medium","high",{deferHigh:true});
  const frames=(n,ms)=>{for(let i=0;i<n;i++)q.sample(ms);};
  frames(520,10);
  assert.equal(q.pendingHigh,false);
  frames(260,10);
  assert.equal(q.pendingHigh,true);
  assert.equal(q.tier,"medium");
  assert.equal(q.measurement.fps,100);
  assert.equal(q.enterGarage(),true);
  assert.equal(q.tier,"high");
  frames(65,40);
  assert.equal(q.tier,"medium");
  frames(780,10);
  assert.equal(q.enterGarage(),false);
  assert.equal(q.tier,"medium");
});

test('target changes clear old measurements and mobile keeps its ceiling',()=>{
  const q=adaptiveQuality("medium","medium",{deferHigh:true});
  q.setGoal(30);
  for(let i=0;i<120;i++)q.sample(33);
  assert.equal(q.tier,"medium");
  assert.equal(q.measurement.p95,33);
  q.setGoal(0);
  assert.equal(q.goal,30);
  q.setGoal(60);
  assert.equal(q.measurement,null);
  for(let i=0;i<80;i++)q.sample(33);
  assert.equal(q.tier,"low");
  for(let i=0;i<2000;i++)q.sample(10);
  assert.equal(q.tier,"medium");
  assert.equal(q.pendingHigh,false);
});

test('a slower section cancels a queued upgrade',()=>{
  const q=adaptiveQuality("medium","high",{deferHigh:true});
  for(let i=0;i<780;i++)q.sample(10);
  assert.equal(q.pendingHigh,true);
  for(let i=0;i<160;i++)q.sample(17);
  assert.equal(q.enterGarage(),false);
});

test('compact road details survive a camera reversal',()=>{
  const {draw,camera}=visibilityCase({fade:0,minTriangles:0});
  assert.deepEqual(draw(),[0,2,3]);
  camera.rotation.y=Math.PI;
  assert.deepEqual(draw(),[1]);
});

test('auto remembers each track separately and leaves manual selection alone',async()=>{
  const saved=new Map(), field={value:'auto'};
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),doc=globalThis.document;
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
    globalThis.document={getElementById:()=>field};
    const r=await import('../src/renderSettings.js?autoProfileTest');
    const renderer={getPixelRatio:()=>1,setPixelRatio(){},shadowMap:{}};
    const args=[renderer,null,{},new T.Scene()];
    r.prepareAutoGarage(...args,'touge');
    for(let i=0;i<65;i++)r.updateAutoQuality(40,...args);
    assert.equal(r.getQuality().name,'low');
    r.prepareAutoGarage(...args,'parking');
    assert.equal(r.getQuality().name,'medium');
    r.prepareAutoGarage(...args,'touge');
    assert.equal(r.getQuality().name,'low');
    r.changeAutoGoal(30);
    assert.equal(saved.get('dk.autoGoal'),'30');
    r.prepareAutoGarage(...args,'touge');
    assert.equal(r.getQuality().name,'medium');
    field.value='high';
    r.applyRendererQuality(...args);
    r.prepareAutoGarage(...args,'parking');
    for(let i=0;i<200;i++)r.updateAutoQuality(80,...args);
    assert.equal(r.getQuality().name,'high');
  }finally{
    if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage;
    if(doc===undefined)delete globalThis.document;else globalThis.document=doc;
  }
});

test('auto restores reduced resolution on a stable 60 Hz display without upgrading the tier',()=>{
  const q=adaptiveQuality("low");
  for(let i=0;i<240;i++)q.sample(40);
  assert.equal(q.scale,.7);
  for(let i=0;i<1800;i++)q.sample(1000/60);
  assert.equal(q.scale,1);
  assert.equal(q.tier,"low");
});

test('surface textures share their source, keep independent UVs and release the last view',async()=>{
  let loads=0;
  const acquire=surfacePool(async name=>{
    loads++;
    const tex=new T.Texture({name});
    tex.wrapS=T.RepeatWrapping;
    return tex;
  });
  const [a,b]=await Promise.all([acquire("rock",2),acquire("rock",7)]);
  assert.equal(loads,1);
  assert.notEqual(a,b);
  assert.equal(a.source,b.source);
  assert.equal(a.wrapS,T.RepeatWrapping);
  assert.deepEqual(a.repeat.toArray(),[2,2]);
  assert.deepEqual(b.repeat.toArray(),[7,7]);
  a.dispose();a.dispose();
  const c=await acquire("rock");
  assert.equal(b.source,c.source);
  c.dispose();b.dispose();
  const d=await acquire("rock");
  assert.notEqual(a.source,d.source);
  assert.equal(loads,2);
  d.dispose();
});

test('a failed texture request can be retried on the next map',async()=>{
  let tries=0;
  const acquire=surfacePool(async()=>{
    if(++tries===1)throw new Error('offline');
    return new T.Texture();
  });
  const results=await Promise.allSettled([acquire('x'),acquire('x')]);
  assert.ok(results.every(r=>r.status==='rejected'));
  (await acquire('x')).dispose();
  assert.equal(tries,2);
});

test('sign atlas deduplicates images, pads all edges and preserves individual brightness',t=>{
  const draws=[];
  const old=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({drawImage:(...args)=>draws.push(args)})})};
  t.after(()=>{if(old===undefined)delete globalThis.document;else globalThis.document=old;});
  const a={width:64,height:32},b={width:32,height:16};
  const {texture,rects}=canvasAtlas([a,b,a]);
  assert.equal(draws.length,18);
  assert.equal(rects.size,2);
  assert.equal(texture.colorSpace,T.SRGBColorSpace);
  for(const [image,r] of rects){
    assert.ok(r.x>0&&r.y>0&&r.x+r.z<1&&r.y+r.w<1);
    assert.equal(r.z*texture.image.width,image.width);
    assert.equal(r.w*texture.image.height,image.height);
    const center=draws.find(d=>d[0]===image&&d[3]===image.width&&d[4]===image.height);
    assert.ok(Math.abs((1-r.y-r.w)*texture.image.height-center[6])<1e-5);
  }
  const scene=new T.Scene(),group=panelBatch(scene,'signs');
  group.add({image:a},1,2,3,0,2,1,.25);
  group.add({image:b},4,5,6,1,1,2,.75);
  group.add({image:a},8,9,10,2,2,1,.5);
  const mesh=group.flush(),attr=mesh.geometry.attributes;
  assert.equal(scene.children.length,1);
  assert.equal(mesh.count,3);
  assert.deepEqual([...attr.panelGlow.array],[.25,.75,.5]);
  assert.deepEqual(attr.atlasRect.array.slice(0,4),attr.atlasRect.array.slice(8));
  assert.notDeepEqual(attr.atlasRect.array.slice(0,4),attr.atlasRect.array.slice(4,8));
  const shader={...T.ShaderLib.standard};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader,/vMapUv=atlasRect/);
  assert.match(shader.fragmentShader,/diffuseColor.rgb\*vPanelGlow/);
  assert.equal(group.flush(),undefined);
});

import {waitForWarmFrame} from "../src/warmFrame.js";

test("auto holds the current lighting pipeline during a drive; changes only in the garage",()=>{
  const tier=adaptiveQuality("medium","medium");
  for(let i=0;i<65;i++)assert.equal(tier.sample(40,true),null);
  assert.equal(tier.enterGarage(),false);
  for(let i=0;i<130;i++)assert.equal(tier.sample(40,true),null);
  assert.equal(tier.tier,"medium");
  assert.equal(tier.enterGarage(),true);
  assert.equal(tier.tier,"low");
  assert.equal(tier.enterGarage(),false);
  for(let i=0;i<800;i++)tier.sample(10,true);
  assert.equal(tier.tier,"low");
  assert.equal(tier.enterGarage(),true);
  assert.equal(tier.tier,"medium");
});
test("isolated stutters and an explicit reset do not queue an automatic downgrade",()=>{
  const a=adaptiveQuality("medium","medium");
  for(let i=0;i<65;i++)a.sample(40,true);
  for(let i=0;i<260;i++)a.sample(10,true);
  assert.equal(a.enterGarage(),false);
  for(let i=0;i<130;i++)a.sample(40,true);
  a.reset("medium");
  assert.equal(a.enterGarage(),false);
  assert.equal(a.tier,"medium");
});
test("warm-up only polls the GPU asynchronously and cancels obsolete car loads",async()=>{
  let polls=0,frames=0,deletes=0;
  const gl={TIMEOUT_EXPIRED:1,isContextLost:()=>false,fenceSync:()=>({}),flush(){},
    clientWaitSync(sync,flags,timeout){assert.equal(timeout,0);return ++polls===1?1:2;},deleteSync(){deletes++;}};
  await waitForWarmFrame(gl,()=>false,async()=>frames++);
  assert.deepEqual([frames,polls,deletes],[2,2,1]);
  await waitForWarmFrame(gl,()=>frames>2,async()=>frames++);
  assert.deepEqual([frames,polls,deletes],[3,2,2]);
  await waitForWarmFrame({...gl,isContextLost:()=>true},()=>false,async()=>frames++);
  assert.deepEqual([frames,polls,deletes],[3,2,2]);
});

test("Auto cancels a queued downgrade on recovery; frame samples cannot cross maps",()=>{
  const tier=adaptiveQuality("medium","medium");
  for(let i=0;i<130;i++)tier.sample(40,true);
  for(let i=0;i<260;i++)tier.sample(10,true);
  assert.equal(tier.enterGarage(),false);
  assert.equal(tier.tier,"medium");
  for(let i=0;i<130;i++)tier.sample(40,true);
  tier.reset("high");
  assert.equal(tier.enterGarage(),false);
  assert.equal(tier.tier,"medium");
});
