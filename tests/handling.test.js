import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { createVehicleState, stepVehicle } from "../src/physics.js";
import { carContact, columnContact } from "../src/contact.js";
import { stock, shift } from "../src/drivetrain.js";
import { readPad } from "../src/controls.js";
import { boostTarget } from "../src/powertrains.js";

const spawn = { x: 0, z: 0, yaw: 0 };
const make = id => createVehicleState(CARS.find(c => c.id === id), spawn);
const road = { constrain: () => ({ crashed: false, onRoad: true }) };
function run(s, frames, options = {}, world = road) {
  const keys = { steer: 0, throttle: 1, ...options };
  for (let i = 0; i < frames; i++) stepVehicle(s, keys, 1 / 120, world);
  return s;
}

test("all cars link a left and right drift without another handbrake pull", () => {
  for (const car of CARS) {
    const s = run(make(car.id), 168);
    run(s, 30, { steer: 1, handbrake: true });
    assert.ok(s.slip > 0.28);
    run(s, 85, { steer: -1 });
    assert.ok(s.slip < -0.28 && s.speed > 8, car.name);
  }
});

test("clutch kick takes time, cannot be held for repeat kicks or add straight speed", () => {
  const s = run(make("kaze"), 120);
  const control = run({ ...s }, 38);
  const kick = run({ ...s }, 8, { kick: true });
  assert.equal(kick.clutch, 0);
  assert.ok(kick.rpm > s.rpm);
  run(kick, 30, { kick: true });
  assert.ok(kick.speed < control.speed);
  run(kick, 70, { kick: true });
  assert.equal(kick.kickTime, 0);
  const withKick = run({ ...s }, 40, { kick: true, steer: 1 });
  const without = run({ ...s }, 40, { steer: 1 });
  assert.ok(withKick.slip > without.slip);
});

test("active RX-7 second turbo and S15 single turbo respond differently", () => {
  const rx = make("rx7"), s15 = make("s15");
  assert.ok(boostTarget(rx.spec.drive, 4600, 1) < boostTarget(rx.spec.drive, 6700, 1));
  assert.equal(boostTarget(s15.spec.drive, 5200, 1), boostTarget(s15.spec.drive, 6700, 1));
  for(const s of [rx,s15]){
    const high=run(s, 200).boost;
    assert.ok(high>0);
    assert.ok(run(s,40,{throttle:0}).boost<high);
  }
  assert.equal(run(make("kaze"), 140).boost, 0);
});

test("KAZE blips on downshift, AOYAMA couples through engine braking", () => {
  for (const id of ["kaze", "aoyama"]) {
    const s = make(id);
    Object.assign(s, { gear: 2, vz: 12, rpm: 3800 });
    shift(s, -1);
    const input = { tune: { ...stock, manual: true }, throttle: 0 };
    run(s, 6, input);
    assert.equal(s.blip, id === "kaze");
    if (id === "aoyama") assert.ok(run(s, 9, input).syncDrag > 0);
  }
});

test("grade changes speed and pitch without rolling a parked car", () => {
  const coast = (gradeZ, speed = 15) => run({ ...make("kaze"), vz: speed }, 60,
    { throttle: 0 }, { constrain: () => ({ gradeZ }) });
  assert.ok(coast(0.2).speed < coast(0).speed && coast(0).speed < coast(-0.2).speed);
  assert.ok(coast(0.2).roadPitch < 0 && coast(-0.2).roadPitch > 0);
  assert.equal(coast(-0.2, 0).speed, 0);
});

test("bumper contacts a column before the car centre and side contact preserves speed", () => {
  const s = { ...make("kaze"), vz: 20 };
  assert.equal(columnContact(s, { x: 0, z: 2.2, half: 0.4 }), 20);
  assert.ok(s.vz < 0);
  const other = { ...make("aoyama"), x: 1.65, speed: 20 };
  const us = { ...make("kaze"), vz: 20 };
  assert.equal(carContact(us, other), 0);
  assert.ok(us.x < 0 && us.vz === 20);
});

test("standard gamepad has stick and trigger deadzones and proportional pedals", () => {
  const pad = { mapping: "standard", axes: [0.09], buttons: Array.from({length: 8}, () => ({value: 0.03})) };
  assert.equal(Math.abs(readPad(pad).steer) + readPad(pad).brake, 0);
  pad.axes[0] = -1;
  pad.buttons[7].value = 0.525;
  assert.equal(readPad(pad).steer, 1);
  assert.ok(Math.abs(readPad(pad).throttle - 0.5) < 1e-6);
  const s = run(make("rx7"), 140);
  assert.ok(run({ ...s }, 30, { brake: 0.4 }).speed > run({ ...s }, 30, { brake: 1 }).speed);
});

