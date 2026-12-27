import {registerVolumetricLamp} from './volumetricLight.js';
import * as THREE from "three";
import { randomStream } from "./random.js";
import { rampHolesForFloor } from "./driftZone.js";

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
  return new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.78,roughness:.36});
}

// Two enclosed concrete decks use realistic suspended LED batten
// housings; the rooftop uses poles built against the parapet. Light pools
// originate directly under a subset of the actual fixtures.
export function garageLights(scene, columns, floors, height, width, depth) {
  const hardware=[], lenses=[], warm=[], cables=[],reflectors=[];
  const rand=randomStream(982);
  const lampMaterial=new THREE.MeshStandardMaterial({color:0xe4eef5,emissive:0xd9edff,emissiveIntensity:1.65,roughness:.43});
  const warmMaterial=new THREE.MeshStandardMaterial({color:0xffe9c5,emissive:0xffc48b,emissiveIntensity:1.50,roughness:.45});
  function light(x,y,z,watts,tint,far=27,secondary=false){
    // Shielded, downward-facing luminaire. Omnidirectional point lights
    // near the ceiling overexpose the concrete immediately above each lamp.
    const l=new THREE.SpotLight(tint,watts,far,Math.PI*.39,.64,2);
    l.position.set(x,y-.20,z);l.target.position.set(x,y-5.8,z);
    l.name="shielded parking light";l.userData.nearOnly=secondary;scene.add(l,l.target);
  }
  for(let f=0;f<floors;f++){
    const y=f*height;
    if(f<floors-1){
      const holes=rampHolesForFloor(f+1);
      const clear=(x,z)=>!holes.some(h=>x+1.9>h.x0-.25&&x-1.9<h.x1+.25&&z+.4>h.z0-.25&&z-.4<h.z1+.25);
      const fixtureY=y+height-.86;
      const zs=f===0?[-36,-14,10,34]:[-34,-10,16,34];
      for(const z of zs)for(let x=-78;x<=78;x+=12){
        if(!clear(x,z)) continue;
        hardware.push([x,fixtureY+.10,z,3.54,.18,.38]);
        reflectors.push([x,fixtureY+.024,z-.155,3.38,.035,.075],[x,fixtureY+.024,z+.155,3.38,.035,.075]);
        hardware.push([x-1.25,fixtureY+.32,z,.055,.48,.055],[x+1.25,fixtureY+.32,z,.055,.48,.055]);
        cables.push([x,fixtureY+.35,z,.018,.34,.018]);
        const amber=(x===-18&&z===(f===0?10:-10))||((x+78)%48===0&&Math.abs(z)>30);
        const group=amber?warm:lenses;
        registerVolumetricLamp(scene,new THREE.Vector3(x,fixtureY-.08,z),new THREE.Vector3(x,y+.13,z),amber?0xffd7a4:0xd7e9ff,{spread:.88,power:.045});
        // Two separate tubes behind frosted diffuser, metal endcaps.
        for(const offset of [-.085,.085])group.push([x,fixtureY-.016,z+offset,3.27,.09,.11]);
        hardware.push([x-1.70,fixtureY-.01,z,.12,.15,.37],[x+1.70,fixtureY-.01,z,.12,.15,.37]);
      }
      const mainZ=f===0?-36:34,secondZ=f===0?10:-10;
      for(const [x,z,i] of [[-42,mainZ,0],[-6,mainZ,1],[42,mainZ,2],[-18,secondZ,3],[30,secondZ,4]]){
        if(clear(x,z))light(x,fixtureY,z,67+rand()*15,i===3?0xffd7a4:0xd7e9ff,35,i===3||i===4);
      }
      // A warm/neutral pool at each approach, below its physical fixture.
      const rampX=f===0?78:-78,rampZ=f===0?-14:16;
      if(clear(rampX,rampZ))light(rampX,fixtureY,rampZ,79,0xffdbb0,29,true);
      if(f===1&&clear(78,16))light(78,fixtureY,16,76,0xd7e9ff,30,true);
    }else{
      for(const side of [-1,1])for(const x of [-69,-30,10,50,78]){
        const z=side*(depth/2-.25-2.7),lampY=y+4.82;
        lenses.push([x,lampY,z,.28,.045,.73]);
        registerVolumetricLamp(scene,new THREE.Vector3(x,lampY-.06,z),new THREE.Vector3(x,y+.13,z),0xd3e7ff,{spread:.70,power:.073});
        if(x===-30||x===50)light(x,lampY,z,88,0xd3e7ff,38,side===1&&x===50);
      }
    }
  }
  batch(scene,new THREE.MeshStandardMaterial({color:0x747b79,metalness:.45,roughness:.64}),hardware);
  batch(scene,new THREE.MeshStandardMaterial({color:0x424846,roughness:.7}),cables);
  batch(scene,new THREE.MeshStandardMaterial({color:0xbfc6bf,metalness:.28,roughness:.6}),reflectors);
  batch(scene,lampMaterial,lenses);
  batch(scene,warmMaterial,warm);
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
