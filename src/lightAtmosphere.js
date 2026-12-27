import * as THREE from 'three';

// Equirectangular, tileable cloud banks: overcast mountain sky, with small
// warm washes of light pollution near the valley horizon. No daytime HDR.
const TAU = Math.PI * 2;
const skyCanvases=new Map();
function skyTexture(canvas){const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;return map;}
function noiseGrid(x, y, nx, ny, seed) {
  const ix=Math.floor(x*nx), iy=Math.floor(y*ny);
  const sx=x*nx-ix, sy=y*ny-iy;
  const tx=sx*sx*(3-2*sx), ty=sy*sy*(3-2*sy);
  function value(a,b) {
    let n=Math.imul(((a%nx)+nx)%nx+1237,393555900)+Math.imul(b+seed*137,3266489917);
    n=Math.imul(n^(n>>>16),2246822519); n=Math.imul(n^(n>>>13),3266489917);
    return ((n^(n>>>16))>>>0)/4294967295;
  }
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(value(ix,iy),value(ix+1,iy),tx),THREE.MathUtils.lerp(value(ix,iy+1),value(ix+1,iy+1),tx),ty);
}
export function tougeCloudTexture(urban=false) {
  const key=Boolean(urban);
  // Reuse the CPU panorama on a map switch; each scene still owns its own
  // disposable GPU texture. Avoid regenerating 1.18 million sky pixels.
  if(skyCanvases.has(key))return skyTexture(skyCanvases.get(key));
  const c=document.createElement('canvas'); c.width=1536; c.height=768;
  const ctx=c.getContext('2d'); const image=ctx.createImageData?.(c.width,c.height);
  if (!image?.data) {
    // Texture-less render contexts can still construct/export scene geometry.
    return skyTexture(c);
  }
  // Horizontally layered overcast, cloud-base glow diffused by humid air.
  // Noise is periodic at the panorama seam; all features are generated locally.
  for(let j=0;j<c.height;j++) {
    const v=j/(c.height-1), h=Math.max(0,1-v*2);
    const horizon=Math.exp(-h*5.2), high=Math.sin(Math.PI*Math.min(1,h)*.82);
    for(let i=0;i<c.width;i++) {
      const u=i/c.width;
      const warp=noiseGrid(u,v,6,9,171)-.5;
      const cloud=noiseGrid(u+warp*.028,v+warp*.022,9,18,16)*.47+
        noiseGrid(u,v,22,45,71)*.30+noiseGrid(u+warp*.014,v,51,88,33)*.15+
        noiseGrid(u,v,106,155,95)*.08;
      const coverage=THREE.MathUtils.smoothstep(cloud,.27,.76);
      const bank=THREE.MathUtils.smoothstep(noiseGrid(u,v,4,11,64),.25,.78);
      const thickness=.55*coverage+.45*bank;
      const cityA=Math.pow(Math.max(0,Math.cos(TAU*(u-.64))),8);
      const cityB=Math.pow(Math.max(0,Math.cos(TAU*(u-.22))),15)*.45;
      const glow=(cityA+cityB)*horizon;
      const moist=(.5+.7*thickness)*horizon;
      const k=(j*c.width+i)*4;
      image.data[k]=(urban?11:8)+(urban?34:20)*horizon+(urban?17:10)*glow+13*moist-4*thickness*high;
      image.data[k+1]=(urban?16:12)+(urban?33:22)*horizon+(urban?14:7)*glow+12*moist-5*thickness*high;
      image.data[k+2]=(urban?24:19)+(urban?36:31)*horizon+(urban?10:4)*glow+11*moist-6*thickness*high;
      image.data[k+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  skyCanvases.set(key,c);
  return skyTexture(c);
}

// Reflection probe for overcast mountains, rather than a ring of saturated
// high-energy city lamps. Local lights on the road render actual highlights;
// the probe keeps broad sky reflections on the roof and wet pavement soft.
export function tougeReflection() {
  const w=384,h=192,data=new Uint16Array(w*h*4);
  for(let y=0;y<h;y++) {
    const v=y/h;
    for(let x=0;x<w;x++) {
      const u=x/w, a=u*TAU;
      const horizon=.5+.023*Math.sin(6*a)+.014*Math.sin(13*a+1.5);
      const sky=v>horizon;
      const k=sky?.10+.36*Math.exp(-Math.max(0,v-.5)*8):.027+.027*Math.exp(-Math.abs(v-horizon)*17);
      const n=.72+.32*noiseGrid(u,v,10,9,87)+.10*noiseGrid(u,v,27,19,23);
      const valley=sky?0:Math.pow(Math.max(0,Math.cos(a-3.4)),10)*Math.exp(-Math.abs(v-horizon)*60)*.11;
      const p=4*(y*w+x);
      data[p]=THREE.DataUtils.toHalfFloat(k*n*.68+valley);
      data[p+1]=THREE.DataUtils.toHalfFloat(k*n*.89+valley*.68);
      data[p+2]=THREE.DataUtils.toHalfFloat(k*n*1.16+valley*.42);
      data[p+3]=15360;
    }
  }
  const map=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  map.mapping=THREE.EquirectangularReflectionMapping;
  map.needsUpdate=true;
  return map;
}