import { createCoach } from "../src/coach.js";
test("parking coach requires a powered arc and a sustained opposite slide",()=>{
  for(const hz of [30,60,120]){
    const coach=createCoach();
    const run=(angle,seconds,throttle=1)=>{
      for(let i=0;i<seconds*hz;i++)coach.step({speed:15,slip:angle,throttle},1/hz,false);
    };
    run(.5,.3,0);
    assert.equal(coach.view()[0],"Удержи газом");
    coach.step({speed:15,slip:.5},1/hz,true);
    assert.equal(coach.view()[0],"Вход в занос");
    run(.5,.8);
    assert.equal(coach.view()[0],"Смени сторону");
    run(0,1.4);
    assert.equal(coach.view()[0],"Вход в занос");
    run(.5,.8);run(0,.15);run(-.5,.4);
    assert.deepEqual(coach.view(),["Связка готова","54 → 54 км/ч","Средний угол 29°"]);
  }
});

import { fullSlipAngle, tireLateralForce, resolveHandling } from "../src/realisticHandling.js";

const free={kind:"parking",constrain:()=>({crashed:false,onRoad:true})};
function experiment(speed,holding,steer=1,hand=true,mode="realistic",gas=0){
  const s=make("kaze");
  s.vz=speed;s.speed=Math.abs(speed);
  let peak=0,atHalf,firstFastTurn;
  for(let i=0;i<360;i++){
    const on=i<Math.round(holding*120);
    const input={handling:mode,steer:on?steer:0,handbrake:on&&hand,throttle:gas,tune:{...stock,esp:false}};
    stepVehicle(s,input,1/120,free);
    assert.ok([s.x,s.z,s.yaw,s.vx,s.vz,s.slip].every(Number.isFinite));
    peak=Math.max(peak,Math.abs(s.yaw));
    if(!atHalf&&Math.abs(s.yaw)>=Math.PI*.98)atHalf=s.speed;
    if(!firstFastTurn&&Math.abs(s.yaw)>.12)firstFastTurn=i;
  }
  return {s,peak,atHalf};
}
test("optional realistic handling can rotate past 180 degrees without scripted angle alignment",()=>{
  const classic=experiment(16,2.5,1,true,"classic");
  const actual=experiment(16,2.5);
  assert.ok(classic.peak<Math.PI/2);
  assert.ok(actual.peak>Math.PI*.98);
  assert.ok(actual.atHalf>1);
});
test("a light input remains a small correction instead of automatically starting a drift",()=>{
  const res=experiment(15,.3,.16,false,"realistic",.4);
  assert.ok(res.peak<.35);
  const straight=experiment(0,3,0,false,"realistic",1);
  assert.ok(straight.s.speed>10);
  assert.ok(Math.abs(straight.s.yaw)<.001);
});
test("physical tire response dissipates contact slip, rear lock reduces lateral force",()=>{
  for(const scrub of [-12,-2,.1,2,12]){
    const f=tireLateralForce(scrub,-8,5,7,0);
    assert.ok(f*scrub<=0);
    assert.ok(Math.abs(tireLateralForce(scrub,-8,5,7,.95))<Math.abs(f));
  }
  assert.ok(Math.abs(fullSlipAngle(-7,0))>3);
  assert.ok(Math.abs(fullSlipAngle(8,0))<.001);
});
test("realistic mode is confined to local solo sessions",()=>{
  assert.equal(resolveHandling("realistic","solo",false),"realistic");
  assert.equal(resolveHandling("realistic","friends",false),"classic");
  assert.equal(resolveHandling("realistic","solo",true),"classic");
  assert.equal(resolveHandling("classic","solo",false),"classic");
});

test("Sport has a quicker initial steering response than Realistic without scripted rotation",()=>{
  function step(mode){
    const s=make("kaze");
    s.vz=15;s.speed=15;
    for(let i=0;i<18;i++)stepVehicle(s,{steer:.3,throttle:.3,tune:{...stock,esp:false},handling:mode},1/120,free);
    return s;
  }
  const real=step("realistic"),sport=step("sport");
  assert.ok(Math.abs(sport.steerVisual)>Math.abs(real.steerVisual)*1.05);
  assert.ok(Math.abs(sport.yawRate)>Math.abs(real.yawRate)*1.05);
  assert.ok(Math.abs(sport.yaw)<.3);
});
test("Sport is stable under modest corrections across cars, yet can turn around",()=>{
  for(const car of CARS){
    const s=make(car.id);s.vz=15;s.speed=15;
    for(let i=0;i<300;i++){
      stepVehicle(s,{handling:"sport",steer:i<36?.16:0,throttle:.4,tune:{...stock,esp:false}},1/120,free);
      assert.ok([s.x,s.z,s.yaw,s.speed,s.slip].every(Number.isFinite),car.id);
    }
    assert.ok(Math.abs(s.yaw)<.8,car.id+" small input should not spin");
  }
  const spin=experiment(22,1.5,1,true,"sport");
  assert.ok(spin.peak>Math.PI*.98);
  assert.ok(spin.atHalf>1);
  assert.equal(resolveHandling("sport","solo",false),"sport");
  assert.equal(resolveHandling("sport","friends",false),"classic");
  assert.equal(resolveHandling("sport","solo",true),"classic");
});

