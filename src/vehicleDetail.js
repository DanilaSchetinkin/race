import * as T from "three";
import {wheelFace} from "./finishes.js";
import {protectResource} from "./resourcesV7.js";

// One background job per page. Never transfer live buffers out of the garage.
let bodyStarted=false, reducedBody;
function prepareBody(source){
  if(bodyStarted||typeof Worker==="undefined")return;
  bodyStarted=true;
  let worker;
  function fallback(error){
    worker?.terminate();
    console.warn("AOYAMA: keeping original body",error);
  }
  try{
    worker=new Worker(new URL("./aoyamaSimplify.worker.js",import.meta.url),{type:"module"});
    worker.onerror=worker.onmessageerror=fallback;
    worker.onmessage=({data:{index,attributes}})=>{
      worker.terminate();
      const geometry=new T.BufferGeometry();
      geometry.setIndex(new T.BufferAttribute(index,1));
      for(const [name,{array,itemSize,normalized}] of Object.entries(attributes)){
        geometry.setAttribute(name,new T.BufferAttribute(array,itemSize,normalized));
      }
      geometry.boundingSphere=source.boundingSphere?.clone()??null;
      geometry.boundingBox=source.boundingBox?.clone()??null;
      reducedBody=protectResource(geometry);
    };
    const attributes={};
    for(const [name,{array,itemSize,normalized}] of Object.entries(source.attributes)){
      attributes[name]={array,itemSize,normalized};
    }
    worker.postMessage({indices:new Uint32Array(source.index.array),attributes});
  }catch(error){fallback(error);}
}

// Road has baked equivalents of the procedural wheel hardware.
const roadHardware=/^wheel_[fr][lr]_(?:Alloy_(?:[2-5]|8|9|10|14|15|16)_\d+|Caliper_(?:18|19|2[0-3]))$/;
const distant=new Map();
function distantWheel(profile){
  if(!distant.has(profile)){
    const width=profile==="kaze"?.71:profile==="aoyama"?.89:.85;
    const disc=(r,w)=>protectResource(new T.CylinderGeometry(r,r,w,16).rotateZ(Math.PI/2));
    distant.set(profile,{tyre:disc(1,width*.94),face:disc(profile==="kaze"?.69:.75,width)});
  }
  return distant.get(profile);
}

export function bindVehicleDetail(mesh,id,remote=false){
  const wheels=[];
  for(const rig of mesh.wheels){
    const fine=[],other=[];
    let face,tyre;
    rig.traverse(node=>{
      if(!node.isMesh)return;
      if(node.userData.spokeProfile)face=node;
      else if(node.userData.tyreShell||node.material?.name==="Tyre")tyre=node;
      else if(node.userData.fineWheelPart||roadHardware.test(node.name))fine.push(node);
      else other.push(node);
    });
    if(face&&tyre)wheels.push({face,tyre,fine,other});
  }
  // Two transparent RX-7 materials otherwise force an extra scene render for refraction.
  const glass=new Map();
  if(id==="rx7")mesh.group.traverse(({material:m})=>{
    if(m?.transparent&&m.transmission>0)glass.set(m,m.transmission);
  });
  let body;
  if(id==="aoyama")mesh.group.traverse(node=>{
    if(node.material?.name==="body"&&node.geometry?.index?.count>100000)body=node;
  });
  const original=body?.geometry;
  if(body)prepareBody(original);

  let level="full";
  const hidden=[],swaps=[];
  function hide(nodes){
    for(const node of nodes)if(node.visible){node.visible=false;hidden.push(node);}
  }
  function swap(node,geometry){
    swaps.push([node,node.geometry]);
    node.geometry=geometry;
  }
  function update(distance){
    // Separate thresholds prevent constant switching near a boundary.
    const next=remote&&distance>(level==="far"?18:23)?"far":
      (remote&&distance>0)||distance>(level==="full"?3.7:3)?"drive":"full";
    if(body)body.geometry=next==="full"?original:(reducedBody??original);
    if(next===level)return;
    for(const node of hidden)node.visible=true;
    for(const [node,geometry] of swaps)node.geometry=geometry;
    hidden.length=swaps.length=0;
    level=next;
    for(const [material,value] of glass)material.transmission=level==="full"?value:0;
    if(level==="full")return;
    for(const {face,tyre,fine,other} of wheels){
      hide(fine);
      const profile=face.userData.spokeProfile;
      if(level==="far"){
        const proxy=distantWheel(profile);
        hide(other);
        swap(tyre,proxy.tyre);
        swap(face,proxy.face);
      }else{
        swap(face,wheelFace(profile,mesh.appearance?.spokes,true));
      }
    }
  }
  return {update,restore:()=>update(0),stats:()=>({level,bodyTriangles:body?.geometry.index.count/3||undefined})};
}
