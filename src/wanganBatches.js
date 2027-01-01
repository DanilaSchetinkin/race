import * as T from "three";
import {skipUnlitPixels} from "./localLighting.js";
import {cullStaticInstances} from "./staticVisibility.js";

// Only combine plain unit boxes with equivalent render state. Each instance
// keeps its original linear colour, roughness and metalness. Emissive,
// textured, moving, transparent and custom surfaces retain their own draw.
const queues=new WeakMap();
export function beginCityBatches(scene){queues.set(scene,new Map());}

export function queueCityBoxes(scene,mesh,lowDistance){
  const groups=queues.get(scene),m=mesh.material,g=mesh.geometry,p=g.parameters;
  if(!groups||g.constructor!==T.BoxGeometry||p.width!==1||p.height!==1||p.depth!==1||
    g.attributes.position.count!==24||m.constructor!==T.MeshStandardMaterial||
    m.transparent||m.opacity!==1||m.side!==T.FrontSide||m.emissive.getHex()!==0||
    m.envMapIntensity!==1||!m.fog||!m.depthWrite||m.polygonOffset||m.flatShading||
    m.onBeforeCompile!==skipUnlitPixels||Object.values(m).some(v=>v?.isTexture))return false;
  const key=Number(mesh.receiveShadow)+"/"+lowDistance;
  let group=groups.get(key);
  if(!group)groups.set(key,group={items:[],count:0,lowDistance});
  group.items.push(mesh);
  group.count+=mesh.count;
  return true;
}

function citySurface(shader){
  skipUnlitPixels(shader);
  shader.vertexShader="attribute vec2 surfaceParams; varying vec2 vSurface;\n"+shader.vertexShader
    .replace("#include <begin_vertex>","#include <begin_vertex>\nvSurface=surfaceParams;");
  shader.fragmentShader="varying vec2 vSurface;\n"+shader.fragmentShader
    .replace("#include <roughnessmap_fragment>","float roughnessFactor=vSurface.x;")
    .replace("#include <metalnessmap_fragment>","float metalnessFactor=vSurface.y;");
}

export function finishCityBatches(scene){
  const groups=queues.get(scene);
  if(!groups)return;
  queues.delete(scene);
  const matrix=new T.Matrix4(),color=new T.Color();
  for(const {items,count,lowDistance} of groups.values()){
    const geometry=new T.BoxGeometry(),material=new T.MeshStandardMaterial();
    material.onBeforeCompile=citySurface;
    const surface=new T.InstancedBufferAttribute(new Float32Array(count*2),2);
    geometry.setAttribute("surfaceParams",surface);
    const mesh=new T.InstancedMesh(geometry,material,count);
    mesh.name="Wangan · static city details";
    mesh.matrixAutoUpdate=false;
    mesh.receiveShadow=items[0].receiveShadow;
    let slot=0;
    for(const source of items){
      const m=source.material;
      for(let i=0;i<source.count;i++,slot++){
        source.getMatrixAt(i,matrix);mesh.setMatrixAt(slot,matrix);
        if(source.instanceColor)source.getColorAt(i,color);
        else color.setRGB(1,1,1);
        mesh.setColorAt(slot,color.multiply(m.color));
        surface.setXY(slot,m.roughness,m.metalness);
      }
      // These were only staging buffers. Geometry and materials can be shared.
      source.dispose();
    }
    scene.add(mesh);
    cullStaticInstances(scene,mesh,{cell:lowDistance?32:8,lowDistance,tight:true,surface});
  }
}
