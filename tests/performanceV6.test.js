import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFrames,perfSessionKey } from "../src/performanceV6.js";
test("frame diagnostics use elapsed frame time and explicit percentile ranks",()=>{
 const frames=Array.from({length:100},(_,i)=>({ms:i>=95?35:10,cpu:5,gpu:i%2?7:null,calls:100,triangles:500000}));
 const p=summarizeFrames(frames);
 assert.equal(p.frames,100);assert.equal(p.frameMs,11.25);assert.equal(p.p95Ms,10);assert.equal(p.p99Ms,35);
 assert.equal(p.onePercentLowFps,1000/35);assert.equal(p.longFrames,5);assert.equal(p.gpuMs,7);assert.equal(p.drawCalls,100);
});
test("different maps, quality, cabin and weather never mix diagnostics",()=>{
 const a={map:"touge",quality:"high",car:"s15",camera:0,wet:true,playing:true};
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,camera:3}));
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,quality:"medium"}));
 assert.notEqual(perfSessionKey(a),perfSessionKey({...a,wet:false}));
 assert.equal(summarizeFrames([]).fps,null);
});
