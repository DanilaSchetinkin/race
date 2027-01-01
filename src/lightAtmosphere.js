import * as THREE from 'three';

// Equirectangular, tileable cloud banks: overcast mountain sky, with small
// warm washes of light pollution near the valley horizon. No daytime HDR.
const TAU = Math.PI * 2;
const skyCanvases=new Map();
function skyTexture(canvas){const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=THREE.RepeatWrapping;return map;}
// Precompute the lattice instead of hashing four corners for every pixel.
// Extra rows cover the warped sample just outside either vertical edge.
function noiseGrid(nx, ny, seed) {
  const pitch=nx+1, values=new Float64Array(pitch*(ny+4));
  for(let b=-1;b<=ny+2;b++)for(let a=0;a<=nx;a++){
    let n=Math.imul(a%nx+1237,393555900)+Math.imul(b+seed*137,3266489917);
    n=Math.imul(n^(n>>>16),2246822519); n=Math.imul(n^(n>>>13),3266489917);
    values[(b+1)*pitch+a]=((n^(n>>>16))>>>0)/4294967295;
  }
  return (x,y)=>{
    const ix=Math.floor(x*nx), iy=Math.floor(y*ny);
    const sx=x*nx-ix, sy=y*ny-iy;
    const tx=sx*sx*(3-2*sx), ty=sy*sy*(3-2*sy);
    const i=(iy+1)*pitch+(ix<0?ix+nx:ix>=nx?ix-nx:ix);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(values[i],values[i+1],tx),
      THREE.MathUtils.lerp(values[i+pitch],values[i+pitch+1],tx),ty);
  };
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
  const warpField=noiseGrid(6,9,171), coarse=noiseGrid(9,18,16), mid=noiseGrid(22,45,71);
  const fine=noiseGrid(51,88,33), grain=noiseGrid(106,155,95), banks=noiseGrid(4,11,64);
  const city=new Float64Array(c.width);
  for(let i=0;i<c.width;i++){
    const u=i/c.width;
    city[i]=Math.pow(Math.max(0,Math.cos(TAU*(u-.64))),8)+Math.pow(Math.max(0,Math.cos(TAU*(u-.22))),15)*.45;
  }
  for(let j=0;j<c.height;j++) {
    const v=j/(c.height-1), h=Math.max(0,1-v*2);
    const horizon=Math.exp(-h*5.2), high=Math.sin(Math.PI*Math.min(1,h)*.82);
    for(let i=0;i<c.width;i++) {
      const u=i/c.width;
      const warp=warpField(u,v)-.5;
      const cloud=coarse(u+warp*.028,v+warp*.022)*.47+
        mid(u,v)*.30+fine(u+warp*.014,v)*.15+
        grain(u,v)*.08;
      const coverage=THREE.MathUtils.smoothstep(cloud,.27,.76);
      const bank=THREE.MathUtils.smoothstep(banks(u,v),.25,.78);
      const thickness=.55*coverage+.45*bank;
      const glow=city[i]*horizon;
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
  const coarse=noiseGrid(10,9,87),fine=noiseGrid(27,19,23);
  const w=384,h=192,data=new Uint16Array(w*h*4);
  for(let y=0;y<h;y++) {
    const v=y/h;
    for(let x=0;x<w;x++) {
      const u=x/w, a=u*TAU;
      const horizon=.5+.023*Math.sin(6*a)+.014*Math.sin(13*a+1.5);
      const sky=v>horizon;
      const k=sky?.10+.36*Math.exp(-Math.max(0,v-.5)*8):.027+.027*Math.exp(-Math.abs(v-horizon)*17);
      const n=.72+.32*coarse(u,v)+.10*fine(u,v);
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
