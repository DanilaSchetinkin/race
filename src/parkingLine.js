import * as THREE from "three";

// Paint only. The driver can run wide on the concrete and recover.
export function markCircuit(scene, samples) {
  const block = new THREE.BoxGeometry(1,1,1);
  const stripes=[], arrows=[], dummy = new THREE.Object3D();
  const floorColor=[0x52eff5,0xff983a,0x96ed89];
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
      stripes.push([dummy.matrix.clone(),i%4<2?0xef3436:0xf4eee4]);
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
  for(const [parts,power] of [[stripes,.06],[arrows,.36]]){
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
  }
  for(const [x,y,z,heading,text,color] of [
    [-30,0,-34,Math.PI/2,"01   ›   HAIRPIN","#63f0f3"],
    [32,6,34,-Math.PI/2,"02   ↑   ROOFTOP","#ffb456"],
    [-44,12,-23,.86,"03   ›   SWEEP","#96ed89"],
    [39,6,15,-Math.PI/2,"02   ↓   EXIT","#ffb456"],
  ]){
    const c=document.createElement("canvas");
    c.width=768;c.height=100;
    const g=c.getContext("2d");
    g.fillStyle="#091121";g.fillRect(0,0,768,100);
    g.fillStyle=color;g.fillRect(0,90,768,10);
    g.font="italic bold 60px Arial";g.textAlign="center";g.fillText(text,384,68);
    const map=new THREE.CanvasTexture(c);
    map.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(new THREE.BoxGeometry(9,1.17,.15),new THREE.MeshBasicMaterial({map}));
    sign.position.set(x,y+4.32,z);
    sign.rotation.y=heading+Math.PI;
    scene.add(sign);
    for(const side of [-1,1]){
      const post=new THREE.Mesh(block,new THREE.MeshStandardMaterial({color:0x434e58}));
      const roof=y===12;
      post.position.set(x+Math.cos(heading)*side*(roof?8.5:3.8),y+(roof?2.45:5.25),z-Math.sin(heading)*side*(roof?8.5:3.8));
      post.scale.set(.12,roof?4.9:1.5,.12);
      scene.add(post);
    }
    if(y===12){
      const beam=new THREE.Mesh(block,new THREE.MeshStandardMaterial({color:0x434e58}));
      beam.position.set(x,y+4.95,z);
      beam.scale.set(17.2,.18,.18);beam.rotation.y=heading;
      scene.add(beam);
    }
  }
}
