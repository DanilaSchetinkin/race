import { reach } from "./contact.js";
import { bounce } from "./physics.js";
import * as THREE from "three";
import {
  configureCanvasTexture,
  makeAsphaltMaps,
  makeCanvas,
  makeRockMaps,
  makeTougeGroundMaps,
} from "./materials.js";
import { addTougeDistantScenery } from "./distantScenery.js";

export const TOUGE_ROAD_HALF = 6.2;
export const TOUGE_SAMPLE_COUNT = 320;
export const TOUGE_CORNER_COUNT = 8;

const START_X = -48;
const START_Z = -50;
const START_Y = 0.3;
const CORNER_R = 20;
const HAIRPIN_R = 16;

function makeRailMaps() {
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#8d97a6";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? "rgba(255,255,255,0.08)" : "rgba(20,24,30,0.08)";
    ctx.fillRect(0, y, 256, 1);
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 4);
}

function dirFromHeading(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

function rightFromHeading(heading) {
  return { x: Math.cos(heading), z: -Math.sin(heading) };
}

function leftFromHeading(heading) {
  return { x: -Math.cos(heading), z: Math.sin(heading) };
}

function sideFromTangent(tangent) {
  return new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
}

function buildControlPoints() {
  const pts = [];
  let x = START_X;
  let y = START_Y;
  let z = START_Z;
  let heading = Math.PI / 2;

  const push = () => pts.push([x, y, z]);
  push();

  const straight = (len, dy = 0, step = 4.2) => {
    const n = Math.max(1, Math.round(Math.abs(len) / step));
    const d = dirFromHeading(heading);
    const x0 = x;
    const y0 = y;
    const z0 = z;
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      x = x0 + d.x * len * t;
      z = z0 + d.z * len * t;
      y = y0 + dy * t;
      push();
    }
  };

  const turn = (radius, angle, dy = 0, step = 2.8) => {
    const sign = Math.sign(angle) || 1;
    const side0 = sign > 0 ? rightFromHeading(heading) : leftFromHeading(heading);
    const cx = x + side0.x * radius;
    const cz = z + side0.z * radius;
    const y0 = y;
    const h0 = heading;
    const n = Math.max(8, Math.round((Math.abs(angle) * radius) / step));
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      heading = h0 + angle * t;
      const side = sign > 0 ? rightFromHeading(heading) : leftFromHeading(heading);
      x = cx - side.x * radius;
      z = cz - side.z * radius;
      y = y0 + dy * t;
      push();
    }
  };

  // Closed night pass: valley straight, east climb, ridge, west descent.
  straight(62, 0.7);
  turn(CORNER_R, Math.PI / 2, 1.4);
  straight(36, 2.0);
  turn(HAIRPIN_R, Math.PI, 2.0);
  straight(18, 2.0);
  turn(HAIRPIN_R, -Math.PI, 2.0);
  straight(34, 2.1);
  turn(CORNER_R, Math.PI / 2, 1.1);
  straight(62, -0.5);
  turn(CORNER_R, Math.PI / 2, -1.2);
  straight(34, -2.1);
  turn(HAIRPIN_R, Math.PI, -2.0);
  straight(18, -2.0);
  turn(HAIRPIN_R, -Math.PI, -2.0);
  straight(36, -2.2);
  turn(CORNER_R, Math.PI / 2, START_Y - y);

  const cleaned = [];
  for (const point of pts) {
    if (!cleaned.length || Math.hypot(point[0] - cleaned[cleaned.length - 1][0], point[2] - cleaned[cleaned.length - 1][2]) > 1.05) {
      cleaned.push(point);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[2] - last[2]) < 1.6) cleaned.pop();
  }
  return cleaned;
}

function createTougeCurve() {
  const points = buildControlPoints().map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
  curve.arcLengthDivisions = 1200;
  return curve;
}

