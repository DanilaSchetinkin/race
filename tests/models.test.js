import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { fitWheels, lacquer } from "../src/finishes.js";
import { createWheelRig } from "../src/wheelRig.js";
import { packModel } from "../tools/packModels.mjs";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

test("release compression preserves KAZE node paths, materials and every original buffer view",async()=>{
  const source=readFileSync(new URL("../public/models/jdm/kaze.glb",import.meta.url));
  const output=await packModel(source);
  assert.ok(output.length<source.length);
  assert.equal(output.readUInt32LE(8),output.length);
  const parse=b=>JSON.parse(b.toString("utf8",20,20+b.readUInt32LE(12)));
  const before=parse(source),after=parse(output);
  for(const key of ["nodes","meshes","materials","accessors","images"])assert.deepEqual(after[key],before[key]);
  const raw=b=>b.subarray(28+b.readUInt32LE(12));
  const bytes=(buf,view)=>buf.subarray(view.byteOffset??0,(view.byteOffset??0)+view.byteLength);
  assert.equal(after.bufferViews.length,before.bufferViews.length);
  for(const [i,view] of after.bufferViews.entries()){
    const ext=view.extensions?.EXT_meshopt_compression;
    const actual=ext?Buffer.alloc(view.byteLength):bytes(raw(output),view);
    if(ext)MeshoptDecoder.decodeGltfBuffer(actual,ext.count,ext.byteStride,bytes(raw(output),ext),ext.mode);
    assert.ok(actual.equals(bytes(raw(source),before.bufferViews[i])));
  }
});

function inspectModel(name) {
  const data = readFileSync(new URL("../public/models/s15/s15-" + name + ".glb", import.meta.url));
  assert.equal(data.toString("ascii", 0, 4), "glTF");
  assert.equal(data.readUInt32LE(8), data.length);
  assert.equal(data.toString("ascii", 16, 20), "JSON");
  return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
}

test("S15 Road has a 2.525 m wheelbase, separate brakes and paintable parts", () => {
  const { nodes, materials, meshes } = inspectModel("road");
  const wheels = ["fl","fr","rl","rr"].map(corner => nodes.find(n => n.name === "wheel_" + corner));
  for (const wheel of wheels) {
    const parts = wheel.children.flatMap(i => meshes[nodes[i].mesh].primitives.map(p => materials[p.material].name));
    for (const part of ["Tyre","Rotor","Caliper","Forged titanium"]) assert.ok(parts.includes(part), part);
  }
  const wheelZ = node => node.translation?.[2] ?? node.matrix[14];
  for (const side of [0,1]) {
    assert.ok(Math.abs(wheelZ(wheels[side]) - wheelZ(wheels[side+2]) - 2.525) < .001);
  }
  for (const name of ["Moonstone","Tail Light Red","LED White"]) assert.ok(materials.some(m=>m.name===name), name);
});

for (const version of ["moon", "night"]) {
  test("S15 " + version + " retains the four wheel pivots, instruments and lamps", () => {
    const { nodes, materials, meshes } = inspectModel(version);
    const find = name => nodes.find(n => n.name === name);
    for (const name of ["Driver_Steering", "Driver_Tach", "Driver_Speed"]) assert.ok(find(name), name);
    for (const name of ["Tail Light Red", "LED White"]) {
      assert.ok(materials.some(m => m.name.replace(/\.\d+$/, "") === name), name);
    }
    for (const corner of ["fl", "fr", "rl", "rr"]) {
      const pivot = find("wheel_" + corner);
      assert.ok(pivot?.children.length, corner);
      if (version === "moon") {
        const parts = pivot.children.flatMap(i => meshes[nodes[i].mesh].primitives.map(p => materials[p.material].name));
        for (const name of ["Caliper", "Rotor", "Tyre"]) assert.ok(parts.includes(name), name);
      }
    }
  });
}

test("fleet wheels roll independently and the calipers only follow steering", () => {
  for (const id of ["kaze", "rx7", "aoyama"]) {
    const rigs = [-1, 1].map(side => {
      const rig = createWheelRig(true);
      rig.position.set(side * .8, .34, 1.2);
      return rig;
    });
    fitWheels(rigs, id);
    const [left, right] = rigs;
    const caliper = left.children.find(n => n.isMesh);
    const before = caliper.getWorldPosition(new T.Vector3());
    left.userData.spin.rotation.x = 2;
    assert.ok(before.equals(caliper.getWorldPosition(new T.Vector3())));
    assert.equal(right.userData.spin.rotation.x, 0);
    for (const rig of rigs) {
      rig.updateMatrixWorld(true);
      // Measure vertices, since a rotating bounding box dips below the tyre.
      const span = new T.Box3().setFromObject(rig.userData.spin, true);
      assert.ok(Math.abs(span.min.y) < .002, id);
      assert.ok(Math.abs(span.max.y - .68) < .002, id);
    }
  }
});

