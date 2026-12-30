import { wheels, updateWheels, strike } from "./chassis.js";
import { stock, transmission } from "./drivetrain.js";
import { integrateRealisticHandling, fullSlipAngle } from "./realisticHandling.js";

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b - a) * t;
function smooth(lo, hi, x) {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createVehicleState(spec, spawn) {
  return {
    camber: -1.5 * Math.PI / 180, toe: 0, wheels: wheels(spec), edge: 0, edgeLimit: Infinity, edgeX: 0, edgeZ: 0,
    damageEnabled: true, damage: 0, dent: 0, impactYaw: 0, spin: 0, burnout: false, frontMu: 1, rearMu: 1,
    spec, x: spawn.x, y: spawn.y ?? 0, z: spawn.z, yaw: spawn.yaw,
    vx: 0, vz: 0, speed: 0, slip: 0, yawRate: 0, steerVisual: 0,
    downshift: false, blip: false, syncDrag: 0,
    boost: 0, clutch: 1, frontShare: 0, lift: 0,
    kick: 0, kickTime: 0, kickHeld: false, kickWait: 0,
    autoWait: 0, downTime: 0, driftHold: 0,
    finalDrive: 1, gear: 1, rpm: 950, shiftTime: 0, shiftCount: 0, reverse: false, limiter: false,
    roadPitch: 0, roadRoll: 0,
    roll: 0, rollRate: 0, pitch: 0, pitchRate: 0, wheelAngle: 0,
    brakePressure: 0, axleLoad: 0, transition: 0, rearSpin: 0, rearLocked: false, handTime: 0,
    reverseDelay: 0, throttle: 0, frontLoad: 0, sportCounterTime: 0, sportAssistAngle: null, sportSlipRate: 0, sportAssistCorrection: 0,
    arcadeCounter: 0, arcadeLoad: 0, arcadePivot: 0,
    rackTime: 0, rackSide: 0, rackKeyTime: 0, rackSlip: null, rackRate: 0,
  };
}

export function resetVehicle(state, spawn) {
  Object.assign(state, createVehicleState(state.spec, spawn));
}

// Positive slip means the nose points left of the direction of travel.
// Reverse travel never starts a drift or scores points.
function slipAngle(long, lat) {
  return long > 0 && Math.hypot(long, lat) > 1.5 ? Math.atan2(-lat, long) : 0;
}

function integrate(s, input, dt, road) {
  const car = s.spec;
  const realistic=input.handling==="realistic"||input.handling==="sport"||input.handling==="arcade";
  const d = car.drive;
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  let long = s.vx * sin + s.vz * cos;
  let lat = s.vx * cos - s.vz * sin;
  // Rotating a residual sideways velocity back into the chassis frame can
  // produce a tiny positive component indefinitely. Only snap opposing motion.
  if (input.brake && long > 0 && long < .025) long = 0;
  if (input.throttle && long < 0 && long > -.025) long = 0;
  if ((input.throttle || input.brake) && Math.abs(lat)<.025 && !long) lat=0;
  const hand = Boolean(input.handbrake);
  const steer = clamp(input.steer || 0, -1, 1);
  const braking = clamp(Number(input.brake || 0), 0, 1);
  s.brakePressure = mix(s.brakePressure, s.reverse && long<0 ? clamp(input.throttle || 0,0,1) : braking, 1 - Math.exp(-32 * dt));
  s.camber = (input.tune?.camber ?? -1.5) * Math.PI / 180;
  s.toe = (input.tune?.toe ?? 0) * Math.PI / 180;
  s.damageEnabled = input.tune?.damage !== false;
  updateWheels(s, input, dt, long, lat, road);
  const pedal = (input.brake && !s.burnout) || long < 0 ? 0 : clamp(input.throttle || 0, 0, 1);
  // Smooth digital taps. Braking cuts drive immediately.
  const oldGas = s.throttle;
  s.throttle = mix(oldGas, pedal, 1 - Math.exp(-(pedal > oldGas ? d.response * (1 + (input.tune?.response || 0) / 100) : 18) * dt));
  const lift = Math.max(0, oldGas - s.throttle);
  s.lift = clamp(s.lift * Math.exp(-5 * dt) + lift * d.lift, 0, 0.6);
  const gas = input.brake || long < 0 ? 0 : s.throttle * (input.tune?.tc ? clamp(1 - s.spin * .055, .38, 1) : 1);
  const before = long;
  const tune = input.tune ?? stock;
  s.finalDrive = 1 + (tune.finalDrive || 0) / 100;
  const torque = transmission(s, long, lat, gas, input, dt);
  const surface = (input.wet ? 0.77 : 1) * (road === "parking" ? .985 : 1);
  const brake = car.brake * 0.56 * surface * (s.frontMu + s.rearMu) * .5;
  const cut = s.limiter ? 0.25 : s.clutch;
  // A rear-biased coupling sends torque forward as the rear breaks loose.
  const coupling = d.layout === "AWD" && !hand && long > 0 ?
    0.15 + 0.30 * smooth(0.18, 0.7, Math.abs(lat) / Math.max(long, 1)) * gas : 0;
  s.frontShare = hand ? 0 : mix(s.frontShare, coupling, 1 - Math.exp(-9 * dt));
  const drive = gas * cut;
  s.rearLocked = hand;
  s.handTime = hand ? s.handTime + dt : 0;

  // Brake to rest before engaging reverse. The parking brake holds at rest.
  if (!input.brake || hand || long > 0 || (!s.reverse && Math.abs(lat) > 1)) s.reverseDelay = 0;
  if (s.burnout) {
    long = Math.sign(long) * Math.max(0, Math.abs(long) - brake * dt);
    s.reverseDelay = 0;
    s.rpm += (d.redline * .91 - s.rpm) * (1 - Math.exp(-8 * dt));
  } else if (input.brake) {
    if (long > 0) long = Math.max(0, long - brake * s.brakePressure * dt);
    else if (!hand && (s.reverse || Math.abs(lat) <= 1)) {
      s.reverseDelay = s.reverse ? .23 : Math.min(.23, s.reverseDelay + dt);
      if (s.reverseDelay >= 0.23) long -= 7 * braking * clamp(1 + long / 9, 0, 1) * dt;
    }
  } else if (input.throttle || gas > 0.001) {
    if (long < 0) long = Math.min(0, long + brake * dt);
    else {
      const thrust = gas * torque * (1 - .38 * s.damage) * (1 + (tune.power ?? 0) / 100) * (1 + (tune.boost ?? 0) * s.boost / 100) *
        Math.min(1.05, s.rearMu) * (1 - Math.min(.13, Math.max(0, s.spin - 6) * .01)) * car.power * 0.42 * mix(Math.sqrt(surface), 1, s.frontShare) *
        (hand ? 0.22 : 1) * clamp(1 - (long / car.maxSpeed) ** 3.2, 0, 1) * dt;
      // The driven front wheels pull along their own steering angle.
      const front = thrust * s.frontShare;
      long += thrust - front * (1 - Math.cos(s.wheelAngle));
      lat += front * Math.sin(s.wheelAngle);
    }
  }
  long *= Math.exp(-car.drag * 0.19 * dt);
  // Engine drag is strongest in low gear with a closed throttle.
  const engineBrake = !hand && !braking && long > 0 ?
    (1 - gas) * cut * smooth(1200, 6100, s.rpm) * d.brakeDrag / Math.sqrt(s.gear) : 0;
  const tap = smooth(7, 14, Math.abs(long)) * Math.abs(steer) * (1 - smooth(0.25, 0.55, s.handTime));
  const resistance = (hand ? (realistic ? (3.4-.7*tap) : (12 - 5 * tap)) * surface : 0.7 + engineBrake + s.syncDrag) * dt;
  long = Math.sign(long) * Math.max(0, Math.abs(long) - resistance);

  const speed = Math.hypot(long, lat);
  const slip = slipAngle(long, lat);
  const angle = Math.abs(slip);
  const forward = smooth(4, 10, long);
  // Approximate pitch response from longitudinal acceleration. Positive
  // load transfers grip to the front axle under trail braking.
  const transfer = clamp((before - long) / (dt * brake), -1, 1) * forward;
  s.frontLoad = mix(s.frontLoad, transfer, 1 - Math.exp(-d.transfer * dt));
  const frontGrip = car.frontGrip * s.frontMu * surface * (1 - 0.13 * (tune.front - 2.2)) * (1 + 0.14 * s.frontLoad);
  // Drive torque uses part of the rear tyres' lateral grip in a turn.
  const wheelTorque = clamp(drive * (1 + 0.45 * s.boost) * (1 - s.frontShare), 0, 1.08);
  const demand = Math.min(1, wheelTorque * forward * smooth(0.055, 0.28, angle) + s.kick);
  s.rearSpin = hand ? 0 : mix(s.rearSpin, demand, 1 - Math.exp(-14 * dt));
  const driveSlip = 0.73 + (tune.diff - 60) * 0.003;
  const coastLock = d.coastLock * (1 - gas) * tune.diff / 100;
  const rearGrip = car.rearGrip * s.rearMu * surface * (1 - 0.16 * (tune.rear - 2.2)) * (1 - 0.28 * s.frontLoad) *
    Math.sqrt(1 - (driveSlip * s.rearSpin) ** 2) * (1 - s.lift * forward) *
    (1 + coastLock) * (1 - 0.58 * s.kick);
  if(realistic){
    integrateRealisticHandling(s,input,dt,{long,lat,frontGrip,rearGrip,surface,gas,drive});
    return;
  }
  const entry = hand ? forward * (1 - smooth(0.42, 0.75, angle)) : 0;
  const slide = forward * smooth(0.14, 0.32, angle);
  const hold = (hand ? 0.35 * gas : drive + 0.48 * drive * (1 - drive)) * slide * (1 - smooth(0.72, 0.98, angle));
  const counter = steer * slip < 0 ? smooth(0.06, 0.26, angle) * Math.abs(steer) : 0;
  // The outside suspension stays loaded for a moment as steering crosses centre.
  const lateralLoad = clamp(s.yawRate * long / 22, -1, 1);
  s.axleLoad = mix(s.axleLoad, lateralLoad, 1 - Math.exp(-5 * dt));
  // Release that load into the next arc only while the driver commits
  // to the opposite lock. A short correction must still straighten the car.
  if (s.transition * steer <= 0) s.transition = 0;
  const impulse = Math.max(0, -s.axleLoad * steer) * forward;
  s.transition = Math.sign(steer) * Math.max(impulse, Math.abs(s.transition) * Math.exp(-2.2 * dt));
  const flick = Math.abs(s.transition) * smooth(0, 0.18, slip * steer) * Math.abs(steer);

  // Bicycle steering at parking speeds, progressively less lock at speed.
  const limit = mix(1, 0.55, smooth(10, 36, speed));
  // On concrete soften the first steering tap, retain full countersteer
  // and progressively unwind the front axle at deep drift angles.
  const concrete = road === "parking" ? forward : 0;
  const rescue = concrete * smooth(.57, 1.07, angle) * (1-counter) * (hand ? 0 : 1);
  const lock = steer * mix(limit, 1, Math.max(counter, entry)) *
    (1-.12*concrete*(1-entry)*(1-counter)-.48*rescue);
  s.steerVisual = mix(s.steerVisual, lock, 1 - Math.exp(-(10 + counter * 7 - 2*concrete*(1-counter)*(1-entry)) * dt));
  const wheelbase = d.wheelbase;
  s.wheelAngle = s.steerVisual * tune.lock * Math.PI / 180;
  const turn = long * Math.tan(s.wheelAngle * 0.645) / wheelbase;
  const maxTurn = car.steer * (frontGrip / car.grip) * (tune.lock / 40) ** 0.45 *
    (0.83 - 0.35 * smooth(10, 38, speed));
  let yaw = clamp(turn, -maxTurn, maxTurn);
  // Rear unloading also helps rotation below the steering limit.
  const trailBrake = input.brake && !hand ? Math.max(0, s.frontLoad) : 0;
  const rotation = slide * 0.14 + trailBrake * 0.075 + flick * d.flick * 1.15;
  const release = entry * (d.layout === "AWD" ? 0.98 : 0.78) + 0.58 * s.lift * forward;
  yaw *= 1 + rotation + release + s.kick * 0.78;
  let align = mix(1.65, 0.85 * car.holdAlign, hold);
  align = mix(align, car.catchAlign, counter) + .36*rescue;
  yaw -= Math.sin(slip) * car.yawFromSlip * align * (1 - entry * 0.8);
  yaw += Math.sign(slip) * car.throttleYaw * hold * (1 - counter) * (1-.42*rescue) *
    (1 + 0.24 * s.boost - 0.44 * s.frontShare);
  s.yawRate = mix(s.yawRate, clamp(yaw, -2.85, 2.85), 1 - Math.exp(-d.yawResponse * dt));
  s.yawRate *= smooth(0, 1.5, speed) ** (dt * 120);
  s.yawRate *= Math.exp(-dt * ((tune.esp ? slide * 2.5 : 0) + (tune.toe ?? 0) * .4));
  const delta = (s.yawRate + s.impactYaw + s.dent * .17 * forward) * dt;
  s.impactYaw *= Math.exp(-4.3 * dt);
  s.yaw += delta;

  // Damped chassis motion, separate from the wheel contact points.
  const rollTarget = s.axleLoad * 0.081 * 100 / (tune.spring ?? 100);
  s.rollRate += (130 * (rollTarget - s.roll) - 17 * s.rollRate) * dt;
  s.roll += s.rollRate * dt;
  s.pitchRate += (155 * (0.044 * s.frontLoad - s.pitch) - 19 * s.pitchRate) * dt;
  s.pitch += s.pitchRate * dt;

  // Rotate velocity into the new body frame before applying tyre forces.
  const u = long * Math.cos(delta) + lat * Math.sin(delta);
  lat = lat * Math.cos(delta) - long * Math.sin(delta);
  const grip = frontGrip * 0.42 + rearGrip * 0.58;
  let lateral = mix(grip, rearGrip * mix(0.68, 0.35, hold), slide);
  lateral = mix(lateral, car.handbrakeGrip, entry);
  lateral *= (1 + s.frontShare * gas * 0.46) * mix(1, car.catchGrip, counter) * (1 - 0.85 * flick);
  // Cap lateral impulse so a high-speed catch cannot erase all the
  // sideways motion at once. Hard braking uses part of that budget.
  const capacity = (25 + car.grip * 1.7) * surface * Math.sqrt(1 - 0.49 * s.brakePressure ** 2);
  const correction = lat * (1 - Math.exp(-lateral * (1 - 0.50 * s.kick) * dt));
  lat -= clamp(correction, -capacity * dt, capacity * dt);
  long = u * Math.exp(-car.scrub * Math.abs(Math.sin(slip)) * dt);
  // Part of the tyre reaction turns the velocity vector instead of
  // dissipating its energy. Bound it by speed after propulsion and braking.
  const remaining = Math.hypot(long, lat);
  if (!hand && !braking && remaining > 1 && long > 0) {
    const window = forward * smooth(0.08, 0.32, angle) * (1 - smooth(0.78, 1.16, angle));
    const drag = 1 - 0.46 * smooth(20, 36, speed);
    const frontPull = Math.max(0, 1 - s.frontShare * (1 - drive) * 2.5);
    const carry = d.driftCarry * frontPull * window * (0.63 + 0.37 * drive) * drag;
    const scale = 1 + carry * Math.max(0, speed / remaining - 1);
    long *= scale;
    lat *= scale;
  }
  s.vx = Math.sin(s.yaw) * long + Math.cos(s.yaw) * lat;
  s.vz = Math.cos(s.yaw) * long - Math.sin(s.yaw) * lat;
}

export function stepVehicle(state, input, dt, world) {
  if (!(dt > 0)) return { crashed: false, onRoad: true };
  const steps = Math.max(1, Math.ceil(dt * 120));
  const h = dt / steps;
  let crashed = false, onRoad = true;
  for (let i = 0; i < steps; i++) {
    integrate(state, input, h, world.kind);
    state.x += state.vx * h;
    state.z += state.vz * h;
    const hit = world.constrain(state, input, h);
    // Gravity projected onto the road plane. Hill hold at walking speed
    // prevents rollback while waiting at the start or holding the brake.
    const gx = hit.gradeX || 0, gz = hit.gradeZ || 0;
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    const follow = 1 - Math.exp(-20 * h);
    state.roadPitch = mix(state.roadPitch, -Math.atan(gx * sin + gz * cos), follow);
    state.roadRoll = mix(state.roadRoll, Math.atan(gx * cos - gz * sin), follow);
    if (gx || gz) {
      const g = 9.81 / (1 + gx * gx + gz * gz);
      const moving = smooth(0.2, 1.5, Math.hypot(state.vx, state.vz));
      state.vx -= gx * g * moving * h;
      state.vz -= gz * g * moving * h;
    }
    crashed ||= hit.crashed;
    onRoad = hit.onRoad;
  }
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  state.speed = Math.hypot(state.vx, state.vz);
  const u=state.vx*sin+state.vz*cos,v=state.vx*cos-state.vz*sin;
  state.slip = (input.handling==="realistic"||input.handling==="sport"||input.handling==="arcade")?fullSlipAngle(u,v):slipAngle(u,v);
  return { crashed, onRoad };
}

// Unit normal points into the obstacle. Preserve tangential velocity.
// Return only the incoming normal speed for crash and combo detection.
export function bounce(state, nx, nz, dx, dz) {
  const impact = Math.max(0, state.vx * nx + state.vz * nz);
  strike(state, nx, nz, impact, dx, dz);
  state.vx -= nx * impact * 1.15;
  state.vz -= nz * impact * 1.15;
  return impact;
}
