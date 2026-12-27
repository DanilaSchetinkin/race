import {Vector3,MathUtils} from 'three';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

// Display-referred grading, after the renderer's original ACES tone mapping
// and sRGB transfer. No extra scene pass, texture, LUT download or buffer.
// Map-specific intensity is deliberately modest; material colors stay native.
export const NIGHT_GRADES=Object.freeze({
 wangan:Object.freeze({contrast:.255,shadow:.28,shoulder:.058}),
 touge:Object.freeze({contrast:.225,shadow:.24,shoulder:.052}),
 parking:Object.freeze({contrast:.185,shadow:.17,shoulder:.042})
});
const luminance=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;
const smooth=(a,b,x)=>MathUtils.smoothstep(x,a,b);
const clamp=x=>MathUtils.clamp(x,0,1);
export function gradeRGB(rgb,map='wangan',strength=1){
 const g=NIGHT_GRADES[map]||NIGHT_GRADES.parking;
 const c=rgb.map(clamp),peak=Math.max(...c),floor=Math.min(...c),y=luminance(c);
 const chroma=(peak-floor)/Math.max(.001,peak);
 const protect=smooth(.10,.42,chroma);
 // Contrast is centred in the middle tones, with a smooth toe and shoulder.
 // The neutral luminance scale preserves the hue of saturated lamp colors.
 const weight=smooth(.11,.30,y)*(1-smooth(.70,.94,y));
 const target=clamp(y+(y-.43)*4*y*(1-y)*g.contrast*weight*(1-.80*protect));
 const k=y>.00001?target/y:1;
 let out=c.map(v=>v*k);
 const shadowGate=smooth(.008,.045,y)*(1-smooth(.26,.52,y));
 // Luminance-neutral cyan-blue bias; long dark ramps retain their separation.
 // Warm glass/paint/signs and saturated brake lights are well protected.
 const tint=g.shadow*shadowGate*y*(1-.96*protect);
 out=out.map((v,i)=>Math.max(0,v+tint*[-.59,.12,.55][i]));
 // Smooth, hue-preserving peak compression. No per-channel clipping of
 // orange paint, saturated red stop lights or warm storefronts.
 const p=Math.max(...out);
 const soft=p-g.shoulder*(1-.72*protect)*smooth(.69,1,p);
 const safe=Math.min(1,Math.max(0,soft))/Math.max(.00001,p);
 if(p>0)out=out.map(v=>v*safe);
 const s=clamp(strength);
 return c.map((v,i)=>v+(out[i]-v)*s);
}
const gradingGLSL=`
 uniform vec3 nightGradeParams;
 uniform float nightGradeStrength;
 vec3 nightGrade(vec3 inputColor) {
  vec3 c=clamp(inputColor,0.,1.);
  float peak=max(c.r,max(c.g,c.b)),floorC=min(c.r,min(c.g,c.b));
  float y=dot(c,vec3(.2126,.7152,.0722));
  float chroma=(peak-floorC)/max(.001,peak);
  float protect=smoothstep(.10,.42,chroma);
  float weight=smoothstep(.11,.30,y)*(1.-smoothstep(.70,.94,y));
  float target=clamp(y+(y-.43)*4.*y*(1.-y)*nightGradeParams.x*weight*(1.-.80*protect),0.,1.);
  vec3 outputColor=c*(y>.00001?target/y:1.);
  float shadowGate=smoothstep(.008,.045,y)*(1.-smoothstep(.26,.52,y));
  float tint=nightGradeParams.y*shadowGate*y*(1.-.96*protect);
  outputColor=max(vec3(0.),outputColor+tint*vec3(-.59,.12,.55));
  float p=max(outputColor.r,max(outputColor.g,outputColor.b));
  float soft=p-nightGradeParams.z*(1.-.72*protect)*smoothstep(.69,1.,p);
  if(p>0.)outputColor*=clamp(soft,0.,1.)/max(.00001,p);
  return mix(c,outputColor,clamp(nightGradeStrength,0.,1.));
 }
`;
export class NightGradeOutputPass extends OutputPass {
 constructor(){
  super();
  this.name='ACES + night color grade';this.map='parking';
  this.uniforms.nightGradeParams={value:new Vector3()};
  this.uniforms.nightGradeStrength={value:1};
  const source=this.material.fragmentShader;
  const marker='gl_FragColor = sRGBTransferOETF( gl_FragColor );';
  if(!source.includes(marker))throw new Error('OutputPass sRGB transfer changed; check night color grade integration.');
  // The Three.js OutputPass still selects the renderer tone mapping/exposure
  // and transfer defines. Apply the grade once, only in its sRGB branch.
  this.material.fragmentShader=source.replace('void main() {',gradingGLSL+'\nvoid main() {')
    .replace(marker,marker+'\n gl_FragColor.rgb = nightGrade( gl_FragColor.rgb );');
  this.material.name='NightGradeOutput';this.setMap('parking');
 }
 setMap(map){
  this.map=NIGHT_GRADES[map]?map:'parking';
  const g=NIGHT_GRADES[this.map];
  this.uniforms.nightGradeParams.value.set(g.contrast,g.shadow,g.shoulder);
 }
 setStrength(s){this.uniforms.nightGradeStrength.value=MathUtils.clamp(s,0,1);}
 stats(){return {map:this.map,...NIGHT_GRADES[this.map],strength:this.uniforms.nightGradeStrength.value,additionalPasses:0};}
}
