// Wheel order follows the model rigs: front -X/+X, rear -X/+X.
// Natural frequency (Hz), damping ratio, travel (m), front weight fraction,
// rolling radius (m), thermal optimum (°C), heat gain, wear, impact compliance.
const profiles = {
  aoyama:   [1.65, .71, .123, .54, .344, 78, .85, .91, .86],
  rx7:      [2.26, .76, .079, .49, .332, 87, 1.12, 1.10, 1.06],
  kaze:     [1.98, .83, .099, .51, .319, 75, 1, .95, 1],
  guren:    [2.08, .68, .091, .53, .342, 94, 1.26, 1.23, .95],
  soryu:    [2.36, .62, .088, .58, .291, 69, 1.18, 1.06, 1.18],
  kurogane: [1.54, .89, .137, .57, .354, 82, .93, .86, .72],
  s15:      [2.12, .74, .094, .52, .385, 81, 1.08, 1.04, 1.02],
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function wheels(spec) {
  return Array.from({length: 4}, () => ({
    temp: 28, wear: 0, travel: 0, velocity: 0, omega: 0, slip: 0,
    load: 1, grip: 1, radius: profiles[spec.id][4],
  }));
}

export function updateWheels(s, input, dt, long, lat, road) {
  const car = s.spec, t = input.tune || {};
  const [hz, damping, travel, balance, radius, optimum, heat, wear] = profiles[car.id];
  const stiffness = (t.spring ?? 100) / 100;
  const frequency = hz * 2 * Math.PI * Math.sqrt(stiffness);
  const burnout = !!(input.throttle && input.brake && !input.handbrake &&
    Math.abs(long) < 2 && !t.tc && !s.reverse);
  s.burnout = burnout;
  const old = s.wheels;
  s.wheels = old.map((wheel, i) => {
    const front = i < 2, side = i % 2 ? 1 : -1;
    const axle = front ? 1 : -1;
    const localX = side * car.width * .42;
    const localZ = axle * car.drive.wheelbase * .5;
    const along = long - localX * s.yawRate;
    const across = lat + localZ * s.yawRate;
    const steer = front ? s.wheelAngle : 0;
    const rolling = along * Math.cos(steer) + across * Math.sin(steer);
    const scrub = across * Math.cos(steer) - along * Math.sin(steer);
    const offset = localX * Math.cos(s.yaw) + localZ * Math.sin(s.yaw);
    const depth = localZ * Math.cos(s.yaw) - localX * Math.sin(s.yaw);
    const edge = Math.abs(s.edge + offset * s.edgeX + depth * s.edgeZ) > s.edgeLimit;
    const ripple = edge ? .025 * Math.sin((s.z + depth + s.x + offset) * 4) :
      road === "parking" ? .004 * Math.cos((s.z + depth) * 1.4) : 0;
    const bias = (front ? balance : 1 - balance) * 2;
    const weight = bias + axle * s.frontLoad * .22 - side * s.axleLoad * .33;
    const target = ripple + (weight - bias) * travel / stiffness;
    const accel = frequency ** 2 * (target - wheel.travel) - 2 * damping * frequency * wheel.velocity;
    const velocity = wheel.velocity + accel * dt;
    const displacement = clamp(wheel.travel + velocity * dt, -travel, travel);
    const load = clamp(weight + (displacement - target) * 2.8 + velocity * .08, .14, 1.95);
    const drive = front ? s.frontShare : 1 - s.frontShare;
    const normal = (edge ? .58 : road === "parking" ? .985 : 1) * (input.wet ? .77 : 1);
    const threshold = load * normal * wheel.grip * (front ? 24 : 18);
    const excess = Math.max(0, s.throttle * drive * car.power * .42 * (1 + s.boost * .4) - threshold);
    const lock = !front && input.handbrake || t.abs === false && s.brakePressure > .88 && Math.abs(rolling) > 4;
    const torque = burnout && !front ? 33 * input.throttle :
      drive * s.clutch * (s.rearSpin * Math.abs(rolling) * .32 + excess * .54 + s.kick * 9);
    const desired = lock || (burnout && front) ? 0 : rolling + torque * (t.tc ? .23 : 1);
    const omega = lock ? 0 : wheel.omega + (desired / radius - wheel.omega) *
      (1 - Math.exp(-dt * (burnout ? 8 : 35)));
    const slip = omega * radius - rolling;
    const pressure = front ? t.front ?? 2.2 : t.rear ?? 2.2;
    const work = Math.hypot(slip, scrub * .55) * load * (2.2 / pressure) ** .35;
    const cooling = (.019 + Math.abs(rolling) * .001 + (input.wet ? .065 : 0)) * (wheel.temp - 24);
    const temp = clamp(wheel.temp + dt * (work * heat * .84 - cooling), 24, 185);
    const worn = Math.min(1, wheel.wear + dt * work * wear * (temp > optimum + 28 ? .00047 : .00017));
    const thermal = temp < optimum ? 1 + .038 * (temp - 28) / (optimum - 28) :
      1.038 - Math.min(.38, (temp - optimum) ** 2 * .00007);
    const camber = (t.camber ?? -1.5) + 1.5;
    const toe = t.toe ?? 0;
    const alignment = 1 - camber * .012 * Math.abs(s.axleLoad) - camber ** 2 * .004 - toe ** 2 * .06;
    const grip = thermal * (1 - .34 * worn) * alignment * (edge ? .58 : 1) *
      (1 - Math.abs(load - bias) * .025) * (lock && front ? .5 : 1);
    return { temp, wear: worn, travel: displacement, velocity, omega, slip, load, grip, radius };
  });
  const [fl, fr, rl, rr] = s.wheels;
  s.frontMu = (fl.grip + fr.grip) / 2;
  s.rearMu = (rl.grip + rr.grip) / 2;
  s.spin = Math.max(0, rl.slip, rr.slip);
}

export function strike(s, nx, nz, impact, dx, dz) {
  if (!s.spec || impact < 1) return;
  const c = Math.cos(s.yaw), f = Math.sin(s.yaw);
  const longitudinal = nx * f + nz * c, lateral = nx * c - nz * f;
  const arm = dx === undefined ?
    lateral * Math.tanh(5 * longitudinal) * s.spec.length * .43 -
    longitudinal * Math.tanh(5 * lateral) * s.spec.width * .34 :
    clamp(dz * nx - dx * nz, -s.spec.length / 2, s.spec.length / 2);
  const inertia = (s.spec.length ** 2 + s.spec.width ** 2) / 12;
  const compliance = profiles[s.spec.id][8];
  s.impactYaw = clamp(s.impactYaw - arm * impact * compliance * .14 / inertia, -2.6, 2.6);
  if (s.damageEnabled && impact > 5) {
    const loss = Math.min(.45, (impact - 5) ** 2 * .001 * compliance);
    s.damage = Math.min(1, s.damage + loss);
    s.dent = clamp(s.dent + loss * lateral, -1, 1);
  }
}
