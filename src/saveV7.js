const ids=new Set(['aoyama','rx7','kaze','s15','soryu','guren','kurogane']);
const num=(v,d,min,max)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
export function normalizeCareer(value){
 const base={cash:1200,cars:{kaze:{}}};
 if(!value||typeof value!=='object'||Array.isArray(value))return base;
 const result={cash:Math.floor(num(value.cash,1200,0,1e9)),cars:{kaze:{}}};
 if(value.cars&&typeof value.cars==='object'&&!Array.isArray(value.cars)){
  for(const [id,car] of Object.entries(value.cars)){
   if(!ids.has(id)||!car||typeof car!=='object'||Array.isArray(car))continue;
   const safe={};for(const [key,max] of [['power',20],['boost',15],['finalDrive',10],['response',40]])if(Number.isFinite(car[key])){
    safe[key]=num(car[key],0,0,max);if(Number.isFinite(car[key+'Setting']))safe[key+'Setting']=num(car[key+'Setting'],0,0,safe[key]);
   }
   if(['balanced','low','high'].includes(car.curve))safe.curve=car.curve;
   if(typeof car.stock==='boolean')safe.stock=car.stock;
   result.cars[id]=safe;
  }
 }
 return result;
}
export function normalizeOptions(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return {};
 const r={};if(['low','medium','high','auto'].includes(value.quality))r.quality=value.quality;
 if(Number.isFinite(Number(value.volume)))r.volume=String(num(Number(value.volume),65,0,100));
 for(const k of ['ghost','map-toggle'])if(typeof value[k]==='boolean')r[k]=value[k];
 return r;
}
export function normalizeRecord(value){
 if(!value||typeof value!=='object'||Array.isArray(value))return {};
 const r={};if(Number.isFinite(value.score)&&value.score>=0)r.score=value.score;
 if(Number.isFinite(value.time)&&value.time>0)r.time=value.time;
 if(Array.isArray(value.frames)&&value.frames.length>=2&&value.frames.length<=7200&&value.frames.every((f,i)=>Array.isArray(f)&&f.length===7&&f.every(Number.isFinite)&&f[0]>=0&&(i===0||f[0]>value.frames[i-1][0])))r.frames=value.frames;
 return r;
}