function sampleTougeCurve(curve, count = TOUGE_SAMPLE_COUNT) {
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

function headingDelta(a, b) {
  let dh = Math.atan2(b.tangent.x, b.tangent.z) - Math.atan2(a.tangent.x, a.tangent.z);
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  return dh;
}

function clipMarkersFromSamples(samples, roadHalf) {
  const markers = [];
  const count = samples.length;
  let inCorner = false;
  let acc = 0;
  let start = 0;

  const flush = (end) => {
    if (Math.abs(acc) < 0.5) return;
    const mid = Math.round((start + end) * 0.5);
    const sample = samples[mid];
    const innerSign = acc > 0 ? -1 : 1;
    const inner = sample.point.clone().addScaledVector(sample.normal, innerSign * (roadHalf - 1.15));
    markers.push({ x: inner.x, y: sample.point.y, z: inner.z });
  };

  for (let i = 0; i < count; i += 1) {
    const turn = headingDelta(samples[i], samples[(i + 1) % count]);
    if (Math.abs(turn) > 0.03) {
      if (!inCorner) {
        inCorner = true;
        acc = 0;
        start = i;
      }
      acc += turn;
    } else if (inCorner) {
      flush(i - 1);
      inCorner = false;
    }
  }
  if (inCorner) flush(count - 1);
  return markers;
}

function findSpawnSample(samples) {
  let best = 0;
  let bestScore = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    if (sample.point.y > 1.35) continue;
    if (sample.tangent.x < 0.86) continue;
    if (Math.abs(sample.point.z - START_Z) > 3.5) continue;
    const score = Math.abs(sample.point.x + 18) + Math.abs(sample.point.z - START_Z) * 0.4;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return samples[best];
}

function roadBounds(samples, pad) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.point.x);
    maxX = Math.max(maxX, sample.point.x);
    minZ = Math.min(minZ, sample.point.z);
    maxZ = Math.max(maxZ, sample.point.z);
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
  };
}

function createTougeZone(samples, roadHalf) {
  const bounds = roadBounds(samples, roadHalf + 10);
  return {
    clipMarkers: clipMarkersFromSamples(samples, roadHalf),
    combinationMarkers: [],
    contains(x, z) {
      return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
    },
  };
}

function addRoadMesh(scene, samples, roadHalf, asphaltMaps) {
  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (i > 0) distance += s.point.distanceTo(samples[i - 1].point);
    const left = s.point.clone().addScaledVector(s.normal, roadHalf);
    const right = s.point.clone().addScaledVector(s.normal, -roadHalf);
    positions.push(left.x, s.point.y + 0.04, left.z, right.x, s.point.y + 0.04, right.z);
    uvs.push(0, distance / 3.2, 1, distance / 3.2);
    const next = (i + 1) % samples.length;
    const a = i * 2;
    const b = next * 2;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  roadGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const road = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      color: 0xd5dde6,
      roughness: 0.46,
      metalness: 0.08,
    }),
  );
  road.name = "touge-asphalt";
  road.receiveShadow = true;
  scene.add(road);
}

