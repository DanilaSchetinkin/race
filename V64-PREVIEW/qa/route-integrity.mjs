import { Scene } from "three";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const baseline=resolve(process.argv[2]);
const current=resolve(process.argv[3]||".");
const gradient={addColorStop(){}};
const ctx=new Proxy({}, {get:(_,key)=>key==="createLinearGradient"||key==="createRadialGradient"?()=>gradient:key==="createImageData"?()=>({data:new Uint8ClampedArray(4)}):()=>{}});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
const sha=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
async function report(root){
 const result={};
 for(const [mod,fn] of [["world","createWorld"],["touge","createTougeWorld"],["wangan","createWanganWorld"]]){
  const m=await import(pathToFileURL(resolve(root,"src/"+mod+".js")));
  const scene=new Scene(),w=m[fn](scene);
  const fields={samples:w.samples,spawn:w.spawn,roadHalf:w.roadHalf,columns:w.columns,markers:w.driftZone.clipMarkers};
  if(mod==="touge"){const course=m.hairpinCourse(w);fields.sector={spawn:course.spawn,recordId:course.recordId,sector:course.sector};}
  result[mod]={samples:w.samples.length,roadHalf:w.roadHalf,columns:w.columns.length,spawn:w.spawn,markers:w.driftZone.clipMarkers.length,sha256:sha(fields)};
  // Scene data is deliberately not hashed: the visual meshes are new.
 }
 return result;
}
const a=JSON.parse(readFileSync(new URL("../../V6-PREVIEW/qa/route-integrity.json",import.meta.url))).current,b=await report(current);
const exact=Object.keys(a).every(k=>a[k].sha256===b[k].sha256);
writeFileSync(new URL("./route-integrity.json",import.meta.url),JSON.stringify({baseline:a,current:b,exact},null,2));
console.log(JSON.stringify({baseline:a,current:b,exact},null,2));if(!exact)process.exitCode=1;
