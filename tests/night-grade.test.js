import test from 'node:test';
import assert from 'node:assert/strict';
import {NIGHT_GRADES,gradeRGB,NightGradeOutputPass} from '../src/nightGrade.js';
const luma=([r,g,b])=>.2126*r+.7152*g+.0722*b;
const hue=([r,g,b])=>{
 const hi=Math.max(r,g,b),lo=Math.min(r,g,b),d=hi-lo;
 if(d<1e-8)return 0;
 const h=hi===r?(g-b)/d:hi===g?2+(b-r)/d:4+(r-g)/d;
 return ((h*60)+360)%360;
};
const distanceHue=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
test('night grade cools neutral shadows but leaves exact blacks and detail intact',()=>{
 for(const map of Object.keys(NIGHT_GRADES)){
  assert.deepEqual(gradeRGB([0,0,0],map),[0,0,0]);
  const a=gradeRGB([.16,.16,.16],map),b=gradeRGB([.20,.20,.20],map);
  assert.ok(a[2]>a[1]&&a[1]>a[0]);
  assert.ok(b.every((c,i)=>c>a[i]),'deep shadow gradation survives');
  assert.ok(Math.abs(luma(a)-.16)<.016);
 }
});
test('warm golden windows, orange body and red brake light keep their hue',()=>{
 const colors=[[1,.69,.08],[.65,.37,.09],[.30,.16,.035],[.85,.72,.44],[.98,.07,.03],[.58,.04,.025]];
 for(const map of Object.keys(NIGHT_GRADES))for(const c of colors){
  const graded=gradeRGB(c,map);
  assert.ok(distanceHue(hue(c),hue(graded))<2.2,JSON.stringify({map,c,graded}));
  assert.ok(graded[0]>graded[1]&&graded[0]>graded[2]);
  assert.ok(Math.max(...graded)>.88*Math.max(...c));
 }
});
test('midtones have stronger contrast, highlights roll off smoothly, no tonal reversals',()=>{
 for(const map of Object.keys(NIGHT_GRADES)){
  let prev=-1;let minSlope=10;
  for(let i=0;i<=1000;i++){
   const x=i/1000,c=gradeRGB([x,x,x],map),y=luma(c);
   assert.ok(c.every(v=>Number.isFinite(v)&&v>=0&&v<=1.000001));
   assert.ok(y>=prev-1e-8);if(i>0)minSlope=Math.min(minSlope,(y-prev)*1000);prev=y;
  }
  assert.ok(minSlope>.30);
  const mid=(luma(gradeRGB([.60,.60,.60],map))-luma(gradeRGB([.40,.40,.40],map)))/.20;
  assert.ok(mid>1.08);
  const high=gradeRGB([1,1,1],map)[0];assert.ok(high>.92&&high<.98);
  assert.ok(gradeRGB([.98,.98,.98],map)[0]<high);
 }
});
test('grade disable is exact, RGB gamut remains finite and bounded',()=>{
 const c=[.02,.52,.92];assert.deepEqual(gradeRGB(c,'wangan',0),c);
 for(let r=0;r<=10;r++)for(let g=0;g<=10;g++)for(let b=0;b<=10;b++){
  assert.ok(gradeRGB([r/10,g/10,b/10]).every(v=>Number.isFinite(v)&&v>=0&&v<=1.000001));
 }
});
test('the original OutputPass performs SRGB, with the grade in its single output pass',()=>{
 const pass=new NightGradeOutputPass();
 pass.setMap('wangan');assert.equal(pass.stats().additionalPasses,0);
 assert.equal(pass.stats().map,'wangan');
 assert.ok(pass.material.fragmentShader.includes('sRGBTransferOETF( gl_FragColor );\n gl_FragColor.rgb = nightGrade'));
 pass.setStrength(0);assert.equal(pass.stats().strength,0);
 pass.setMap('invalid');assert.equal(pass.stats().map,'parking');
 pass.dispose();
});
