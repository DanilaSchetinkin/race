import { addCones } from "./clipMarkers.js";
import { passGate } from "./landmarks.js";
import { addNightSky } from "./night.js";
import { plantTrees, dressRoad, addCurveBoards, bendAt, addRetainingWalls } from "./mountain.js";
import { reach } from "./contact.js";
import { bounce } from "./physics.js";
import * as THREE from "three";
import {
  configureCanvasTexture,
  makeAsphaltMaps,
  makeCanvas,
  makeTougeGroundMaps,
} from "./materials.js";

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

function roadGeometry(samples, roadHalf) {
  const positions = [];
  const uvs = [];
  const bends = [];
  const indices = [];
  let distance = 0;
  // Duplicate the join to avoid stretching hundreds of metres of paint
  // over the closing quad. Narrow strips limit UV shear on the hairpins.
  const strips = 12;
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    if (i > 0) distance += s.point.distanceTo(samples[i - 1].point);
    const bend = bendAt(samples, i);
    const approach = bendAt(samples, i + 6);
    for (let j = 0; j <= strips; j++) {
      const u = j / strips;
      const p = s.point.clone().addScaledVector(s.normal, roadHalf * (1 - 2*u));
      positions.push(p.x, p.y + .04, p.z);
      uvs.push(u, distance / (2 * roadHalf));
      bends.push(bend, approach);
      if (j === strips || i === samples.length) continue;
      const a = i * (strips + 1) + j;
      const b = a + strips + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  roadGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
  roadGeo.setAttribute("bend", new THREE.BufferAttribute(new Float32Array(bends), 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();
  return roadGeo;
}

function addRoadMesh(scene, samples, roadHalf, asphaltMaps) {
  const road = new THREE.Mesh(
    roadGeometry(samples, roadHalf),
    new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      color: 0xd5dde6,
      roughness: 0.76,
      metalness: 0.08,
    }),
  );
  road.name = "touge-asphalt";
  dressRoad(road, roadHalf * 2);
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
  const railGeo = new THREE.BoxGeometry(.115, .29, 1, 1, 8, 1);
  const rib = railGeo.attributes.position;
  for (let i=0; i<rib.count; i++) {
    const fold = Math.sin(Math.PI * rib.getY(i) / .145);
    rib.setX(i, rib.getX(i) * (.48+.65*fold*fold));
  }
  railGeo.computeVertexNormals();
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
    for (const side of [1, -1]) {
      const offset=side*(roadHalf+.58);
      const pos=s.point.clone().addScaledVector(s.normal,offset);
      const end=next.point.clone().addScaledVector(next.normal,offset);
      const delta=end.clone().sub(pos);
      const yaw=Math.atan2(delta.x,delta.z);
      const pitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
      const len=delta.length()+.045;
      dummy.position.copy(pos).lerp(end,.5);
      dummy.position.y+=.58;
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

  addRetainingWalls(scene, samples, roadHalf, centroid);
}

function addTrees(scene, samples, roadHalf) {
  const spots = [];

  for (let i = 0; i < samples.length; i += 4) {
    const s = samples[i];
    for (const side of [1, -1]) {
      const dist = roadHalf + 8.5 + ((i * 13 + side * 5 + 7) % 7);
      const x = s.point.x + s.normal.x * side * dist;
      const z = s.point.z + s.normal.z * side * dist;
      const near = nearestSampleDistance(x, z, samples);
      if (near.dist < roadHalf + 6.5) continue;
      spots.push({ x, y: near.y - 0.4, z, scale: 0.85 + ((i + side + 8) % 5) * 0.08 });
      const offset = 6 + (i * 3) % 11;
      const bx = x + s.normal.x * side * offset + s.tangent.x * 4;
      const bz = z + s.normal.z * side * offset + s.tangent.z * 4;
      const back = nearestSampleDistance(bx, bz, samples);
      if (back.dist > roadHalf + 11 && i % 12) {
        spots.push({ x: bx, y: back.y, z: bz, scale: 1 + (i % 7) * .063 });
      }
    }
  }

  plantTrees(scene, spots);
}

function addRoadsideLamps(scene, samples, roadHalf) {
  const poleGeo = new THREE.CylinderGeometry(.065, .105, 6, 8);
  const armGeo = new THREE.CylinderGeometry(.048, .055, 1, 8);
  const headGeo = new THREE.BoxGeometry(.95, .15, .41);
  const steel = new THREE.MeshStandardMaterial({ color: 0x637084, metalness: .48, roughness: .45 });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3.2, 1.24) });
  const up = new THREE.Vector3(0,1,0);
  // Keep the same point-light budget. Project the lamps past the shoulder
  // so their pools actually reach the turn-in and the outside wheel track.
  for (let i = 8, k = 0; i < samples.length; i += 18, k++) {
    const s = samples[i];
    const side = Math.sign(bendAt(samples, i+2)) || (k % 2 ? 1 : -1);
    const base = s.point.clone().addScaledVector(s.normal, side*(roadHalf + 1.53));
    const pole = new THREE.Mesh(poleGeo, steel);
    pole.position.copy(base).y += 3;
    const top = base.clone().addScaledVector(up, 5.94);
    const end = top.clone().addScaledVector(s.normal, -side*3.86).addScaledVector(up,.58);
    const arm = new THREE.Mesh(armGeo, steel);
    arm.position.copy(top).lerp(end,.5);
    arm.scale.y = top.distanceTo(end);
    arm.quaternion.setFromUnitVectors(up, end.clone().sub(top).normalize());
    const hood = new THREE.Mesh(headGeo, steel);
    hood.position.copy(end);
    hood.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.copy(end).y -= .09;
    head.rotation.copy(hood.rotation);
    head.scale.set(.9,.38,.84);
    head.name = "street-lamp";
    scene.add(pole, arm, hood, head);
    if (k % 2 === 0) {
      const light = new THREE.PointLight(0xffbf89, 84, 26, 2);
      light.position.copy(end).y -= .22;
      light.userData.nearOnly = Math.abs(bendAt(samples,i+2)) < .15;
      scene.add(light);
    }
  }
}

