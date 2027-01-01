import * as T from 'three';
import {Pass,FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

// All sources are registered from the actual fixture positions. No invisible
// proxy lights, altered route geometry or dependence on the driving state.
const MAX_LAMPS=14;
export function registerVolumetricLamp(scene,origin,aim,tint,{spread=.62,power=.18}={}){
 const delta=aim.clone().sub(origin),length=delta.length();
 if(length<.1)return;
 const entry={origin:origin.clone(),axis:delta.normalize(),length,spread:T.MathUtils.clamp(spread,.12,1.15),color:new T.Color(tint),power};
 (scene.userData.volumetricLamps??=[]).push(entry);
 return entry;
}
export function volumeBudget(quality,w,h,mobile=false){
 const name=['low','medium','high'].includes(quality)?quality:'low';
 const max=(mobile?{low:256,medium:352,high:480}:{low:320,medium:560,high:800})[name];
 const ratio=Math.min(name==='high'?.60:name==='medium'?.48:.40,max/Math.max(1,w,h));
 return {width:Math.max(1,Math.round(w*ratio)),height:Math.max(1,Math.round(h*ratio)),
  lamps:(mobile?{low:6,medium:9,high:12}:{low:8,medium:11,high:MAX_LAMPS})[name],
  distance:(mobile?{low:70,medium:90,high:112}:{low:90,medium:115,high:145})[name],
  shadowSamples:name==='high'&&!mobile?3:name==='low'?0:2};
}
// CPU counterpart of the finite cone intersection (unit ray and axis).
// Unlike a transparent cone shell, the integrated interval ends at the
// opaque scene depth, even when the viewer is *inside* the volume.
export function coneInterval(eye,ray,origin,axis,length,spread,depth=300){
 const q=eye.clone().sub(origin),v=q.dot(axis),w=ray.dot(axis);
 let lo=0,hi=Math.min(300,depth);
 if(Math.abs(w)<1e-6){if(v<0||v>length)return null;}
 else{const a=-v/w,b=(length-v)/w;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
 if(hi<=lo)return null;
 const k=1+spread*spread,A=1-k*w*w,B=q.dot(ray)-k*v*w,C=q.lengthSq()-k*v*v;
 if(Math.abs(A)<1e-6){
  if(Math.abs(B)<1e-6){if(C>0)return null;}
  else if(B>0)hi=Math.min(hi,-C/(2*B));else lo=Math.max(lo,-C/(2*B));
 } else{
  const d=B*B-A*C;
  if(d<0){if(A>0)return null;}
  else{
   const a=(-B-Math.sqrt(d))/A,b=(-B+Math.sqrt(d))/A,r0=Math.min(a,b),r1=Math.max(a,b);
   if(A>0){lo=Math.max(lo,r0);hi=Math.min(hi,r1);}
   else{const h=Math.min(hi,r0),l=Math.max(lo,r1);if(h-lo>hi-l)hi=h;else lo=l;}
  }
 }
 return hi>lo?[lo,hi]:null;
}
const vertex=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const depthFunctions=`
 uniform sampler2D tDepth;uniform mat4 invProjection;
 vec3 viewPoint(vec2 uv,float z){vec4 p=invProjection*vec4(uv*2.-1.,z*2.-1.,1.);return p.xyz/p.w;}
 float sceneDistance(vec2 uv){float z=texture2D(tDepth,uv).r;return z>=.999999?300.:min(300.,length(viewPoint(uv,z)));}
 float packDistance(float d){return log2(1.+d)/9.;}
 float unpackDistance(float d){return exp2(d*9.)-1.;}
`;
const scatterFragment=`
 varying vec2 vUV;
 ${depthFunctions}
 uniform mat4 projection;uniform int count,shadowSamples;
 uniform vec4 source[${MAX_LAMPS}],direction[${MAX_LAMPS}],radiance[${MAX_LAMPS}];
 // xyz origin, w length; xyz axis, w tangent cone angle; rgb tint, w power
 uniform float moisture,visibleDistance;
 bool interval(vec3 ray,vec4 s,vec4 d,float depth,out float lo,out float hi){
  vec3 q=-s.xyz;float v=dot(q,d.xyz),w=dot(ray,d.xyz);
  lo=.12;hi=depth;
  if(abs(w)<.000001){if(v<0.||v>s.w)return false;}
  else{float a=-v/w,b=(s.w-v)/w;lo=max(lo,min(a,b));hi=min(hi,max(a,b));}
  if(hi<=lo)return false;
  float k=1.+d.w*d.w,A=1.-k*w*w,B=dot(q,ray)-k*v*w,C=dot(q,q)-k*v*v;
  if(abs(A)<.000001){
   if(abs(B)<.000001){if(C>0.)return false;}
   else if(B>0.)hi=min(hi,-C/(2.*B));else lo=max(lo,-C/(2.*B));
  }else{
   float delta=B*B-A*C;
   if(delta<0.){if(A>0.)return false;}
   else{
    float root=sqrt(max(0.,delta)),a=(-B-root)/A,b=(-B+root)/A,r0=min(a,b),r1=max(a,b);
    if(A>0.){lo=max(lo,r0);hi=min(hi,r1);}
    else{float h=min(hi,r0),l=max(lo,r1);if(h-lo>hi-l)hi=h;else lo=l;}
   }
  }
  return hi>lo;
 }
 // Approximate light-path blocking from visible geometry. Do not treat
 // arbitrary surfaces in front of a projected light ray as blockers; they
 // must be close to the actual 3D sample. The camera-path clip above is exact.
 float visibility(vec3 a,vec3 p){
  float vis=1.;
  for(int j=0;j<3;j++){
   if(j>=shadowSamples)break;
   vec3 q=mix(a,p,(float(j)+1.)/(float(shadowSamples)+1.));
   vec4 clip=projection*vec4(q,1.);
   if(clip.w<=0.)continue;
   vec2 uv=clip.xy/clip.w*.5+.5;
   if(min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y))<.003)continue;
   float z=texture2D(tDepth,uv).r;if(z>=.999999)continue;
   vec3 surface=viewPoint(uv,z);
   float gap=surface.z-q.z;
   float width=max(.28,-q.z*.012);
   if(gap>-.045&&gap<width)vis*=mix(.62,1.,smoothstep(.05,width,gap));
  }
  return vis;
 }
 float density(vec3 ray,float t,vec4 s,vec4 d){
  vec3 p=ray*t-s.xyz;float h=max(0.,dot(p,d.xyz)),rel=h/s.w;
  float radius=max(.10,h*d.w);
  float r=length(p-d.xyz*h)/radius;
  float radial=1.-smoothstep(.10,.99,r);
  float endFade=1.-smoothstep(.78,1.,rel);
  float startFade=smoothstep(.008,.075,rel);
  return radial*radial*startFade*endFade/(1.+.037*h*h);
 }
 void main(){
  float depth=sceneDistance(vUV);vec3 ray=normalize(viewPoint(vUV,.99));
  vec3 scattering=vec3(0.);
  if(depth>2.2){
   for(int i=0;i<${MAX_LAMPS};i++){
    if(i>=count)break;
    vec4 s=source[i],d=direction[i],c=radiance[i];
    float lo,hi;
    if(!interval(ray,s,d,depth,lo,hi))continue;
    float span=hi-lo,mid=(lo+hi)*.5;
    float integrated=(density(ray,lo+span*.20,s,d)*.30+density(ray,mid,s,d)*.40+density(ray,hi-span*.20,s,d)*.30)*span;
    if(integrated<.002)continue;
    float phase=.78+.22*pow(max(0.,dot(d.xyz,-ray)),2.);
    float vis=visibility(s.xyz,ray*mid);
    float nearFade=smoothstep(1.7,5.4,mid);
    float farFade=1.-smoothstep(visibleDistance*.72,visibleDistance,mid);
    scattering+=c.rgb*c.w*integrated*phase*vis*nearFade*farFade;
   }
  }
  // Fog must not turn a saturated lamp core or the whole frame white.
  scattering*=mix(.64,1.12,moisture)*smoothstep(2.2,6.6,depth);
  scattering=min(scattering,vec3(.50));
  gl_FragColor=vec4(scattering,packDistance(depth));
 }`;
export const volumeResolveGLSL=`
 varying vec2 vUV;
 ${depthFunctions}
 uniform sampler2D volumeTex;uniform vec2 volumeSize;
 uniform mat4 cameraWorld;uniform float roadY,humidity,density,maximum,heightScale;
 uniform vec3 hazeColor;
 vec3 volumeAt(float depth){
  // Bilateral reconstruction: don't interpolate a bright beam across a
  // dark car, column, tree trunk or nearer piece of guardrail.
  vec2 pos=vUV*volumeSize-.5,base=floor(pos),f=fract(pos);
  vec3 sum=vec3(0.);float total=0.;
  float tolerance=max(.90,depth*.048);
  for(int y=0;y<2;y++)for(int x=0;x<2;x++){
   vec2 offset=vec2(float(x),float(y));
   vec2 uv=clamp((base+offset+.5)/volumeSize,.5/volumeSize,1.-.5/volumeSize);
   vec4 c=texture2D(volumeTex,uv);
   float edge=1.-smoothstep(tolerance*.42,tolerance*1.65,abs(unpackDistance(c.a)-depth));
   float bilinear=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y);
   float weight=edge*bilinear;sum+=c.rgb*weight;total+=weight;
  }
  return total>.025?sum/total*min(1.,total*4.):vec3(0.);
 }
 vec4 resolveVolume(float depth){
  vec3 direction=normalize(mat3(cameraWorld)*normalize(viewPoint(vUV,.99)));
  float rayLength=max(0.,min(depth,200.)-7.5);
  float y1=cameraWorld[3].y+direction.y*(7.5+rayLength*.24)-roadY;
  float y2=cameraWorld[3].y+direction.y*(7.5+rayLength*.72)-roadY;
  float height=.5*(exp(-max(0.,y1-.25)/heightScale)+exp(-max(0.,y2-.25)/heightScale));
  float opacity=min(maximum,1.-exp(-density*mix(.72,1.18,humidity)*rayLength*height));
  vec3 beam=volumeAt(depth)*smoothstep(2.2,6.6,depth);
  return vec4(hazeColor*opacity+beam,opacity);
 }`;
const resolveFragment=volumeResolveGLSL+"\nvoid main(){gl_FragColor=resolveVolume(sceneDistance(vUV));}";
const blendFragment=`varying vec2 vUV;uniform sampler2D resolved;void main(){gl_FragColor=texture2D(resolved,vUV);}`;
function target(name,type){
 const t=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false,stencilBuffer:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter});
 t.texture.name=name;t.texture.generateMipmaps=false;return t;
}
function shader(fragmentShader,uniforms){
 return new T.ShaderMaterial({vertexShader:vertex,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false,blending:T.NoBlending});
}
const HAZE={
 wangan:{density:.0085,maximum:.27,height:5.8,color:0x344457},
 touge:{density:.008,maximum:.25,height:4.7,color:0x344653},
 parking:{density:.004,maximum:.13,height:2.6,color:0x384554}
};
export class VolumetricLightPass extends Pass{
 constructor(scene,camera,hdr,mobile){
  super();this.name='Depth-aware night light volume';this.needsSwap=false;
  this.scene=scene;this.camera=camera;this.mobile=mobile;this.hdr=hdr;
  this.quality='low';this.map='parking';this.humidity=0.;this.roadY=0;this.width=1;this.height=1;
  this.config=volumeBudget('low',1,1,mobile);this.selected=[];this.candidates=[];
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  this.volume=target('V6.5 low resolution scattering and depth',type);
  this.resolved=target('V6.5 sharp depth-aware volume',type);
  const vectors=()=>({value:Array.from({length:MAX_LAMPS},()=>new T.Vector4())});
  this.scatter=shader(scatterFragment,{tDepth:{value:null},invProjection:{value:new T.Matrix4()},projection:{value:new T.Matrix4()},
   count:{value:0},shadowSamples:{value:0},source:vectors(),direction:vectors(),radiance:vectors(),moisture:{value:0},visibleDistance:{value:90}});
  this.resolve=shader(resolveFragment,{tDepth:{value:null},invProjection:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},
   volumeTex:{value:this.volume.texture},volumeSize:{value:new T.Vector2(1,1)},roadY:{value:0},humidity:{value:0},
   density:{value:.004},maximum:{value:.13},heightScale:{value:2.6},hazeColor:{value:new T.Color(0x384554)}});
  this.blend=shader(blendFragment,{resolved:{value:this.resolved.texture}});
  this.blend.transparent=true;this.blend.blending=T.CustomBlending;this.blend.blendEquation=T.AddEquation;
  this.blend.blendSrc=T.OneFactor;this.blend.blendDst=T.OneMinusSrcAlphaFactor;
  this.blend.blendEquationAlpha=T.AddEquation;this.blend.blendSrcAlpha=T.ZeroFactor;this.blend.blendDstAlpha=T.OneFactor;
  this.quad=new FullScreenQuad(this.scatter);this.frustum=new T.Frustum();this.sphere=new T.Sphere();
 }
 setSize(w,h){
  this.width=w;this.height=h;
  const c=this.config=volumeBudget(this.quality,w,h,this.mobile);
  this.volume.setSize(c.width,c.height);this.resolved.setSize(w,h);
 }
 setContext(map,roadY,humidity,quality){
  this.map=map;this.roadY=roadY;this.humidity=T.MathUtils.clamp(humidity,0,1);
  if(this.quality!==quality){this.quality=quality;this.setSize(this.width,this.height);}
 }
 select(){
  const c=this.config,cam=this.camera;
  this.frustum.setFromProjectionMatrix(cam.projectionMatrix);
  // Reuse camera-space vectors and sort only visible fixtures.
  const list=this.selected;
  list.length=0;
  for(const light of this.scene.userData.volumetricLamps||[]){
   if(this.map==='parking'&&Math.abs(light.origin.y-cam.position.y)>8)continue;
   const item=this.candidates[list.length]??={origin:new T.Vector3(),axis:new T.Vector3()};
   item.origin.copy(light.origin).applyMatrix4(cam.matrixWorldInverse);
   item.axis.copy(light.axis).transformDirection(cam.matrixWorldInverse);
   const center=this.sphere.center.copy(item.origin).addScaledVector(item.axis,light.length*.5);
   const distance=center.length();
   this.sphere.radius=Math.hypot(light.length*.5,light.length*light.spread)+.5;
   if(distance-this.sphere.radius>c.distance||!this.frustum.intersectsSphere(this.sphere))continue;
   item.light=light;
   item.score=distance+Math.max(0,center.z)*2;
   list.push(item);
  }
  list.sort((a,b)=>a.score-b.score);
  list.length=Math.min(list.length,c.lamps);
  return list;
 }
 draw(renderer,material,to){
  this.quad.material=material;renderer.setRenderTarget(to);this.quad.render(renderer);
 }
 render(renderer,write,read){
  this.deferredRead=null;
  if(!read.depthTexture)return;
  const lights=this.select(),u=this.scatter.uniforms,cam=this.camera,c=this.config;
  u.tDepth.value=read.depthTexture;u.invProjection.value.copy(cam.projectionMatrixInverse);u.projection.value.copy(cam.projectionMatrix);
  u.count.value=lights.length;u.shadowSamples.value=c.shadowSamples;u.moisture.value=this.humidity;u.visibleDistance.value=c.distance;
  for(let i=0;i<lights.length;i++){
   const {light,origin,axis}=lights[i];
   u.source.value[i].set(origin.x,origin.y,origin.z,light.length);
   u.direction.value[i].set(axis.x,axis.y,axis.z,light.spread);
   u.radiance.value[i].set(light.color.r,light.color.g,light.color.b,light.power);
  }
  const r=this.resolve.uniforms,look=HAZE[this.map]||HAZE.parking;
  r.tDepth.value=read.depthTexture;r.invProjection.value.copy(cam.projectionMatrixInverse);r.cameraWorld.value.copy(cam.matrixWorld);
  r.volumeSize.value.set(c.width,c.height);r.roadY.value=this.roadY;r.humidity.value=this.humidity;
  r.density.value=look.density;r.maximum.value=look.maximum;r.heightScale.value=look.height;r.hazeColor.value.setHex(look.color);
  const autoClear=renderer.autoClear;renderer.autoClear=false;
  try{
   this.draw(renderer,this.scatter,this.volume);
   // The next contact pass can resolve scattering directly into its colour.
   // Screen-space reflections still require a fully lit input for ray hits.
   if(this.canDeferResolve?.()){this.deferredRead=read;return;}
   this.draw(renderer,this.resolve,this.resolved);
   // No texture feedback: the final in-place blend only samples the
   // independent resolved texture, never the active beauty attachments.
   // Preserve the original depth for the existing contact AO / SSR pass.
   this.draw(renderer,this.blend,read);
  }finally{renderer.autoClear=autoClear;}
 }
 stats(){return {...this.config,sourceCount:(this.scene.userData.volumetricLamps||[]).length,active:this.enabled?this.selected.length:0,
  width:this.config.width,height:this.config.height,resolveWidth:this.width,resolveHeight:this.height,passes:this.enabled?(this.deferredRead?1:3):0,map:this.map,humidity:this.humidity,hdr:this.hdr};}
 dispose(){this.volume.dispose();this.resolved.dispose();this.scatter.dispose();this.resolve.dispose();this.blend.dispose();this.quad.dispose();}
}
