import * as T from 'three';

import { isMobileRenderDevice } from './mobileRender.js';

// Two immutable texture uniforms cached for the running game. Body panels
// and multiple maps share them; they are never assigned as material.map,
// so the world's disposal pass cannot invalidate another car's texture.
const sharedWear=new Map();
export function makeWearUniform(_material,file) {
  const name=file==='road-wear.png'&&isMobileRenderDevice()?'road-wear-mobile.png':file;
  if(sharedWear.has(name))return sharedWear.get(name);
  const neutral=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  neutral.needsUpdate=true;
  const uniform={value:neutral};
  sharedWear.set(name,uniform);
  if(typeof window!=='undefined'){
    new T.TextureLoader().load(import.meta.env.BASE_URL+'pbr-v62/'+name,tex=>{
      tex.colorSpace=T.NoColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
      tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
      tex.anisotropy=4;uniform.value.dispose();uniform.value=tex;
    },undefined,()=>{});
  }
  return uniform;
}
export const roadWearGLSL=`
uniform sampler2D v62RoadWear;
// Linear packed data: R fracture depth, G bitumen repair, B tyre rubber.
// Stable metric coordinates; mip filtering suppresses far-distance aliasing.
vec3 roadWear62(vec2 metres){
  return texture2D(v62RoadWear,metres/vec2(12.,24.)+vec2(.5,.17)).rgb;
}
vec3 roadWearNormal62(vec3 p,vec3 n,float h){
  vec3 dx=dFdx(p),dy=dFdy(p),a=cross(dy,n),b=cross(n,dx);
  float det=dot(dx,a);
  return normalize(max(abs(det),1e-8)*n-sign(det)*(dFdx(h)*a+dFdy(h)*b)*.0011);
}
`;
// Inject after existing base asphalt PBR but before markings so paint remains
// in place; cracks depress the substrate, rubber polishes and seals roughen.
export const asphaltWearGLSL=(coords,wet,strength='1.')=>`
  vec3 wear62=roadWear62(${coords})*${strength};
  diffuseColor.rgb*=1.-wear62.r*.64-wear62.g*.18-wear62.b*.37;
  roughnessFactor=clamp(roughnessFactor+wear62.r*.13+wear62.g*.055-wear62.b*.12, .15,.98);
`;
