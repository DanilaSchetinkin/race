import { bridge } from "./landmarks.js";
import { portStructures, roadFinish } from "./trackDetail.js";
import { addNightSky } from "./night.js";
﻿import { reach } from "./contact.js";
import { bounce } from "./physics.js";
import * as THREE from 'three';
import {
  configureCanvasTexture,
  makeAsphaltMaps,
  makeCanvas,
} from "./materials.js";
import { addWanganDistantScenery } from "./distantScenery.js";

export const WANGAN_ROAD_HALF = 8.5;
export const WANGAN_SAMPLE_COUNT = 400;

const START_X = 0;
const START_Z = -80;
const START_Y = 0;

function makeGroundMaps() {
  const canvas = makeCanvas(512);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c121d';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i += 1) {
    const g = 16 + Math.floor(Math.random() * 22);
    ctx.fillStyle = 'rgb(' + (g - 2) + ',' + (g + 4) + ',' + (g + 10) + ')';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 24, 24);
}

function makeContainerTexture(colorCss) {
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = colorCss;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let x = 0; x < 256; x += 16) ctx.fillRect(x, 0, 6, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let x = 6; x < 256; x += 16) ctx.fillRect(x, 0, 2, 256);
  ctx.strokeStyle = 'rgba(10,10,10,0.5)';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 236, 236);
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1);
}

function makeRailMaps() {
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7d8796';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(15,18,24,0.1)';
    ctx.fillRect(0, y, 256, 1);
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 4);
}

function dirFromHeading(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

function sideFromTangent(tangent) {
  return new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
}

function buildControlPoints() {
  const pts = [];
  let x = START_X;
  let y = START_Y;
  let z = START_Z;
  let heading = 0;

  const push = () => pts.push([x, y, z]);
  push();

  const straight = (len, dy = 0, step = 5) => {
    const n = Math.max(2, Math.round(Math.abs(len) / step));
    const d = dirFromHeading(heading);
    const x0 = x, y0 = y, z0 = z;
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      x = x0 + d.x * len * t;
      z = z0 + d.z * len * t;
      y = y0 + dy * t;
      push();
    }
  };

  const turn = (radius, angle, dy = 0, step = 3.5) => {
    const sign = Math.sign(angle) || 1;
    const sideX = sign > 0 ? Math.cos(heading) : -Math.cos(heading);
    const sideZ = sign > 0 ? -Math.sin(heading) : Math.sin(heading);
    const cx = x + sideX * radius;
    const cz = z + sideZ * radius;
    const y0 = y, h0 = heading;
    const n = Math.max(8, Math.round((Math.abs(angle) * radius) / step));
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      heading = h0 + angle * t;
      const sX = sign > 0 ? Math.cos(heading) : -Math.cos(heading);
      const sZ = sign > 0 ? -Math.sin(heading) : Math.sin(heading);
      x = cx - sX * radius;
      z = cz - sZ * radius;
      y = y0 + dy * t;
      push();
    }
  };

  straight(70, 0);
  turn(32, Math.PI / 2, 2.5);
  straight(60, 2.5);
  turn(35, Math.PI / 2, 3.5);
  straight(80, 4.0);
  turn(45, Math.PI, 2.0);
  straight(140, 0);
  turn(35, Math.PI / 2, -2.5);
  straight(60, -2.5);
  turn(35, Math.PI / 2, -3.5);
  straight(90, -4.0);
  turn(30, Math.PI, -3.5);
  straight(40, 0);
  turn(28, Math.PI / 2, 0);
  straight(30, 0);
  turn(25, Math.PI / 2, START_Y - y);

  const cleaned = [];
  for (const p of pts) {
    if (!cleaned.length || Math.hypot(p[0] - cleaned[cleaned.length - 1][0], p[2] - cleaned[cleaned.length - 1][2]) > 1.05) {
      cleaned.push(p);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[2] - last[2]) < 1.6) cleaned.pop();
  }
  return cleaned;
}

function createWanganCurve() {
  const points = buildControlPoints().map(function(pt) { return new THREE.Vector3(pt[0], pt[1], pt[2]); });
  const curve = new THREE.CatmullRomCurve3(points, true, 'centripetal');
  curve.arcLengthDivisions = 1200;
  return curve;
}

