// After a long stall the last input cannot stand in for every missed
// decision. Bound solo catch-up while leaving the clock and LAN untouched.
export function driveStepDuration(frameSeconds,online){
  return online ? frameSeconds : Math.min(frameSeconds,1/12);
}

// At most one expensive auxiliary camera per displayed frame. Demand from
// the previous frame rotates priority, so a slow machine cannot starve the
// puddle or a side mirror behind an always-due rear mirror.
export function createCaptureBudget(){
 const order=['rear','side','road'];let wanted=new Set(),preferred=null,granted=null,previous='road';
 return {
  begin(){const prior=wanted;wanted=new Set();granted=null;preferred=null;
   for(let i=1;i<=order.length;i++){const k=order[(order.indexOf(previous)+i)%order.length];if(prior.has(k)){preferred=k;break;}}
  },
  claim(kind){wanted.add(kind);if(granted||preferred&&preferred!==kind)return false;granted=kind;previous=kind;return true;},
  reset(){wanted.clear();preferred=null;granted=null;previous='road';},
  stats(){return {granted,preferred,wanted:[...wanted]};}
 };
}
// Reuse identical directional shadow maps between close frames. The original
// texel-snapped camera, bias, resolution and materials are unchanged. Motion
// beyond 0.75 m or a camera turn forces an early update.
export function createShadowBudget(){
 let last=-Infinity,x=0,y=0,z=0,yaw=0,map=null,tier=null;
 return {reset(){last=-Infinity;map=null;},claim(now,quality,world,anchor,angle){
  if(quality==='low')return false;
  const dx=(anchor?.x||0)-x,dy=(anchor?.y||0)-y,dz=(anchor?.z||0)-z;
  const near=dx*dx+dy*dy+dz*dz>.75*.75,turn=Math.cos((angle||0)-yaw)<Math.cos(.12);
  const interval=quality==='high'?33:50;
  if(map!==world||tier!==quality||now-last>=interval||near||turn){
   last=now;map=world;tier=quality;x=anchor?.x||0;y=anchor?.y||0;z=anchor?.z||0;yaw=angle||0;return true;
  }
  return false;
 }};
}
