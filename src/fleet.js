import {protectTree} from './resourcesV7.js';
import * as T from "three";
import { loadModel } from "./loadModel.js";

import { createWheelRig } from "./wheelRig.js";
import { addCarLights } from "./carLights.js";
import { bindCockpit } from "./s15Mesh.js";
import { enhanceCockpit } from "./cockpitRealism.js";
import { fitWheels, lacquer, optic } from "./finishes.js";
import { carbonSurface, sealSurface, fitRearRegistration, ensureExteriorUV, softenPaintNormals } from "./exteriorDetail.js";
import { coatVehiclePanel, exteriorGlazing, addCabinSilhouette, reliefLens, partitionSmokedGlass, upgradeKazeLensSet, fitWindowGaskets, recessedGrille, rx7GrilleDetail } from "./exteriorV3.js";

const base = import.meta.env.BASE_URL + "models/fleet/";
const assets = new Map();
function template(name) {
  if (!assets.has(name)) assets.set(name, loadModel(base + name + ".glb")
    .then(g => protectTree(g.scene)).catch(e => { assets.delete(name); throw e; }));
  return assets.get(name);
}

async function asset(name) {
  return (await template(name)).clone(true);
}

// Start the shared cockpit transfer alongside the body. installInterior
// still owns error handling and only clones the model when it is needed.
export function preloadCockpit(){
  template("cockpit").catch(()=>{});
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
  const v3=id==="kaze"||id==="rx7";
  const windows=[], splitWindows=[], coatPanels=[], rearLenses=[], frontLenses=[];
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
      if(id==="kurogane"||v3) softenPaintNormals(o);
      ensureExteriorUV(o);
      o.material=lacquer(m,false,id);
      if(v3)coatPanels.push(o);
    }
    if(n==="Window_Glass" || n==="GlassK" || (id==="kaze"&&n==="Material.011") ||
       (id==="rx7"&&n==="Material.003") ||
       (id==="kurogane" && /^(Plano005|Plano010|Plano011)$/.test(p))) {
      o.material=lacquer(m,true,id);
      if(id==="kaze")windows.push(o);
      if(id==="rx7")splitWindows.push(o);
    }
    if(n==="GlassAdditive"){m.transparent=true;m.opacity=.22;m.depthWrite=false;m.roughness=.13;m.metalness=.02}
    // Distinguish painted body from rubberized borders, grilles and aero.
    if(n==="tepian" || (id==="soryu"&&n==="Material.002") || (id==="kaze"&&n==="Material.013")) sealSurface(m);
    if(/spoiler/i.test(p) || (id==="rx7"&&n==="Material.006")) {
      ensureExteriorUV(o); carbonSurface(m);
      if(id==="rx7"){recessedGrille(m);m.roughness=.66;rx7GrilleDetail(o,group,spec);}
    }
    if(id==="guren"&&(n==="Grey"||n==="Black")){m.roughness=n==="Black"?.78:.58;m.metalness=.06;}
    if(id==="kurogane"&&n==="Material"&&!/spoiler/i.test(p)){m.roughness=.50;m.metalness=.15;}
    if(id==="soryu"&&n==="Material.004"){m.roughness=.55;m.metalness=.23;}
    if(id==="kaze"&&n==="Material.002"){m.roughness=.72;m.metalness=.045;}
    if(id==="kaze"&&n==="Material.007"){m.roughness=.22;m.metalness=.14;}

    if(id==="rx7"&&n==="Material.016"){
      m.opacity=.24;
      m.depthWrite=false;
    }
    if(n==="GlowBack"||p==="mainbody004"||p==="Plano006"||
       (id==="kaze"&&n==="Material.006")||(id==="rx7"&&n==="Material.017")){
      m.emissive.setHex(0xff0610);m.emissiveIntensity=.9;
      if(m.map)m.emissiveMap=m.map;
      if(p==="Plano006")optic(o,true);
      if(v3)rearLenses.push(o);else tails.push(m);
    }
    if(n==="GlowAvant"||p==="lampudepan"||p==="Plano021"||(id==="rx7"&&n==="Material.002")){
      m.emissive.setHex(id==="soryu"?0xffeed2:0xd9eaff);m.emissiveIntensity=1.4;
      if(m.map)m.emissiveMap=m.map;
      if(p==="Plano021")optic(o,false);
      if(v3)frontLenses.push(o);
    }
  });
  if(v3){
    for(const mesh of coatPanels)coatVehiclePanel(mesh,group,spec);
    for(const mesh of splitWindows){const glass=partitionSmokedGlass(mesh,group,spec);if(glass)windows.push(glass);}
    for(const mesh of windows)exteriorGlazing(mesh,id==="kaze"?.45:.38);
    addCabinSilhouette(group,spec,windows);
    fitWindowGaskets(group,windows,id);
    for(const mesh of rearLenses)tails.push(reliefLens(mesh,group,spec,"rear"));
    for(const mesh of frontLenses)reliefLens(mesh,group,spec,"front");
    if(id==="kaze")upgradeKazeLensSet(group,spec);
  }
  const wheels=[true,true,false,false].map(front=>createWheelRig(front));
  const boxes=wheelBounds(parts);
  wheels.forEach((rig,i)=>{
    if(boxes[i].isEmpty())throw new Error(id+" wheel "+i);
    boxes[i].getCenter(rig.position);
    group.add(rig);
  });
  fitWheels(wheels,id);
  if(id==="rx7")fitRearRegistration(group,id);
  return {group,wheels,tails};
}
// Imported cars have opaque shells. Use a separate interior only on the local driver camera.
export async function installInterior(mesh,spec) {
  if(mesh.updateCockpit) {
    const kit=enhanceCockpit(mesh.group,spec,mesh.updateCockpit);
    const nativeVisible=mesh.setInterior;
    mesh.updateCockpit=kit.update;
    mesh.wiperPhase=()=>kit.wiperPhase;
    kit.setVisible(false);
    mesh.setInterior=active=>{nativeVisible?.(active);kit.setVisible(active);};
    return;
  }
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
  const kit=enhanceCockpit(interior,spec,bindCockpit(interior));
  mesh.updateCockpit=kit.update;
  mesh.wiperPhase=()=>kit.wiperPhase;
  kit.setVisible(false);
  mesh.setInterior=active=>{
    if(interior.visible===active)return;
    interior.visible=active;
    kit.setVisible(active);
    for(const o of exterior)o.visible=!active;
  };
}


