import {registerVolumetricLamp} from './volumetricLight.js';
import {lampHalo} from './nightBloom.js';
import * as T from "three";

const up=new T.Vector3(0,1,0);
function girders(scene, parts, material) {
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,parts.length);
  const pivot=new T.Object3D();
  parts.forEach(([a,b,w,d,color],i)=>{
    const dir=b.clone().sub(a);
    pivot.position.copy(a).lerp(b,.5);
    pivot.scale.set(w,dir.length()+.01,d);
    pivot.quaternion.setFromUnitVectors(up,dir.normalize());
    pivot.updateMatrix();
    mesh.setMatrixAt(i,pivot.matrix);
    mesh.setColorAt(i,new T.Color(color));
  });
  mesh.receiveShadow=true;
  mesh.castShadow=true;
  scene.add(mesh);
}

export function passGate(scene,sample,half) {
  const v=(x,y,z=0)=>sample.point.clone().addScaledVector(sample.normal,x)
    .addScaledVector(up,y).addScaledVector(sample.tangent,z);
  const wood=new T.MeshStandardMaterial({color:0xb32910,roughness:.43});
  const black=new T.MeshStandardMaterial({color:0x15151c,roughness:.36,metalness:.45});
  const stone=new T.MeshStandardMaterial({color:0x68665e,roughness:.91});
  const bronze=new T.MeshStandardMaterial({color:0xbb7e31,metalness:.62,roughness:.27});
  const paper=new T.MeshStandardMaterial({color:0xffbb65,emissive:0xff6515,emissiveIntensity:2.45});
  function put(geo,mat,point){
    const part=new T.Mesh(geo,mat);
    part.position.copy(point);
    part.castShadow=mat!==paper;
    scene.add(part);
    return part;
  }
  const span=half+1.23;
  for(const side of [-1,1]){
    const x=side*span;
    put(new T.CylinderGeometry(.39,.55,10,24),wood,v(x,3.8));
    put(new T.CylinderGeometry(.69,.85,1.9,12),stone,v(x,.15));
    put(new T.CylinderGeometry(.57,.61,1.36,20),black,v(x,1.55));
    for(const y of [2.26,6.35,7.14,8.35]) put(new T.CylinderGeometry(.56,.56,.11,24),bronze,v(x,y));
    for(const offset of [1.65,2.88]){
      const u=x-side*offset;
      put(new T.CylinderGeometry(.021,.021,.78,6),black,v(u,6.18));
      put(new T.SphereGeometry(.31,16,12),paper,v(u,5.48)).scale.y=1.38;
      lampHalo(scene,v(u,5.48),0xff8a35,1.28,.19);
      registerVolumetricLamp(scene,v(u,5.06),v(u,.22),0xff9f58,{spread:.57,power:.048});
      for(const y of [5.08,5.88]) put(new T.CylinderGeometry(.18,.18,.1,12),black,v(u,y));
      if(offset>2) continue;
      const lamp=new T.PointLight(0xff7c30,10,14,2);
      lamp.name="street-lamp";
      lamp.position.copy(v(u,5.17,-.66));
      scene.add(lamp);
    }
  }
  const beams=[[v(-9,6.8),v(9,6.8),.54,.48,0xb7250d],
    [v(0,6.9),v(0,8.35),1.24,.61,0x151820]];
  for(let i=-10;i<10;i++){
    const r=x=>.84*Math.pow(x/10,4);
    for(const [h,w,d,color] of [[8.36,.51,.88,0xc93212],[8.79,.42,1.18,0x141923],[8.03,.15,.73,0xe3ad62]]){
      beams.push([v(i,h+r(i)),v(i+1,h+r(i+1)),w,d,color]);
    }
  }
  girders(scene,beams,new T.MeshStandardMaterial({roughness:.46}));
}

export function bridge(scene,samples,half) {
  // Cable stays follow the actual deck height, including the climbing section.
  const beams=[], cables=[], strips=[];
  const point=(i,x,y)=>samples[i].point.clone().addScaledVector(samples[i].normal,x).addScaledVector(up,y);
  for(const i of [13,95]){
    const width=half+1.15;
    for(const side of [-1,1]){
      const x=side*width;
      beams.push([point(i,x,-10),point(i,x,27),1.55,1.55,0xd1d7de]);
      for(const d of [-1,1]){
        strips.push([point(i,x+.81*d,1),point(i,x+.81*d,26),.086,.086,0x86dfff]);
        for(let k=1;k<=5;k++){
          cables.push([point(i,x,15+2*k),point(i+d*2*k,x,.03),.095,.095,0x97adcb]);
        }
      }
    }
    for(const h of [11,25]) beams.push([point(i,-width,h),point(i,width,h),1.25,1.25,0xacb9ca]);
  }
  girders(scene,beams,new T.MeshStandardMaterial({roughness:.69}));
  girders(scene,cables,new T.MeshStandardMaterial({roughness:.38,metalness:.28}));
  girders(scene,strips,new T.MeshBasicMaterial({color:new T.Color(2,2,2)}));
}

export function overhead(scene,levels,height,width,depth) {
  const runs=[],clamps=[];
  for(let i=0;i<levels;i++){
    for(const side of [-1,1]){
      const z=side*(depth/2-5.8),y=(i+1)*height-.87;
      for(let j=0;j<2;j++){
        const pipe=new T.Mesh(new T.CylinderGeometry(.125,.125,width-2,12),
          new T.MeshStandardMaterial({color:j?0x9d3021:0x788897,metalness:.48,roughness:.4}));
        pipe.rotation.z=Math.PI/2;
        pipe.position.set(0,y,z+j*.4);
        scene.add(pipe);
      }
      for(let x=3-width/2;x<width/2;x+=6){
        const p=(a,b)=>new T.Vector3(x,y+a,z+b);
        clamps.push([p(-.18,-.34),p(-.18,.74),.09,.09,0x8997a5]);
        for(const b of [-.3,.7]) clamps.push([p(-.2,b),p(.85,b),.046,.046,0x718399]);
      }
      runs.push([new T.Vector3(-width/2,y+.12,z-1),new T.Vector3(width/2,y+.12,z-1),.43,.68,0x586776]);
    }
  }
  girders(scene,[...runs,...clamps],new T.MeshStandardMaterial({roughness:.44,metalness:.45}));
}
