import { strike } from "./chassis.js";
import { bounce } from "./physics.js";

// Project a rounded footprint onto a wall normal. This keeps the nose
// and tail out of walls while leaving room to slide around a corner.
export function reach(s, nx, nz) {
  const { width, length } = s.spec;
  const along = Math.abs(Math.sin(s.yaw) * nx + Math.cos(s.yaw) * nz);
  const across = Math.abs(Math.cos(s.yaw) * nx - Math.sin(s.yaw) * nz);
  const corner = width * 0.18;
  return corner + along * (length * 0.49 - corner) + across * (width * 0.48 - corner);
}

// Separating axes of the car and square column. Resolve along the shortest
// separating displacement, leaving the tangential velocity intact.
export function columnContact(s, column) {
  const dx = column.x - s.x, dz = column.z - s.z;
  const half = column.half;
  const broad = s.spec.length * 0.6 + half;
  if (Math.abs(dx) > broad || Math.abs(dz) > broad) return 0;
  let depth = Infinity, nx = 0, nz = 0;
  const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  for (const [x, z] of [[1, 0], [0, 1], [sin, cos], [cos, -sin]]) {
    const dist = dx * x + dz * z;
    const overlap = reach(s, x, z) + half * (Math.abs(x) + Math.abs(z)) - Math.abs(dist);
    if (overlap <= 0) return 0;
    if (overlap < depth) {
      depth = overlap;
      const side = dist < 0 ? -1 : 1;
      nx = x * side;
      nz = z * side;
    }
  }
  s.x -= depth * nx;
  s.z -= depth * nz;
  return bounce(s, nx, nz, dx, dz);
}

// Both clients resolve only their local share of the contact. No extra
// drag on a pair of cars travelling side-by-side at the same speed.
export function carContact(s, other) {
  const dx = other.x - s.x, dz = other.z - s.z;
  if (!other.spec || Math.abs(s.y - other.y) > 1.4 || dx * dx + dz * dz > 36) return 0;
  let depth = Infinity, nx = 0, nz = 0;
  for (const car of [s, other]) {
    const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw);
    for (const [x, z] of [[sin, cos], [cos, -sin]]) {
      const dist = dx * x + dz * z;
      const overlap = reach(s, x, z) + reach(other, x, z) - Math.abs(dist);
      if (overlap <= 0) return 0;
      if (overlap < depth) {
        depth = overlap;
        nx = dist < 0 ? -x : x;
        nz = dist < 0 ? -z : z;
      }
    }
  }
  const share = other.spec.drive.mass / (s.spec.drive.mass + other.spec.drive.mass);
  const push = Math.min(0.55, depth * share);
  s.x -= nx * push;
  s.z -= nz * push;
  const direction = other.yaw - other.slip;
  const speed = other.reverse ? -other.speed : other.speed;
  const closing = (s.vx - speed * Math.sin(direction)) * nx +
    (s.vz - speed * Math.cos(direction)) * nz;
  const impact = Math.max(0, closing);
  strike(s, nx, nz, impact * share, dx / 2, dz / 2);
  s.vx -= nx * impact * share * 1.12;
  s.vz -= nz * impact * share * 1.12;
  return impact;
}
