import * as THREE from "three";
import { makeHeadPaint, makeTailPaint } from "./materials.js";

// A measured-style low-beam *shape* (not a photographed lamp): broad
// lateral spread, a soft hot zone below the horizon, and a distinct top
// cutoff with the raised shoulder on the left-hand-traffic side. No
// additional shadow map or moving ground decal is required.
const beamCookies=new Map();
function lowBeamCookie(modern) {
  const key=modern?'projector':'halogen';if(beamCookies.has(key))return beamCookies.get(key);
  const width=128,height=128,data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width*2-1,v=(y+.5)/height*2-1;
    const cutoff=.11+.06*(1-THREE.MathUtils.smoothstep(u,-.28,.14));
    const edge=1-THREE.MathUtils.smoothstep(v,cutoff-.045,cutoff+(modern?.075:.16));
    const spread=Math.exp(-Math.pow(u/.88,4)-Math.pow((v+.23)/.77,2));
    const hotspot=Math.exp(-Math.pow((u+.10)/.52,2)-Math.pow((v+.035)/.24,2));
    const nearSuppression=.42+.58*THREE.MathUtils.smoothstep(v,-.68,-.18);
    const intensity=Math.min(1,edge*(spread*.65+hotspot*.43)*nearSuppression+.024*spread);
    const i=4*(y*width+x);data[i]=data[i+1]=data[i+2]=Math.round(255*intensity);data[i+3]=255;
  }
  const tex=new THREE.DataTexture(data,width,height,THREE.RGBAFormat);
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
  beamCookies.set(key,tex);return tex;
}

// Two separate optical origins illuminate the outside shoulder in a bend,
// with a longer throw and a feathered falloff instead of a single round pool.
// This is lighting only (no steering-linked or camera-linked behavior).
export function addHeadlightBeams(group, spec) {
  const length = spec.length || 4.4, width = spec.width || 1.9;
  const active=['s15','aoyama','rx7','kaze'].includes(spec.id);
  const lamps=[];
  for (const side of [-1, 1]) {
    const modern=["s15","guren","kurogane","aoyama"].includes(spec.id);
    const light = new THREE.SpotLight(modern ? 0xf2f5ff : spec.id=== "rx7" ? 0xe9f3ff : 0xffe6bd,
      active?(modern?215:195):(modern?112:103), active?75:58, active?.43:.38, active?.60:.79, active?1.52:1.7);
    light.name = side < 0 ? "Left low beam" : "Right low beam";
    const lensY=spec.id==='kaze'?.64:spec.id==='rx7'?.43:spec.id==='aoyama'?.59:.56;
    const lensZ=active?length*.47:length*.51;
    light.position.set(side * width * .32, spec.headY ?? lensY, spec.headZ ?? lensZ);
    light.target.position.set(side * width * .32 - .46 + side * .64, .02, length * .47 + 22);
    light.userData.headlight = true;
    light.userData.baseIntensity = light.intensity;
    if(active)light.map=lowBeamCookie(modern);
    lamps.push(light);
    group.add(light, light.target);
  }
  if(active)group.addEventListener('added',()=>{
    // The local high-quality beams use two projection textures. Remote lamps
    // use standard spotlights, preserving the four-car lobby texture budget.
    if(group.userData.remote)for(const light of lamps)if(light.map){light.map=null;light.intensity*=.57;light.distance=58;light.decay=1.7;light.angle=.38;light.penumbra=.79;light.userData.baseIntensity=light.intensity;}
  });
}

// A broken, elongated red reflection mask rather than a smooth neon oval.
export function makeTailReflectionTexture() {
  const w=64,h=128,data=new Uint8Array(w*h*4);
  function rnd(x,y){const n=Math.sin(x*127.1+y*311.7)*43758.5453;return n-Math.floor(n);}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=(x+.5)/w*2-1,v=(y+.5)/h;
    const taper=.32+.68*(1-v);const lateral=Math.exp(-Math.pow(u/taper,2)*4.8);
    const falloff=Math.pow(1-v,1.25)*Math.sin(Math.PI*Math.min(1,v*3.1))*.68+.24*Math.exp(-v*5)*Math.min(1,v*12);
    const grain=.40+.60*rnd(x,y)*(.55+.45*rnd(Math.floor(x/3),Math.floor(y/5)));
    const alpha=lateral*falloff*grain;
    const i=4*(y*w+x);data[i]=255;data[i+1]=25;data[i+2]=13;data[i+3]=Math.min(255,Math.round(alpha*255));
  }
  const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);tex.colorSpace=THREE.SRGBColorSpace;tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}
export function addCarLights(group, spec, ownLamps = false) {
  const length = spec.length || 4.4;
  const width = spec.width || 1.9;
  const headMat = makeHeadPaint();
  const tailMat = makeTailPaint();
  const tails = [];
  if (!ownLamps) for (const x of [-width * 0.3, width * 0.3]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.077, 0.06), headMat);
    head.position.set(x, spec.headY ?? 0.5, spec.headZ ?? length * 0.48);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.093, 0.06), tailMat);
    tail.position.set(x, spec.tailY ?? 0.47, -length * 0.5);
    tail.userData.tail = true;
    group.add(tail);
    tails.push(tailMat);
  }

  const glow = new THREE.PointLight(spec.glow || 0xd7e6ff, 0.16, 3.2, 2);
  glow.position.set(0, 0.22, 0);
  group.add(glow);

  addHeadlightBeams(group, spec);

  const mat=new THREE.MeshBasicMaterial({map:makeTailReflectionTexture(),blending:THREE.AdditiveBlending,transparent:true,opacity:.16,depthWrite:false});
  for(const side of [-1,1]){
    const streak=new THREE.Mesh(new THREE.PlaneGeometry(.76,2.7),mat);
    streak.rotation.x=-Math.PI/2;
    streak.position.set(side*width*.3,.075,-length*.5-.76);
    streak.userData.ground=true;
    group.add(streak);
  }
  group.userData.brakeReflection=mat;
  group.userData.tails = tails;
  return tails;
}

export function collectTailMaterials(group) {
  const tails = [];
  group.traverse((node) => {
    if (node.userData.tail && node.material) tails.push(node.material);
  });
  return tails;
}
