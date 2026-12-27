import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { createRain } from '../src/rain.js';
import { createContactAO } from '../src/contactAO.js';
import { applyWeatherLook, MAP_LOOK } from '../src/renderSettings.js';

function caseWorld() {
  const scene=new T.Scene();scene.fog=new T.Fog(MAP_LOOK.touge.fogColor,33,225);
  const camera=new T.PerspectiveCamera();camera.position.set(0,2,0);camera.updateMatrixWorld(true);
  const samples=Array.from({length:32},(_,i)=>{
    const a=i/32*Math.PI*2;
    return {point:new T.Vector3(30*Math.sin(a),.8*Math.sin(a*2),30*Math.cos(a)),
      tangent:new T.Vector3(Math.cos(a),0,-Math.sin(a)),normal:new T.Vector3(Math.sin(a),0,Math.cos(a))};
  });
  const world={kind:'touge',samples,roadHalf:5,nearest:()=>({index:2,dist:1,sample:samples[2]})};
  return {scene,camera,world};
}

test('humid fog eases in/out and does not tint other maps',()=>{
  const {scene,world}=caseWorld();
  for(let i=0;i<180;i++)applyWeatherLook(scene,world,true,1/60);
  assert.ok(scene.fog.far<170&&scene.fog.near<26);
  assert.equal(scene.userData.exteriorWet,true);
  for(let i=0;i<180;i++)applyWeatherLook(scene,world,false,1/60);
  assert.ok(scene.fog.far>223&&scene.fog.near>32);
  assert.equal(scene.userData.exteriorWet,false);
  scene.fog=new T.Fog(MAP_LOOK.parking.fogColor,38,238);
  applyWeatherLook(scene,{kind:'parking'},true,1/60);
  assert.equal(scene.fog.near,38);assert.equal(scene.fog.far,238);
  assert.equal(scene.fog.color.getHex(),MAP_LOOK.parking.fogColor);
  assert.equal(scene.userData.exteriorWet,false);
});

test('rain preserves wetness in low quality and finite geometry during reverse/teleport',()=>{
  const {scene,camera,world}=caseWorld();
  const rain=createRain(scene),road=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial());road.name='touge-asphalt';scene.add(road);
  const streaks=scene.getObjectByName('World rain streaks'),rings=scene.getObjectByName('Rain impacts on road');
  for(let i=0;i<40;i++)rain(true,camera,1/60,50,false,world);
  assert.equal(road.material.userData.wet,true);assert.equal(scene.userData.exteriorWet,true);
  assert.equal(streaks.visible,false);assert.equal(rings.visible,false);
  for(let i=0;i<45;i++)rain(true,camera,1/60,50,true,world);
  assert.ok(streaks.visible&&rings.visible);
  camera.position.set(110,2,120);camera.updateMatrixWorld(true);rain(true,camera,.2,-12,true,world);
  for(const node of [streaks,rings])for(const attr of ['position','color'])assert.ok(node.geometry.attributes[attr].array.every(Number.isFinite));
  rain(false,camera,1/60,0,true,world);
  assert.equal(scene.userData.exteriorWet,false);assert.equal(road.material.userData.wet,false);
  assert.equal(streaks.visible,false);assert.equal(rings.visible,false);
});

test('wet reflection ribbon follows the curved road rather than the tangent',()=>{
  const {camera,world}=caseWorld();const ao=createContactAO(camera);ao.enabled=true;
  ao.setRoad(world,{x:0,z:30,y:0},true);
  const points=ao.uniforms.roadPoints.value;
  assert.equal(points.length,9);assert.ok(points.every(p=>[p.x,p.y,p.z,p.w].every(Number.isFinite)));
  assert.ok(points.every((p,i)=>i===0||p.w>points[i-1].w));
  // The anchors cannot all lie on the centre tangent; the loop bends.
  const center=points[4],t=world.samples[2].tangent;
  assert.ok(points.some(p=>Math.abs((p.x-center.x)*t.z-(p.z-center.z)*t.x)>1));
  assert.equal(ao.uniforms.reflectionWet.value,1);
  ao.setRoad(world,{x:0,z:30,y:0},false);assert.equal(ao.uniforms.reflectionWet.value,0);
});

test('night shadow clipmap preserves moon direction and sets stable quality footprint',async()=>{
  const {updateNightShadows}=await import('../src/renderSettings.js');
  const {scene,camera}=caseWorld();
  const moon=new T.DirectionalLight(0xffe6ce,.5);moon.castShadow=true;moon.position.set(-30,60,25);
  moon.target.position.set(13,2,6);scene.add(moon,moon.target);
  const old=moon.position.clone().sub(moon.target.position).normalize();
  const state={x:22,z:17,y:2};
  updateNightShadows(scene,camera,state,'high');
  const sh=moon.shadow;
  assert.equal(sh.mapSize.x,2048);assert.equal(sh.camera.left,-39);assert.equal(sh.camera.right,39);
  assert.ok(old.distanceTo(moon.position.clone().sub(moon.target.position).normalize())<1.e-10);
  const first=moon.target.position.clone(),up=new T.Vector3(0,1,0),right=up.clone().cross(old).normalize();
  // A sub-texel shift transverse to the source stays snapped to the same grid.
  updateNightShadows(scene,camera,state,'high');
  assert.ok(first.distanceTo(moon.target.position)<1.e-9);
  const texel=78/2048;
  assert.ok(Math.abs(first.dot(right)/texel-Math.round(first.dot(right)/texel))<1.e-8);
  assert.deepEqual(state,{x:22,z:17,y:2});
  updateNightShadows(scene,camera,null,'medium');
  assert.equal(sh.mapSize.x,1024);assert.equal(sh.camera.left,-45);
  assert.ok(old.distanceTo(moon.position.clone().sub(moon.target.position).normalize())<1.e-10);
});

test('screen contacts and wet reflections use bounded medium-tier work and eased water coverage',()=>{
  const {camera,world}=caseWorld(),ao=createContactAO(camera);
  ao.setQuality('medium');assert.equal(ao.uniforms.aoTaps.value,4);assert.equal(ao.uniforms.reflectionSteps.value,8);
  ao.setRoad(world,{x:0,y:0,z:30},true,.37);assert.equal(ao.uniforms.reflectionWet.value,.37);
  ao.setRoad(world,{x:0,y:0,z:30},false,.15);assert.equal(ao.uniforms.reflectionWet.value,.15);
  ao.setQuality('high');assert.equal(ao.uniforms.aoTaps.value,8);assert.equal(ao.uniforms.reflectionSteps.value,16);
});
