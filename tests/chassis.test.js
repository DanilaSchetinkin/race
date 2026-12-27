import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { createVehicleState, stepVehicle, bounce } from "../src/physics.js";
import { createChain } from "../src/scoring.js";
import { createFx } from "../src/fx.js";
import { stock } from "../src/drivetrain.js";

const make = (spec = CARS[2]) => createVehicleState(spec, { x: 0, z: 0, yaw: 0 });
const road = { constrain: () => ({ crashed: false, onRoad: true }) };
function run(s, input, seconds) {
  for (let i=0;i<seconds*60;i++) stepVehicle(s,input,1/60,road);
  return s;
}

test("burnout spins driven wheels, heats and wears the rear pair, then cools", () => {
  for (const spec of CARS) {
    const s = run(make(spec), {throttle:1,brake:1}, 4);
    assert.equal(s.speed,0);
    const [front,,rear]=s.wheels;
    assert.ok(front.omega===0 && rear.omega>60);
    assert.ok(rear.temp > front.temp+60 && rear.wear>front.wear);
    const worn=rear.wear;
    run(s,{},6);
    assert.ok(s.wheels[2].temp < rear.temp && s.wheels[2].wear >= worn);
  }
});
test("ABS keeps the fronts rolling and TC blocks burnout", () => {
  const s = run(make(),{throttle:1,brake:1,tune:{...stock,tc:true}},1);
  assert.equal(s.burnout,false);
  const a = run(make(),{throttle:1},1.6);
  const b = {...a};
  run(a,{brake:1},.15);
  run(b,{brake:1,tune:{...stock,abs:false}},.15);
  assert.ok(a.wheels[0].omega>0 && b.wheels[0].omega===0);
});
test("wheel travel and loads differ under cornering, with per-car response", () => {
  const values = new Set();
  for(const spec of CARS){
    const s=run(make(spec),{throttle:1},1);
    run(s,{steer:1,throttle:1},.38);
    const [left,right]=s.wheels;
    assert.ok(left.load>right.load && left.travel>right.travel);
    values.add(left.travel.toFixed(5));
  }
  assert.equal(values.size, CARS.length);
});
test("offset impacts rotate in opposite directions and damage can be disabled", () => {
  const hit = (z,enabled=true) => {
    const s=make();
    s.vx=14;s.damageEnabled=enabled;
    bounce(s,1,0,1,z);
    return s;
  };
  assert.ok(hit(1).impactYaw*hit(-1).impactYaw<0);
  assert.equal(hit(0).impactYaw,0);
  assert.ok(hit(1).damage>0);
  assert.equal(hit(1,false).damage,0);
});
test("orbiting the same patch stops earning, leaving it restores points",()=>{
  for (const spec of CARS) {
    const s=make(spec), chain=createChain();
    let last=0;
    for(let i=0;i<600;i++){
      stepVehicle(s,{throttle:1,steer:1},1/60,road);
      const points=chain.update(s,1/60,false,0,false).points;
      if(i>=480)last+=points;
    }
    assert.equal(last,0,spec.name);
    assert.ok(chain.update({...s,x:s.x+140,speed:14,slip:.5},.1,false,0,false).points>0);
  }
});
test("both cars leave independent pairs of tyre tracks",()=>{
  globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
  const scene=new Scene(),fx=createFx(scene);
  delete globalThis.document;
  const cars=[-10,10].map(x=>({...make(),x,speed:12}));
  for(let n=0;n<62;n++){
    for(const s of cars){s.z+=s.speed/60;fx.emit(s,true,1/60);}
    fx.update(1/60);
  }
  const tracks=scene.children.find(m=>m.isInstancedMesh);
  assert.ok(tracks.visible);
  const counts=[0,0];
  for(let i=0;i<tracks.count;i++){
    const x=tracks.instanceMatrix.array[i*16+12];
    assert.ok(Math.abs(Math.abs(x)-10)<1.5);
    counts[Number(x>0)]++;
  }
  assert.deepEqual(counts,[60,60]);
});