function addShoulders(scene, samples, roadHalf) {
  const positions = [];
  const indices = [];
  const shoulder = 1.35;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const leftIn = s.point.clone().addScaledVector(s.normal, roadHalf);
    const leftOut = s.point.clone().addScaledVector(s.normal, roadHalf + shoulder);
    const rightIn = s.point.clone().addScaledVector(s.normal, -roadHalf);
    const rightOut = s.point.clone().addScaledVector(s.normal, -(roadHalf + shoulder));
    positions.push(
      leftOut.x, s.point.y - 0.02, leftOut.z,
      leftIn.x, s.point.y + 0.01, leftIn.z,
      rightIn.x, s.point.y + 0.01, rightIn.z,
      rightOut.x, s.point.y - 0.02, rightOut.z,
    );
    const next = (i + 1) % samples.length;
    const a = i * 4;
    const b = next * 4;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
    indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x2a2d28, roughness: 0.92, metalness: 0.02 }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addGuardrails(scene, samples, roadHalf) {
  const railMat = new THREE.MeshStandardMaterial({
    map: makeRailMaps(),
    color: 0xd5dde8,
    metalness: 0.62,
    roughness: 0.34,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x8b929c,
    metalness: 0.45,
    roughness: 0.4,
  });
  const railGeo = new THREE.BoxGeometry(0.1, 0.18, 1);
  const postGeo = new THREE.BoxGeometry(0.12, 0.78, 0.12);
  const dummy = new THREE.Object3D();
  const railCount = samples.length * 2;
  const rails = new THREE.InstancedMesh(railGeo, railMat, railCount);
  const posts = new THREE.InstancedMesh(postGeo, postMat, railCount);
  rails.castShadow = true;
  posts.castShadow = true;

  let index = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const next = samples[(i + 1) % samples.length];
    const dx = next.point.x - s.point.x;
    const dz = next.point.z - s.point.z;
    const dy = next.point.y - s.point.y;
    const horiz = Math.hypot(dx, dz) || 1;
    const len = Math.max(1.05, Math.hypot(horiz, dy) + 0.08);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const pitch = Math.atan2(dy, horiz);

    for (const side of [1, -1]) {
      const pos = s.point.clone().addScaledVector(s.normal, side * (roadHalf + 0.58));
      dummy.position.set(pos.x, s.point.y + 0.58, pos.z);
      dummy.rotation.order = "YXZ";
      dummy.rotation.y = yaw;
      dummy.rotation.x = -pitch;
      dummy.rotation.z = 0;
      dummy.scale.set(1, 1, len);
      dummy.updateMatrix();
      rails.setMatrixAt(index, dummy.matrix);

      dummy.position.set(pos.x, s.point.y + 0.39, pos.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      posts.setMatrixAt(index, dummy.matrix);
      index += 1;
    }
  }

  rails.instanceMatrix.needsUpdate = true;
  posts.instanceMatrix.needsUpdate = true;
  scene.add(rails);
  scene.add(posts);
}

function nearestSampleDistance(x, z, samples) {
  let best = Infinity;
  let bestY = 0;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i].point;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) {
      best = d;
      bestY = p.y;
    }
  }
  return { dist: Math.sqrt(best), y: bestY };
}

function addHillside(scene, samples, roadHalf) {
  const bounds = roadBounds(samples, 46);
  const width = bounds.maxX - bounds.minX;
  const depth = bounds.maxZ - bounds.minZ;
  const cols = 56;
  const rows = 56;
  const positions = [];
  const uvs = [];
  const indices = [];
  const centroid = samples.reduce(
    (acc, sample) => {
      acc.x += sample.point.x;
      acc.z += sample.point.z;
      return acc;
    },
    { x: 0, z: 0 },
  );
  centroid.x /= samples.length;
  centroid.z /= samples.length;

  for (let iz = 0; iz <= rows; iz += 1) {
    for (let ix = 0; ix <= cols; ix += 1) {
      const x = bounds.minX + (ix / cols) * width;
      const z = bounds.minZ + (iz / rows) * depth;
      const near = nearestSampleDistance(x, z, samples);
      const toCenter = Math.hypot(x - centroid.x, z - centroid.z);
      const hill = Math.max(0, 18 - toCenter * 0.12);
      let y = near.y - 1.15 - Math.max(0, near.dist - roadHalf) * 0.22 + hill * 0.18;
      if (near.dist < roadHalf + 1.6) y = near.y - 0.55;
      positions.push(x, y, z);
      uvs.push(ix / cols, iz / rows);
    }
  }

  for (let iz = 0; iz < rows; iz += 1) {
    for (let ix = 0; ix < cols; ix += 1) {
      const a = iz * (cols + 1) + ix;
      const b = a + 1;
      const c = a + (cols + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const hillside = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      map: makeTougeGroundMaps(),
      color: 0xb7c4a8,
      roughness: 0.96,
      metalness: 0.02,
    }),
  );
  hillside.receiveShadow = true;
  scene.add(hillside);

  const rockMat = new THREE.MeshStandardMaterial({
    map: makeRockMaps(),
    color: 0xb4bac0,
    roughness: 0.88,
    metalness: 0.04,
  });
  const wallGeo = new THREE.BoxGeometry(1.1, 2.4, 1);
  const walls = [];
  for (let i = 0; i < samples.length; i += 3) {
    const s = samples[i];
    const next = samples[(i + 3) % samples.length];
    const inward = Math.sign((centroid.x - s.point.x) * s.normal.x + (centroid.z - s.point.z) * s.normal.z) || 1;
    const len = Math.max(1.4, s.point.distanceTo(next.point) + 0.2);
    walls.push({ sample: s, inward, len });
  }
  const wallMesh = new THREE.InstancedMesh(wallGeo, rockMat, walls.length);
  const dummy = new THREE.Object3D();
  walls.forEach((wall, i) => {
    const pos = wall.sample.point.clone().addScaledVector(wall.sample.normal, wall.inward * (roadHalf + 2.15));
    dummy.position.set(pos.x, wall.sample.point.y + 0.7, pos.z);
    dummy.rotation.set(0, Math.atan2(wall.sample.tangent.x, wall.sample.tangent.z), 0);
    dummy.scale.set(1, 1, wall.len);
    dummy.updateMatrix();
    wallMesh.setMatrixAt(i, dummy.matrix);
  });
  wallMesh.instanceMatrix.needsUpdate = true;
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  scene.add(wallMesh);
}

