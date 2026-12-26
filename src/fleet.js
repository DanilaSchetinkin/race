import * as T from "three";
import { loadModel } from "./loadModel.js";

import { createWheelRig } from "./wheelRig.js";
import { addCarLights } from "./carLights.js";
import { bindCockpit } from "./s15Mesh.js";
import { fitWheels, lacquer, optic } from "./finishes.js";

const base = import.meta.env.BASE_URL + "models/fleet/";
const assets = new Map();
async function asset(name) {
  if (!assets.has(name)) assets.set(name, loadModel(base + name + ".glb")
    .then(g => g.scene).catch(e => { assets.delete(name); throw e; }));
  return (await assets.get(name)).clone(true);
}

export const fleet = {
  kaze: /^Circle(005_10|001_11|002_12|003_13)$/,
  soryu: /^Circle(00[123])?$/,
  guren: /^W[1-4]$/,
  kurogane: /^Mesh_[01]00[12]$/,
  rx7: /^Circle0(08|09|10|11)_/,
};

// The Evo stores both sides of each axle in one mesh. Take the bounds
// of each corner in vehicle space before fitting the new wheels.
function wheelBounds(parts) {
  const boxes = Array.from({length:4},()=>new T.Box3());
  const point = new T.Vector3();
  for (const mesh of parts) {
    const {position} = mesh.geometry.attributes;
    for(let i=0;i<position.count;i++) {
      point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      const corner = (point.z > 0 ? 0 : 2) + (point.x > 0 ? 0 : 1);
      boxes[corner].expandByPoint(point);
    }
    mesh.removeFromParent();
  }
  return boxes;
}

export async function loadFleetCar(spec) {
  const id=spec.id, visual=await asset("../jdm/"+id);
  const group=new T.Group(), body=new T.Group();
  body.add(visual);
  if(id==="guren")visual.rotation.y-=Math.PI/2;
  const bounds=new T.Box3().setFromObject(body,true);
  const scale=spec.length/(bounds.max.z-bounds.min.z);
  body.scale.setScalar(scale);
  body.position.copy(bounds.getCenter(new T.Vector3())).multiplyScalar(-scale);
  body.position.y=-bounds.min.y*scale;
  group.add(body);
  group.updateMatrixWorld(true);
  const tails=addCarLights(group,spec,true);
  const parts=[];
  visual.traverse(o=>{
    if(!o.isMesh)return;
    const p=o.parent.name, m=o.material=o.material.clone(), n=m.name;
    o.castShadow=!m.transparent;
    o.receiveShadow=true;
    if(fleet[id].test(p))parts.push(o);
    if(n==="Car_Paint" || n==="Material_0" || (id==="kurogane"&&n==="Material.001") ||
       (id==="rx7"&&n==="Material.007") || (id==="kaze"&&n==="Material.001")){
      m.metalness=.38;m.roughness=.28;
      if(id==="kurogane")m.color.setHex(0x394659);
      if(id==="soryu")m.color.setHex(0x2257d3);
      if(id==="guren"){m.map=null;m.color.setHex(0xc61d39)}
      if(id==="rx7") m.color.setHex(0xffaf14);
      if(id==="kaze") m.color.setHex(0xe4e1d7);
      o.material=lacquer(m);
    }
    if(n==="Window_Glass" || n==="GlassK" || (id==="kaze"&&n==="Material.011") ||
       (id==="rx7"&&n==="Material.003") ||
       (id==="kurogane" && /^(Plano005|Plano010|Plano011)$/.test(p))) {
      o.material=lacquer(m,true);
    }
    if(n==="GlassAdditive"){m.transparent=true;m.opacity=.22;m.depthWrite=false}
    if(id==="rx7"&&n==="Material.016"){
      m.opacity=.24;
      m.depthWrite=false;
    }
    if(n==="GlowBack"||p==="mainbody004"||p==="Plano006"||
       (id==="kaze"&&n==="Material.006")||(id==="rx7"&&n==="Material.017")){
      m.emissive.setHex(0xff0610);m.emissiveIntensity=.9;
      if(m.map)m.emissiveMap=m.map;
      if(p==="Plano006")optic(o,true);
      tails.push(m);
    }
    if(n==="GlowAvant"||p==="lampudepan"||p==="Plano021"||(id==="rx7"&&n==="Material.002")){
      m.emissive.setHex(0xd0eaff);m.emissiveIntensity=1.4;
      if(p==="Plano021")optic(o,false);
    }
  });
  const wheels=[true,true,false,false].map(front=>createWheelRig(front));
  const boxes=wheelBounds(parts);
  wheels.forEach((rig,i)=>{
    if(boxes[i].isEmpty())throw new Error(id+" wheel "+i);
    boxes[i].getCenter(rig.position);
    group.add(rig);
  });
  fitWheels(wheels,id);
  return {group,wheels,tails};
}
// Imported cars have opaque shells. Use a separate interior only on the local driver camera.
export async function installInterior(mesh,spec) {
  if(mesh.updateCockpit) return;
  const interior=await asset("cockpit");
  const hood=new T.Mesh(new T.BoxGeometry(spec.width*.85,.09,spec.length*.32),
    new T.MeshStandardMaterial({color:spec.color,roughness:.37,metalness:.5}));
  hood.position.set(0,.785,spec.length*.313);
  hood.rotation.x=.1;
  interior.add(hood);
  interior.visible=false;
  const exterior=[];
  mesh.group.traverse(o=>{if(o.isMesh && o.visible && !o.userData.ground)exterior.push(o);});
  mesh.group.add(interior);
  mesh.updateCockpit=bindCockpit(interior);
  mesh.setInterior=active=>{
    if(interior.visible===active)return;
    interior.visible=active;
    for(const o of exterior)o.visible=!active;
  };
}


