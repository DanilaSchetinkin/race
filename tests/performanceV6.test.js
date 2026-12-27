import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFrames,perfSessionKey } from "../src/performanceV6.js";
import * as T from "three";
import { roadsideBatch, preparePassVisibility } from "../src/passVisibility.js";

test("roadside visibility keeps shadow casters, matching colours and the full source for reverse views",()=>{
  const mesh = new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),4);
  mesh.castShadow = true;
  for(let i=0;i<4;i++){
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(i*10,0,0));
    mesh.setColorAt(i,new T.Color(i/4,0,0));
  }
  const update=roadsideBatch(mesh);
  const near=x=>new T.Sphere(new T.Vector3(x,0,0),1);
  const eye=new T.Vector3();
  update(near(10),eye,near(30));
  assert.equal(mesh.count,2);
  mesh.onBeforeShadow();
  assert.equal(mesh.count,1);
  assert.equal(mesh.instanceMatrix.array[12],30);
  assert.equal(mesh.instanceColor.array[0],.75);
  mesh.onAfterShadow();
  assert.equal(mesh.count,2);
  assert.equal(mesh.instanceMatrix.array[28],10);
  assert.equal(mesh.instanceColor.array[3],.25);
  const version=mesh.instanceMatrix.version;
  update(near(10),eye,near(30));
  assert.equal(mesh.instanceMatrix.version,version);
  update(near(-20),eye,null);
  assert.equal(mesh.count,0);
  update(near(20),eye,null);
  assert.equal(mesh.count,1);
  assert.equal(mesh.instanceMatrix.array[12],20);
  assert.equal(mesh.instanceColor.array[0],.5);
});

test("pass lamps have a fixed shader budget and switching maps releases the render hook",()=>{
  const scene=new T.Scene(), moon=new T.DirectionalLight(), camera=new T.PerspectiveCamera();
  const lamps=Array.from({length:12},(_,i)=>{
    const light=new T.SpotLight(0xffffff,180);
    light.position.x=i*20;
    return light;
  });
  scene.add(moon,...lamps);
  const previous=scene.onBeforeRender;
  preparePassVisibility(scene,moon,lamps);
  for(const enabled of [false,true]){
    for(const x of [0,220]){
      camera.position.x=x;
      camera.updateMatrixWorld();
      scene.onBeforeRender({shadowMap:{enabled}},scene,camera);
      assert.equal(lamps.filter(l=>l.visible).length,enabled?6:4);
      assert.equal(lamps[x/20].intensity,180);
      assert.equal(lamps[x/20].visible,true);
    }
  }
  scene.remove(moon);
  assert.equal(scene.onBeforeRender,previous);
});
test("frame diagnostics use elapsed frame time and explicit percentile ranks",()=>{
 const frames=Array.from({length:100},(_,i)=>({ms:i>=95?35:10,cpu:5,gpu:i%2?7:null,calls:100,triangles:500000}));
 const p=summarizeFrames(frames);
 assert.equal(p.frames,100);assert.equal(p.frameMs,11.25);assert.equal(p.p95Ms,10);assert.equal(p.p99Ms,35);
 assert.equal(p.onePercentLowFps,1000/35);assert.equal(p.longFrames,5);assert.equal(p.gpuMs,7);assert.equal(p.drawCalls,100);
});
test("different maps, quality, cabin and weather never mix diagnostics",()=>{
 const a={map:"touge",quality:"high",car:"s15",camera:0,wet:true,playing:true};
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,camera:3}));
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,quality:"medium"}));
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,wet:false}));
 assert.equal(summarizeFrames([]).fps,null);
});
