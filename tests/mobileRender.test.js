import test from 'node:test';
import assert from 'node:assert/strict';
import { isMobileRenderDevice,resolveInitialQuality,readSavedRenderQuality,renderPixelRatio,MOBILE_RENDER_BUDGET } from '../src/mobileRender.js';
const coarse={matchMedia:q=>({matches:q.includes("coarse")||q.includes("none")})};
test("mobile/desktop defaults detect phone and tablet, not mouse-first touch laptops",()=>{
  assert.equal(isMobileRenderDevice({}, {userAgent:"Mozilla iPhone",maxTouchPoints:5}),true);
  assert.equal(isMobileRenderDevice({}, {platform:"MacIntel",maxTouchPoints:5}),true);
  assert.equal(isMobileRenderDevice(coarse,{userAgent:"generic",maxTouchPoints:2}),true);
  assert.equal(isMobileRenderDevice({matchMedia:()=>({matches:false})},{userAgent:"Windows desktop",maxTouchPoints:10}),false);
  assert.equal(resolveInitialQuality(undefined,true),"low");
  assert.equal(resolveInitialQuality(undefined,false),"high");
  for(const name of ["low","medium","high"])for(const mobile of [true,false])assert.equal(resolveInitialQuality(name,mobile),name);
  assert.equal(resolveInitialQuality("custom",true),"low");
});
test("stored quality preferences are respected and malformed storage falls back",()=>{
  assert.equal(readSavedRenderQuality({getItem:()=>JSON.stringify({quality:"high"})}),"high");
  assert.equal(readSavedRenderQuality({getItem:()=>"{bad"}),undefined);
  assert.equal(readSavedRenderQuality({getItem:()=>JSON.stringify({quality:"unknown"})}),undefined);
  assert.equal(readSavedRenderQuality({getItem(){throw Error("blocked storage");}}),undefined);
});
test("mobile render pixels remain inside per-tier cap for portrait, rotated, and tablet views",()=>{
  for(const [w,h] of [[393,852],[852,393],[1024,1366],[2048,1536]])for(const name of ["low","medium","high"]){
    const viewport={innerWidth:w,innerHeight:h,devicePixelRatio:3},ratio=renderPixelRatio(name,viewport,true),b=MOBILE_RENDER_BUDGET[name];
    assert.ok(ratio<=b.pixelRatio&&w*h*ratio*ratio<=b.maxPixels+1);
  }
});
test("desktop keeps native 1080p on high and bounds high-DPI framebuffers",()=>{
  for(const [name,ratio] of [["low",1],["medium",1.5],["high",2]])assert.equal(renderPixelRatio(name,{innerWidth:960,innerHeight:540,devicePixelRatio:3},false),ratio);
  for(const [name,width] of [["low",1600],["medium",1920],["high",2560]]){
    const ratio=renderPixelRatio(name,{innerWidth:1920,innerHeight:1080,devicePixelRatio:2},false);
    assert.equal(1920*ratio,width);
  }
  assert.equal(renderPixelRatio("high",{innerWidth:1920,innerHeight:1080,devicePixelRatio:1},false),1);
  assert.equal(renderPixelRatio("high",{innerWidth:1280,innerHeight:720,devicePixelRatio:1},false),1);
});
test("missing HDR color-buffer support avoids generating float environment and bloom",async()=>{
  const T=await import("three"),{applyMapLook,setRenderHDRSupported,setQuality}=await import("../src/renderSettings.js");
  const scene=new T.Scene();scene.environment=new T.Texture();
  setQuality("high");setRenderHDRSupported(false);
  try{
    // In a Node test there is no document: accidental probe creation throws.
    const renderer={},bloom={};
    for(const map of ["parking","touge","wangan"]){
      applyMapLook(scene,renderer,bloom,map);
      assert.equal(scene.environment,null);
      assert.equal(scene.environmentIntensity,0);
      assert.equal(bloom.enabled,false);
      assert.ok(scene.fog);
    }
  }finally{setRenderHDRSupported(true);}
});
