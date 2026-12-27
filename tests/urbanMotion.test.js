import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene,Group,Object3D } from "three";
import { registerUrbanMotion,updateUrbanAtmosphere,railwayMotionAt } from "../src/urbanMotion.js";

test("commuter train uses the same bounded continuous reversible schedule",()=>{
  let last=railwayMotionAt(0).offset,low=last,high=last,speed=0;
  for(let i=1;i<=6400;i++){
    const t=i*.01,a=railwayMotionAt(t);
    assert.deepEqual(a,railwayMotionAt(t));
    assert(Math.abs(a.offset)<=44.00001);
    low=Math.min(low,a.offset);high=Math.max(high,a.offset);
    speed=Math.max(speed,Math.abs(a.offset-last)/.01);last=a.offset;
  }
  assert.equal(low,-44);assert.equal(high,44);assert(speed<10);
  assert.equal(railwayMotionAt(8).offset,44);
  assert.equal(railwayMotionAt(8.9).offset,44);
  assert.equal(railwayMotionAt(8).direction,-1);
});

test("urban motion updates by delta and releases animation after map removal",()=>{
  const scene=new Scene(),root=new Group(),child=new Object3D(),other=new Object3D();
  scene.add(root,other);root.add(child);
  let updates=0,elapsed=0,otherElapsed=0;
  registerUrbanMotion(scene,child,t=>{updates++;elapsed=t;});
  registerUrbanMotion(scene,other,t=>otherElapsed=t);
  for(let i=0;i<60;i++)updateUrbanAtmosphere(scene,1/60);
  assert(Math.abs(elapsed-1)<1e-10);
  assert.equal(updates,61);
  scene.remove(root);
  updateUrbanAtmosphere(scene,.15);
  assert.equal(updates,61);
  assert(Math.abs(otherElapsed-1.15)<1e-10);
  scene.remove(other);
  updateUrbanAtmosphere(scene,Infinity);
  assert(Math.abs(otherElapsed-1.15)<1e-10);
});
