import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createFx, visualEmissionClock } from "../src/fx.js";
import { setQuality } from "../src/renderSettings.js";

test("visual tyre effect cadence matches elapsed time on different displays",()=>{
  for (const hz of [13,21,30]) {
    for (const fps of [30,60,90,144]) {
      let remainder=0,total=0;
      for(let i=0;i<fps*5;i++){
        const next=visualEmissionClock(remainder,1/fps,hz);
        remainder=next.remainder;total+=next.count;
      }
      assert.equal(total,hz*5);
    }
  }
});

function fixture(){
  // No WebGL needed to exercise real sprite/mark buffers and reset logic.
  globalThis.document={createElement:()=>({
    getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}}),
  })};
  setQuality("high");
  const scene=new T.Scene(),fx=createFx(scene);
  const state={x:100,z:200,y:5,speed:18,yaw:0,vz:18,vx:0,roadPitch:.04,roadRoll:0,rearSpin:1};
  const tracks=scene.children.find(o=>o.isInstancedMesh);
  return {scene,fx,state,tracks};
}

test("dry tyre traces persist, and reset clears previous contact pairs",()=>{
  const {scene,fx,state,tracks}=fixture();
  fx.emit(state,true,1/30);state.z+=.6;fx.emit(state,true,1/30);fx.update(.025);
  assert.equal(tracks.count,2);
  assert.ok(scene.children.some(o=>o.isSprite&&o.material.opacity>0&&o.visible));
  fx.update(8);
  assert.equal(tracks.count,2);
  fx.reset();
  assert.equal(tracks.count,0);
  assert.equal(tracks.visible,false);
  assert.ok(scene.children.filter(o=>o.isSprite).every(o=>!o.visible));
  state.z+=.6;fx.emit(state,true,1/30);fx.update(.025);
  assert.equal(tracks.count,0);
  state.z+=.6;fx.emit(state,true,1/30);fx.update(.025);
  assert.equal(tracks.count,2);
  fx.update(20);
  assert.equal(tracks.count,0);
});

test("wet tyre spray travels behind the contact and leaves fainter short-lived tracks",()=>{
  const {scene,fx,state,tracks}=fixture();
  fx.emit(state,true,1/30,true);
  const spray=scene.children.filter(o=>o.isSprite&&o.visible).slice(-2);
  assert.equal(spray.length,2);
  const pos=spray[0].position.clone();
  fx.update(.1);
  assert.ok(spray[0].position.z<pos.z);
  assert.ok(spray[0].position.y>pos.y);
  assert.ok(spray[0].material.opacity>0);
  state.z+=.6;fx.emit(state,true,1/30,true);fx.update(.025);
  assert.equal(tracks.count,2);
  assert.ok(tracks.geometry.attributes.fade.getX(0)<.30);
  fx.update(8);
  assert.equal(tracks.count,0);
});

import { addCones } from "../src/clipMarkers.js";
test("detailed clip cone keeps the exact event position, height and taken state",()=>{
  const scene=new T.Scene(),start={x:22,z:17,y:4};
  addCones(scene,[start]);
  const cone=scene.children[0];
  assert.deepEqual(cone.position.toArray(),[22,4,17]);
  const span=new T.Box3().setFromObject(cone,true);
  assert.ok(Math.abs(span.min.y-4)<.001);
  assert.ok(Math.abs(span.max.y-4.68)<.008);
  assert.equal(cone.userData.taken,false);
  start.setTaken(true);
  assert.equal(cone.userData.taken,true);
  assert.equal(cone.children[1].material.emissiveIntensity,0);
  start.setTaken(false);
  assert.equal(cone.children[1].material.emissiveIntensity,.28);
});

import { cockpitSideMirrorProfile, steeringCenterWrapGeometry } from "../src/cockpitRealism.js";
test("replacement side housings are model-specific and S15 uses native parts",()=>{
  const profiles=["aoyama","rx7","kaze"].map(cockpitSideMirrorProfile);
  assert.equal(new Set(profiles.map(p=>p.w)).size,3);
  assert.equal(cockpitSideMirrorProfile("s15"),null);
  for(const p of profiles) {
    assert.ok(p.x>.85&&p.x<1.10);
    assert.ok(p.y>.90&&p.y<1.10);
    assert.ok(p.w/p.h>1.5&&p.w/p.h<2.5);
  }
});
test("centering stripe is a radial wrap that preserves wheel-grip dimensions",()=>{
  const g=steeringCenterWrapGeometry(),a=g.getAttribute("position");
  for(let i=0;i<a.count;i++){
    const r=Math.hypot(a.getX(i),a.getY(i));
    assert.ok(Math.abs(Math.hypot(r-.068,a.getZ(i))-.00875)<1e-7);
  }
  g.dispose();
});