function sampleWanganCurve(curve, count) {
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
    const tangent = new THREE.Vector3(next.x - prev.x, next.y - prev.y, next.z - prev.z);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, 0, 1);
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

  const flush = function(end) {
    if (Math.abs(acc) < 0.4) return;
    const mid = Math.round((start + end) * 0.5);
    const sample = samples[mid];
    const innerSign = acc > 0 ? -1 : 1;
    const inner = sample.point.clone().addScaledVector(sample.normal, innerSign * (roadHalf - 1.2));
    markers.push({ x: inner.x, y: sample.point.y, z: inner.z });
  };

  for (let i = 0; i < count; i += 1) {
    const turn = headingDelta(samples[i], samples[(i + 1) % count]);
    if (Math.abs(turn) > 0.025) {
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
    if (Math.abs(sample.point.y) > 0.2) continue;
    const score = Math.abs(sample.point.x - START_X) + Math.abs(sample.point.z - START_Z);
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
    uvs.push(0, distance / 3.5, 1, distance / 3.5);
    const next = (i + 1) % samples.length;
    const a = i * 2;
    const b = next * 2;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  roadGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const road = new THREE.Mesh(
    roadGeo,
    new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      color: 0xd8dee8,
      roughness: 0.95,
      metalness: 0.06,
    }),
  );
  roadFinish(road,false);
  road.receiveShadow = true;
  scene.add(road);
}

function addShoulders(scene, samples, roadHalf) {
  const positions = [];
  const indices = [];
  const shoulder = 1.4;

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
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: 0x1f2530, roughness: 0.9, metalness: 0.02 }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addGuardrails(scene, samples, roadHalf) {
  const railMat = new THREE.MeshStandardMaterial({
    map: makeRailMaps(),
    color: 0xdce3ed,
    metalness: 0.65,
    roughness: 0.32,
  });
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x7a8390,
    metalness: 0.5,
    roughness: 0.38,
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
    for (const side of [1, -1]) {
      const offset=side*(roadHalf+.6);
      const pos=s.point.clone().addScaledVector(s.normal,offset);
      const end=next.point.clone().addScaledVector(next.normal,offset);
      const delta=end.clone().sub(pos);
      const yaw=Math.atan2(delta.x,delta.z);
      const pitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
      const len=delta.length()+.045;
      dummy.position.copy(pos).lerp(end,.5);
      dummy.position.y+=.58;
      dummy.rotation.order = 'YXZ';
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

function addContainers(scene, samples, roadHalf) {
  const containerColors = ['#c43b2b', '#2b6fc4', '#2bc455', '#c4a22b', '#8a2bc4', '#d65d27'];
  const matPool = containerColors.map(function(c) {
    return new THREE.MeshStandardMaterial({
      map: makeContainerTexture(c),
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.12,
    });
  });
  const boxGeo = new THREE.BoxGeometry(2.6, 2.6, 6.2);
  const spots = [];

  for (let i = 0; i < samples.length; i += 18) {
    const s = samples[i];
    if (Math.abs(s.point.y) < 1.5) {
      for (const sideMul of [-2.4, 2.4]) {
        const cx = s.point.x + s.normal.x * (roadHalf + 6.5 + Math.abs(sideMul) * 1.5);
        const cz = s.point.z + s.normal.z * (roadHalf + 6.5 + Math.abs(sideMul) * 1.5);
        spots.push({
          x: cx,
          y: s.point.y + 1.3,
          z: cz,
          yaw: Math.atan2(s.tangent.x, s.tangent.z),
          mat: matPool[Math.floor(Math.abs(cx + cz) * 7) % matPool.length],
        });
      }
    }
  }

  const dummy = new THREE.Object3D();
  for (let mIdx = 0; mIdx < matPool.length; mIdx += 1) {
    const mat = matPool[mIdx];
    const groupSpots = spots.filter(function(sp) { return sp.mat === mat; });
    if (!groupSpots.length) continue;
    const instMesh = new THREE.InstancedMesh(boxGeo, mat, groupSpots.length);
    instMesh.castShadow = true;
    instMesh.receiveShadow = true;
    groupSpots.forEach(function(spot, idx) {
      dummy.position.set(spot.x, spot.y, spot.z);
      dummy.rotation.set(0, spot.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      instMesh.setMatrixAt(idx, dummy.matrix);
    });
    instMesh.instanceMatrix.needsUpdate = true;
    scene.add(instMesh);
  }
}

function addRoadsideLamps(scene, samples, roadHalf) {
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 4.6, 8);
  const headGeo = new THREE.BoxGeometry(0.6, 0.14, 0.3);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x525966, metalness: 0.45, roughness: 0.4 });
  const portLampMat = new THREE.MeshStandardMaterial({
    color: 0xffe0b0,
    emissive: 0xffb15a,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });
  const highwayLampMat = new THREE.MeshStandardMaterial({
    color: 0xe8f1ff,
    emissive: 0xcfe0ff,
    emissiveIntensity: 1.05,
    roughness: 0.3,
  });

  let placed = 0;
  for (let i = 10; i < samples.length && placed < 16; i += 25) {
    const s = samples[i];
    const port = s.point.y < 2.2;
    const side = placed % 2 === 0 ? 1 : -1;
    const pos = s.point.clone().addScaledVector(s.normal, side * (roadHalf + 1.8));
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(pos.x, s.point.y + 2.3, pos.z);
    pole.castShadow = true;
    scene.add(pole);

    const head = new THREE.Mesh(headGeo, port ? portLampMat : highwayLampMat);
    head.position.set(pos.x, s.point.y + 4.5, pos.z);
    scene.add(head);

    if (placed % 2 === 0) {
      const light = new THREE.PointLight(port ? 0xffc48a : 0xd7e6ff, port ? 54 : 44, 28, 2);
      light.position.set(pos.x, s.point.y + 4.3, pos.z);
      if (placed % 6 !== 0) light.userData.nearOnly = true;
      scene.add(light);
    }
    placed += 1;
  }
}

