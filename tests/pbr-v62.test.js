import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { makeWearUniform, roadWearGLSL, asphaltWearGLSL } from '../src/pbrWearV62.js';
import { coatVehiclePanel, recessedGrille, rx7GrilleDetail, exteriorGlazing, vehicleSurfaceProfile } from '../src/exteriorV3.js';
test('wear sampler is shared, linear and neutral before loading; material disposal cannot invalidate it',()=>{
  const a=new T.MeshStandardMaterial(),b=new T.MeshStandardMaterial();
  const first=makeWearUniform(a,'road-wear.png'),second=makeWearUniform(b,'road-wear.png');
  assert.equal(first,second);
  assert.equal(first.value.colorSpace,T.NoColorSpace);
  assert.deepEqual([...first.value.image.data],[0,0,0,255]);
  let disposed=false;first.value.addEventListener('dispose',()=>disposed=true);a.dispose();
  assert.equal(disposed,false);
  assert.match(roadWearGLSL,/metres\/vec2\(12\.,24\.\)/);
  assert.match(asphaltWearGLSL('metres','water'),/roughnessFactor=clamp/);
});
test('packed original assets have expected GPU sizes and RGB data',()=>{
  for(const [file,w,h] of [['road-wear.png',1024,2048],['road-wear-mobile.png',512,1024],['clearcoat-micro.png',512,512]]){
    const p=fs.readFileSync(new URL('../public/pbr-v62/'+file,import.meta.url));
    assert.deepEqual([...p.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(p.readUInt32BE(16),w);assert.equal(p.readUInt32BE(20),h);assert.equal(p[25],2);
  }
});
test('RX-7 gloss and clearcoat scratch preserve the original orange pigment, positions and map',()=>{
  const root=new T.Group(),map=new T.Texture();
  const original=new T.MeshPhysicalMaterial({color:0xffaf14,map});
  const mesh=new T.Mesh(new T.BoxGeometry(1.7,.8,4),original);root.add(mesh);
  const pos=[...mesh.geometry.attributes.position.array];
  coatVehiclePanel(mesh,root,{id:'rx7',length:4.4,width:1.9,height:1.3});
  assert.equal(mesh.material.color.getHex(),0xffaf14);
  assert.equal(mesh.material.map,map);
  assert.deepEqual([...mesh.geometry.attributes.position.array],pos);
  assert.ok(vehicleSurfaceProfile.rx7.clearcoat>.95 && vehicleSurfaceProfile.rx7.clearcoatRoughness<.13);
  const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <clearcoat_normal_fragment_maps>\n#include <lights_physical_fragment>'};
  mesh.material.onBeforeCompile(shader);
  assert.ok(shader.uniforms.v62Scratch);
  assert.match(shader.fragmentShader,/scratch62\*\.23/);
});
test('grille is matte dark and glazing remains dielectric and transparent',()=>{
 const g=recessedGrille(new T.MeshPhysicalMaterial({clearcoat:1}));
 assert.equal(g.color.getHex(),0x101214);assert.equal(g.clearcoat,0);assert.ok(g.roughness>.75);
 const root=new T.Group(),front=new T.Mesh(new T.BoxGeometry(1,.2,.08),g);root.add(front);
 const pos=[...front.geometry.attributes.position.array];rx7GrilleDetail(front,root,{length:4.4,height:1.3});
 assert.deepEqual([...front.geometry.attributes.position.array],pos);
 const shader={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <roughnessmap_fragment>'};
 g.onBeforeCompile(shader);assert.match(shader.fragmentShader,/float coverage=max\(wire\.x,wire\.y\)\*recess/);
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
 const glass=exteriorGlazing(mesh,.43);assert.equal(glass.ior,1.52);assert.equal(glass.metalness,0);assert.equal(glass.opacity,.43);assert.equal(glass.depthWrite,false);
});
