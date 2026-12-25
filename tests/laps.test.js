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
const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get: (_, key) => key === "createLinearGradient" || key === "createRadialGradient"
    ? () => gradient : () => {},
});
for (const create of [createWorld, createTougeWorld, createWanganWorld]) {
  test(create.name + " supports a complete lap in every car", () => {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    let world;
    try {
      const scene = new Scene();
      world = create(scene);
      const names = ["Mountain range", "District 0", "Broadcast tower"];
      if (world.kind === "touge") names.push("Canopies", "Trunks and branches");
      for (const name of names) {
        const part = scene.getObjectByName(name);
        assert.ok(part?.isMesh, name);
        if (part.isInstancedMesh) {
          assert.ok(part.count > 0);
          assert.ok(part.instanceMatrix.array.every(Number.isFinite));
          assert.ok(part.instanceColor.array.every(Number.isFinite));
        }
        assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));
      }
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

test("parking: reverse after a slide into the wall and drive away again", () => {
  globalThis.document = {createElement:()=>({getContext:()=>ctx})};
  let world;
  try { world=createWorld(new Scene()); } finally {delete globalThis.document;}
  for(const car of CARS){
    const s=createVehicleState(car,world.spawn);
    const drive=(frames,input)=>{
      for(let j=0;j<frames;j++) stepVehicle(s,input,1/60,world);
    };
    drive(84,{throttle:1});
    drive(14,{throttle:1,handbrake:true,steer:1});
    drive(96,{throttle:1});
    assert.ok(s.z < -40,car.name);
    const z=s.z;
    drive(120,{brake:1});
    assert.ok(s.reverse && s.z>z+1,car.name);
    drive(65,{throttle:1});
    assert.ok(!s.reverse && s.vx*Math.sin(s.yaw)+s.vz*Math.cos(s.yaw)>0,car.name);
    const ramp=createVehicleState(car,{x:79,y:3,z:0,yaw:Math.PI});
    for(let i=0;i<120;i++) stepVehicle(ramp,{brake:1},1/60,world);
    assert.ok(ramp.reverse && ramp.y>3.4,car.name);
  }
});
