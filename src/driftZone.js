import * as THREE from "three";

export const PAD_WIDTH = 184;
export const PAD_DEPTH = 96;
export const ROAD_HALF = 7.8;
export const FLOOR_H = 6.0;
export const FLOOR_COUNT = 3;
export const GARAGE_W = 180;
export const GARAGE_D = 92;
export const WALL_INSET = 1.15;
export const COLUMN_SIZE = 0.78;
export const RAMP_CATCH = 1.15;

export function floorIndexFromY(y = 0) {
  return Math.max(0, Math.min(FLOOR_COUNT - 1, Math.round((y || 0) / FLOOR_H)));
}

export function floorHeightFromY(y = 0) {
  return floorIndexFromY(y) * FLOOR_H;
}

export function sampleIsRamp(sampleY, floorY = floorHeightFromY(sampleY)) {
  return Math.abs(sampleY - floorY) > 0.28;
}

const SOUTH_Z = -34;
const NORTH_Z = 34;
const INNER_NORTH_Z = 16;
export const EAST_UP_X = 79;
export const EAST_DOWN_X = 61;
export const WEST_UP_X = -79;
export const WEST_DOWN_X = -61;
export const CORNER_R = 16;
export const RAMP_Z = 18;
export const INNER_RAMP_Z = 0;
export const RAMP_HOLE_PAD = 0.9;

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
}

function addLine(pts, x0, y0, z0, x1, y1, z1, step = 3.2) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  const n = Math.max(1, Math.round(len / step));
  for (let i = 0; i < n; i += 1) {
    const t = i / n;
    pts.push([
      x0 + (x1 - x0) * t,
      y0 + (y1 - y0) * t,
      z0 + (z1 - z0) * t,
    ]);
  }
}

function addArc(pts, cx, cz, r, y, a0, a1, step = 2.4) {
  const len = Math.abs(a1 - a0) * r;
  const n = Math.max(6, Math.round(len / step));
  for (let i = 0; i < n; i += 1) {
    const t = i / n;
    const a = a0 + (a1 - a0) * t;
    pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]);
  }
}

function cleanPoints(pts) {
  const cleaned = [];
  for (const point of pts) {
    if (!cleaned.length || dist(point, cleaned[cleaned.length - 1]) > 1.05) {
      cleaned.push(point);
    }
  }
  if (cleaned.length > 2 && dist(cleaned[0], cleaned[cleaned.length - 1]) < 1.6) {
    cleaned.pop();
  }
  return cleaned;
}

function addNorthToWest(pts, y, fromEastX, toWestX, northZ, rampStartZ) {
  const northEastX = fromEastX - CORNER_R;
  const northWestX = toWestX + CORNER_R;
  addLine(pts, northEastX, y, northZ, northWestX, y, northZ);
  addArc(pts, northWestX, northZ - CORNER_R, CORNER_R, y, Math.PI / 2, Math.PI);
  if (Math.abs(northZ - CORNER_R - rampStartZ) > 0.2) {
    addLine(pts, toWestX, y, northZ - CORNER_R, toWestX, y, rampStartZ, 2.4);
  }
}

function addEastRamp(pts, y0, y1, eastX, z0, z1, northZ) {
  addLine(pts, eastX, y0, z0, eastX, y1, z1, 2.4);
  addArc(pts, eastX - CORNER_R, z1, CORNER_R, y1, 0, Math.PI / 2);
  if (Math.abs(z1 + CORNER_R - northZ) > 0.2) {
    addLine(pts, eastX - CORNER_R, y1, z1 + CORNER_R, eastX - CORNER_R, y1, northZ, 2.4);
  }
}

function addWestRamp(pts, y0, y1, westX, z0, z1, southZ) {
  addLine(pts, westX, y0, z0, westX, y1, z1, 2.4);
  addArc(pts, westX + CORNER_R, z1, CORNER_R, y1, Math.PI, Math.PI * 1.5);
  if (Math.abs(z1 - CORNER_R - southZ) > 0.2) {
    addLine(pts, westX + CORNER_R, y1, z1 - CORNER_R, westX + CORNER_R, y1, southZ, 2.4);
  }
}