test("clearcoat keeps source textures without modifying shared paint", () => {
  const source = new T.MeshStandardMaterial({ color: 0xdb6644, map: new T.Texture() });
  const result = lacquer(source);
  assert.equal(result.map, source.map);
  assert.equal(result.clearcoat, 1);
  assert.ok(result.color.equals(source.color));
  assert.equal(source.roughness, 1);
});

import { ACTIVE_CARS, ACTIVE_CAR_IDS, isActiveCar } from "../src/activeFleet.js";
import { CARS } from "../src/cars.js";
test("release garage exposes the four active cars without changing the legacy physics roster",()=>{
 assert.deepEqual(ACTIVE_CAR_IDS,["aoyama","rx7","kaze","s15"]);
 assert.deepEqual(ACTIVE_CARS.map(c=>c.id),ACTIVE_CAR_IDS);
 assert.ok(ACTIVE_CARS.every(c=>CARS.includes(c)));
 for(const id of ["guren","soryu","kurogane"])assert.equal(isActiveCar(id),false);
});

import { createMirrorAperture, MIRROR_ASPECT } from "../src/cockpitMirror.js";
test("rear mirror aperture conforms to the measured donor glass and not a rectangle",()=>{
  const geometry=createMirrorAperture();
  const positions=geometry.getAttribute("position"),uv=geometry.getAttribute("uv");
  const normal=geometry.getAttribute("normal");
  assert.equal(positions.count,17);assert.equal(geometry.index.count,48);
  assert.ok(Math.abs(MIRROR_ASPECT-3.86296)<.002);
  const c=new T.Vector3().fromBufferAttribute(positions,0),n=new T.Vector3().fromBufferAttribute(normal,0);
  assert.ok(Math.abs(c.y-1.179055)<.001);assert.ok(Math.abs(c.z-.18418)<.001);
  assert.ok(n.z<-.98);assert.ok(n.y<-.13);
  for(let i=1;i<17;i++){
    const p=new T.Vector3().fromBufferAttribute(positions,i);
    assert.ok(Math.abs(p.clone().sub(c).dot(n))<.00008,"all glass points on actual tilted plane");
    assert.ok(uv.getX(i)>=-1e-6&&uv.getX(i)<=1+1e-6);
    assert.ok(uv.getY(i)>=-1e-5&&uv.getY(i)<=1+1e-5);
    assert.ok(Math.sign(uv.getX(i)-.5)===Math.sign(p.x),"mirror horizontally flipped in cabin view");
  }
  for(let i=0;i<geometry.index.count;i+=3){
    const a=new T.Vector3().fromBufferAttribute(positions,geometry.index.getX(i));
    const b=new T.Vector3().fromBufferAttribute(positions,geometry.index.getX(i+1));
    const d=new T.Vector3().fromBufferAttribute(positions,geometry.index.getX(i+2));
    assert.ok(b.sub(a).cross(d.sub(a)).dot(n)>0,"front face winding toward eye");
  }
  geometry.dispose();
});

