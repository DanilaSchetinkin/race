import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {planarBudget,localRoadPlane,reflectedCamera,roadPlanarUniforms,syncPlanarRoad,injectPlanarRoad,createPlanarRoadReflection} from '../src/planarRoad.js';
const v=(x,y,z)=>new T.Vector3(x,y,z);
test('planar reflection budgets are capped in portrait and landscape and low mobile refresh is intentionally limited',()=>{
 for(const a of [.45,1.77,3])for(const q of ['low','medium','high']){
   const p=planarBudget(q,a,true),d=planarBudget(q,a,false);
   assert.ok(p.width*p.height<=320*320);assert.ok(d.width*d.height<=640*640);
   assert.ok(p.interval>=210);assert.ok(p.width>=48&&p.height>=48);
   assert.ok(Math.max(p.width,p.height)<Math.max(d.width,d.height));
 }
 assert.equal(planarBudget('low',2,true).interval,500);
});
test('plane follows actual local road grade and elevation, not global zero or the other bridge level',()=>{
 const samples=[{point:v(0,7,0)},{point:v(0,8,10)}];
 const world={roadHalf:8,samples,nearest:(x,z,y)=>{assert.equal(y,7.5);return {index:0,dist:1,sample:{point:v(0,7.5,5)}}}};
 const p=localRoadPlane(world,{x:1,y:7.5,z:5});
 assert.ok(Math.abs(p.distanceToPoint(v(0,7.543,5)))<1e-8);
 assert.ok(Math.abs(p.distanceToPoint(v(0,8.043,10)))<1e-8);
 assert.ok(p.distanceToPoint(v(0,0,5))<-7);
});
test('mirror camera reflects actual eye and direction and oblique plane clips below road',()=>{
 const original=new T.PerspectiveCamera(60,1.7,.1,2000),mirror=new T.PerspectiveCamera(),mat=new T.Matrix4();
 original.position.set(0,3,7);original.lookAt(0,0,0);original.updateMatrixWorld(true);
 const plane=new T.Plane(v(0,1,0),0);
 assert.equal(reflectedCamera(original,mirror,plane,120,mat),true);
 assert.ok(mirror.position.distanceTo(v(0,-3,7))<1e-8);
 assert.ok(mirror.getWorldDirection(v(0,0,0)).distanceTo(original.getWorldDirection(v(0,0,0)).reflect(plane.normal))<1e-8);
 const vp=new T.Matrix4().multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
 const clip=p=>{const c=new T.Vector4(...p.toArray(),1).applyMatrix4(vp);return c.z/c.w};
 assert.ok(clip(v(0,-1,0))<-1);
 assert.ok(clip(v(0,1,0))>-1);
 original.position.y=-1;original.updateMatrixWorld(true);
 assert.equal(reflectedCamera(original,mirror,plane,120,mat),false);
});
test('oblique reflection works above raised deck and keeps source camera projection unchanged',()=>{
 const original=new T.PerspectiveCamera(70,.55,.09,2000),mirror=new T.PerspectiveCamera(),mat=new T.Matrix4();
 original.position.set(1,14,9);original.lookAt(0,10,0);original.updateMatrixWorld(true);
 const before=original.projectionMatrix.clone();
 const plane=new T.Plane(v(0,1,0),-10);
 assert.ok(reflectedCamera(original,mirror,plane,90,mat));assert.ok(mirror.position.distanceTo(v(1,6,9))<1e-8);
 assert.ok(original.projectionMatrix.equals(before));
});
test('only main viewing camera samples map, and wet shader protects markings and rejects off-plane pixels',()=>{
 const a={},b={},scene={userData:{planarCamera:a,planarStrength:.7}};
 syncPlanarRoad(scene,a);assert.equal(roadPlanarUniforms.roadPlanarStrength.value,.7);
 syncPlanarRoad(scene,b);assert.equal(roadPlanarUniforms.roadPlanarStrength.value,0);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'void main(){}'};injectPlanarRoad(shader);
 assert.ok(shader.uniforms.tRoadPlanar);assert.match(shader.fragmentShader,/coverage\*=1\.-\.91\*clamp\(paint/);
 assert.match(shader.fragmentShader,/smoothstep\(\.10,\.48,planeError\)/);
 assert.match(shader.fragmentShader,/if\(roadPlanarStrength<\.002\|\|water<\.01\)/);
});

function fixture(){
 const scene=new T.Scene(),road=new T.Mesh(new T.PlaneGeometry(10,20),new T.MeshStandardMaterial());road.name='wangan-asphalt';scene.add(road);
 const cam=new T.PerspectiveCamera(60,2,.1,2000);cam.position.set(0,3,-7);cam.lookAt(0,0,0);cam.updateMatrixWorld(true);
 let count=0,current=null;
 const renderer={
 extensions:{has:()=>false},shadowMap:{autoUpdate:true,needsUpdate:true},xr:{enabled:true},
 getRenderTarget:()=>current,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,
 getViewport:(v)=>v.set(0,0,800,400),getScissor:(v)=>v.set(0,0,800,400),getScissorTest:()=>true,
 setRenderTarget:(t)=>{current=t},setScissorTest:()=>{},setViewport:()=>{},setScissor:()=>{},clear:()=>{},
 render:()=>{count++;assert.equal(road.visible,false);assert.equal(renderer.shadowMap.needsUpdate,false);assert.equal(renderer.xr.enabled,false);}
 };
 const world={kind:'wangan',roadHalf:8,samples:[{point:v(0,0,-10)},{point:v(0,0,20)}],
 nearest:(x,z,y)=>({index:0,dist:Math.abs(x),sample:{point:v(0,0,z)}})};
 return {scene,road,cam,renderer,world,get count(){return count}};
}
test('controller captures at most once per 500ms on mobile, restores state, and skips dry/parking',()=>{
 const f=fixture(),capture=createPlanarRoadReflection(f.renderer,f.scene,true),s={x:0,y:0,z:0};
 assert.equal(capture(f.world,s,f.cam,0,'low',0),0);assert.equal(f.count,0);
 assert.equal(capture(f.world,s,f.cam,10,'low',1),1);assert.equal(f.count,1);
 assert.equal(f.road.visible,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);assert.equal(f.renderer.xr.enabled,true);
 capture(f.world,s,f.cam,100,'low',1);capture(f.world,s,f.cam,490,'low',1);assert.equal(f.count,1);
 capture(f.world,s,f.cam,510,'low',1);assert.equal(f.count,2);
 assert.equal(capture({...f.world,kind:'parking'},s,f.cam,600,'low',1),0);assert.equal(f.count,2);
 capture.dispose();
});
test('failed reflection render is reversible, leaves road and shadow flags intact, and returns fallback',()=>{
 const f=fixture(),capture=createPlanarRoadReflection(f.renderer,f.scene,true);
 const warn=console.warn;let warnings=0;console.warn=()=>warnings++;
 try{
 f.renderer.render=()=>{throw new Error('test capture failure')};
 assert.equal(capture(f.world,{x:0,y:0,z:0},f.cam,0,'low',1),0);
 assert.equal(f.road.visible,true);assert.equal(f.renderer.xr.enabled,true);assert.equal(f.renderer.shadowMap.needsUpdate,true);
 assert.equal(warnings,1);assert.equal(capture.stats().captures,0);
 }finally{console.warn=warn;capture.dispose();}
});