function addRoadsideReflectors(scene, samples, roadHalf) {
  const count = samples.length;
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(.12,.27,.11),
    new THREE.MeshStandardMaterial({color:0x282e38}),count);
  const lenses = new THREE.InstancedMesh(new THREE.CylinderGeometry(.065,.065,.14,10),
    new THREE.MeshBasicMaterial({color:new THREE.Color(1.7,.98,.46)}),count);
  const dummy = new THREE.Object3D();
  let n = 0;
  for (let i = 0; i < samples.length; i+=2) {
    const s = samples[i], bend = bendAt(samples,i);
    if (Math.abs(bend)<.16 && i%4) continue;
    for (const side of [-1,1]) {
      dummy.position.copy(s.point).addScaledVector(s.normal,side*(roadHalf+.58));
      dummy.position.y += .82;
      dummy.rotation.set(0,Math.atan2(s.tangent.x,s.tangent.z)-side*.38,0,"YXZ");
      dummy.updateMatrix();
      posts.setMatrixAt(n,dummy.matrix);
      dummy.rotation.x = Math.PI/2;
      dummy.position.y += .1;
      dummy.updateMatrix();
      lenses.setMatrixAt(n,dummy.matrix);
      lenses.setColorAt(n++,new THREE.Color(side*bend>0 ? 0xff8526 : 0xfff9df));
    }
  }
  posts.count = lenses.count = n;
  scene.add(posts,lenses);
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

function addNightLights(scene, samples) {
  scene.add(new THREE.HemisphereLight(0xb7ccec, 0x322c34, .78));
  const moon = new THREE.DirectionalLight(0xcde3ff, 0.76);
  moon.position.set(-26, 85, 15);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.normalBias = .042;
  moon.shadow.bias = -.00012;
  moon.shadow.radius = 2;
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

// The two opposing uphill hairpins share the full pass's road and colliders.
// The start is ~25 m before turn-in, the finish ~23 m after the second arc.
const HAIRPIN_START = 53;
const HAIRPIN_FINISH = 139;

export function hairpinCourse(world) {
  const first = HAIRPIN_START;
  const last = HAIRPIN_FINISH;
  const gate = i => {
    const { point, tangent } = world.samples[i];
    return { x: point.x, y: point.y, z: point.z, yaw: Math.atan2(tangent.x, tangent.z) };
  };
  return {
    ...world, recordId: "touge-hairpins", spawn: gate(first),
    sector: { first, last, finish: gate(last) }
  };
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
  passGate(scene,samples[29],roadHalf);
  addRoadsideLamps(scene, samples, roadHalf);
  addRoadsideReflectors(scene, samples, roadHalf);
  addCurveBoards(scene,samples,roadHalf);

  const view = findSpawnSample(samples).tangent;
  addNightSky(scene, Math.atan2(view.x, view.z));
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

  const last = HAIRPIN_FINISH;
  const finish = samples[last];
  const flag = makeCanvas(64);
  const ink = flag.getContext("2d");
  ink.fillStyle = "#18202c";
  ink.fillRect(0,0,64,64);
  ink.fillStyle = "#f4f4ed";
  ink.fillRect(0,0,32,32);
  ink.fillRect(32,32,32,32);
  const sectorLine = new THREE.Mesh(new THREE.PlaneGeometry(roadHalf*2,.88),
    new THREE.MeshBasicMaterial({map:configureCanvasTexture(new THREE.CanvasTexture(flag),14,1)}));
  const along = samples[last+1].point.clone().sub(samples[last-1].point);
  const grade = Math.atan2(along.y, Math.hypot(along.x, along.z));
  sectorLine.rotation.set(-Math.PI/2 - grade, Math.atan2(finish.tangent.x,finish.tangent.z),0,"YXZ");
  sectorLine.position.copy(finish.point).y += .057;
  sectorLine.visible = false;
  scene.add(sectorLine);

  return {
    samples,
    sectorLine,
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
