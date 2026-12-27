// Scene-local, deterministic visual-only animation. No system time, player
// or network state. Removed map objects release callbacks on the next tick.
const records=new WeakMap();
export function registerUrbanMotion(scene,object,update){
  let list=records.get(scene);
  if(!list){list=[];records.set(scene,list);}
  const entry={object,update,elapsed:0};
  list.push(entry);
  update(0,0);
  return entry;
}
export function updateUrbanAtmosphere(scene,dt){
  const list=records.get(scene);
  if(!list)return;
  const delta=Number.isFinite(dt)?Math.max(0,Math.min(dt,.35)):0;
  let write=0;
  for(const entry of list){
    // Animation roots are scene children, or descendants of a retained root.
    let parent=entry.object;
    while(parent&&parent!==scene)parent=parent.parent;
    if(parent!==scene)continue;
    entry.elapsed+=delta;entry.update(entry.elapsed,delta);
    list[write++]=entry;
  }
  list.length=write;
}
export function railwayMotionAt(elapsed){
  // Station dwell at both ends; cosine acceleration and deceleration
  // produces zero speed at stops. Reversible route with no teleport/pop.
  const span=44,travel=14,dwell=2,cycle=(elapsed+9)%(2*(travel+dwell));
  if(cycle<dwell)return {offset:-span,direction:1};
  if(cycle<dwell+travel){
    const t=(cycle-dwell)/travel;
    return {offset:-span*Math.cos(Math.PI*t),direction:1};
  }
  if(cycle<2*dwell+travel)return {offset:span,direction:-1};
  const t=(cycle-2*dwell-travel)/travel;
  return {offset:span*Math.cos(Math.PI*t),direction:-1};
}
