import {cullStaticInstances} from "./staticVisibility.js";
import * as THREE from "three";

// Paint only. The driver can run wide on the concrete and recover.
export function markCircuit(scene, samples) {
  const block = new THREE.BoxGeometry(1,1,1);
  const stripes=[], arrows=[], dummy = new THREE.Object3D();
  const floorColor=[0xc9d3cd,0xd7c9a1,0xc0cdbf];
  for(let i=0;i<samples.length;i++){
    const s=samples[i], next=samples[(i+1)%samples.length];
    const turn=s.normal.dot(samples[(i+6)%samples.length].tangent);
    const y=s.point.y;
    if(Math.abs(y-6*Math.round(y/6))>.06) continue;
    if(Math.abs(turn)>.15){
      const offset=Math.sign(turn)*6.81;
      const a=s.point.clone().addScaledVector(s.normal,offset);
      const b=next.point.clone().addScaledVector(next.normal,offset);
      dummy.position.copy(a).lerp(b,.5);
      dummy.position.y+=.055;
      dummy.rotation.set(0,Math.atan2(b.x-a.x,b.z-a.z),0);
      dummy.scale.set(.79,.018,a.distanceTo(b)+.01);
      dummy.updateMatrix();
      stripes.push([dummy.matrix.clone(),i%4<2?0xb15a4b:0xdad7ca]);
    }
    if(i%18!==9) continue;
    const yaw=Math.atan2(s.tangent.x,s.tangent.z);
    const color=floorColor[Math.round(y/6)];
    for(const dir of [-1,1]){
      dummy.position.copy(s.point).addScaledVector(s.normal,dir*.51);
      dummy.position.y+=.055;
      dummy.rotation.set(0,yaw+dir*.82,0);
      dummy.scale.set(.29,.012,1.58);
      dummy.updateMatrix();
      arrows.push([dummy.matrix.clone(),color]);
    }
  }
  for(const [parts,power] of [[stripes,.012],[arrows,.035]]){
    const material=new THREE.MeshStandardMaterial({roughness:.65});
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",
        "outgoingLight+=diffuseColor.rgb*"+power+";\n#include <opaque_fragment>");
    };
    material.customProgramCacheKey=()=>"circuit"+power;
    const mesh=new THREE.InstancedMesh(block,material,parts.length);
    parts.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,new THREE.Color(color));
    });
    scene.add(mesh);
    cullStaticInstances(scene,mesh);
  }
  const support=new THREE.MeshStandardMaterial({color:0x434e58});
  for(const [x,y,z,heading,text,color] of [
    [-30,0,-34,Math.PI/2,"1F   出口   EXIT  →","#80b9c3"],
    [32,6,34,-Math.PI/2,"2F   屋上へ   ROOF  ↑","#c7aa72"],
    [-44,12,-23,.86,"3F   屋上   ROOF  →","#a0bea4"],
    [39,6,15,-Math.PI/2,"2F   出口へ   EXIT  ↓","#c7aa72"],
  ]){
    const c=document.createElement("canvas");
    c.width=768;c.height=100;
    const g=c.getContext("2d");
    g.fillStyle="#183a46";g.fillRect(0,0,768,100);
    g.strokeStyle="#b9c9c4";g.lineWidth=3;g.strokeRect(4,4,760,88);
    g.fillStyle=color;g.fillRect(0,90,768,10);
    g.font='bold 49px "Noto Sans CJK JP", "Yu Gothic", Arial, sans-serif';g.textAlign="center";g.fillText(text,384,68);
    const map=new THREE.CanvasTexture(c);
    map.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(new THREE.BoxGeometry(7.5,.97,.15),new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.24,roughness:.58}));
    sign.position.set(x,y+4.32,z);
    sign.rotation.y=heading+Math.PI;
    scene.add(sign);
    for(const side of [-1,1]){
      const post=new THREE.Mesh(block,support);
      const roof=y===12;
      post.position.set(x+Math.cos(heading)*side*(roof?8.5:3.25),y+(roof?2.45:5.25),z-Math.sin(heading)*side*(roof?8.5:3.25));
      post.scale.set(.12,roof?4.9:1.5,.12);
      scene.add(post);
    }
    if(y===12){
      const beam=new THREE.Mesh(block,support);
      beam.position.set(x,y+4.95,z);
      beam.scale.set(17.2,.18,.18);beam.rotation.y=heading;
      scene.add(beam);
    }
  }
}
