import test from "node:test";
import assert from "node:assert/strict";
import { CARS } from "../src/cars.js";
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

test("sequential and single turbo build pressure differently", () => {
  const rx = make("rx7"), guren = make("guren");
  assert.ok(boostTarget(rx.spec.drive, 4600, 1) < boostTarget(rx.spec.drive, 6700, 1));
  assert.ok(run(rx, 100).boost > run(guren, 100).boost);
  assert.equal(run(make("kaze"), 140).boost, 0);
  const peak = run(guren, 200).boost;
  assert.ok(run(guren, 40, { throttle: 0 }).boost < peak);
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

test("AWD engages in a slide, disengages on handbrake and pulls out earlier", () => {
  const angles = {};
  for (const id of ["kurogane", "kaze", "guren"]) {
    const s = run(make(id), 168);
    run(s, 30, { handbrake: true, steer: 1 });
    assert.equal(s.frontShare, 0);
    run(s, 78);
    assert.equal(s.frontShare > 0, id === "kurogane");
    angles[id] = s.slip;
  }
  assert.ok(angles.kurogane < angles.kaze && angles.kaze < angles.guren);
});

test("SORYU has a pronounced transient on lift-off", () => {
  const lift = id => run(run(make(id), 120), 12, { throttle: 0, steer: 1 }).lift;
  assert.ok(lift("soryu") > 3 * lift("aoyama"));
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
  const other = { ...make("kurogane"), x: 1.65, speed: 20 };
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
