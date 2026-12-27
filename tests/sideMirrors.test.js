import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createSideMirrors, splitMoonMirrorGeometry, planarSideMirrorUV, sideMirrorViewDirection } from "../src/sideMirrorsV5.js";
import { readFileSync } from "node:fs";

test("live pane map spans the actual glass surface and is mirrored horizontally",()=>{
 const geometry=new T.PlaneGeometry(.24,.12,3,2);
 planarSideMirrorUV(geometry);
 const p=geometry.getAttribute("position"),uv=geometry.getAttribute("uv");
 for(let i=0;i<p.count;i++){
   assert.ok(uv.getX(i)>=-1e-6&&uv.getX(i)<=1+1e-6);
   assert.ok(uv.getY(i)>=-1e-6&&uv.getY(i)<=1+1e-6);
   assert.ok(Math.abs((p.getX(i)/.24+.5)-uv.getX(i))<1e-6);
 }
 assert.ok(sideMirrorViewDirection(-1).x<0&&sideMirrorViewDirection(1).x>0);
 assert.ok(sideMirrorViewDirection(1).z<-.9);
});

test("Moon's native glass is exactly separated into two measured side shapes",()=>{
 const b=readFileSync(new URL("../public/models/s15/s15-moon.glb",import.meta.url));
 const length=b.readUInt32LE(12),j=JSON.parse(b.toString("utf8",20,20+length)),binOffset=28+length;
 const node=j.nodes.find(n=>n.name==="Greenhouse Refractor");
 const primitive=j.meshes[node.mesh].primitives[0];
 function read(index,dim){
  const a=j.accessors[index],v=j.bufferViews[a.bufferView],offset=binOffset+(v.byteOffset||0)+(a.byteOffset||0);
  const bytes={5126:4,5123:2,5125:4}[a.componentType], values=[];
  for(let i=0;i<a.count*dim;i++){
   const k=offset+i*bytes;
   values.push(a.componentType===5126?b.readFloatLE(k):a.componentType===5123?b.readUInt16LE(k):b.readUInt32LE(k));
  }
  return values;
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(read(primitive.attributes.POSITION,3),3));
 g.setAttribute("normal",new T.Float32BufferAttribute(read(primitive.attributes.NORMAL,3),3));
 g.setIndex(read(primitive.indices,1));
 const parts=[-1,1].map(side=>splitMoonMirrorGeometry(g,side));
 assert.ok(parts.every(Boolean));
 const all=parts.reduce((n,h)=>n+h.attributes.position.count,0);
 assert.equal(all,g.index.count);
 for(let i=0;i<2;i++){
  const p=parts[i].getAttribute("position"),uv=parts[i].getAttribute("uv");
  for(let j=0;j<p.count;j++){assert.ok((i===0?-1:1)*p.getX(j)>.9);assert.ok(uv.getX(j)>=0&&uv.getX(j)<=1);}
 }
});

test("only visible side mirrors render, quality throttles, and leaving restores original geometry/material",()=>{
 const scene=new T.Scene(),chassis=new T.Group();scene.add(chassis);
 const originalMaterial=new T.MeshStandardMaterial(),originalGeometry=new T.PlaneGeometry(.24,.12);
 const panes=[-1,1].map(side=>{
   const pane=new T.Mesh(originalGeometry,originalMaterial);pane.name="Side mirror convex environment glass";pane.position.set(side*.45,.0,-3);chassis.add(pane);return pane;
 });
 const mainCamera=new T.PerspectiveCamera(60,1.8,.1,100);mainCamera.updateMatrixWorld(true);
 let renders=0,current=null;
 const renderer={extensions:{has:()=>false},shadowMap:{autoUpdate:true},getRenderTarget:()=>current,setRenderTarget:t=>current=t,render:()=>{renders++;assert.equal(panes.filter(p=>p.visible).length,0);assert.equal(renderer.shadowMap.autoUpdate,false);}};
 const update=createSideMirrors(renderer,scene);
 update(chassis,mainCamera,0,"low");assert.equal(renders,0);
 update(chassis,mainCamera,0,"high");assert.equal(renders,1);assert.equal(current,null);
 update(chassis,mainCamera,10,"high");assert.equal(renders,1);
 update(chassis,mainCamera,90,"high");assert.equal(renders,2);
 assert.ok(panes.every(p=>p.material.isMeshBasicMaterial));
 update(null);assert.ok(panes.every(p=>p.material===originalMaterial&&p.geometry===originalGeometry&&p.visible));
});
