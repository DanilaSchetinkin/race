import {steerArcade,arcadeMoment,rearBreakaway} from "./arcadeHandling.js";
import {steeringSetup} from "./realisticKits.js";

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};

// A low-order dynamic bicycle model: the two contact patches produce forces
// and torque about the centre of mass. Sport and Arcade apply separate
// assists after computing the contact forces.
export function tireLateralForce(scrub,rolling,capacity,stiffness,lock=0){
  const angle=Math.atan2(scrub,Math.abs(rolling)+.65);
  const a=Math.abs(angle);
  const saturation=Math.tanh(stiffness*a)*(1-.26*smooth(.28,1.3,a));
  const sliding=1-.78*clamp(lock,0,1);
  return -Math.sign(angle)*capacity*saturation*sliding;
}

export function integrateRealisticHandling(s,input,dt,ctx){
  const {surface,long:initialLong,lat:initialLat,gas,drive}=ctx;
  let long=initialLong,lat=initialLat;
  const car=s.spec,d=car.drive,tune=input.tune||{};
  const hand=Boolean(input.handbrake),steer=clamp(input.steer||0,-1,1);
  const arcade=input.handling==="arcade";
  const sport=input.handling==="sport"||arcade;
  const speed=Math.hypot(long,lat);
  const limit=mix(1,sport?.60:.58,smooth(11,36,speed));
  // On/off steering keys otherwise demand full opposite lock immediately.
  // Make brief countersteer taps fine-grained while a held key still
  // reaches full lock. Analog steering and drift entry are unchanged.
  const slip=Math.atan2(-lat,Math.abs(long)+.12);
  const a=Math.abs(slip);
  const counter=sport&&!arcade&&input.digitalSteer&&!hand&&long>3&&steer*slip<0&&a>.12;
  if(sport)s.sportCounterTime=counter?Math.min(.8,(s.sportCounterTime||0)+dt):0;
  let keyGain=1;
  if(counter){
    const progress=smooth(.08,.51,s.sportCounterTime);
    const emergency=smooth(.67,1.05,a);
    const severity=smooth(.12,.22,a);
    keyGain=mix(1,mix(.53,1,Math.max(progress,emergency)),severity);
  }
  let command=steer;
  if(arcade){
    command=steerArcade(s,input,dt,steer,speed,slip,long);
  }else if(!sport && input.transferAssist){
    transferSteering(s,dt,steer,limit,slip,long,lat,tune.lock??40,hand);
  }else{
    s.steerVisual=mix(s.steerVisual,steer*limit*keyGain,1-Math.exp(-(sport?13.2:11)*dt));
    s.wheelAngle=s.steerVisual*(tune.lock??40)*Math.PI/180;
  }
  const wheelbase=d.wheelbase;
  const massBalance=d.layout==="AWD"?.55:.51;
  const frontDist=wheelbase*(1-massBalance),rearDist=wheelbase*massBalance;
  const inertia=(car.length*car.length+car.width*car.width)/12*(sport?.84:.98);
  const yawRate=s.yawRate;
  const frontLat=lat+frontDist*yawRate;
  const rearLat=lat-rearDist*yawRate;
  const sa=Math.sin(s.wheelAngle),ca=Math.cos(s.wheelAngle);
  const frontRolling=long*ca+frontLat*sa;
  const frontScrub=frontLat*ca-long*sa;
  const load=clamp(s.frontLoad,-1,1)*.12;
  const friction=clamp(surface,.45,1.05);
  // Use the garage pressure response from physics.js, without applying
  // longitudinal load transfer twice. Stock settings are neutral.
  const frontPatch=sport?1:1-.13*((tune.front??2.2)-2.2);
  const rearPatch=sport?1:1-.16*((tune.rear??2.2)-2.2);
  const frontCapacity=9.81*(massBalance+load)*clamp(s.frontMu*(car.frontGrip/car.grip)**.40,.55,1.35)*friction*(sport?1.19:1.18)*frontPatch;
  const rearCapacity=9.81*(1-massBalance-load)*clamp(s.rearMu*(car.rearGrip/car.grip)**.30,.55,1.35)*friction*(sport?1.39:1.36)*rearPatch;
  // Front and rear lateral forces use independent contact velocities, so
  // countersteering and reverse motion emerge from the geometry.
  const motion=smooth(.15,2.4,speed);
  // A tighter driven differential spends more rear grip under wheelspin.
  const coupling=sport ? .07*smooth(.45,.86,Math.abs(steer*keyGain)) : ((tune.diff??60)-60)*.003;
  const rearLock=hand ? .94 : clamp(s.rearSpin*(.24+coupling)+gas*drive*(.055+(sport?.045*smooth(.52,.9,Math.abs(steer*keyGain)):0))+s.kick*.40,0,.7);
  const loss=arcade?rearBreakaway(s,input,dt,command,slip,long,gas):0;
  const brakeUse=clamp((input.brake||0)*.46,0,.5);
  const contact=motion*(arcade?1-.6*s.arcadePivot:1);
  const fyFront=tireLateralForce(frontScrub,frontRolling,frontCapacity,sport?6.7:6.4,brakeUse)*contact;
  const fyRear=tireLateralForce(rearLat,long,rearCapacity,sport?7.40:7.2,rearLock)*contact*(1-.65*loss);
  let fxFront=-fyFront*sa;
  let ay=fyFront*ca+fyRear;
  if(arcade){
    // Redirect a little more of the tyre reaction along the bend. The
    // extra force is perpendicular to velocity and cannot propel the car.
    const turn=command*smooth(3,10,long)*friction*(3.25+1.6*car.steer)/Math.max(1,speed);
    fxFront-=lat*turn;
    ay+=long*turn;
  }
  // Positive steering turns left. Each axle contributes its own moment.
  let torque=(frontDist*fyFront*ca-rearDist*fyRear)/Math.max(.65,inertia);
  // Two-way LSD on coast. Its clutch pack opposes the difference between
  // rear wheel speeds. Limit the moment by preload in Nm at the axle.
  if(!sport && !hand && tune.preload>0){
    const track=car.width*.84, radius=s.wheels[2].radius;
    const deltaOmega=yawRate*track/radius;
    const transfer=tune.preload*(1-gas)*Math.tanh(deltaOmega*.45)*motion;
    torque-=transfer*track/(radius*d.mass*inertia);
  }
  if(tune.esp){
    const sideways=Math.atan2(-lat,Math.abs(long)+.4);
    torque-=smooth(.15,.55,Math.abs(sideways))*clamp(yawRate*1.9+sideways*4.5,-5,5);
  }
  if(arcade){
    torque=arcadeMoment(s,input,command,slip,long,lat,fxFront,ay,gas,torque,loss);
  }else if(sport){
    // Sport's optional rate damping only acts in an established drift.
    const previous=s.sportAssistAngle??slip;
    const rawRate=clamp((slip-previous)/Math.max(dt,1e-5),-6,6);
    s.sportAssistAngle=slip;
    s.sportSlipRate=mix(s.sportSlipRate||0,rawRate,1-Math.exp(-14*dt));
    const aid=clamp(Number(input.driftAssist)||0,0,1);
    const window=!hand&&!input.brake&&long>0?
      smooth(.16,.30,a)*(1-smooth(.86,1.13,a))*smooth(6,10,speed)*smooth(.15,.55,gas):0;
    const damping=clamp(-s.sportSlipRate*3.1,-3.6,3.6);
    s.sportAssistCorrection=damping*aid*window;
    torque+=s.sportAssistCorrection;
  }
  torque-=yawRate*(.16+.6*(1-motion));
  s.yawRate=clamp(yawRate+torque*dt,-5.5,5.5);
  if(speed<.45&&Math.abs(steer)<.04)s.yawRate*=Math.exp(-8*dt);
  long+=fxFront*dt;
  lat+=ay*dt;
  // Small low-speed slip damping prevents creeping sideways on digital input.
  if(speed<1.6){
    lat*=Math.exp(-dt*2.6*(1-smooth(.4,1.6,speed)));
  }
  const sin=Math.sin(s.yaw),cos=Math.cos(s.yaw);
  s.vx=sin*long+cos*lat;
  s.vz=cos*long-sin*lat;
  const delta=(s.yawRate+s.impactYaw+s.dent*.10*motion)*dt;
  s.impactYaw*=Math.exp(-4.3*dt);
  s.yaw+=delta;
  s.axleLoad=mix(s.axleLoad,clamp(ay/9.81,-1,1),1-Math.exp(-4*dt));
  s.transition=0;
  const rollTarget=s.axleLoad*.081*100/(tune.spring??100);
  s.rollRate+=(130*(rollTarget-s.roll)-17*s.rollRate)*dt;
  s.roll+=s.rollRate*dt;
  s.pitchRate+=(155*(.044*s.frontLoad-s.pitch)-19*s.pitchRate)*dt;
  s.pitch+=s.pitchRate*dt;
}

