const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// Follow the car's frame at walking speed and while reversing. Only blend
// towards the travel vector while driving forwards, even during a spin.
export function heading(s) {
  const x = s.vx || 0, z = s.vz || 0;
  const forward = x * Math.sin(s.yaw) + z * Math.cos(s.yaw);
  const t = clamp(forward / 9, 0, 1);
  const delta = wrap(Math.atan2(x, z) - s.yaw);
  return s.yaw + clamp(delta, -.98, .98) * t*t*(3-2*t) * .81;
}

export function createChase() {
  let yaw, velocity, pitch, pace, drift, arm;
  return {
    reset(s) {
      yaw = heading(s);
      velocity = pace = drift = arm = 0;
      pitch = s.roadPitch || 0;
    },
    step(s, dt, mode, rig) {
      const t = clamp(dt, 0, .12);
      const frequency = [11, 14, 18][mode];
      // Exact critically damped spring, using the shortest arc across ±π.
      const error = wrap(yaw - heading(s));
      const v = velocity + frequency * error;
      const decay = Math.exp(-frequency*t);
      const move = (error + v*t)*decay - error;
      yaw = wrap(yaw + clamp(move, -3.4*t, 3.4*t));
      velocity = clamp((velocity - frequency*v*t)*decay, -3.4, 3.4);
      const k = -Math.expm1(-5*t);
      pitch += (clamp(s.roadPitch || 0, -.32, .32)-pitch)*k;
      pace += (Math.min(1,s.speed/40)-pace)*k;
      drift += (Math.min(1,Math.abs(s.slip || 0)/.85)-drift)*k;
      const desired = rig.back + (mode===2 ? 0 : .36*pace + .44*drift);
      arm = arm ? arm + (desired-arm)*(-Math.expm1(-9*t)) : desired;
      return {yaw,pitch,pace,back:arm};
    },
  };
}

// A padded sight line starts retracting before a column covers the vehicle.
export function columnLimit(columns, x, z, dx, dz, length) {
  let limit = length;
  for (const c of columns) {
    const rx = c.x-x, rz = c.z-z;
    const along = rx*dx + rz*dz;
    const side = Math.abs(rx*dz - rz*dx);
    const radius = c.half*Math.SQRT2 + .22;
    if (along <= 0 || along > length+radius || side >= radius+1.25) continue;
    const blend = clamp((side-radius)/1.25, 0, 1);
    const near = Math.max(.45, along-radius);
    limit = Math.min(limit, near + (length-near)*blend*blend*(3-2*blend));
  }
  return limit;
}
