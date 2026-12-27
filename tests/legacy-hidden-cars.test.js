// Legacy reference tests for retired AWD/hatchback; deliberately not part of npm test in V3.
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