test("Sport keyboard counter taps sustain a drift without forcing its direction",()=>{
  function arc(digital,gas=.72,pattern=t=>t%.32<.12?-1:0){
    const s=make("kaze"),v=20,initial=.48;
    s.vx=-v*Math.sin(initial);s.vz=v*Math.cos(initial);
    s.speed=v;s.slip=initial;s.yawRate=.6;s.throttle=gas;s.rearSpin=.4;
    let valid=0,minAngle=Infinity,maxAngle=0;
    for(let i=0;i<360;i++){
      stepVehicle(s,{handling:"sport",steer:pattern(i/120,s),digitalSteer:digital,
        throttle:gas,tune:{...stock,esp:false}},1/120,free);
      if(s.slip>.16&&s.slip<1.15&&s.speed>8)valid++;
      minAngle=Math.min(minAngle,s.slip);
      maxAngle=Math.max(maxAngle,s.slip);
    }
    return {s,valid,minAngle,maxAngle};
  }
  const quick=arc(true);
  const old=arc(false);
  assert.ok(quick.valid>=350&&quick.minAngle>.16&&quick.maxAngle<1.15);
  assert.ok(quick.valid>old.valid+100);
  assert.ok(quick.s.speed>12);
  const held=arc(true,.72,()=>-1);
  assert.ok(held.s.slip<-.16,"held full countersteer still allows an overcorrection");
});

test("Sport keyboard shaping does not intervene in drift entry or reverse motion",()=>{
  for(const speed of [16,-7]){
    const a=make("kaze"),b=make("kaze");
    for(const s of [a,b]){s.vz=speed;s.speed=Math.abs(speed);}
    for(let i=0;i<80;i++){
      const input={handling:"sport",steer:1,throttle:0,handbrake:speed>0,tune:{...stock,esp:false}};
      stepVehicle(a,{...input,digitalSteer:true},1/120,free);
      stepVehicle(b,{...input,digitalSteer:false},1/120,free);
    }
    assert.equal(a.yaw,b.yaw);
    assert.equal(a.speed,b.speed);
  }
});

test("optional sport drift aid damps angle changes instead of starting a drift",()=>{
  function arc(assist,gas=.72,hand=false,initial=.48,headingType="sport"){
    const s=make("kaze"),v=20;
    s.vx=-v*Math.sin(initial);s.vz=v*Math.cos(initial);
    s.speed=v;s.slip=initial;s.yawRate=initial?.6:0;s.throttle=gas;s.rearSpin=initial?.4:0;
    let valid=0,peak=0,maxAid=0;
    for(let i=0;i<360;i++){
      const input={handling:headingType,steer:0,digitalSteer:true,throttle:gas,handbrake:hand,driftAssist:assist,tune:{...stock,esp:false}};
      stepVehicle(s,input,1/120,free);
      const a=Math.abs(s.slip);peak=Math.max(peak,a);
      if(a>.16&&a<1.15&&s.speed>8)valid++;
      maxAid=Math.max(maxAid,Math.abs(s.sportAssistCorrection||0));
    }
    return {s,valid,peak,maxAid};
  }
  const old=arc(0),assisted=arc(.85);
  assert.ok(assisted.valid>=350);
  assert.ok(assisted.peak<.85&&assisted.peak<old.peak*.8);
  assert.ok(assisted.maxAid>0);
  assert.ok(assisted.s.speed>12);
  const a=arc(.85,.72,false,0),b=arc(0,.72,false,0);
  assert.equal(a.s.yaw,b.s.yaw);
  assert.equal(a.s.speed,b.s.speed);
  assert.equal(a.maxAid,0);
  const brake=arc(.85,0,true), coast=arc(.85,0);
  assert.equal(brake.maxAid,0);
  assert.equal(coast.maxAid,0);
  const real=arc(.85,.72,false,.48,"realistic");
  const comparator=arc(0,.72,false,.48,"realistic");
  assert.equal(real.s.yaw,comparator.s.yaw);
});