function addTrees(scene, samples, roadHalf) {
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.6, 6);
  const crownGeo = new THREE.ConeGeometry(1.15, 3.1, 7);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2c20, roughness: 0.9 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x2c4a34, roughness: 0.86 });
  const spots = [];

  for (let i = 0; i < samples.length; i += 7) {
    const s = samples[i];
    for (const side of [1, -1]) {
      const dist = roadHalf + 8.5 + ((i * 13 + side * 5) % 7);
      const x = s.point.x + s.normal.x * side * dist;
      const z = s.point.z + s.normal.z * side * dist;
      const near = nearestSampleDistance(x, z, samples);
      if (near.dist < roadHalf + 6.5) continue;
      spots.push({ x, y: near.y - 0.4, z, scale: 0.85 + ((i + side + 8) % 5) * 0.08 });
    }
  }

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((spot, i) => {
    dummy.position.set(spot.x, spot.y + 0.8 * spot.scale, spot.z);
    dummy.scale.setScalar(spot.scale);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(spot.x, spot.y + 2.5 * spot.scale, spot.z);
    dummy.updateMatrix();
    crowns.setMatrixAt(i, dummy.matrix);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  trunks.castShadow = true;
  crowns.castShadow = true;
  scene.add(trunks);
  scene.add(crowns);
}

function addRoadsideLamps(scene, samples, roadHalf) {
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 4.4, 8);
  const headGeo = new THREE.BoxGeometry(0.55, 0.12, 0.28);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a515a, metalness: 0.4, roughness: 0.45 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffe6bf,
    emissive: 0xffd7a1,
    emissiveIntensity: 1.15,
    roughness: 0.32,
  });

  const sites = [];
  for (let i = 8; i < samples.length; i += 18) {
    const a = samples[i];
    const b = samples[(i + 10) % samples.length];
    let turn = Math.atan2(b.tangent.x, b.tangent.z) - Math.atan2(a.tangent.x, a.tangent.z);
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const corner = Math.abs(turn) > 0.28;
    if (!corner && i % 36 !== 8) continue;
    sites.push({ sample: a, corner, inner: turn > 0 ? -1 : 1 });
  }

  sites.slice(0, 12).forEach((site, placed) => {
    const s = site.sample;
    const side = site.corner ? site.inner : placed % 2 === 0 ? 1 : -1;
    const pos = s.point.clone().addScaledVector(s.normal, side * (roadHalf + 1.7));
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(pos.x, s.point.y + 2.2, pos.z);
    pole.castShadow = true;
    scene.add(pole);

    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.set(pos.x, s.point.y + 4.35, pos.z);
    scene.add(head);

    if (site.corner || placed % 2 === 0) {
      const light = new THREE.PointLight(0xffe2b8, site.corner ? 22 : 16, 32, 2);
      light.position.set(pos.x, s.point.y + 4.2, pos.z);
      if (!site.corner) light.userData.nearOnly = true;
      scene.add(light);
    }
  });
}

