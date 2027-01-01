import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, ShaderLib } from "three";
import { cleanStyle, bindStyle } from "../src/styling.js";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fitWheels } from "../src/finishes.js";
import { createWheelRig } from "../src/wheelRig.js";
import { positionWheel, rideHeight } from "../src/stance.js";
import { createOverrun } from "../src/exhaust.js";

test("style storage rejects malformed colors and unknown coatings", () => {
  assert.deepEqual(cleanStyle({body:"#ABCDEF",finish:"__proto__",rims:"red",stripes:"#fff"}), {
    body:"#abcdef",finish:"",rims:"",stripes:"",spokes:"",wing:"",lip:"",hood:"",neon:"",
    ring:"",smoke:"",tint:0,beam:"",fire:"",diameter:0,widthDelta:0,offset:0,ride:0,frontTilt:0,rearTilt:0
  });
  assert.deepEqual(cleanStyle(null), cleanStyle({finish:["metal"]}));
  assert.deepEqual(cleanStyle(null),cleanStyle({spokes:["five"],wing:"constructor",hood:true,lip:"__proto__"}));
});

test("legacy styles retain aero, neon and rims while stance and light inputs are bounded",()=>{
  const saved=cleanStyle({wing:"gt",neon:"#f202cd",spokes:"split",offset:400,ride:-90,
    tint:200,diameter:21,frontTilt:-18,rearTilt:NaN,ring:"#xyz",smoke:1,beam:"constructor"});
  assert.deepEqual([saved.wing,saved.neon,saved.spokes],["gt","#f202cd","split"]);
  assert.deepEqual([saved.offset,saved.ride,saved.tint,saved.diameter,saved.frontTilt,saved.rearTilt],[25,-45,80,20,-8,0]);
  assert.deepEqual([saved.ring,saved.smoke,saved.beam],["","",""]);
  assert.deepEqual(cleanStyle(saved),saved);
});

test("wheel fit holds tyre diameter, mirrors each axle, lifts only the chassis and resets",()=>{
  const root=new Group(), chassis=new Group();
  const wheels=[1,-1,-1,1].map(side=>{
    const rig=createWheelRig();
    rig.position.set(side*.76,.32,0);
    root.add(rig);
    return rig;
  });
  fitWheels(wheels,"rx7");
  const mesh={group:root,wheels,chassis};
  const apply=bindStyle(root,{},mesh);
  const tyre=wheels[0].userData.spin.children[0].children.find(n=>n.userData.tyreShell);
  const stock=tyre.geometry;
  for (const spokes of ["five","split","three","six","seven","blades","twin","mesh","rally","wire","dish"]) {
    apply({spokes,diameter:18,widthDelta:15,frontTilt:-4,rearTilt:-2,ride:-30,offset:15,ring:"#ff2200"});
    assert.equal(mesh.appearance.spokes,spokes);
    const pos=tyre.geometry.attributes.position;
    const radii=Array.from({length:pos.count},(_,i)=>Math.hypot(pos.getY(i),pos.getZ(i)));
    assert.ok(Math.abs(Math.max(...radii)-1)<1e-6);
    assert.ok(Math.abs(Math.min(...radii)*.32-18*.0127)<1e-6);
    for (const [i,w] of wheels.entries()) {
      positionWheel(w,i,mesh.appearance,.01);
      assert.equal(Math.abs(w.position.x),.775);
      assert.ok(w.position.x*w.rotation.z>0);
      assert.ok(w.scale.x>1 && w.getObjectByName("Rim light").visible);
    }
  }
  mesh.lifted=true;
  rideHeight(mesh,.2);
  assert.ok(chassis.position.y>-.03 && chassis.position.y<.035);
  apply(null);
  assert.equal(tyre.geometry,stock);
  assert.equal(chassis.position.y,0);
  assert.equal(wheels[0].position.x,.76);
  assert.equal(wheels[0].scale.x,1);
  assert.equal(wheels[0].getObjectByName("Rim light").visible,false);
});

test("shift flame needs high revs, throttle and an actual upshift",()=>{
  const state={gear:2,throttle:1,rpm:6900,spec:{drive:{redline:8000}}};
  for(const enabled of [false,true]) {
    const pop=createOverrun();
    assert.equal(pop(state,.016,enabled),false);
    assert.equal(pop({...state,gear:3,shiftTime:.1},.016,enabled),enabled);
    assert.equal(pop({...state,gear:3},.016,enabled),false);
  }
});

test("Underglow is optional, follows the ground and reuses a single mesh",()=>{
  const root=new Group(), apply=bindStyle(root);
  apply({neon:"invalid"});
  assert.equal(root.children.length,0);
  apply({neon:"#aa11ee"});
  const glow=root.getObjectByName("Underglow");
  assert.ok(glow.visible && glow.userData.ground);
  apply(null);
  assert.equal(glow.visible,false);
  apply({neon:"#00abcd"});
  assert.equal(glow.material.color.getHexString(),"00abcd");
  assert.equal(root.children.length,1);
});

test("New wheel faces keep brakes and tyres and restore the stock geometry",()=>{
  for (const id of ["kaze","rx7","aoyama"]) {
    const root=new Group(), wheels=[-1,1,-1,1].map(side=>{
      const rig=createWheelRig();
      rig.position.set(side*.75,.32,0);
      root.add(rig);
      return rig;
    });
    fitWheels(wheels,id);
    const original=new Map();
    root.traverse(node=>{if(node.isMesh)original.set(node,node.geometry);});
    const apply=bindStyle(root);
    assert.ok(apply.hasSpokes && !apply.hasAero);
    for (const spokes of ["five","split",""]) {
      apply({spokes});
      let changed=0;
      for (const [node,geo] of original) {
        if (node.geometry!==geo) {
          assert.equal(node.userData.spokeProfile,id);
          changed++;
        }
      }
      assert.equal(changed,spokes?4:0);
    }
  }
});

