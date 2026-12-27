import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { stock, shift, tandemQuality } from "../src/drivetrain.js";
import { createVehicleState, stepVehicle } from "../src/physics.js";

const road = { constrain: () => ({ crashed: false, onRoad: true }) };
const make = (spec = CARS[2]) => createVehicleState(spec, { x: 0, z: 0, yaw: 0 });
function run(car, seconds, extra = {}) {
  const input = { throttle: 1, steer: 0, ...extra };
  for (let i = 0; i < seconds * 120; i++) stepVehicle(car, input, 1 / 120, road);
  return car;
}

test("all four active cars can use sixth and automatically return to first", () => {
  for (const spec of CARS) {
    const s = run(make(spec), 16);
    assert.equal(s.gear, 6, spec.name);
    assert.equal(s.shiftCount, 5);
    run(s, 4, { throttle: 0, brake: 1, handbrake: true });
    assert.equal(s.gear, 1);
    assert.equal(s.speed, 0);
  }
});

test("manual redline, interruption of torque and safe downshifts", () => {
  const input = { tune: { ...stock, manual: true } };
  const s = run(make(), 4, input);
  assert.equal(s.gear, 1);
  assert.ok(s.rpm > s.spec.drive.redline * 0.97 && s.rpm <= s.spec.drive.redline);
  const initial = s.speed;
  shift(s, 1);
  shift(s, 1);
  run(s, 0.05, input);
  assert.equal(s.gear, 2);
  assert.ok(s.speed < initial);
  run(s, 1, input);
  assert.ok(s.speed > initial);
  shift(s, -1);
  assert.equal(s.gear, 2);
});

test("wet road reduces traction, tuning changes turn-in and body returns to rest", () => {
  const car = run(make(), 1);
  assert.ok(car.speed > run(make(), 1, { wet: true }).speed);
  const turn = tune => run({ ...car }, 0.4, { steer: 1, tune: { ...stock, ...tune } });
  assert.ok(turn({ lock: 60 }).yaw > turn({ lock: 30 }).yaw);
  assert.ok(turn({ rear: 3 }).slip > turn({ rear: 1.8 }).slip);
  assert.ok(turn({ front: 3 }).yaw < turn({ front: 1.8 }).yaw);
  assert.ok(turn({ diff: 100 }).slip > turn({ diff: 0 }).slip);
  const tilted = turn({});
  assert.ok(tilted.roll > 0.01 && tilted.pitch < 0);
  run(tilted, 3, { throttle: 0, handbrake: true });
  assert.ok(Math.abs(tilted.pitch) + Math.abs(tilted.roll) < 0.001);
});

test("tandem rewards close matching slides on the same floor", () => {
  const a = { x: 0, z: 0, y: 0, yaw: 0, speed: 15, slip: 0.55 };
  const match = changes => tandemQuality(a, { ...a, x: 4, ...changes });
  assert.ok(match({}) > match({ x: 10 }) && match({ x: 10 }) > 0);
  for (const changes of [{ y: 3 }, { speed: 0 }, { slip: -0.5 }, { x: 1 }, { x: 16 }, { yaw: 2 }]) {
    assert.equal(match(changes), 0);
  }
});

test("automatic holds second through a handbrake entry and a transition", () => {
  for (const spec of CARS) {
    const s = run(make(spec), 2);
    assert.equal(s.gear, 2, spec.name);
    for (const steer of [1, -1]) {
      run(s, 0.3, { steer, handbrake: true });
      run(s, steer === 1 ? 1.2 : 0.45);
      assert.equal(s.gear, 2, spec.name);
      assert.equal(s.shiftCount, 1, spec.name);
    }
    // Catch the second slide before testing the straight-line upshift.
    for (let i = 0; i < 60 && Math.abs(s.slip) > 0.12; i++) {
      run(s, 1 / 120, { steer: -Math.sign(s.slip), throttle: 0.3 });
    }
    run(s, 3);
    assert.ok(s.gear >= 3, spec.name);
  }
});

test("redline fuel cut has a release threshold on every active car", () => {
  const tune = { ...stock, manual: true };
  for (const spec of CARS) {
    const s = run(make(spec), 4, { tune });
    let changes = 0;
    for (let i = 0; i < 120; i++) {
      const was = s.limiter;
      run(s, 1 / 120, { tune });
      if (s.limiter !== was) changes++;
    }
    assert.ok(changes > 0 && changes <= 12, spec.name);
  }
});

test("a bounce does not select reverse and lifting never triggers upshift", () => {
  const s = make();
  s.vz = -2;
  run(s, 0.1, { throttle: 0 });
  assert.equal(s.reverse, false);
  s.vz = 17;
  s.throttle = 1;
  run(s, 0.25, { throttle: 0 });
  assert.equal(s.gear, 1);
});


for (const spec of CARS) {
  test(spec.name + " balances a powered arc, accelerates and loses speed on lift", () => {
    const s = run(make(spec), 2);
    run(s, 0.25, { steer: 1, handbrake: true });
    run(s, 0.25, { steer: 1 });
    run(s, 0.25);
    const hold = { steer: 0.2, throttle: spec.drive.arcThrottle };
    const arc = { ...s };
    for (let i = 0; i < 6; i++) {
      run(arc, 1, hold);
      assert.ok(Math.abs(arc.speed - s.speed) < 2.5);
      assert.ok(arc.slip > 0.28 && arc.slip < 1.0);
    }
    const fast = run({ ...s }, 1, { steer: 0.2 });
    assert.ok(fast.speed > s.speed + 2 && fast.slip > 0.28);
    assert.ok(run({ ...s }, 1, { throttle: 0 }).speed < s.speed);
    assert.ok(run({ ...s }, 1, { steer: 1, handbrake: true }).speed < s.speed);
  });
}
