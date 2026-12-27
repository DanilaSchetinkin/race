import test from "node:test";
import assert from "node:assert/strict";
import { Scene, Raycaster, Vector3 } from "three";
import { createWorld } from "../src/world.js";
import { createTougeWorld, hairpinCourse } from "../src/touge.js";
import { createWanganWorld } from "../src/wangan.js";
import { createLapEvent } from "../src/events.js";
import { ACTIVE_CARS as CARS } from "../src/activeFleet.js";
import { createVehicleState, stepVehicle } from "../src/physics.js";

// Use the actual track geometry and collision code, omitting texture drawing.
const gradient = { addColorStop() {} };
const ctx = new Proxy({}, {
  get: (_, key) => key === "createLinearGradient" || key === "createRadialGradient"
    ? () => gradient : () => {},
});

test("S15 links the two uphill hairpins on digital inputs and finishes only the sector", () => {
  const scene = new Scene();
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  let world;
  try { world = createTougeWorld(scene); }
  finally { delete globalThis.document; }
  const road = scene.getObjectByName("touge-asphalt").geometry;
  const { uv, bend } = road.attributes;
  assert.equal(uv.count, bend.count);
  assert.ok(bend.array.every(Number.isFinite));
  const stride = uv.count / (world.samples.length + 1);
  assert.ok(bend.getX(80 * stride) > .3 && bend.getX(114 * stride) < -.3);
  // The closing triangle should tile at the same scale as every other one.
  for (let i=0; i<road.index.count; i+=3) {
    const v = [0,1,2].map(j=>uv.getY(road.index.getX(i+j)));
    assert.ok(Math.max(...v)-Math.min(...v)<.2);
  }
  // Roadside surfaces must face upward on both sides; a reversed left strip
  // used to produce a black ditch under the guardrail's wet material.
  scene.updateMatrixWorld(true);
  const verges=scene.children.filter(o=>o.name==="Paved shoulders and gravel verge"||o.name==="Compacted gravel verge lip");
  assert.equal(verges.length,2);
  for(const verge of verges)assert.ok(verge.geometry.attributes.uv.array.every(Number.isFinite),`${verge.name} UVs are finite`);
  for(const sampleIndex of [0,31,79,115,190,250,319])for(const side of [-1,1]){
    const sample=world.samples[sampleIndex];
    for(const offset of [.15,.75,1.15,2.4]){
      const p=sample.point.clone().addScaledVector(sample.normal,side*(world.roadHalf+offset));
      const ray=new Raycaster(new Vector3(p.x,p.y+5,p.z),new Vector3(0,-1,0));
      const hits=ray.intersectObjects(verges,false);
      assert.ok(hits.length>0,`verge missing at ${sampleIndex}, ${side}, ${offset}`);
      assert.ok(hits.every(hit=>hit.face.normal.y>.1),`inverted verge at ${sampleIndex}, ${side}, ${offset}`);
      assert.ok(hits.every(hit=>Number.isFinite(hit.uv.x)&&Number.isFinite(hit.uv.y)),`invalid verge UV at ${sampleIndex}`);
    }
  }
  const rails=scene.getObjectByName("Pressed galvanized W-beam rails");
  assert.equal(rails.count,world.samples.length*2);
  assert.ok(rails.instanceMatrix.array.every(Number.isFinite));
  // Narrative scenery is strictly outside the unchanged driving corridor.
  for(const name of ["shrine","overlook","maintenance"]){
    const facility=scene.getObjectByName(`Mountain roadside ${name}`);
    assert.ok(facility?.isGroup,`${name} facility missing`);
    assert.ok(world.nearest(facility.position.x,facility.position.z,facility.position.y).dist>world.roadHalf+3.1);
  }
  const markings=scene.children.filter(o=>o.name.startsWith("Worn pavement marking"));
  assert.equal(markings.length,8);
  for(const mark of markings){
    const p=mark.geometry.attributes.position,n=mark.geometry.attributes.normal;
    assert.ok(mark.geometry.attributes.uv.array.every(Number.isFinite));
    for(let i=0;i<p.count;i++){
      assert.ok(n.getY(i)>.8,`${mark.name} reversed`);
      assert.ok(world.nearest(p.getX(i),p.getZ(i),p.getY(i)).dist<world.roadHalf-1);
    }
  }
  assert.equal(scene.getObjectByName("Low-profile centerline cat-eye housings").count,214);
  assert.ok(scene.getObjectByName("Localized rockfall wire-net barrier")?.isMesh);
  const sector = hairpinCourse(world);
  const event = createLapEvent(sector);
  const lap = createLapEvent(world);
  assert.notDeepEqual(sector.spawn, world.spawn);
  assert.notEqual(sector.recordId, world.recordId);
  const car = CARS.find(c=>c.id === "s15");
  const state = createVehicleState(car,sector.spawn);
  const angles = [];
  function drive(ticks, steer, throttle, handbrake = false) {
    for (let i=0; i<ticks; i++) {
      const {crashed,onRoad} = stepVehicle(state,{steer,throttle,handbrake},1/60,world);
      assert.ok(!crashed && onRoad);
      lap.update(state,crashed,1/60);
      event.update(state,crashed,1/60);
    }
    angles.push(state.slip * 180/Math.PI);
  }
  const partial = car.drive.arcThrottle;
  drive(110,0,1);
  drive(12,1,1,true);
  drive(98,1,partial);
  drive(79,0,1);
  drive(16,-1,0);
  drive(21,0,1);
  drive(10,-1,1,true);
  drive(95,-1,partial);
  drive(78,0,1);
  drive(11,1,0);
  drive(34,0,1);
  assert.ok(angles[1]>12 && angles[2]>45 && angles[3]>30);
  assert.ok(Math.abs(angles[4])<5 && angles[7]<-45 && angles[8]<-30);
  assert.ok(Math.abs(angles.at(-1))<5);
  assert.ok(!event.snapshot().finished);
  drive(10,0,1);
  assert.ok(event.snapshot().finished && !lap.snapshot().finished);
  assert.equal(event.snapshot().progress,1);
  event.reset();
  assert.equal(event.snapshot().progress,0);
  assert.ok(!event.update(sector.sector.finish,false,1/60).finished);
});

for (const create of [createWorld, createTougeWorld, createWanganWorld]) {
  test(create.name + " supports a complete lap in every active car", () => {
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
