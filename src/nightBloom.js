import * as T from 'three';
import {Pass,FullScreenQuad} from 'three/addons/postprocessing/Pass.js';

// Separate tight halo from the faint atmospheric skirt. Only the linear
// radiance above the soft threshold contributes, including saturated red
// lamps (a luminance-only extractor ignores them). No extra scene render.
export function bloomBudget(name,width,height,mobile=false){
  const max=(mobile?{low:192,medium:256,high:384}:{low:256,medium:448,high:640})[name]||192;
  const scale=Math.min(name==='high'?.50:name==='medium'?.42:.28,max/Math.max(1,width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale)),wide:name!=='low'};
}
export function bloomSource(rgb,threshold=1.1,knee=.20){
  const p=Math.max(...rgb),l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  const metric=Math.max(l,p*.83);
  const x=T.MathUtils.clamp((metric-(threshold-knee))/(knee*2),0,1);
  const weight=x*x*(3-2*x)*Math.min(1,3.8/Math.max(.001,p));
  return rgb.map(v=>Math.max(0,v)*weight);
}
const vert=`varying vec2 vUV;void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const fragExtract=`
uniform sampler2D tDiffuse;uniform vec2 footprint;
uniform float threshold,knee;varying vec2 vUV;
vec3 hot(vec3 c){
 c=max(c,vec3(0.));
 float peak=max(c.r,max(c.g,c.b));
 float metric=max(dot(c,vec3(.2126,.7152,.0722)),peak*.83);
 float w=smoothstep(threshold-knee,threshold+knee,metric);
 return c*w*min(1.,3.8/max(.001,peak));
}
void main(){
 vec3 a=hot(texture2D(tDiffuse,vUV).rgb);
 vec3 b=hot(texture2D(tDiffuse,vUV+vec2(footprint.x,footprint.y)).rgb);
 vec3 c=hot(texture2D(tDiffuse,vUV+vec2(-footprint.x,footprint.y)).rgb);
 vec3 d=hot(texture2D(tDiffuse,vUV+vec2(footprint.x,-footprint.y)).rgb);
 vec3 e=hot(texture2D(tDiffuse,vUV-footprint).rgb);
 vec3 mean=(a+b+c+d+e)*.20;
 vec3 peak=max(a,max(max(b,c),max(d,e)));
 gl_FragColor=vec4(mean*.76+peak*.24,1.);
}`;
const fragBlur=`
uniform sampler2D tex;uniform vec2 direction;varying vec2 vUV;
void main(){
 vec3 c=texture2D(tex,vUV).rgb*.227027;
 c+=(texture2D(tex,vUV+direction*1.384615).rgb+texture2D(tex,vUV-direction*1.384615).rgb)*.316216;
 c+=(texture2D(tex,vUV+direction*3.230769).rgb+texture2D(tex,vUV-direction*3.230769).rgb)*.070270;
 gl_FragColor=vec4(c,1.);
}`;
const fragMix=`
uniform sampler2D tDiffuse,tight,wide;uniform float strength,wideWeight,threshold;
varying vec2 vUV;
void main(){
 vec4 base=texture2D(tDiffuse,vUV);
 float p=max(base.r,max(base.g,base.b));
 // Keep the source's native sharp pixels; never replace the beauty image
 // with a blurred copy. Reduce extra energy at bright cores and cap halo.
 float centre=1.-.72*smoothstep(threshold*.90,threshold*2.35,p);
 vec3 glow=(texture2D(tight,vUV).rgb*.82+texture2D(wide,vUV).rgb*wideWeight)*strength*centre;
 glow*=min(1.,.72/max(.001,max(glow.r,max(glow.g,glow.b))));
 gl_FragColor=vec4(base.rgb+glow,base.a);
}`;
function target(name,type){
 const t=new T.WebGLRenderTarget(1,1,{type,depthBuffer:false,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 t.texture.name=name;t.texture.generateMipmaps=false;return t;
}
function shader(fragmentShader,uniforms){
 return new T.ShaderMaterial({vertexShader:vert,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false});
}
export class NightBloomPass extends Pass{
 constructor(hdr=true,mobile=false){
  super();this.hdr=hdr;this.mobile=mobile;this.name='Night bloom / tight and soft halo';this.strength=.58;this.radius=.37;this.threshold=1.10;
  this.knee=.20;this.quality='high';this.width=1;this.height=1;this.enabled=hdr;
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  this.bright=target('V6.4 selective bright',type);this.ping=target('V6.4 tight horizontal',type);this.tight=target('V6.4 tight vertical',type);
  this.widePing=target('V6.4 skirt horizontal',type);this.wide=target('V6.4 skirt vertical',type);
  this.extract=shader(fragExtract,{tDiffuse:{value:null},footprint:{value:new T.Vector2()},threshold:{value:1.1},knee:{value:.2}});
  this.blur=shader(fragBlur,{tex:{value:null},direction:{value:new T.Vector2()}});
  this.mix=shader(fragMix,{tDiffuse:{value:null},tight:{value:null},wide:{value:null},strength:{value:.58},wideWeight:{value:.17},threshold:{value:1.1}});
  this.quad=new FullScreenQuad(this.extract);this.config=bloomBudget('high',1,1,mobile);
 }
 setProfile(quality){if(quality!==this.quality){this.quality=quality;this.setSize(this.width,this.height);}}
 setSize(w,h){
  this.width=w;this.height=h;const c=this.config=bloomBudget(this.quality,w,h,this.mobile);
  for(const t of [this.bright,this.ping,this.tight])t.setSize(c.width,c.height);
  const ww=c.wide?Math.max(1,Math.round(c.width*.5)):1,hh=c.wide?Math.max(1,Math.round(c.height*.5)):1;
  this.widePing.setSize(ww,hh);this.wide.setSize(ww,hh);
 }
 draw(renderer,material,to){
  this.quad.material=material;renderer.setRenderTarget(to);if(this.clear)renderer.clear();this.quad.render(renderer);
 }
 render(renderer,write,read){
  const c=this.config,u=this.extract.uniforms;u.tDiffuse.value=read.texture;u.threshold.value=this.threshold;u.knee.value=this.knee;
  u.footprint.value.set(.31/c.width,.31/c.height);
  this.draw(renderer,this.extract,this.bright);
  const blur=this.blur.uniforms,spread=.77+this.radius*.45;
  blur.tex.value=this.bright.texture;blur.direction.value.set(spread/c.width,0);this.draw(renderer,this.blur,this.ping);
  blur.tex.value=this.ping.texture;blur.direction.value.set(0,spread/c.height);this.draw(renderer,this.blur,this.tight);
  if(c.wide){
   blur.tex.value=this.tight.texture;blur.direction.value.set(1.05/this.widePing.width,0);this.draw(renderer,this.blur,this.widePing);
   blur.tex.value=this.widePing.texture;blur.direction.value.set(0,1.05/this.wide.height);this.draw(renderer,this.blur,this.wide);
  }
  const m=this.mix.uniforms;m.tDiffuse.value=read.texture;m.tight.value=this.tight.texture;m.wide.value=c.wide?this.wide.texture:this.tight.texture;
  m.strength.value=this.strength;m.wideWeight.value=c.wide?.18:0;m.threshold.value=this.threshold;
  this.draw(renderer,this.mix,this.renderToScreen?null:write);
 }
 stats(){return {...this.config,passes:this.enabled?(this.config.wide?6:4):0,threshold:this.threshold,strength:this.strength,enabled:this.enabled};}
 dispose(){for(const t of [this.bright,this.ping,this.tight,this.widePing,this.wide])t.dispose();for(const m of [this.extract,this.blur,this.mix])m.dispose();this.quad.dispose();}
}
// Low-cost physical-source fallback only when an HDR buffer is unavailable.
// The luminous geometry remains the crisp core; this depth-tested sprite is
// the small soft halo, not an all-screen bloom on LDR road markings.
let haloTex;
export function lampHalo(scene,point,tint,size=1.3,opacity=.19){
 if(scene.userData.hdrAvailable!==false)return null;
 if(!haloTex){
  const n=64,bytes=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const r=Math.hypot((x+.5)/n*2-1,(y+.5)/n*2-1);
   const a=Math.exp(-r*r*5.7)*(1-T.MathUtils.smoothstep(r,.72,1));
   bytes.set([255,255,255,Math.round(a*255)],4*(y*n+x));
  }
  haloTex=new T.DataTexture(bytes,n,n);haloTex.minFilter=haloTex.magFilter=T.LinearFilter;haloTex.needsUpdate=true;
 }
 // A per-world copy is safe with the scene's existing material disposal.
 const map=haloTex.clone();map.needsUpdate=true;
 const sprite=new T.Sprite(new T.SpriteMaterial({map,color:tint,transparent:true,opacity,depthWrite:false,depthTest:true,blending:T.AdditiveBlending,toneMapped:false}));
 sprite.name='LDR local lamp halo';sprite.position.copy(point);sprite.scale.set(size,size,1);scene.add(sprite);return sprite;
}
