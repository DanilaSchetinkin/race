import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { createVehicleState, resetVehicle, stepVehicle, bounce } from "../src/physics.js";

const spawn = { x: 0, z: 0, yaw: 0 };
const road = { constrain: () => ({ crashed: false, onRoad: true }) };
const gas = { throttle: 1 };

function drive(s, seconds, controls, fps = 60) {
  const input = { steer: 0, ...controls };
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    stepVehicle(s, input, 1 / fps, road);
  }
  return s;
}

for (const car of CARS) {
  test(car.name + " brakes, pauses, reverses and steers backwards", () => {
    const s = drive(createVehicleState(car, spawn), 1, gas);
    assert.ok(s.vz > 10 && s.vz < 17 && s.x === 0);
    for (let i = 0; i < 120 && s.vz > 0; i++) drive(s, 1 / 60, { brake: 1 });
    drive(s, 0.15, { brake: 1 });
    assert.ok(s.speed === 0);
    drive(s, 4, { brake: 1 });
    assert.ok(s.vz < -6 && s.speed < 9 && s.slip === 0);
    drive(s, 0.25, { brake: 1, steer: 1 });
    assert.ok(s.yaw < 0 && s.slip === 0);
    resetVehicle(s, spawn);
    assert.deepEqual(s, createVehicleState(car, spawn));
    drive(s, 2, { ...gas, handbrake: true, steer: 1 });
    assert.ok(s.speed === 0 && s.yaw === 0);
  });

  test(car.name + " initiates, holds and catches a slide", () => {
    const s = drive(createVehicleState(car, spawn), 1, gas);
    const normal = drive({ ...s }, 0.25, { ...gas, steer: 1 });
    drive(s, 0.25, { ...gas, steer: 1, handbrake: true });
    assert.ok(s.slip > 0.28 && s.slip > normal.slip && s.speed < normal.speed);
    drive(s, 0.5, gas);
    assert.ok(s.slip > 0.28 && s.slip < 0.82);
    const caught = drive({ ...s }, 0.25, { ...gas, steer: -1 });
    assert.ok(Math.abs(caught.slip) < 0.2);
    drive(s, 1, {});
    assert.ok(Math.abs(s.slip) < 0.02);
  });

  test(car.name + " follows the same line at 30, 60 and 120 fps", () => {
    function run(fps) {
      const s = drive(createVehicleState(car, spawn), 1, gas, fps);
      drive(s, 0.5, { ...gas, steer: -1 }, fps);
      return drive(s, 1, gas, fps);
    }
    assert.deepEqual(run(30), run(60));
    assert.deepEqual(run(60), run(120));
  });
}

test("glancing wall contact preserves tangential speed", () => {
  const s = { vx: 2, vz: 33 };
  assert.equal(bounce(s, 1, 0), 2);
  assert.ok(s.vx < 0 && s.vz === 33);
  assert.equal(bounce(s, 1, 0), 0);
});

test("a crash on an early substep is retained", () => {
  let calls = 0;
  const world = { constrain: () => ({ crashed: ++calls === 1, onRoad: calls === 4 }) };
  const hit = stepVehicle(createVehicleState(CARS[0], spawn), { steer: 0 }, 1 / 30, world);
  assert.deepEqual(hit, { crashed: true, onRoad: true });
});

test("trail braking loads the front and sharpens turn-in", () => {
  for (const car of CARS) {
    const s = drive(createVehicleState(car, spawn), 2, gas);
    assert.ok(s.frontLoad < 0);
    const coast = drive({ ...s }, 0.25, { steer: 1 });
    drive(s, 0.25, { brake: 1, steer: 1 });
    assert.ok(s.frontLoad > 0 && s.yaw > coast.yaw && s.speed < coast.speed);
  }
});

test("more throttle sustains a wider drift angle", () => {
  for (const car of CARS) {
    const s = drive(createVehicleState(car, spawn), 1, gas);
    drive(s, 0.25, { ...gas, steer: 1, handbrake: true });
    const angles = [0, 0.5, 1].map(throttle => drive({ ...s }, 0.4, { throttle }).slip);
    assert.ok(angles[0] < angles[1] && angles[1] < angles[2]);
  }
});