function buildControlPoints() {
  const pts = [];
  const y0 = 0;
  const y1 = FLOOR_H;
  const y2 = FLOOR_H * 2;

  // Floor 1 south, climb the outer east ramp.
  // Three linked arcs around the infield. Tangents meet on the straights.
  addLine(pts,-45,y0,-34,-28,y0,-34);
  addArc(pts,-28,-18,16,y0,-Math.PI/2,0);
  addLine(pts,-12,y0,-18,-12,y0,9);
  addArc(pts,5,9,17,y0,Math.PI,0);
  addLine(pts,22,y0,9,22,y0,-18);
  addArc(pts,38,-18,16,y0,Math.PI,1.5*Math.PI);
  addLine(pts,38,y0,-34,63,y0,-34);
  addArc(pts,63,-18,16,y0,-Math.PI/2,0);
  addEastRamp(pts, y0, y1, EAST_UP_X, -RAMP_Z, RAMP_Z, NORTH_Z);

  // Floor 2 outer north, climb the outer west ramp.
  addNorthToWest(pts, y1, EAST_UP_X, WEST_UP_X, NORTH_Z, RAMP_Z);
  addWestRamp(pts, y1, y2, WEST_UP_X, RAMP_Z, -RAMP_Z, SOUTH_Z);

  // Floor 3 south, descend the inner east ramp onto the inner north lane.
  // Rooftop sweeper, returning to the tangent at the downhill turn.
  for(let i=0;i<48;i++){
    const t=i/48;
    pts.push([-63+108*t,y2,-34+40*Math.sin(Math.PI*t)**2]);
  }
  addArc(pts,45,-18,16,y2,-Math.PI/2,0);
  addEastRamp(pts, y2, y1, EAST_DOWN_X, -RAMP_Z, INNER_RAMP_Z, INNER_NORTH_Z);

  // Floor 2 inner north, descend the inner west ramp back to the start.
  for(let i=0;i<40;i++){
    const t=i/40;
    pts.push([45-90*t,y1,16-26*Math.sin(Math.PI*t)**2]);
  }
  addArc(pts,-45,0,16,y1,Math.PI/2,Math.PI);
  addWestRamp(pts, y1, y0, WEST_DOWN_X, INNER_RAMP_Z, -RAMP_Z, SOUTH_Z);

  return cleanPoints(pts);
}

export function rampCorridors() {
  return [
    { x: EAST_UP_X, z0: -RAMP_Z, z1: RAMP_Z, y0: 0, y1: FLOOR_H },
    { x: WEST_UP_X, z0: RAMP_Z, z1: -RAMP_Z, y0: FLOOR_H, y1: FLOOR_H * 2 },
    { x: EAST_DOWN_X, z0: -RAMP_Z, z1: INNER_RAMP_Z, y0: FLOOR_H * 2, y1: FLOOR_H },
    { x: WEST_DOWN_X, z0: INNER_RAMP_Z, z1: -RAMP_Z, y0: FLOOR_H, y1: 0 },
  ];
}

export function rampHeightAt(ramp, z) {
  const span = ramp.z1 - ramp.z0 || 1;
  const t = Math.max(0, Math.min(1, (z - ramp.z0) / span));
  return ramp.y0 + (ramp.y1 - ramp.y0) * t;
}

export function rampHolesForFloor(floor) {
  const half = ROAD_HALF + RAMP_HOLE_PAD;
  const holes = [];
  const addHole = (x, z0, z1) => {
    holes.push({
      x0: x - half,
      x1: x + half,
      z0,
      z1,
    });
  };

  if (floor === 1) {
    addHole(EAST_UP_X, 0, RAMP_Z + 3.2);
    addHole(EAST_DOWN_X, -2, INNER_RAMP_Z + 3.2);
    addHole(WEST_DOWN_X, -RAMP_Z - 3.2, INNER_RAMP_Z);
  }
  if (floor === 2) {
    addHole(WEST_UP_X, -RAMP_Z - 3.2, 0);
    addHole(EAST_DOWN_X, -RAMP_Z - 3.2, 0);
  }
  return holes;
}

function sideFromTangent(tangent) {
  return new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
}

export function createDriftCurve() {
  const points = buildControlPoints().map(([x, y, z]) => new THREE.Vector3(x, y, z));
  return new THREE.CatmullRomCurve3(points, true, "centripetal");
}

export function sampleDriftCurve(curve, count = 260) {
  const points = [];
  const point = new THREE.Vector3();

  for (let i = 0; i < count; i += 1) {
    curve.getPointAt(i / count, point);
    points.push(point.clone());
  }

  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    const tangent = new THREE.Vector3(next.x - prev.x, 0, next.z - prev.z);
    if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
    tangent.normalize();
    samples.push({
      t: i / count,
      point: points[i],
      tangent,
      normal: sideFromTangent(tangent),
    });
  }
  return samples;
}

function clipMarkersFromSamples(samples, roadHalf) {
  const markers = [];
  for (let i = 0; i < samples.length; i += 5) {
    const sample = samples[i];
    const ahead=samples[(i+5)%samples.length].tangent;
    const turn=ahead.dot(sample.normal);
    if(Math.abs(turn)<.18 || sampleIsRamp(sample.point.y)) continue;
    const inner=sample.point.clone().addScaledVector(sample.normal,Math.sign(turn)*(roadHalf-1.15));
    markers.push({ x: inner.x, y: sample.point.y, z: inner.z });
  }
  return markers;
}

export function findSpawnSample(samples) {
  let best = 0;
  let bestScore = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    if (sample.point.y > 0.45 || sample.point.z > -28) continue;
    if (sample.tangent.x < 0.55) continue;
    const headingError = Math.abs(Math.atan2(sample.tangent.x, sample.tangent.z) - Math.PI / 2);
    const score = headingError * 10 + Math.abs(sample.point.x + 45) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return samples[best];
}

export function createDriftZone(samples = sampleDriftCurve(createDriftCurve()), roadHalf = ROAD_HALF) {
  const halfW = PAD_WIDTH * 0.5;
  const halfD = PAD_DEPTH * 0.5;
  return {
    width: PAD_WIDTH,
    depth: PAD_DEPTH,
    clipMarkers: clipMarkersFromSamples(samples, roadHalf),
    combinationMarkers: [],
    contains(x, z) {
      return Math.abs(x) <= halfW && Math.abs(z) <= halfD;
    },
  };
}
