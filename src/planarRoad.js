import * as T from 'three';
import { isMobileRenderDevice } from './mobileRender.js';

// One real scene capture shared by the current road only. Render target
// dimensions are bounded independently of screen DPR and quality.
export function planarBudget(name,aspect,mobile=isMobileRenderDevice()){
  const entry=(mobile?{low:[192,500,78],medium:[256,320,100],high:[320,210,120]}:
    {low:[320,240,100],medium:[448,125,135],high:[640,80,170]})[name]||[192,500,78];
  const [long,interval,far]=entry,a=T.MathUtils.clamp(aspect||1,.25,4);
  return {width:Math.max(48,Math.round(a>=1?long:long*a)),height:Math.max(48,Math.round(a>=1?long/a:long)),interval,far,
    radius:mobile?27:name==='high'?52:40,blur:mobile&&name==='low'?0:1};
}
export function localRoadPlane(world,state){
  if(!world?.nearest||!state||!world.samples?.length)return null;
  const hit=world.nearest(state.x,state.z,state.y||0);
  if(hit.dist>world.roadHalf+3)return null;
  const a=world.samples[hit.index].point,b=world.samples[(hit.index+1)%world.samples.length].point;
  const dx=b.x-a.x,dz=b.z-a.z,dy=b.y-a.y,h=Math.hypot(dx,dz);
  if(h<.001)return null;
  const normal=new T.Vector3(-dx*dy/(h*h),1,-dz*dy/(h*h)).normalize();
  const p=hit.sample.point,point=new T.Vector3(p.x,p.y+.043,p.z);
  return new T.Plane().setFromNormalAndCoplanarPoint(normal,point);
}
// Reflect point, direction and up through the road plane. The copied
// projection preserves FOV/aspect, then an oblique near plane discards
// objects below the actual elevation (including the lower road of a flyover).
export function reflectedCamera(source,dest,plane,far,textureMatrix){
  source.updateMatrixWorld(true);
  const position=source.getWorldPosition(new T.Vector3()),n=plane.normal;
  if(plane.distanceToPoint(position)<.055)return false;
  const eye=position.clone().addScaledVector(n,-2*plane.distanceToPoint(position));
  const forward=source.getWorldDirection(new T.Vector3()).reflect(n);
  const up=new T.Vector3(0,1,0).transformDirection(source.matrixWorld).reflect(n);
  dest.position.copy(eye);dest.up.copy(up);dest.lookAt(eye.clone().add(forward));
  dest.near=source.near;dest.far=far;dest.updateMatrixWorld(true);
  dest.projectionMatrix.copy(source.projectionMatrix);
  const e=dest.projectionMatrix.elements,near=source.near;
  e[8]*=-1;e[12]*=-1;
  e[10]=-(far+near)/(far-near);e[14]=-2*far*near/(far-near);
  // Texture coordinates use the unmodified projection. Oblique clipping only
  // changes Z; this avoids projecting screen UVs from a clamped clip depth.
  textureMatrix.multiplyMatrices(dest.projectionMatrix,dest.matrixWorldInverse);
  const clip=plane.clone();clip.constant+=.014;clip.applyMatrix4(dest.matrixWorldInverse);
  const c=new T.Vector4(clip.normal.x,clip.normal.y,clip.normal.z,clip.constant);
  const q=new T.Vector4((Math.sign(c.x)+e[8])/e[0],(Math.sign(c.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
  const d=c.dot(q);if(!Number.isFinite(d)||Math.abs(d)<1e-5)return false;
  c.multiplyScalar(2/d);e[2]=c.x;e[6]=c.y;e[10]=c.z+1-.0005;e[14]=c.w;
  dest.projectionMatrixInverse.copy(dest.projectionMatrix).invert();
  return [...dest.projectionMatrix.elements].every(Number.isFinite);
}
const neutral=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);
neutral.needsUpdate=true;
export const roadPlanarUniforms={
  tRoadPlanar:{value:neutral},roadPlanarVP:{value:new T.Matrix4()},roadPlanarPlane:{value:new T.Vector4(0,1,0,0)},
  roadPlanarOrigin:{value:new T.Vector3()},roadPlanarTexel:{value:new T.Vector2(1,1)},
  roadPlanarStrength:{value:0},roadPlanarRadius:{value:0},roadPlanarPhase:{value:0},roadPlanarBlur:{value:0}
};
export function syncPlanarRoad(scene,camera){
  // Rear-view/side mirrors have different viewpoints, never sample the main
  // camera's road reflection. They keep the existing PBR/analytic fallback.
  roadPlanarUniforms.roadPlanarStrength.value=scene.userData.planarCamera===camera?scene.userData.planarStrength||0:0;
}
export function injectPlanarRoad(shader){
  Object.assign(shader.uniforms,roadPlanarUniforms);
  shader.vertexShader='varying vec3 vPlanarWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vPlanarWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader=planarRoadGLSL+shader.fragmentShader;
}
export const planarRoadGLSL=`
varying vec3 vPlanarWorld;
uniform sampler2D tRoadPlanar;
uniform mat4 roadPlanarVP;
uniform vec4 roadPlanarPlane;
uniform vec3 roadPlanarOrigin;
uniform vec2 roadPlanarTexel;
uniform float roadPlanarStrength,roadPlanarRadius,roadPlanarPhase,roadPlanarBlur;
float puddleHash63(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float puddleNoise63(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(puddleHash63(i),puddleHash63(i+vec2(1.,0.)),f.x),mix(puddleHash63(i+vec2(0.,1.)),puddleHash63(i+vec2(1.)),f.x),f.y);}
// Wetness is a local scalar water coverage, not a screen-space overlay;
// deeper patches preserve silhouettes while damp coarse aggregate scatters.
vec3 planarRoadLight63(vec3 base,vec2 metres,float water,float deep,float paint,float grit,float grazing){
  if(roadPlanarStrength<.002||water<.01)return base;
  float planeError=abs(dot(roadPlanarPlane,vec4(vPlanarWorld,1.)));
  float localMask=(1.-smoothstep(.10,.48,planeError))*(1.-smoothstep(roadPlanarRadius*.62,roadPlanarRadius,distance(vPlanarWorld.xz,roadPlanarOrigin.xz)));
  if(localMask<.005)return base;
  vec4 clip=roadPlanarVP*vec4(vPlanarWorld,1.);
  if(clip.w<=0.)return base;
  vec2 uv=clip.xy/clip.w*.5+.5;
  float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
  float border=smoothstep(.012,.065,edge);
  if(border<.005)return base;
  float micro=1.-smoothstep(.025,.17,max(length(dFdx(metres)),length(dFdy(metres))));
  float scatter=mix(1.,.095,deep);
  vec2 ripple=vec2(sin(metres.x*24.+metres.y*19.+roadPlanarPhase*1.6)+sin(metres.y*46.-metres.x*11.+roadPlanarPhase),
    cos(metres.y*23.-metres.x*13.-roadPlanarPhase*1.1)+cos(metres.x*41.+metres.y*7.));
  ripple*=scatter*micro*vec2(.0022,.0014);
  uv=clamp(uv+ripple,vec2(.003),vec2(.997));
  vec3 reflected=texture2D(tRoadPlanar,uv).rgb;
  if(roadPlanarBlur>.5){
    vec2 spread=roadPlanarTexel*mix(2.4,.28,deep);
    reflected=reflected*.54+(texture2D(tRoadPlanar,clamp(uv+spread*vec2(1.,.6),vec2(.002),vec2(.998))).rgb+
      texture2D(tRoadPlanar,clamp(uv-spread*vec2(1.,.6),vec2(.002),vec2(.998))).rgb)*.23;
  }
  // Cap HDR sources before mixing, preserve the road's own shading and paint.
  reflected*=min(1.,3.1/max(.001,max(reflected.r,max(reflected.g,reflected.b))));
  float fresnel=.025+.975*pow(clamp(grazing,0.,1.),4.);
  float film=water*mix(.13,.98,deep)*localMask*border*roadPlanarStrength;
  float coverage=clamp(film*(.21+.14*deep+.70*fresnel)*mix(.86,1.08,grit),0.,.78);
  coverage*=1.-.91*clamp(paint,0.,1.);
  return mix(base,base*mix(.48,.28,deep)+reflected*vec3(.94,.98,1.),coverage);
}
`;
export function createPlanarRoadReflection(renderer,scene,mobile=isMobileRenderDevice()){
  const virtual=new T.PerspectiveCamera(),matrix=new T.Matrix4();
  let target=null,road=null,last=-Infinity,lastPlane=null,lastEye=new T.Vector3(),lastDirection=new T.Vector3(),lastWorld=null,lastQuality='',captures=0,w=0,h=0,lastCaptureTime=-Infinity,retryAfter=-Infinity,warned=false;
  let active=0,wetness=0,phase=0,hiddenCount=0;
  const uniform=roadPlanarUniforms,dir=new T.Vector3();
  const origin=new T.Vector3();
  function invalidate(){last=-Infinity;lastPlane=null;scene.userData.planarStrength=0;uniform.roadPlanarStrength.value=0;active=0;}
  function configure(b){
    if(!target){target=new T.WebGLRenderTarget(b.width,b.height,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true,stencilBuffer:false});
      target.texture.name='V6.3 reflected scene radiance';target.texture.generateMipmaps=false;target.texture.colorSpace=T.NoColorSpace;target.texture.minFilter=target.texture.magFilter=T.LinearFilter;
      uniform.tRoadPlanar.value=target.texture;
    }else if(w!==b.width||h!==b.height)target.setSize(b.width,b.height);
    if(w!==b.width||h!==b.height){w=b.width;h=b.height;uniform.roadPlanarTexel.value.set(1/w,1/h);invalidate();lastCaptureTime=-Infinity;}
  }
  function update(world,state,camera,now,quality,water,dt=0,permit=()=>true){
    scene.userData.planarCamera=camera;wetness=T.MathUtils.clamp(water||0,0,1);phase=(phase+Math.max(0,Math.min(dt,.35)))%120;
    uniform.roadPlanarPhase.value=phase;
    if(lastWorld!==world){lastWorld=world;road=null;invalidate();lastCaptureTime=-Infinity;}
    if(!['wangan','touge'].includes(world?.kind)||wetness<.018){invalidate();return 0;}
    road??=scene.getObjectByName(world.kind==='wangan'?'wangan-asphalt':'touge-asphalt');
    if(!road?.parent){invalidate();return 0;}
    const b=planarBudget(quality,camera.aspect,mobile);configure(b);
    if(lastQuality!==quality){lastQuality=quality;invalidate();lastCaptureTime=-Infinity;}
    const plane=localRoadPlane(world,state);
    if(!plane){invalidate();return 0;}
    camera.updateMatrixWorld(true);camera.getWorldDirection(dir);
    const eye=camera.getWorldPosition(new T.Vector3());
    // If the car goes over a crest, or changes level, the old projection is
    // invalid. Do not retain the old bridge/floor even for one frame.
    if(lastPlane&&(Math.abs(lastPlane.distanceToPoint(plane.projectPoint(new T.Vector3(state.x,state.y||0,state.z),new T.Vector3())))>.34||lastPlane.normal.dot(plane.normal)<.994))invalidate();
    if(plane.distanceToPoint(eye)<.055){invalidate();return 0;}
    const moved=eye.distanceTo(lastEye),dot=dir.dot(lastDirection);
    const elapsed=now-last;
    // At a crest, an invalid capture may fade out, but it does not bypass
    // the capture rate cap. On resize/map switch, one fresh frame is allowed.
    if(now<retryAfter||(!lastPlane&&now-lastCaptureTime<b.interval)){invalidate();return 0;}
    // A parked solo car can reuse its projection while the camera is still.
    // Keep refreshing moving scenery, and resume the original cadence as
    // soon as either the camera or another vehicle can change the view.
    const still=quality==="medium" && moved<.025 && dot>.999995 &&
      !scene.children.some(o=>o.userData.remote && o.visible);
    const interval=still ? Math.max(250,b.interval) : b.interval;
    if((elapsed>=interval||!lastPlane)&&permit()){
      if(!reflectedCamera(camera,virtual,plane,b.far,matrix)){invalidate();return 0;}
      origin.set(state.x,state.y||0,state.z);
      plane.projectPoint(origin,origin);
      virtual.userData.limitRoadDetails=quality!=="high";
      virtual.layers.mask=camera.layers.mask;
      const hidden=[];
      function hide(o){if(o.visible){o.visible=false;hidden.push(o);}}
      hide(road);
      // Do not feed reflected rain particles, screen-facing sprites, or a
      // previous camera's glass inserts back into the capture. Retain the
      // entire car, façades, rail structures, trees and real lighting.
      for(const o of scene.children){
        // Skip fine overlays before the scene builds and uploads instance
        // lists. The main view, full-quality capture and shadow pass keep them.
        if(virtual.userData.limitRoadDetails && o.userData.roadReflectionDetail)hide(o);
        if(/World rain streaks|Rain impacts on road|^Tire smoke|^Rain spray/i.test(o.name))hide(o);
        if(o.userData.remote&&o.visible===false)continue;
      }
      const old=renderer.getRenderTarget(),cube=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel(),
        shadowAuto=renderer.shadowMap.autoUpdate,shadowNeed=renderer.shadowMap.needsUpdate,xr=renderer.xr.enabled;
      const viewport=renderer.getViewport(new T.Vector4()),scissor=renderer.getScissor(new T.Vector4()),scissorTest=renderer.getScissorTest();
      try{
        renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=false;
        scene.userData.planarStrength=0;uniform.roadPlanarStrength.value=0;
        renderer.setRenderTarget(target);renderer.setScissorTest(false);
        renderer.clear(true,true,true);renderer.render(scene,virtual);
        last=now;lastCaptureTime=now;lastPlane=plane.clone();lastEye.copy(eye);lastDirection.copy(dir);captures++;
        uniform.roadPlanarVP.value.copy(matrix);
        uniform.roadPlanarPlane.value.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
        uniform.roadPlanarOrigin.value.copy(origin);
        uniform.roadPlanarRadius.value=b.radius;uniform.roadPlanarBlur.value=b.blur;
      }catch(error){
        invalidate();lastCaptureTime=now;retryAfter=now+1800;
        if(!warned){warned=true;console.warn("Planar road reflection paused; PBR fallback is active.",error);}
        return 0;
      }finally{
        renderer.setRenderTarget(old,cube,mip);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);
        renderer.xr.enabled=xr;renderer.shadowMap.autoUpdate=shadowAuto;renderer.shadowMap.needsUpdate=shadowNeed;
        for(const o of hidden)o.visible=true;hiddenCount=hidden.length;
      }
      active=1;
    }else{
      // Stale reflections fade during camera snaps / rapid vehicle movement,
      // not slide around the road. Mobile refreshes intentionally less often.
      active=lastPlane?(1-T.MathUtils.smoothstep(moved,mobile?2.5:2,mobile?9:7))*T.MathUtils.smoothstep(dot,.77,.97):0;
    }
    scene.userData.planarStrength=active;uniform.roadPlanarStrength.value=active;return active;
  }
  update.invalidate=invalidate;
  update.stats=()=>({captures,width:w,height:h,active,wetness,hiddenCount,eye:virtual.position.toArray(),plane:lastPlane?.normal.toArray()||null,planeConstant:lastPlane?.constant??null});
  // Optional QA export of the actual single reflection target, not a rendered
  // imitation. No synchronous readback during normal gameplay.
  update.debugImage=()=>{
    if(!target||!lastPlane)return null;
    const half=target.texture.type===T.HalfFloatType;
    const raw=half?new Uint16Array(w*h*4):new Uint8Array(w*h*4);
    renderer.readRenderTargetPixels(target,0,0,w,h,raw);
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const ctx=c.getContext('2d'),im=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const src=4*((h-1-y)*w+x),dst=4*(y*w+x);
      for(let k=0;k<3;k++){
        const v=Math.max(0,half?T.DataUtils.fromHalfFloat(raw[src+k]):raw[src+k]/255);
        const tone=T.MathUtils.clamp((v*(2.51*v+.03))/(v*(2.43*v+.59)+.14),0,1);
        im.data[dst+k]=Math.round(255*(tone<=.0031308?12.92*tone:1.055*Math.pow(tone,1/2.4)-.055));
      }
      im.data[dst+3]=255;
    }
    ctx.putImageData(im,0,0);return c.toDataURL('image/png');
  };
  update.dispose=()=>{target?.dispose();target=null;uniform.tRoadPlanar.value=neutral;invalidate();};
  return update;
}
