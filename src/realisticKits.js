import { stock } from "./drivetrain.js";

// Extra rack travel (degrees), initial change in slip (rad/s), and the
// steering correction during recovery. KAZE is the reference setup.
const transfer = {
  aoyama: { lock: 58, rate: 1.39, recovery: .195 },
  rx7:    { lock: 55, rate: 1.23, recovery: .190 },
  kaze:   { lock: 55, rate: 1.27, recovery: .195 },
  s15:    { lock: 56, rate: 1.32, recovery: .186 },
};

export function steeringSetup(id) {
  return Object.hasOwn(transfer,id) ? transfer[id] : transfer.kaze;
}

// Garage values only. Neither steering input nor yaw is modified here.
const drift = {
  aoyama: { front: 2.1, rear: 2.6, diff: 30, lock: 26 },
  rx7:    { front: 2.3, rear: 2.4, diff: 20, lock: 21, preload: 300 },
  kaze:   { front: 2.3, rear: 2.5, diff: 20, lock: 23 },
  s15:    { front: 2.3, rear: 2.5, diff: 20, lock: 23, preload: 300 },
};

export function chassisKit(car, name) {
  const base = { ...stock, preload: 0 };
  if (!Object.hasOwn(drift,car) || !["drift","arc","sharp"].includes(name)) return base;
  const tune={ ...base, camber: -2.5, spring: 115, preload: 260, ...drift[car] };
  // Just selectable garage values. No additional force or target angle.
  if(name==="arc")return {...tune, lock:tune.lock-1, diff:tune.diff-5};
  if(name==="sharp")return {...tune, lock:tune.lock+1, diff:tune.diff+5, rear:Math.round(tune.rear*10+1)/10};
  return tune;
}
