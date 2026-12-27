// A physical finger owns exactly one held action. Multiple fingers may own
// the same button; losing one finger must not clear a different finger.
const ACTIONS=Object.freeze(["kick","left","right","gas","brake","handbrake"]);
export function createTouchState(onChange=()=>{}) {
  const pointerToAction=new Map();
  const state=Object.fromEntries(ACTIONS.map(name=>[name,false]));
  const owners=Object.fromEntries(ACTIONS.map(name=>[name,new Set()]));
  function update(name){
    if(!(name in state))return;
    const value=owners[name].size>0;
    if(state[name]!==value){state[name]=value;onChange(name,value);}
  }
  function release(pointer){
    if(!pointerToAction.has(pointer))return false;
    const name=pointerToAction.get(pointer);pointerToAction.delete(pointer);
    owners[name].delete(pointer);update(name);
    return true;
  }
  function press(pointer,name){
    if(!(name in state)||!Number.isFinite(pointer))return false;
    if(pointerToAction.get(pointer)===name)return true;
    release(pointer);
    pointerToAction.set(pointer,name);owners[name].add(pointer);update(name);
    return true;
  }
  function clear(){
    pointerToAction.clear();
    for(const name of ACTIONS){owners[name].clear();update(name);}
  }
  return {state,press,release,clear,has:pointer=>pointerToAction.has(pointer)};
}

// Widen only the narrow mobile chase view (not the driver camera or desktop).
// Preserves the camera path, steering, and physics while exposing more road.
export function portraitFovBonus(aspect,mobile){
  return mobile&&Number.isFinite(aspect)?Math.min(13,Math.max(0,(.82-aspect)*36)):0;
}