test("Road fits one lip and one wing, retains four wheels and resets the bonnet",async()=>{
  const file=readFileSync(new URL("../public/models/s15/s15-road.glb",import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer,"");
  const apply=bindStyle(scene),hood=scene.getObjectByName("Bonnet_Moonstone");
  assert.ok(apply.hasAero && apply.hasSpokes);
  const original=hood.material;
  for(const [wing,lip] of [["gt","track"],["duck","street"],["street","track"],["gt","track"],["",""]]){
    apply({wing,lip,spokes:"five",hood:wing?"carbon":""});
    assert.equal(hood.material===original,!wing);
    const seen=[];
    scene.traverseVisible(node=>{
      if(/^(wing|lip)-/.test(node.name))seen.push(node.name);
      if(node.isMesh && node.parent.name.startsWith("wing-"))assert.ok(node.geometry.attributes.position.count>0);
    });
    assert.deepEqual(seen.sort(),wing?["lip-"+lip,"wing-"+wing]:[]);
  }
  assert.equal(scene.getObjectByName("Shell_Moonstone").children.length,5);
});

test("paint stays local, keeps material hooks, and resets exactly", () => {
  const root = new Group();
  const original = new MeshPhysicalMaterial({color:0x9ca5af,roughness:.36,clearcoat:.93});
  original.userData.v3Coat = true;
  original.onBeforeCompile = shader => { shader.uniforms.wet = {value:1}; };
  original.onBeforeRender = () => {};
  const rim = new MeshStandardMaterial();
  rim.userData.rimPaint = true;
  const tire = new MeshStandardMaterial();
  const parts = [original, original, rim, tire].map(mat => new Mesh(undefined,mat));
  root.add(...parts);
  const apply = bindStyle(root);
  const [a,b,c,d] = parts.map(p=>p.material);
  assert.equal(a,b);
  assert.equal(d,tire);
  assert.equal(a.onBeforeRender,original.onBeforeRender);
  const shader = { uniforms:{}, fragmentShader:ShaderLib.physical.fragmentShader };
  a.onBeforeCompile(shader);
  assert.equal(shader.uniforms.wet.value,1);
  assert.match(shader.fragmentShader,/float bandDistance/);
  apply({body:"#ff0000",rims:"#123456",finish:"matte",stripes:"#ffffff"});
  assert.equal(shader.uniforms.stripeColor.value.w,1);
  assert.equal(a.color.getHex(),0xff0000);
  assert.equal(c.color.getHex(),0x123456);
  assert.equal(original.color.getHex(),0x9ca5af);
  assert.equal(rim.color.getHex(),0xffffff);
  assert.ok(a.roughness > original.roughness);
  apply(null);
  assert.equal(shader.uniforms.stripeColor.value.w,0);
  assert.ok(a.color.equals(original.color));
  assert.ok(c.color.equals(rim.color));
  assert.equal(a.roughness,original.roughness);
  assert.equal(a.clearcoat,original.clearcoat);
});

import { buildsFor, wraps } from "../src/garageBuilds.js";
import { bindStreetAero } from "../src/streetAero.js";
import { Color, Box3 } from "three";

test("14 garage designs: stable roundtrip, invalid paint options ignored",()=>{
  let count=0;
  for(const id of ["rx7","aoyama","kaze","s15"]){
    const kits=buildsFor(id);
    assert.ok(kits.length>=3);
    const signatures=new Set();
    for(const {style} of kits) {
      const normalized=cleanStyle(style);
      for(const field of Object.keys(style))assert.equal(normalized[field],style[field],id+" "+field);
      assert.ok(wraps.includes(normalized.wrap||""));
      assert.deepEqual(cleanStyle(JSON.parse(JSON.stringify(normalized))),normalized);
      signatures.add(JSON.stringify(normalized));
      count++;
    }
    assert.equal(signatures.size,kits.length);
  }
  assert.equal(count,14);
  assert.deepEqual(buildsFor("constructor"),[]);
  assert.deepEqual(cleanStyle({aero:["wide"],wrap:"toString"}),cleanStyle({}));
});

test("street aero is cached, clears on reset and hides in cockpit",()=>{
  for(const id of ["rx7","aoyama","kaze"]){
    const root=new Group();
    const wheels=[1,-1,1,-1].map((s,i)=>{
      const w=new Group();w.position.set(.76*s,.32,i<2?1.28:-1.18);return w;
    });
    let driver=false;
    const mesh={wheels,setInterior(value){driver=value;}};
    const apply=bindStreetAero(root,id,mesh,new Color(0xff7700));
    const kit=root.getObjectByName("Garage bodywork");
    for(const aero of ["wide","street","track","wide"]){
      apply({aero});
      assert.equal(kit.children.filter(c=>c.visible).length,1);
      const active=kit.getObjectByName("garage-aero-"+aero);
      assert.equal(active.children.length,2);
      const bounds=new Box3().setFromObject(active);
      assert.ok(bounds.min.y>.05 && bounds.max.y<1 && bounds.min.x>-1.1 && bounds.max.x<1.1);
    }
    assert.equal(kit.children.length,3);
    mesh.setInterior(true);assert.ok(driver&&!kit.visible);
    mesh.setInterior(false);assert.ok(!driver&&kit.visible);
    apply({});assert.ok(kit.children.every(c=>!c.visible));
  }
});