function addRoadsideReflectors(scene, samples, roadHalf) {
  const reflectorGeo = new THREE.BoxGeometry(0.16, 0.42, 0.1);
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xffc15a,
    emissive: 0xff9a3c,
    emissiveIntensity: 1.25,
    roughness: 0.32,
  });
  const spots = [];
  for (let i = 12; i < samples.length; i += 28) {
    const sample = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    const pos = sample.point.clone().addScaledVector(sample.normal, side * (roadHalf + 0.82));
    spots.push({ x: pos.x, y: pos.y + 0.25, z: pos.z, yaw: Math.atan2(sample.tangent.x, sample.tangent.z) });
  }
  const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((spot, index) => {
    dummy.position.set(spot.x, spot.y, spot.z);
    dummy.rotation.y = spot.yaw;
    dummy.updateMatrix();
    reflectors.setMatrixAt(index, dummy.matrix);
  });
  reflectors.instanceMatrix.needsUpdate = true;
  scene.add(reflectors);
}

function addCones(scene, markers) {
  const coneGeo = new THREE.ConeGeometry(0.26, 0.68, 10);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xff7a1a,
    roughness: 0.45,
    emissive: 0xff7a1a,
    emissiveIntensity: 0.16,
  });
  for (const marker of markers) {
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(marker.x, (marker.y || 0) + 0.34, marker.z);
    cone.castShadow = true;
    scene.add(cone);
  }
}

function makeNearest(samples) {
  return function nearest(x, z, y = 0) {
    let best = 0;
    let bestDist = Infinity;
    let bestPoint = samples[0].point;
    let bestNormal = samples[0].normal;
    let bestTangent = samples[0].tangent;

    for (let i = 0; i < samples.length; i += 1) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      const abx = b.point.x - a.point.x;
      const abz = b.point.z - a.point.z;
      const aby = b.point.y - a.point.y;
      const lenSq = abx * abx + abz * abz || 1;
      let t = ((x - a.point.x) * abx + (z - a.point.z) * abz) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const px = a.point.x + abx * t;
      const pz = a.point.z + abz * t;
      const py = a.point.y + aby * t;
      const d = (px - x) ** 2 + (pz - z) ** 2 + ((py - y) * 3.1) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = i;
        bestPoint = { x: px, y: py, z: pz };
        bestNormal = a.normal;
        bestTangent = a.tangent;
      }
    }

    const dx = x - bestPoint.x;
    const dz = z - bestPoint.z;
    const lateral = dx * bestNormal.x + dz * bestNormal.z;
    return {
      sample: { point: bestPoint, normal: bestNormal, tangent: bestTangent },
      index: best,
      lateral,
      dist: Math.hypot(x - bestPoint.x, z - bestPoint.z),
    };
  };
}


function makeDrive(samples, roadHalf) {
  const nearest = makeNearest(samples);

  function recover(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    return {
      x: hit.sample.point.x,
      y: hit.sample.point.y,
      z: hit.sample.point.z,
      yaw: Math.atan2(hit.sample.tangent.x, hit.sample.tangent.z),
    };
  }

  function constrain(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    const { normal, tangent } = hit.sample;
    const radius = reach(state, normal.x, normal.z);
    const a = samples[hit.index].point;
    const b = samples[(hit.index + 1) % samples.length].point;
    const grade = (b.y - a.y) / Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z));
    state.y = hit.sample.point.y;
    const limit = roadHalf - radius;
    const lateral = hit.lateral;
    state.edge = lateral;
    state.edgeLimit = roadHalf - .6;
    state.edgeX = normal.x;
    state.edgeZ = normal.z;
    let crashed = false;

    if (Math.abs(lateral) > limit) {
      const sign = Math.sign(lateral) || 1;
      state.x = hit.sample.point.x + hit.sample.normal.x * sign * limit;
      state.z = hit.sample.point.z + hit.sample.normal.z * sign * limit;
      crashed = bounce(state, hit.sample.normal.x * sign, hit.sample.normal.z * sign) > 12 || crashed;
    }

    return {
      crashed,
      onRoad: Math.abs(lateral) <= limit,
      onRamp: false,
      gradeX: tangent.x * grade,
      gradeZ: tangent.z * grade,
    };
  }

  return { nearest, constrain, recover };
}