function addRoadsideReflectors(scene, samples, roadHalf) {
  const reflectorGeo = new THREE.BoxGeometry(0.16, 0.4, 0.1);
  const reflectorMat = new THREE.MeshStandardMaterial({
    color: 0xffa64d,
    emissive: 0xff7a1a,
    emissiveIntensity: 1.2,
    roughness: 0.3,
  });
  const spots = [];
  for (let i = 15; i < samples.length; i += 22) {
    const sample = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    const pos = sample.point.clone().addScaledVector(sample.normal, side * (roadHalf + 0.85));
    spots.push({ x: pos.x, y: pos.y + 0.25, z: pos.z, yaw: Math.atan2(sample.tangent.x, sample.tangent.z) });
  }
  const reflectors = new THREE.InstancedMesh(reflectorGeo, reflectorMat, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach(function(spot, index) {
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
  return function nearest(x, z, y) {
    y = y || 0;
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
      const d = (px - x) * (px - x) + (pz - z) * (pz - z) + ((py - y) * 3.1) * ((py - y) * 3.1);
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
  scene.add(new THREE.HemisphereLight(0xc5d8ee, 0x181e28, 1.12));
  const moon = new THREE.DirectionalLight(0xdbe6ff, 0.64);
  moon.position.set(-60, 70, 30);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 6;
  moon.shadow.camera.far = 300;
  moon.shadow.camera.left = -140;
  moon.shadow.camera.right = 140;
  moon.shadow.camera.top = 130;
  moon.shadow.camera.bottom = -130;
  const bounds = roadBounds(samples, 0);
  moon.target.position.set((bounds.minX + bounds.maxX) * 0.5, 0, (bounds.minZ + bounds.maxZ) * 0.5);
  scene.add(moon);
  scene.add(moon.target);
}

export function createWanganWorld(scene) {
  const curve = createWanganCurve();
  const samples = sampleWanganCurve(curve, WANGAN_SAMPLE_COUNT);
  const roadHalf = WANGAN_ROAD_HALF;
  const clipMarkers = clipMarkersFromSamples(samples, roadHalf);
  const driftZone = {
    clipMarkers,
    contains(x, z) {
      const hit = makeNearest(samples)(x, z);
      return hit.dist <= roadHalf + 4.0;
    },
  };
  const asphalt = makeAsphaltMaps("wangan");

  scene.background = new THREE.Color(0x04060b);
  scene.fog = new THREE.Fog(0x0a1018, 118, 410);

  addNightLights(scene, samples);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 600),
    new THREE.MeshStandardMaterial({
      map: makeGroundMaps(),
      color: 0x0c121d,
      roughness: 0.95,
      metalness: 0.05,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -9.5, -40);
  ground.receiveShadow = true;
  scene.add(ground);

  addRoadMesh(scene, samples, roadHalf, asphalt);
  addShoulders(scene, samples, roadHalf);
  addGuardrails(scene, samples, roadHalf);
  addContainers(scene, samples, roadHalf);
  addRoadsideLamps(scene, samples, roadHalf);
  addRoadsideReflectors(scene, samples, roadHalf);
  addWanganDistantScenery(scene, samples);
  portStructures(scene,samples,roadHalf);
  bridge(scene,samples,roadHalf);
  addCones(scene, clipMarkers);

  const drive = makeDrive(samples, roadHalf);
  const start = findSpawnSample(samples);
  addNightSky(scene,Math.atan2(start.tangent.x,start.tangent.z),"wangan");
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(roadHalf * 2, 1.1),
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
    kind: 'wangan',
    length: curve.getLength(),
  };
}