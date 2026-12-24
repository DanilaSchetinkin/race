import test from "node:test";
import assert from "node:assert/strict";
import { Scene } from "three";
import { createWorld } from "../src/world.js";
import { createTougeWorld } from "../src/touge.js";
import { createWanganWorld } from "../src/wangan.js";
import { createLapEvent } from "../src/events.js";
import { CARS } from "../src/cars.js";
import { createVehicleState, stepVehicle } from "../src/physics.js";

// Use the actual track geometry and collision code, omitting texture drawing.
const ctx = new Proxy({}, { get: () => () => {} });
for (const create of [createWorld, createTougeWorld, createWanganWorld]) {
  test(create.name + " supports a complete lap in every car", () => {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    let world;
    try {
      world = create(new Scene());
    } finally {
      delete globalThis.document;
    }
    const parking = world.kind === "parking";
    const wangan = world.kind === "wangan";
    for (const car of CARS) {
      const event = createLapEvent(world);
      const s = createVehicleState(car, world.spawn);
      const pace = parking ? 12 : 15;
      let high = 0;
      for (let frame = 0; frame < 60 * (wangan ? 120 : 90); frame++) {
        const near = world.nearest(s.x, s.z, s.y);
        const pts = world.samples;
        const target = pts[(near.index + (parking ? 6 : 4)) % pts.length].point;
        const yaw = Math.atan2(target.x - s.x, target.z - s.z) - s.yaw;
        const angle = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        const input = {
          steer: Math.max(-1, Math.min(1, angle * 1.6 - s.yawRate * 0.16)),
          throttle: Math.max(0, Math.min(1, (pace - s.speed) * 0.5)),
          brake: s.speed > pace + 1 ? 0.16 : 0,
        };
        const y = s.y;
        const hit = stepVehicle(s, input, 1 / 60, world);
        assert.ok(!hit.crashed && Math.abs(s.y - y) < 0.2, car.name);
        high = Math.max(high, s.y);
        if (event.update(s, hit.crashed, 1 / 60).finished) break;
      }
      assert.ok(high >= 12, car.name);
      assert.ok(event.snapshot().finished, car.name);
      assert.equal(event.snapshot().progress, 1);
    }
  });
}