function addWetSheen(scene, samples, roadHalf) {
  const geo = new THREE.PlaneGeometry(roadHalf * 0.72, 8.4);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x8ea4b8,
    transparent: true,
    opacity: 0.028,
    depthWrite: false,
  });
  const spots = [];
  for (let i = 0; i < samples.length; i += 9) {
    const s = samples[i];
    spots.push({
      x: s.point.x,
      y: s.point.y + 0.055,
      z: s.point.z,
      yaw: Math.atan2(s.tangent.x, s.tangent.z),
    });
  }
  const sheen = new THREE.InstancedMesh(geo, mat, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((spot, index) => {
    dummy.position.set(spot.x, spot.y, spot.z);
    dummy.rotation.y = spot.yaw;
    dummy.updateMatrix();
    sheen.setMatrixAt(index, dummy.matrix);
  });
  sheen.instanceMatrix.needsUpdate = true;
  sheen.name = "touge-wet-sheen";
  sheen.visible = false;
  scene.add(sheen);
}

function addNightLights(scene, samples) {
  scene.add(new THREE.HemisphereLight(0xc5d2ea, 0x243028, 1.08));
  const moon = new THREE.DirectionalLight(0xd5def0, 0.62);
  moon.position.set(-36, 54, 22);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 6;
  moon.shadow.camera.far = 260;
  moon.shadow.camera.left = -120;
  moon.shadow.camera.right = 120;
  moon.shadow.camera.top = 110;
  moon.shadow.camera.bottom = -110;
  const bounds = roadBounds(samples, 0);
  moon.target.position.set((bounds.minX + bounds.maxX) * 0.5, 0, (bounds.minZ + bounds.maxZ) * 0.5);
  scene.add(moon);
  scene.add(moon.target);
}

export function createTougeWorld(scene) {
  const curve = createTougeCurve();
  const samples = sampleTougeCurve(curve, TOUGE_SAMPLE_COUNT);
  const roadHalf = TOUGE_ROAD_HALF;
  const driftZone = createTougeZone(samples, roadHalf);
  const asphalt = makeAsphaltMaps("touge");

  scene.background = new THREE.Color(0x05070d);
  scene.fog = new THREE.Fog(0x0c121a, 88, 350);

  addNightLights(scene, samples);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({ color: 0x121810, roughness: 0.96, metalness: 0.04 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-50, -8.5, -96);
  ground.receiveShadow = true;
  scene.add(ground);

  addHillside(scene, samples, roadHalf);
  addRoadMesh(scene, samples, roadHalf, asphalt);
  addShoulders(scene, samples, roadHalf);
  addGuardrails(scene, samples, roadHalf);
  addTrees(scene, samples, roadHalf);
  addRoadsideLamps(scene, samples, roadHalf);
  addRoadsideReflectors(scene, samples, roadHalf);
  addWetSheen(scene, samples, roadHalf);
  addTougeDistantScenery(scene, samples);
  addCones(scene, driftZone.clipMarkers);

  const drive = makeDrive(samples, roadHalf);
  const start = findSpawnSample(samples);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(roadHalf * 2, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xe4e0d4, roughness: 0.55, emissive: 0x2a2618, emissiveIntensity: 0.12 }),
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(start.point.x, start.point.y + 0.06, start.point.z);
  startLine.rotation.z = -Math.atan2(start.tangent.x, start.tangent.z);
  scene.add(startLine);

  return {
    samples,
    roadHalf,
    spawn: {
      x: start.point.x,
      y: start.point.y,
      z: start.point.z,
      yaw: Math.atan2(start.tangent.x, start.tangent.z),
    },
    nearest: drive.nearest,
    constrain: drive.constrain,
    recover: drive.recover,
    columns: [],
    driftZone,
    kind: "touge",
    length: curve.getLength(),
    cornerCount: TOUGE_CORNER_COUNT,
  };
}
