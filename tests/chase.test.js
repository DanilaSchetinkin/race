import test from "node:test";
import assert from "node:assert/strict";
import { heading, createChase, columnLimit } from "../src/chase.js";
const gap = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));

test("heading has no speed switch or reverse flip",()=>{
  const moving = speed => heading({yaw:0,vx:speed*.6,vz:speed*.8});
  assert.ok(gap(moving(4.999),moving(5.001))<.001);
  assert.equal(heading({yaw:0,vx:.01,vz:-10}),0);
});
test("camera takes the short arc and filters steering at 30, 60 and 120 Hz",()=>{
  for (const mode of [0,1,2]) {
    const end=[];
    for (const hz of [30,60,120]) {
      const cam=createChase();
      const s={yaw:3.13,speed:20};
      cam.reset(s);
      s.yaw=-2.5;
      let prev=3.13;
      for(let i=0;i<hz;i++){
        const frame=cam.step(s,1/hz,mode,{back:7});
        assert.ok(gap(frame.yaw,prev)<=3.4/hz+1e-8);
        assert.ok(gap(frame.yaw,s.yaw)<=gap(prev,s.yaw)+1e-8);
        prev=frame.yaw;
      }
      assert.ok(gap(prev,s.yaw)<.002);
      end.push(prev);
    }
    assert.ok(Math.max(...end)-Math.min(...end)<.002);
  }
});
test("column clearance varies continuously on a lateral pass",()=>{
  const pillars=[{x:0,z:4,half:.35}];
  let prev=8;
  for(let i=-300;i<=300;i++){
    const d=columnLimit(pillars,i/100,0,0,1,8);
    assert.ok(Math.abs(d-prev)<.07);
    if(i===0) assert.ok(d<3.6);
    prev=d;
  }
  assert.equal(prev,8);
});

import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { createVehicleState, stepVehicle } from "../src/physics.js";

test("linked drifts damp sudden direction changes in all four active cars", () => {
  const track = { constrain: () => ({ crashed: false, onRoad: true }) };
  for (const spec of CARS) {
    const s = createVehicleState(spec,{x:0,z:0,yaw:0});
    const chase = createChase();
    chase.reset(s);
    let last = 0, lastRaw = 0, peak = 0, rawPeak = 0;
    for(let i=0;i<320;i++) {
      const steer = i<168 ? 0 : i<198 ? 1 : -1;
      stepVehicle(s,{steer,throttle:1,handbrake:steer===1},1/120,track);
      if(i%2!==1) continue;
      const frame = chase.step(s,1/60,0,{back:7.65});
      const raw = Math.atan2(s.vx,s.vz);
      peak = Math.max(peak,gap(frame.yaw,last));
      rawPeak = Math.max(rawPeak,gap(raw,lastRaw));
      last = frame.yaw;
      lastRaw = raw;
    }
    assert.ok(peak>0 && peak<=3.4/60+1e-8, spec.name);
    console.log(spec.name,"peak degrees/frame travel vs camera", (rawPeak*180/Math.PI).toFixed(2), (peak*180/Math.PI).toFixed(2));
  }
});

import { Object3D, PerspectiveCamera, Vector3 } from "three";
import { DRIVER, createDriverView, nextCamera } from "../src/driverView.js";

test("C cycles through the driver seat and every chase distance",()=>{
  let mode=0;
  for (const expected of [DRIVER,1,2,0]) {
    mode=nextCamera(mode,true);
    assert.equal(mode,expected);
  }
  assert.equal(nextCamera(0,false),1);
});

test("driver seat tracks chassis pitch and yaw without slipping or flipping in reverse",()=>{
  const rig = new Object3D(), camera = new PerspectiveCamera(60,16/9,.1,2000);
  const step = createDriverView();
  rig.position.set(132,12,-9);
  rig.rotation.set(.16,Math.PI-.001,.08,"YXZ");
  const state={yaw:rig.rotation.y,vx:0,vz:-10};
  step(camera,rig,state,0,true,false);
  const local=rig.worldToLocal(camera.position.clone());
  assert.ok(local.distanceTo(new Vector3(-.356,1.123,-.262))<1e-6);
  const initial=camera.quaternion.clone();
  step(camera,rig,{...state,vz:6},.1,false,false);
  assert.ok(camera.quaternion.angleTo(initial)<.002);
  assert.ok(camera.near<.1);
  step(camera,rig,state,.016,false,true);
  assert.ok(camera.quaternion.angleTo(initial)>3);
});

test("drift glance converges smoothly at different frame rates",()=>{
  const results=[];
  for(const hz of [30,60,120]){
    const rig=new Object3D(), camera=new PerspectiveCamera();
    const step=createDriverView();
    step(camera,rig,{yaw:0},0,true,false);
    const start=camera.quaternion.clone();
    for(let i=0;i<hz;i++){
      const before=camera.quaternion.clone();
      step(camera,rig,{yaw:0,vx:20,vz:10},1/hz,false,false);
      assert.ok(camera.quaternion.angleTo(before)<.04);
    }
    results.push(camera.quaternion.angleTo(start));
  }
  assert.ok(results[0]>.19 && results[0]<.22);
  assert.ok(Math.max(...results)-Math.min(...results)<1e-6);
});