export function fullSlipAngle(long,lat){
  if(Math.hypot(long,lat)<1.5)return 0;
  return Math.atan2(-lat,long);
}

// Optional steering assist. Keep normal steering on entry and reserve
// extra travel for catching a slide. Only tyre forces rotate the car.
function transferSteering(s,dt,steer,limit,slip,long,lat,lock,hand){
  const normal=steer*limit*lock*Math.PI/180;
  const rack=steeringSetup(s.spec.id);
  const travel=Math.max(lock,rack.lock)*Math.PI/180;
  const rate=clamp((slip-(s.rackSlip??slip))/dt,-5,5);
  s.rackSlip=slip;
  s.rackRate=mix(s.rackRate,rate,1-Math.exp(-27*dt));
  const available=!hand && long>5 && Math.abs(slip)<1.12;
  const counter=available && steer*slip<0 && Math.abs(slip)>.14 && Math.abs(steer)>.12;
  if(counter && Math.sign(steer)!==s.rackSide){
    s.rackSide=Math.sign(steer);
    s.rackKeyTime=0;
  }
  if(available && steer*s.rackSide>0){
    s.rackKeyTime+=dt;
    // Let brief taps correct the line, and fade out on a sustained turn.
    s.rackTime=Math.max(0,Math.min(.45+.8*smooth(.06,.3,s.rackKeyTime),2.6-s.rackKeyTime));
    if(!s.rackTime)s.rackSide=0;
  }else{
    s.rackTime=available?Math.max(0,s.rackTime-dt):0;
    s.rackKeyTime=0;
    if(!s.rackTime)s.rackSide=0;
  }
  // With the key released the rack used to snap back to centre even if
  // the rear was still rotating out. Look a short distance ahead in slip,
  // so a stable arc and a slide already unwinding need no correction.
  const outward=Math.sign(slip)*s.rackRate;
  const projected=Math.abs(slip)+.24*clamp(outward,0,1.5);
  const catchWeight=available
    ? (1-smooth(0,.15,Math.abs(steer)))*smooth(.50,.73,projected)*
      smooth(-.25,.04,outward)*smooth(5,10,long)*(1-smooth(.97,1.12,Math.abs(slip)))
    : 0;
  let target=normal;
  if(s.rackTime>0 || catchWeight>0){
    // Align the front wheels with their travel using a small offset for
    // rear scrub. Dampen rapid changes of sideslip as the new arc loads.
    const half=s.spec.drive.wheelbase*.5;
    const front=Math.atan2(lat+half*s.yawRate,long);
    const rear=Math.atan2(lat-half*s.yawRate,long);
    const base=front-rack.recovery*Math.tanh(7*rear);
    const intent=steer*mix(.25,rack.rate,smooth(.07,.22,s.rackKeyTime))*(1-.88*smooth(.12,.58,slip*Math.sign(steer)));
    const demand=base+.38*(intent-s.rackRate);
    target=mix(normal,clamp(demand,-travel,travel),Math.max(catchWeight,smooth(0,.42,s.rackTime)));
  }
  s.wheelAngle=mix(s.wheelAngle,target,1-Math.exp(-(s.rackTime>0?22:11+11*catchWeight)*dt));
  s.steerVisual=s.wheelAngle/travel;
}

export function resolveHandling(requested,party,online){
  return (requested==="arcade"||requested==="realistic"||requested==="sport")&&party==="solo"&&!online?requested:"classic";
}
