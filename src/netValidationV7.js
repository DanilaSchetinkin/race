// Schema validation shared by LAN server/client. Server-owned IDs, host and
// slot are never copied from a client profile; preserve compatible legacy cars.
const cars=new Set(['kaze','aoyama','rx7','s15','soryu','guren','kurogane']);
const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
export function cleanProfile(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return {};
 const out={};if(cars.has(p.car))out.car=p.car;
 if(typeof p.name==='string')out.name=p.name.trim().slice(0,40)||'Игрок';
 if(finite(p.score,0,1e9))out.score=p.score;
 if(typeof p.playing==='boolean')out.playing=p.playing;return out;
}
export function cleanSession(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return {};
 const out={};if(['parking','touge','wangan'].includes(p.map))out.map=p.map;
 if(['once','endless','duel','hairpins'].includes(p.mode))out.mode=p.mode;
 if(['lobby','drive'].includes(p.phase))out.phase=p.phase;
 if(typeof p.wet==='boolean')out.wet=p.wet;
 if(finite(p.start,0,9e15))out.start=p.start;return out;
}
export function cleanPose(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||!finite(p.x,-2e4,2e4)||!finite(p.y,-2e3,2e3)||!finite(p.z,-2e4,2e4)||!finite(p.yaw,-1e7,1e7)||!finite(p.speed,-200,200)||!finite(p.slip,-20,20))return null;
 const out={x:p.x,y:p.y,z:p.z,yaw:p.yaw,speed:p.speed,slip:p.slip};
 for(const k of ['steer','wheelAngle','roll','pitch','roadPitch','roadRoll','rearSpin','damage'])if(finite(p[k],-1e4,1e4))out[k]=p[k];
 for(const k of ['playing','rearLocked','burnout','reverse'])if(typeof p[k]==='boolean')out[k]=p[k];
 if(finite(p.score,0,1e9))out.score=p.score;return out;
}
