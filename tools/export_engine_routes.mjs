import { Scene } from "three";
import { createWorld } from "../src/world.js";
import { createTougeWorld,hairpinCourse } from "../src/touge.js";
import { createWanganWorld } from "../src/wangan.js";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const gradient={addColorStop(){}};
const ctx=new Proxy({}, {get:(_,key)=>key==="createLinearGradient"||key==="createRadialGradient"?()=>gradient:key==="createImageData"?()=>({data:new Uint8ClampedArray(4)}):()=>{}});
globalThis.document={createElement:()=>({getContext:()=>ctx})};
const routes=[];
for(const fn of [createWorld,createTougeWorld,createWanganWorld]){
 const scene=new Scene(),world=fn(scene);
 let distance=0;
 const pts=world.samples.map((s,i)=>{
   if(i)distance+=s.point.distanceTo(world.samples[i-1].point);
   return {p:s.point.toArray(),t:s.tangent.toArray(),n:s.normal.toArray(),s:distance};
 });
 const length=distance+world.samples.at(-1).point.distanceTo(world.samples[0].point);
 const route={id:world.kind,half:world.roadHalf,spawn:world.spawn,length,points:pts,columns:world.columns,clips:world.driftZone.clipMarkers.map(({x,y,z})=>({x,y:y||0,z}))};
 if(world.kind==="touge") {const course=hairpinCourse(world);route.sector={spawn:course.spawn,first:course.sector.first,last:course.sector.last};}
 route.hash=createHash("sha256").update(JSON.stringify(route)).digest("hex");
 routes.push(route);console.log(route.id,pts.length,length,route.hash);
}
writeFileSync(new URL("../engine-experiment/routes.json",import.meta.url),JSON.stringify({kind:"visual migration test; coordinates in metres, Y up",version:"V6",routes},null,2));
