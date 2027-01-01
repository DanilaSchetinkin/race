import { skyline } from "./landscape.js";
import * as THREE from "three";
import { tougeCloudTexture } from "./lightAtmosphere.js";

import {randomStream} from "./random.js";

export function addNightSky(scene, yaw, kind="touge") {
  skyline(scene,yaw,kind);
  const geo=new THREE.SphereGeometry(1450,128,64);
  // A continuous overcast equirectangular sky: brighter over urban districts.
  geo.scale(-1,1,1);
  const sky=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    map:tougeCloudTexture(kind!=="touge"),fog:false,depthWrite:false,toneMapped:false
  }));
  sky.rotation.y=yaw+Math.PI/2;
  sky.frustumCulled=false;
  sky.renderOrder=100; // Let opaque scenery reject covered sky pixels.
  sky.onBeforeRender=(_,__,cam)=>{
    sky.position.copy(cam.position);
    sky.updateMatrixWorld();
  };
  scene.add(sky);

}

// A compact floating-point reflection probe. Luminance above 1 preserves
// the shapes of the street lights in polished paint and chrome after PMREM.
export function nightEnvironment() {
  const w=768, h=384, data=new Uint16Array(w*h*4);
  const rand=randomStream(38);
  // Different architectural blocks, diffuse sky and sparse elongated
  // practical fixtures. Float radiance makes a reflected highlight remain
  // bright without baking the surrounding bodywork white.
  const buildings=Array.from({length:42},(_,j)=>({
    x:Math.floor(j*w/42+rand()*5),width:8+Math.floor(rand()*16),
    floors:3+Math.floor(rand()*10),warm:rand()>.42,win:rand()>.25
  }));
  const lights=Array.from({length:22},(_,j)=>({
    x:Math.floor((j+.2+rand()*.65)*w/22),y:Math.floor((.515+.095*rand())*h),
    size:2+rand()*8,warm:rand()>.40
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
    const skyline=.5+.023*Math.sin(6*a)+.014*Math.sin(18*a);
    for(let y=0;y<h;y++){
      const v=y/h;
      const glow=.15+.11*Math.pow(Math.max(0,Math.cos(a-2.7)),6);
      if(v<skyline) {
        const ground=.031+.023*Math.exp(-Math.abs(v-.5)*17)+.008*Math.sin(3*a)*Math.sin(v*7);
        put(x,y,ground,ground*1.1,ground*1.25);
      } else {
        const k=.08+(.35+glow)*Math.exp(-8*(v-.5))+.018*Math.sin(a*4)**4;
        put(x,y,k*.66,k*.83,k*1.13);
      }
    }
  }
  for(const block of buildings){
    const base=Math.floor(h*.50),height=block.floors*3;
    for(let i=0;i<block.width;i++)for(let j=0;j<height;j++) {
      const x=(block.x+i)%w,y=base+j;
      const frame=i%4===0||j%3===0;
      let lum=.040+(j/height)*.023;
      if(!frame&&block.win&&rand()>.58)lum=block.warm?.65+.85*rand():.34+.48*rand();
      put(x,y,lum*(block.warm?1.08:.78),lum*.91,lum*(block.warm?.59:1.04));
    }
  }
  for(const light of lights) {
    for(let j=-1;j<=1;j++) for(let i=0;i<light.size;i++) {
      const k=(j===0?1:.40)*(1-.24*Math.abs(i-light.size/2)/light.size)*5.0;
      put((light.x+i)%w,light.y+j,k,k*(light.warm ? .76 : .94),k*(light.warm ? .48 : 1.15));
    }
  }
  const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.needsUpdate=true;
  return tex;
}
