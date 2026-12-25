import * as THREE from "three";
import { randomStream } from "./random.js";

function batch(scene, material, parts) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, parts.length);
  const pivot = new THREE.Object3D();
  parts.forEach(([x,y,z,w,h,d,yaw=0],i) => {
    pivot.position.set(x,y,z);
    pivot.rotation.y=yaw;
    pivot.scale.set(w,h,d);
    pivot.updateMatrix();
    mesh.setMatrixAt(i,pivot.matrix);
  });
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function lightStrip(color) {
  return new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:1.55,roughness:.36});
}

// Floor colours double as navigation cues on the two ramps.
export function garageLights(scene, columns, floors, height, width, depth) {
  const hardware=[];
  const bands=[0x54d9fa,0xff983f,0x82e0a9];
  for(let i=0;i<floors;i++){
    const y=i*height;
    const lamps=[];
    for(const {x,z,half} of columns) {
      const w=2*half;
      lamps.push([x,y+1.24,z,w+.02,.11,w+.02]);
      hardware.push([x,y+.22,z,w+.075,.44,w+.075]);
    }
    for (const sign of [-1,1]) {
      for(let x=-width/2+5;x<width/2-2;x+=10){
        const z=sign*(depth/2-.28);
        hardware.push([x,y+height-.46,z,8.9,.18,.18]);
        lamps.push([x,y+height-.5,z-sign*.10,8.65,.065,.05]);
      }
    }
    batch(scene,lightStrip(bands[i]),lamps);
  }
  batch(scene,new THREE.MeshStandardMaterial({color:0x303847,metalness:.64,roughness:.42}),hardware);
}

export function portStructures(scene,samples,half) {
  const concrete=[], steel=[], beacons=[];
  const frame = new THREE.MeshStandardMaterial({color:0x626e82,metalness:.68,roughness:.38});
  samples.forEach(({point:p,tangent:t,normal:n},i)=>{
    const yaw=Math.atan2(t.x,t.z);
    if(i%9===0) {
      concrete.push([p.x,(p.y-9.9)/2,p.z,2.4,p.y+9.1,2.4,yaw]);
      concrete.push([p.x,p.y-.43,p.z,half*1.95,.72,1.9,yaw]);
    }
    if(i%52 !== 12) return;
    const span=half+1.6;
    for(const side of [-1,1]){
      const x=p.x+n.x*span*side,z=p.z+n.z*span*side;
      steel.push([x,p.y+3.45,z,.24,7,.28,yaw]);
      beacons.push([x,p.y+7,z,.14,.12,.14,yaw]);
    }
    steel.push([p.x,p.y+6.8,p.z,2*span,.28,.45,yaw]);
    steel.push([p.x,p.y+6.25,p.z,2*span,.14,.35,yaw]);
    for(let k=-span;k<span;k+=1.2) steel.push([p.x+n.x*k,p.y+6.5,p.z+n.z*k,.08,.56,.14,yaw]);
    const c=document.createElement("canvas");
    c.width=512;c.height=128;
    const g=c.getContext("2d");
    g.fillStyle="#07483c";g.fillRect(0,0,512,128);
    g.strokeStyle="#c7eddf";g.lineWidth=5;g.strokeRect(5,5,502,118);
    g.fillStyle="#eefdf2";g.font="bold 44px sans-serif";
    g.fillText(p.y<2.2?"港湾地区":"湾岸線",32,56);
    g.font="bold 28px Arial";
    g.fillText(p.y<2.2?"PORT TERMINAL":"WANGAN ROUTE",32,96);
    g.font="bold 76px Arial";g.fillText("↑",405,86);
    const map=new THREE.CanvasTexture(c);
    map.colorSpace=THREE.SRGBColorSpace;
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(6.6,1.65),new THREE.MeshBasicMaterial({map}));
    sign.position.copy(p).addScaledVector(t,-.31);
    sign.position.y+=6.2;
    sign.rotation.y=yaw+Math.PI;
    scene.add(sign);
  });
  batch(scene,new THREE.MeshStandardMaterial({color:0x535c6a,roughness:.9}),concrete);
  batch(scene,frame,steel);
  batch(scene,lightStrip(0xff3524),beacons);
}

export function contactShadow(group, spec) {
  const n=96, data=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=(i%n+.5)/n*2-1, z=(Math.floor(i/n)+.5)/n*2-1;
    const d=Math.hypot(x*x,z*z);
    data[4*i+3]=Math.round(215*(1-THREE.MathUtils.smoothstep(d,.21,.94)));
  }
  const map=new THREE.DataTexture(data,n,n);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  const shade=new THREE.Mesh(new THREE.PlaneGeometry((spec?.width||1.86)*1.62,(spec?.length||4.4)*1.35),
    new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  shade.userData.ground=true;
  shade.rotation.x=-Math.PI/2;
  shade.position.y=.068;
  shade.renderOrder=-1;
  group.add(shade);
}

// Several scales of aggregate keep the highway and concrete from looking polished.
export function roadFinish(road, indoor) {
  const rand=randomStream(913);
  const m=road.material;
  const n=512, pixels=new Uint8Array(n*n*4);
  for(let i=0;i<n*n;i++){
    const x=i%n*2*Math.PI/n,y=Math.floor(i/n)*2*Math.PI/n;
    const streak=Math.cos(47*x+Math.sin(4*y))*.1;
    pixels[4*i]=Math.round(126+55*(rand()-.5+streak));
    pixels[4*i+1]=Math.round(126+55*(rand()-.5));
    pixels[4*i+2]=255;
    pixels[4*i+3]=Math.round(128+Math.sin(7*x+3*y+Math.cos(5*y+12*x)*2)*11+rand()*67);
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.generateMipmaps=true;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  m.normalMap=map;
  m.normalScale.setScalar(indoor?.19:.32);
  m.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <roughnessmap_fragment>",`
      float grain=texture2D(normalMap,vNormalMapUv*vec2(2.,.34)).a;
      float lane=abs(vNormalMapUv.x-.5);
      float stripe=1.-smoothstep(.004,.006,abs(lane-.454));
      float wear=1.-smoothstep(.015,.058,abs(abs(lane-.229)-.078));
      diffuseColor.rgb*=.72+.41*grain-.24*wear;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(${indoor?"0.72,.44,.12":".55,.58,.61"}),stripe);
      float roughnessFactor=${indoor?".29":".44"}+.17*grain-.035*wear;
    `);
  };
}