import { attachCockpitDriverV3, driverGripPose } from "../src/cockpitDriverV3.js";
test("driver hand grip stays on the actual wheel rim at neutral and full lock",()=>{
  for(const flat of [false,true])for(const side of [-1,1]){
    for(const turn of [-4,-2,-.55,0,.55,2,4]){
      const p=driverGripPose(side,turn,flat);
      assert.ok([p.x,p.y,p.z,p.rotation,p.visualTurn].every(Number.isFinite));
      assert.ok(Math.abs(p.visualTurn)<=.84);
      if(flat&&Math.abs(p.y+.059)<1e-8)assert.ok(Math.abs(p.x)<.069);
      else assert.ok(Math.abs(Math.hypot(p.x,p.y)-.068)<1e-7);
    }
  }
  const left=driverGripPose(-1,0),right=driverGripPose(1,0);
  assert.ok(left.x<0&&right.x>0);
  assert.ok(Math.abs(left.x+right.x)<1e-8&&Math.abs(left.y-right.y)<1e-8);
});
test("four cockpit driver rigs have anatomical five-finger gloves and finite sleeves",()=>{
  for(const spec of [{id:"aoyama"},{id:"rx7"},{id:"kaze"},{id:"s15"}]){
    const root=new T.Group(),detail=new T.Group(),hub=new T.Group();
    root.add(detail,hub);hub.position.set(-.400856,.89618,.15478);hub.scale.setScalar(2.553224);
    const kit=attachCockpitDriverV3(root,detail,hub,spec);
    const hands=["Driver left glove","Driver right glove"].map(name=>hub.getObjectByName(name));
    for(const h of hands){
      assert.ok(h);
      for(let f=0;f<4;f++)assert.ok(h.getObjectByName("Glove finger "+f));
      assert.ok(h.getObjectByName("Glove opposing thumb"));
      assert.ok(h.getObjectByName("Glove palm"));
      assert.ok(h.getObjectByName("Glove gauntlet"));
    }
    const sleeves=detail.children.filter(o=>o.name==="Driver fabric sleeve");
    assert.equal(sleeves.length,2);
    for(const wheelAngle of [-.54,-.27,0,.27,.54]){
      hub.rotation.z=wheelAngle*7.5;
      kit.update({wheelAngle,wet:false,steerVisual:wheelAngle});
      root.updateMatrixWorld(true);
      for(const h of hands)assert.ok(h.position.toArray().every(Number.isFinite));
      for(const sleeve of sleeves){
        assert.ok(sleeve.geometry.getAttribute("position").array.every(Number.isFinite));
        assert.ok(sleeve.geometry.getAttribute("normal").array.every(Number.isFinite));
      }
    }
    kit.setVisible(false);
    assert.ok(hands.every(h=>!h.visible)&&sleeves.every(s=>!s.visible));
    kit.setVisible(true);
    assert.ok(hands.every(h=>h.visible)&&sleeves.every(s=>s.visible));
  }
});

import { createDriverAnimation,driverRimPose } from '../src/driverAnimationV6.js';
test('visual driver regrips sequentially at steering lock and keeps clearance',()=>{
 const m=createDriverAnimation();let releases=0;
 for(let f=0;f<450;f++){
  const state=Object.freeze({wheelAngle:Math.sin(f*.021)*.72,gear:2,shiftCount:0});
  const p=m.step(state,1/60);
  assert.ok(p.lifts.filter(v=>v>0).length<=1);
  if(p.lifts.some(v=>v>.04))releases++;
  assert.ok(Math.abs(p.angles[0]-p.angles[1])>.75);
  for(let i=0;i<2;i++){
   const q=driverRimPose(i===0?-1:1,p.angles[i],p.turn,false,p.lifts[i]);
   assert.ok(Math.abs(Math.hypot(q.x,q.y)-.068)<1e-8);
   assert.ok(q.z>=0&&q.z<=.063);
  }
 }
 assert.ok(releases>10);
});
test('visual driver responds to actual shift, handbrake, clutch, gas and brake without mutating state',()=>{
 const m=createDriverAnimation(),step=(s,n)=>{let p;for(let i=0;i<n;i++)p=m.step(Object.freeze(s),1/60);return p;};
 step({gear:1,shiftCount:0,wheelAngle:0},10);
 const shifted=step({gear:2,shiftCount:1,shiftTime:.14,clutch:.1,throttle:.6},18);
 assert.equal(shifted.mode,'shift');assert.ok(shifted.reach>.9&&shifted.pedals[0]>.7&&shifted.pedals[2]>.5);
 const braked=step({gear:2,shiftCount:1,rearLocked:true,brakePressure:.8},45);
 assert.equal(braked.mode,'handbrake');assert.ok(braked.reach>.95&&braked.handAmount>.95&&braked.pedals[1]>.7);
 const released=step({gear:2,shiftCount:1},50);
 assert.equal(released.mode,'wheel');assert.equal(released.reach,0);assert.ok(released.pedals.every(v=>v<.001));
});

test('driver leaves exactly one hand available during rapid shift and handbrake transitions',()=>{
 const m=createDriverAnimation();let overlapChecks=0,p;
 for(let f=0;f<1200;f++){
  const phase=f%100,gear=phase<38?1:2;
  p=m.step(Object.freeze({wheelAngle:Math.sin(f*.055)*.72,gear,shiftCount:Math.floor(f/100)*2+(gear-1),shiftTime:phase>=38&&phase<45?.16:0,rearLocked:phase>=48&&phase<80}),1/60);
  if(p.reach>0){assert.equal(p.lifts[0],0);assert.equal(p.lifts[1],0);overlapChecks++;}
 }
 assert.ok(overlapChecks>300);
});
