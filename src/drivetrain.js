import { torqueAt, boostTarget } from "./powertrains.js";

export const stock = { front: 2.2, rear: 2.2, diff: 60, lock: 40, manual: false, spring: 100, toe: 0, camber: -1.5, power: 0, boost: 0, abs: true, tc: false, esp: false, damage: true };

function wheelRpm(s, gear, speed) {
  const d = s.spec.drive;
  return s.finalDrive * d.redline * speed * 3.6 / d.speeds[gear - 1];
}

function engage(s, next) {
  s.downshift = next < s.gear;
  s.gear = next;
  s.shiftTime = s.spec.drive.shift;
  s.shiftCount++;
  s.limiter = false;
  s.downTime = 0;
  s.autoWait = 0.42;
}

export function shift(s, direction) {
  const next = s.gear + direction;
  const d = s.spec.drive;
  if (s.shiftTime > 0 || s.reverse || s.kickTime > 0.17 || next < 1 || next > d.speeds.length) return;
  const speed = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
  if (speed < -0.05 || (direction < 0 && wheelRpm(s, next, speed) > d.redline)) return;
  engage(s, next);
}

export function transmission(s, long, lat, gas, input, dt) {
  const d = s.spec.drive;
  const speed = Math.max(0, long);
  s.shiftTime = Math.max(0, s.shiftTime - dt);
  s.autoWait = Math.max(0, s.autoWait - dt);
  s.reverse = long < 0 && (s.reverse || s.reverseDelay >= 0.23);
  if (s.reverse) s.gear = 1;

  // A clutch kick briefly disengages the engine, then spends the excess
  // revs breaking rear grip. No extra longitudinal force is injected.
  s.kickTime = Math.max(0, s.kickTime - dt);
  s.kickWait = Math.max(0, s.kickWait - dt);
  if (input.kick && !s.kickHeld && !s.shiftTime && !s.kickWait &&
      speed > 6 && gas > 0.45 && !input.handbrake) {
    s.kickTime = 0.3;
    s.kickWait = 0.65;
  }
  s.kickHeld = Boolean(input.kick);
  if (input.handbrake || input.brake || speed < 4) s.kickTime = 0;
  const free = s.kickTime > 0.19;
  s.kick = free ? 0 : gas * s.kickTime / 0.19;

  const hold = input.handbrake || s.kickTime || (speed > 5 && Math.abs(lat) > speed * 0.16);
  s.driftHold = hold ? 0.28 : Math.max(0, s.driftHold - dt);
  let rpm = wheelRpm(s, s.gear, speed);
  if (!input.tune?.manual && !s.reverse) {
    const low = speed < 5 || rpm < d.redline * (s.driftHold ? 0.31 : 0.42 + gas * 0.085);
    s.downTime = low ? s.downTime + dt : 0;
    const braking = input.brake || speed < 5;
    const ready = !s.shiftTime && !s.kickTime && (!s.autoWait || braking);
    const upAt = d.redline * (s.driftHold ? 0.994 : 0.70 + input.throttle * 0.22);
    if (ready && s.gear < d.speeds.length && input.throttle && gas > 0.1 && !input.handbrake && rpm > upAt) {
      engage(s, s.gear + 1);
    } else if (ready && s.gear > 1 && s.downTime >= (braking ? 0.05 : 0.18)
        && wheelRpm(s, s.gear - 1, speed) < d.redline) {
      engage(s, s.gear - 1);
    }
    rpm = wheelRpm(s, s.gear, speed);
  }

  const spin = s.rearSpin * (1 - s.frontShare) * 1120;
  const coupled = Math.max(950 + gas * 1550, rpm + spin);
  // KAZE blips on the downshift. Other cars meet the lower gear as
  // the clutch takes up, producing a small engine-braking impulse.
  s.blip = s.downshift && d.revMatch === true && s.shiftTime > 0.045;
  const waiting = s.downshift && !d.revMatch && s.shiftTime > d.shift * 0.55;
  const target = s.burnout ? d.redline * .91 : s.reverse ? -long * 740 : free ? d.redline : waiting ? 950 : coupled;
  s.rpm += (Math.min(d.redline, Math.max(950, target)) - s.rpm) * (1 - Math.exp(-(s.blip ? 38 : waiting ? 2 : 19) * dt));
  s.limiter = gas > 0.1 && rpm >= d.redline * (s.limiter ? 0.9775 : 1);
  s.clutch = free || s.limiter ? 0 : Math.max(0, 1 - s.shiftTime / (d.shift * 0.56));
  s.syncDrag = s.downshift && s.shiftTime && !s.blip ?
    Math.min(5, Math.max(0, rpm - s.rpm) * 0.003) * s.clutch : 0;
  if (d.turbo) {
    const wanted = boostTarget(d, s.rpm, gas * (s.shiftTime ? 0.5 : 1));
    const rate = wanted > s.boost ? d.turbo.spool : d.turbo.dump;
    s.boost += (wanted - s.boost) * (1 - Math.exp(-rate * dt));
  }
  const curve = input.tune?.curve;
  const bias = curve === 'low' ? -1 : curve === 'high' ? 1 : 0;
  const map = 1 + bias * .17 * (s.rpm / d.redline - .6);
  const torque = map * torqueAt(d, s.rpm) * (1 + s.boost * (d.turbo?.peak || 0));
  const gearing = (d.speeds[0] / d.speeds[s.gear - 1]) ** 0.46 *
    (s.gear === 1 ? 1 : 0.86);
  const pull = s.gear === 1 ? 1 : Math.min(1, 0.3 + rpm / (d.redline * 0.75));
  return s.finalDrive * s.clutch * gearing * pull * torque * Math.sqrt(1300 / d.mass);
}


export function tandemQuality(car, partner) {
  const angle = Math.abs(partner.slip);
  if (!(car.speed > 8 && partner.speed > 8 && angle > 0.16 && angle < 1.15 &&
      Math.abs(car.slip) > 0.16 && Math.abs(car.slip) < 1.15 &&
      car.slip * partner.slip > 0 && Math.abs(car.y - partner.y) < 1.4)) return 0;
  const distance = Math.hypot(car.x - partner.x, car.z - partner.z);
  const alignment = Math.cos(car.yaw - partner.yaw);
  if (distance < 2.3 || distance > 14 || alignment < 0.8) return 0;
  return (14 - distance) / 11.7 * alignment *
    Math.max(0, 1 - Math.abs(car.slip - partner.slip) / 0.55) *
    Math.max(0, 1 - Math.abs(car.speed - partner.speed) / 10);
}


// Explain an already zero result without applying another multiplier.
export function tandemReason(car, partner) {
  if (!partner) return "Нет партнёра";
  if (Math.abs(car.y-partner.y) >= 1.4) return "Другой этаж";
  const distance = Math.hypot(car.x-partner.x,car.z-partner.z);
  if (distance < 2.3) return "Слишком близко";
  if (distance >= 14) return "Далеко";
  if (Math.cos(car.yaw-partner.yaw) < .8) return "Разный курс";
  if (![car,partner].every(c => c.speed>8 && Math.abs(c.slip)>.16 && Math.abs(c.slip)<1.15))
    return "Нет общего заноса";
  if (car.slip*partner.slip<=0 || Math.abs(car.slip-partner.slip)>=.55) return "Разный угол";
  if (Math.abs(car.speed-partner.speed)>=10) return "Разная скорость";
  return "Нет общего заноса";
}
