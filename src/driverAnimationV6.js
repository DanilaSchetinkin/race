// Visual-only deterministic driver motion. No control/physics state is written.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
const BASE=[Math.PI*.925,Math.PI*.075];
export const driverRimPose=(side,angle,turn,flat=false,lift=0)=>{
  const a=angle-turn,x=.068*Math.cos(a),rawY=.068*Math.sin(a),isFlat=flat&&rawY<-.059;
  const tangent=isFlat?-Math.PI/2+Math.round((a+Math.PI/2)/(2*Math.PI))*Math.PI*2:a;
  return {x,y:isFlat?-.059:rawY,z:lift,rotation:mix(a,tangent,isFlat?smooth((-.059-rawY)/.009):0)-Math.PI/2+side*.24};
};
export function createDriverAnimation(){
  let previous=null,gear=null,shiftCount=null,shiftAge=Infinity,handAmount=0,reach=0,mode='wheel',active=null,prefer=0;
  const angles=BASE.slice(),pedals=[0,0,0];
  return {step(state,dt){
    dt=clamp(Number.isFinite(dt)?dt:1/60,0,.1);
    const turn=(state.wheelAngle??(state.steerVisual||0)*.45)*7.5;
    if(previous===null||Math.abs(turn-previous)>6){previous=turn;angles.splice(0,2,...BASE);active=null;}
    if(gear!==null&&(gear!==state.gear||shiftCount!==null&&state.shiftCount!==undefined&&shiftCount!==state.shiftCount))shiftAge=0;
    if(gear===null&&(state.shiftTime||0)>.02)shiftAge=.08;
    gear=state.gear;shiftCount=state.shiftCount??null;shiftAge+=dt;
    const hand=!!state.rearLocked;
    handAmount=mix(handAmount,hand?1:0,1-Math.exp(-15*dt));
    const requested=hand?'handbrake':shiftAge<.42||state.shiftTime>.035?'shift':'wheel';
    // A changed lever target must retract first; never teleport a closed
    // grip from one lever to the other.
    if(reach<.085&&requested!==mode)mode=requested;
    // A control reach and a rim regrip are mutually exclusive. Finish
    // any existing release before taking the left hand off the rim.
    // Defensive recovery if a state transition ever overlaps the two.
    if(active&&reach>.015){angles[active.i]=BASE[active.i];active=null;}
    const reaching=requested!=='wheel'&&mode===requested&&!active;
    reach=mix(reach,reaching?1:0,1-Math.exp(-(reaching?14:13)*dt));
    if(reach<.015&&requested==='wheel')mode='wheel';
    const delta=turn-previous;previous=turn;
    const lifts=[0,0];
    // Two locked grips turn with the wheel until an anatomical limit is
    // reached. Only one hand at a time releases; its raised path clears
    // the rim before sliding back. The opposite hand remains on the leather.
    for(let i=0;i<2;i++)if(i!==active?.i)angles[i]+=delta;
    if(active){
      active.t+=dt/.20;const t=clamp(active.t,0,1);
      angles[active.i]=mix(active.start,BASE[active.i],smooth((t-.18)/.64));
      lifts[active.i]=.062*smooth(t/.18)*(1-smooth((t-.78)/.22));
      if(t>=1){angles[active.i]=BASE[active.i];prefer=1-active.i;active=null;}
    }
    if(!active&&requested==='wheel'&&reach<=.015){
      const available=[prefer,1-prefer];
      const i=available.reduce((best,j)=>Math.abs(angles[j]-BASE[j])>Math.abs(angles[best]-BASE[best])+.12?j:best,available[0]);
      if(Math.abs(angles[i]-BASE[i])>.46){active={i,start:angles[i],t:0};lifts[i]=0;}
    }
    // In exceptional snap-countersteer, limit both shoulders to the safe
    // visual arc. No wraparound through the hub or windshield is possible.
    for(let i=0;i<2;i++)angles[i]=clamp(angles[i],BASE[i]-.95,BASE[i]+.95);
    const smoothTo=(v,n)=>mix(v,clamp(n||0,0,1),1-Math.exp(-20*dt));
    // The automatic clutch state is disconnected at idle; show real shift
    // or kick only, not a fictional permanent fully-depressed pedal.
    pedals[0]=smoothTo(pedals[0],(state.shiftTime>0||state.kickTime>0)?1-(state.clutch??1):0);
    pedals[1]=smoothTo(pedals[1],state.brakePressure);
    pedals[2]=smoothTo(pedals[2],state.throttle);
    return {turn,angles:angles.slice(),lifts,reach:reach<.015?0:reach,mode,handAmount,shiftAge,gear:gear??1,pedals:pedals.slice()};
  },reset(){previous=null;gear=null;shiftCount=null;shiftAge=Infinity;reach=0;mode='wheel';active=null;handAmount=0;pedals.fill(0);}};
}
