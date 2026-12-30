import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_CARS } from "../src/activeFleet.js";
import { createVehicleState, resetVehicle, stepVehicle } from "../src/physics.js";
import { resolveHandling } from "../src/realisticHandling.js";
import { stock } from "../src/drivetrain.js";

const spawn = { x: 0, z: 0, yaw: 0 };
const road = { kind: "parking", constrain: () => ({ crashed: false, onRoad: true }) };
const degrees = angle => angle * 180 / Math.PI;

// Start on the powertrain's actual gear and tyre state at the target speed.
function drive(car, { entry = 65, handling = "arcade", fps = 60, wet = false } = {}) {
  const s = createVehicleState(car, spawn);
  const input = { handling, wet, tune: { ...stock }, driftAssist: handling === "sport" ? .85 : 0 };
  function hold(seconds, steer = 0, handbrake = false, throttle = 1, brake = 0) {
    let peak = 0;
    const keys = { ...input, throttle, steer, handbrake, brake, digitalSteer: !!steer };
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      stepVehicle(s, keys, 1 / fps, road);
      peak = Math.max(peak, Math.abs(degrees(s.slip)));
    }
    return peak;
  }
  for (let i = 0; i < fps * 12 && s.speed * 3.6 < entry; i++) hold(1 / fps);
  assert.ok(s.speed * 3.6 >= entry && Math.abs(s.yaw) < .001, car.name);
  return { s, hold, course: () => degrees(Math.atan2(s.vx, s.vz)) };
}

for (const car of ACTIVE_CARS) {
  test(car.name + " can overrotate on full power, hold with partial throttle and recover on lift", () => {
    for (const wet of [false, true]) for (const direction of [-1, 1]) {
      const pushed = drive(car, { wet });
      assert.ok(pushed.hold(1.5, direction) < 45);
      assert.ok(pushed.hold(2, direction) > 95);
      const held = drive(car, { wet });
      const peak = held.hold(4, direction, false, car.drive.arcThrottle);
      assert.ok(peak < 50 && degrees(held.s.slip) * direction > 16);
      const caught = drive(car, { wet });
      caught.hold(1.75, direction);
      assert.ok(caught.hold(1.3, 0, false, 0) < 65);
      assert.ok(Math.abs(degrees(caught.s.slip)) < 5);
      resetVehicle(pushed.s, spawn);
      assert.equal(pushed.s.arcadeLoad, 0);
    }
  });

  test(car.name + " J-turn reverses heading and exits driving forward without stopping", () => {
    for (const direction of [-1, 1]) for (const wet of [false, true]) for (const fps of [30, 60, 144]) {
      const { s, hold } = drive(car, { fps, wet, entry: 0 });
      hold(3.5, 0, false, 0, 1);
      assert.ok(s.reverse && s.vz < -6 && s.arcadePivot === 0);
      hold(1, direction, false, 0, 1);
      assert.ok(s.speed > 3 && s.arcadePivot > 0);
      hold(1);
      const rotation = -direction * degrees(s.yaw);
      assert.ok(rotation > 165 && rotation < 195, String(rotation));
      assert.ok(!s.reverse && s.vz < -8 && Math.abs(degrees(s.slip)) < 5);
      resetVehicle(s, spawn);
      assert.equal(s.arcadePivot, 0);
      hold(.8, 0, false, 0, 1);
      hold(.25, direction, false, 0, 1);
      assert.equal(s.arcadePivot, 0);
    }
  });

  test(car.name + " turns the travel vector and starts a powered slide without handbrake", () => {
    const sport = drive(car, { handling: "sport" });
    const arcade = drive(car);
    sport.hold(1.5, 1);
    arcade.hold(1.5, 1);
    assert.ok(arcade.course() > sport.course() + 15 && arcade.course() < 90);
    assert.ok(degrees(arcade.s.slip) > 16 && degrees(arcade.s.slip) < 45);
    assert.ok(arcade.s.speed > 15);
  });

  test(car.name + " short handbrake entries remain catchable on dry and wet roads", () => {
    for (const wet of [false, true]) for (const entry of [40, 65, 100]) {
      for (const duration of [.4, .5, .7]) {
        const { hold } = drive(car, { entry, wet });
        const peak = Math.max(hold(duration, 1, true), hold(3 - duration));
        assert.ok(peak >= 16 && peak < 52, JSON.stringify({ wet, entry, duration, peak }));
      }
    }
    const intentional = drive(car, { entry: 100 });
    assert.ok(intentional.hold(2.4, 1, true) > 70);
  });

  test(car.name + " differentiates taps, countersteer, transitions and lift at different frame rates", () => {
    for (const fps of [30, 60, 120, 144]) {
      const { s, hold } = drive(car, { fps });
      assert.ok(hold(.13, 1) < 9);
      hold(.9);
      assert.ok(Math.abs(degrees(s.slip)) < 2);
      hold(1.2, 1);
      const angle = s.slip;
      hold(.13, -1);
      assert.ok(s.arcadeCounter > 0 && s.slip > .15 && s.slip < angle);
      hold(1, -1);
      assert.ok(degrees(s.slip) < -16 && degrees(s.slip) > -50);
      hold(1.4, 1);
      assert.ok(degrees(s.slip) > 16 && degrees(s.slip) < 50);
      hold(1, 0, false, 0);
      assert.ok(Math.abs(degrees(s.slip)) < 4);
    }
  });
}

test("Arcade countersteer resets and does not rotate a parked car or impede reverse", () => {
  const { s, hold } = drive(ACTIVE_CARS[0]);
  hold(1, 1);
  hold(.1, -1);
  assert.ok(s.arcadeCounter > 0);
  resetVehicle(s, spawn);
  assert.equal(s.arcadeCounter, 0);
  hold(1, 1, false, 0);
  assert.equal(s.speed, 0);
  assert.equal(s.yaw, 0);
  hold(1, 0, false, 0, 1);
  assert.ok(s.reverse && s.vz < 0);
});

test("assisted profiles are local only, including during network changes", () => {
  for (const profile of ["arcade", "sport"]) {
    assert.equal(resolveHandling(profile, "solo", false), profile);
    assert.equal(resolveHandling(profile, "solo", true), "classic");
    for (const mode of ["friends", "lan"]) for (const connected of [false, true]) {
      assert.equal(resolveHandling(profile, mode, connected), "classic");
    }
  }
  assert.equal(resolveHandling("unknown", "solo", false), "classic");
});
