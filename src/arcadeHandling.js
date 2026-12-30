const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const smooth=(a,b,x)=>{
  const t=clamp((x-a)/(b-a),0,1);
  return t*t*(3-2*t);
};

// Limit high-speed tyre scrub, retaining full mechanical lock for parking
// and catching a slide. A tap trims the angle, a held key changes direction.
export function steerArcade(s,input,dt,steer,speed,slip,long){
  const maxLock=(input.tune?.lock??40)*Math.PI/180;
  const counter=steer*slip<0 && Math.abs(slip)>.06 && long>3;
  const key=counter && input.digitalSteer && !input.handbrake;
  s.arcadeCounter=key?Math.min(.6,s.arcadeCounter+dt):0;
  const catchUp=smooth(.52,.92,Math.abs(slip));
  const gain=key?.42+.58*Math.max(catchUp,smooth(.06,.27,s.arcadeCounter)):1;
  const rolling=long>0?smooth(3,14,speed):0;
  const roadLock=(.39-.13*smooth(12,35,speed))*(maxLock/.7)**.32;
  const limit=1-rolling*(1-Math.min(1,roadLock/maxLock))*(counter?1-.85*catchUp:1);
  const response=counter?17:14;
  s.steerVisual+=(steer*limit*gain-s.steerVisual)*(-Math.expm1(-response*dt));
  s.wheelAngle=s.steerVisual*maxLock;
  // Only a deliberate cut at reversing speed initiates a pivot.
  // Keep the slide across the zero crossing of longitudinal velocity.
  const cut=s.reverse?smooth(4.4,6.1,-long)*smooth(.55,.95,Math.abs(s.steerVisual)):0;
  const recovery=1.1+4*smooth(.25,.9,long/Math.max(1,speed));
  s.arcadePivot=Math.min(smooth(1,2.5,speed),Math.max(cut,s.arcadePivot*Math.exp(-dt*recovery)));
  return steer*gain;
}

// Load builds as the driver keeps asking the driven wheels for both full
// power and lateral grip. Unwinding, lifting or changing sides relieves it.
export function rearBreakaway(s,input,dt,command,slip,long,gas){
  const demand=smooth(.3,.51,Math.abs(slip))*smooth(.32,.94,command*Math.sign(slip))
    *smooth(3,10,long)*smooth(.72,.99,gas);
  const spec=s.spec;
  const balance=spec.throttleYaw*(2.55/spec.drive.wheelbase)*(input.wet?1.13:1);
  const load=input.handbrake?0:demand;
  const gain=(.22+.73*balance)*(.49+.38*s.rearSpin+.12*s.boost)*(input.tune?.esp ? .35 : 1);
  s.arcadeLoad=clamp(s.arcadeLoad+dt*(load*gain-(1-load)*2.8),0,1.4);
  return Math.max(smooth(.42,1.24,s.arcadeLoad)*Math.max(load,smooth(.83,1.14,Math.abs(slip))),
    smooth(.67,1.08,s.handTime)*smooth(.38,.9,command*Math.sign(slip)));
}

// Slip changes at yaw rate minus the angular velocity of the travel vector.
// Apply a bounded moment to that difference. Never overwrite heading, speed
// or slip. A sustained handbrake + steering request releases the guard.
export function arcadeMoment(s,input,command,slip,long,lat,ax,ay,gas,native,loss){
  const v2=long*long+lat*lat;
  const angle=Math.abs(slip);
  const pivot=s.arcadePivot;
  if(pivot>0){
    // Let inertia carry the car through sideways travel. Holding the brake
    // damps rotation even after longitudinal velocity crosses zero.
    const turn=-command*4.25*smooth(0,3,-long);
    native+=pivot*(turn-s.yawRate)*5*Math.max(smooth(0,2.5,-long),.78*(input.brake||0));
  }
  const blend=smooth(2,8,long)*(1-smooth(.94,1.38,angle));
  if(!blend)return native;
  const courseRate=(long*ay-lat*ax)/v2;
  const power=smooth(.10,.9,gas)*(input.brake?0:1);
  const diff=clamp((input.tune?.diff??60)/100,0,1);
  const load=smooth(7,15,Math.sqrt(v2));
  const counter=slip*command<0;
  const request=input.handbrake?1.85:.22+load*(.17+power*(.52+.35*diff)+s.kick*.6);
  const bite=counter?1.8:1;
  const character=clamp(s.spec.steer/2.1,.85,1.12);
  const unwind=smooth(.24,.53+.11*power*character,angle);
  const rate=command*request*bite*(counter?1:1-.93*unwind);
  // Let the player coast on a powered slide and ease back into grip on lift.
  const coast=1-smooth(.02,.38,Math.abs(command));
  const straighten=coast*(1-smooth(.12,.33,angle))*5.2;
  const align=(input.handbrake?.22:2.9-2.83*power+straighten)+(input.tune?.esp?1:0);
  const guard=4.2*smooth(.55,1.1,angle)*Math.sign(slip)*(1-loss);
  const goal=courseRate+rate-align*slip-guard+command*loss*3.1;
  const response=counter?8.2:7.3;
  const correction=clamp((goal-s.yawRate)*response,-12,12);
  return native+blend*(correction-native)*.84;
}
