import { skyline } from "./landscape.js";
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

import {randomStream} from "./random.js";

function panorama() {
  const rand = randomStream(613);
  const c = document.createElement("canvas");
  const w = c.width = 4096, h = c.height = 1024;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 100, 0, 530);
  sky.addColorStop(0, "#091329");
  sky.addColorStop(.58, "#263a59");
  sky.addColorStop(.92, "#667798");
  sky.addColorStop(1, "#be8b93");
  g.fillStyle = sky;
  g.fillRect(0,0,w,h);
  function glow(x,y,r,color) {
    const grad = g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);
    grad.addColorStop(1,"rgba(180,195,255,0)");
    g.fillStyle = grad;
    g.fillRect(x-r,y-r,2*r,2*r);
  }
  for(let i=0;i<1300;i++){
    g.fillStyle = "rgba(224,233,255," + rand()*.6 + ")";
    g.fillRect(rand()*w,rand()*420,1,1);
  }
  glow(2200,379,145,"#c4caf68c");
  glow(2200,379,34,"#fff4e9bb");
  g.fillStyle="#fff6ec";
  g.beginPath(); g.arc(2200,379,12,0,Math.PI*2); g.fill();
  // Thin banks of high cloud.
  g.save(); g.scale(1,.12);
  for(let i=0;i<290;i++) {
    const x=rand()*w, y=(250+rand()*225)/.12, r=35+rand()*132;
    glow(x,y,r,"#bac8e51a");
    if(x<r || x>w-r) glow(x+(x<r?w:-w),y,r,"#bac8e51a");
  }
  g.restore();
  g.fillStyle="#192640";g.fillRect(0,510,w,h-510);
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=THREE.RepeatWrapping;
  return map;
}

export function addNightSky(scene, yaw, kind="touge") {
  skyline(scene,yaw,kind);
  const geo=new THREE.SphereGeometry(1450,128,64);
  // Match the panorama's horizontal and vertical angular scales at the horizon.
  geo.scale(-1,1,1);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setY(i, (uv.getY(i)-.5)*2+.5);
  const sky=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    map:panorama(),fog:false,depthWrite:false,toneMapped:false
  }));
  sky.rotation.y=yaw+Math.PI/2;
  sky.frustumCulled=false;
  sky.renderOrder=-100;
  sky.onBeforeRender=(_,__,cam)=>{
    sky.position.copy(cam.position);
    sky.updateMatrixWorld();
  };
  scene.add(sky);
  if(kind==="touge" && typeof window!=="undefined") {
    // Keep a usable sky while the local panoramic radiance map streams in.
    new HDRLoader().load(import.meta.env.BASE_URL+"pass/kloppenheim_02_2k.hdr",map=>{
      if(!sky.parent) { map.dispose(); return; }
      sky.material.map.dispose();
      sky.material.map=map;
      sky.material.color.setRGB(.113,.17,.265);
      sky.material.toneMapped=true;
      sky.material.needsUpdate=true;
      for(let i=0;i<uv.count;i++) uv.setY(i, .5+(uv.getY(i)-.5)*.49);
      uv.needsUpdate=true;
    },undefined,()=>console.warn("Local HDR panorama unavailable"));
  }
}

// A compact floating-point reflection probe. Luminance above 1 preserves
// the shapes of the street lights in polished paint and chrome after PMREM.
export function nightEnvironment() {
  const w=768, h=384, data=new Uint16Array(w*h*4);
  const rand=randomStream(38);
  const lights=Array.from({length:26},(_,j)=>({
    x:Math.floor((j+.2+rand()*.65)*w/26),
    y:Math.floor((.526+.118*rand())*h),
    size:4+rand()*19, warm:rand()>.42
  }));
  function put(x,y,r,g,b){
    const i=4*(y*w+x);
    data[i]=THREE.DataUtils.toHalfFloat(r);
    data[i+1]=THREE.DataUtils.toHalfFloat(g);
    data[i+2]=THREE.DataUtils.toHalfFloat(b);
    data[i+3]=15360;
  }
  for(let x=0;x<w;x++){
    const a=2*Math.PI*x/w;
    const skyline=.5+.036*Math.sin(6*a)+.027*Math.sin(18*a)+.033*rand();
    for(let y=0;y<h;y++){
      const v=y/h;
      if(v<skyline) {
        const ground=.043+.024*Math.sin(3*a)*Math.sin(v*7);
        put(x,y,ground,ground*1.1,ground*1.3);
      } else {
        const k=.12+1.23*Math.exp(-10*(v-.5))+.094*Math.sin(a*4)**4;
        put(x,y,k*.61,k*.82,k*1.21);
      }
    }
  }
  for(const light of lights) {
    for(let j=-2;j<=2;j++) for(let i=0;i<light.size;i++) {
      const k=(i%7===0 ? .1 : 1)*(3-Math.abs(j))*2.4;
      put((light.x+i)%w,light.y+j,k,k*(light.warm ? .65 : 1),k*(light.warm ? .34 : 1.28));
    }
  }
  const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.needsUpdate=true;
  return tex;
}
