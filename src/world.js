import * as THREE from "three";
import {
  COLUMN_SIZE,
  EAST_DOWN_X,
  EAST_UP_X,
  FLOOR_COUNT,
  FLOOR_H,
  GARAGE_D,
  GARAGE_W,
  RAMP_CATCH,
  ROAD_HALF,
  WALL_INSET,
  WEST_DOWN_X,
  WEST_UP_X,
  createDriftCurve,
  createDriftZone,
  findSpawnSample,
  floorHeightFromY,
  rampCorridors,
  rampHeightAt,
  rampHolesForFloor,
  sampleDriftCurve,
  sampleIsRamp,
} from "./driftZone.js";

function configureCanvasTexture(texture, repeatX, repeatY, color = true) {
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function makeCanvas(size = 256) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function makeAsphaltMaps() {
  const canvas = makeCanvas(512);
  const rough = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  const rctx = rough.getContext("2d");
  ctx.fillStyle = "#1b1e23";
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = "#5c5c5c";
  rctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 9000; i += 1) {
    const shade = 28 + Math.floor(Math.random() * 64);
    ctx.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.4, 1 + Math.random() * 2.4);
    const grit = 70 + Math.floor(Math.random() * 90);
    rctx.fillStyle = `rgb(${grit},${grit},${grit})`;
    rctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  ctx.fillStyle = "rgba(12, 13, 16, 0.28)";
  ctx.fillRect(70, 0, 54, 512);
  ctx.fillRect(388, 0, 54, 512);
  rctx.fillStyle = "#3f3f3f";
  rctx.fillRect(70, 0, 54, 512);
  rctx.fillRect(388, 0, 54, 512);

  return {
    map: configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1),
    roughnessMap: configureCanvasTexture(new THREE.CanvasTexture(rough), 1, 1, false),
  };
}

function makeConcreteMaps(base = "#7d848c", joint = "#3f454d") {
  const canvas = makeCanvas(512);
  const rough = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  const rctx = rough.getContext("2d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = "#9a9a9a";
  rctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 7800; i += 1) {
    const shade = 96 + Math.floor(Math.random() * 58);
    ctx.fillStyle = `rgba(${shade},${shade + 1},${shade + 3},0.38)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }

  ctx.strokeStyle = joint;
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 502, 502);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();
  rctx.strokeStyle = "#5a5a5a";
  rctx.lineWidth = 8;
  rctx.strokeRect(5, 5, 502, 502);

  ctx.fillStyle = "rgba(28, 30, 34, 0.14)";
  for (let i = 0; i < 14; i += 1) {
    ctx.beginPath();
    ctx.ellipse(40 + Math.random() * 432, 40 + Math.random() * 432, 10 + Math.random() * 22, 6 + Math.random() * 10, Math.random(), 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1),
    roughnessMap: configureCanvasTexture(new THREE.CanvasTexture(rough), 1, 1, false),
  };
}

function makeWallMaps() {
  const canvas = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#6f767f";
  ctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? "#787f88" : "#686f78";
    ctx.fillRect(0, y, 512, 58);
    ctx.fillStyle = "#3f464e";
    ctx.fillRect(0, y + 58, 512, 6);
  }
  ctx.fillStyle = "#4d5560";
  ctx.fillRect(0, 0, 512, 36);
  ctx.fillStyle = "rgba(24, 26, 30, 0.22)";
  ctx.fillRect(0, 430, 512, 82);
  for (let i = 0; i < 1800; i += 1) {
    const shade = 90 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},0.22)`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1);
}

function makeColumnMaps() {
  const canvas = makeCanvas(512);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#6a717a";
  ctx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = x % 128 === 0 ? "#737a84" : "#626972";
    ctx.fillRect(x, 0, 60, 512);
    ctx.fillStyle = "#3c434c";
    ctx.fillRect(x + 60, 0, 4, 512);
  }
  ctx.fillStyle = "#c4a24a";
  ctx.fillRect(0, 430, 512, 28);
  ctx.fillStyle = "#2a2e34";
  ctx.fillRect(0, 458, 512, 54);
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 1, 1);
}

function makeCurbMaps() {
  const canvas = makeCanvas(256);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#8a8176";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i += 1) {
    const shade = 110 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgba(${shade},${shade - 4},${shade - 10},0.35)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.fillStyle = "rgba(40, 36, 32, 0.2)";
  ctx.fillRect(0, 0, 256, 18);
  return configureCanvasTexture(new THREE.CanvasTexture(canvas), 2, 1);
}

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

function applyWorldUVs(geometry, metersPerTile = 6) {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, x / metersPerTile, z / metersPerTile);
    else if (nx >= nz) uv.setXY(i, z / metersPerTile, y / metersPerTile);
    else uv.setXY(i, x / metersPerTile, y / metersPerTile);
  }
  uv.needsUpdate = true;
}

function makeSignTexture(label, sub = "") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#12161e";
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = "#d8c27a";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = "#f2efe4";
  ctx.font = "bold 64px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, sub ? 52 : 64);
  if (sub) {
    ctx.fillStyle = "#d8c27a";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(sub, 128, 96);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function nearRoad(x, z, samples, clearance) {
  const limit = clearance * clearance;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i].point;
    const dx = p.x - x;
    const dz = p.z - z;
    if (dx * dx + dz * dz < limit) return true;
  }
  return false;
}

function addRoadMesh(scene, samples, asphaltMaps) {
  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (i > 0) distance += s.point.distanceTo(samples[i - 1].point);
    const left = s.point.clone().addScaledVector(s.normal, ROAD_HALF);
    const right = s.point.clone().addScaledVector(s.normal, -ROAD_HALF);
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
      color: 0xd0d5dc,
      roughness: 0.52,
      metalness: 0.08,
    }),
  );
  road.receiveShadow = true;
  scene.add(road);
}

function segmentOnRamp(sample, next) {
  return (
    Math.abs(next.point.y - sample.point.y) > 0.05 ||
    sampleIsRamp(sample.point.y) ||
    sampleIsRamp(next.point.y)
  );
}

function addCurbsAndBarriers(scene, samples) {
  const curbMat = new THREE.MeshStandardMaterial({
    map: makeCurbMaps(),
    color: 0xd8d0c6,
    roughness: 0.82,
  });
  const railMat = new THREE.MeshStandardMaterial({
    map: makeRailMaps(),
    color: 0xd5dde8,
    metalness: 0.62,
    roughness: 0.34,
  });
  const curbGeo = new THREE.BoxGeometry(0.38, 0.2, 1);
  const railGeo = new THREE.BoxGeometry(0.1, 0.72, 1);

  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    const next = samples[(i + 2) % samples.length];
    if (!segmentOnRamp(s, next)) continue;
    const dx = next.point.x - s.point.x;
    const dz = next.point.z - s.point.z;
    const dy = next.point.y - s.point.y;
    const horiz = Math.hypot(dx, dz) || 1;
    const len = Math.max(1.2, Math.hypot(horiz, dy) + 0.12);
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const pitch = Math.atan2(dy, horiz);
    const y = s.point.y;

    for (const side of [1, -1]) {
      const curb = new THREE.Mesh(curbGeo, curbMat);
      const pos = s.point.clone().addScaledVector(s.normal, side * (ROAD_HALF + 0.22));
      curb.position.set(pos.x, y + 0.1, pos.z);
      curb.rotation.order = "YXZ";
      curb.rotation.y = yaw;
      curb.rotation.x = -pitch;
      curb.scale.z = len;
      scene.add(curb);

      const rail = new THREE.Mesh(railGeo, railMat);
      const rpos = s.point.clone().addScaledVector(s.normal, side * (ROAD_HALF + 0.56));
      rail.position.set(rpos.x, y + 0.52, rpos.z);
      rail.rotation.order = "YXZ";
      rail.rotation.y = yaw;
      rail.rotation.x = -pitch;
      rail.scale.z = len;
      scene.add(rail);
    }
  }
}

function addRampBodies(scene, samples) {
  const maps = makeConcreteMaps("#6d737b", "#343a42");
  maps.map.repeat.set(3, 4);
  maps.roughnessMap.repeat.set(3, 4);
  const concrete = new THREE.MeshStandardMaterial({
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    color: 0xb7bcc4,
    roughness: 0.86,
    metalness: 0.04,
  });
  const bodyGeo = new THREE.BoxGeometry(ROAD_HALF * 2, 0.28, 1);
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    const next = samples[(i + 2) % samples.length];
    if (!segmentOnRamp(s, next)) continue;
    const dx = next.point.x - s.point.x;
    const dz = next.point.z - s.point.z;
    const dy = next.point.y - s.point.y;
    const horiz = Math.hypot(dx, dz) || 1;
    const len = Math.max(1.2, Math.hypot(horiz, dy) + 0.08);
    const body = new THREE.Mesh(bodyGeo, concrete);
    body.position.set(
      (s.point.x + next.point.x) * 0.5,
      (s.point.y + next.point.y) * 0.5 - 0.2,
      (s.point.z + next.point.z) * 0.5,
    );
    body.rotation.order = "YXZ";
    body.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
    body.rotation.x = -Math.atan2(dy, horiz);
    body.scale.z = len;
    body.receiveShadow = true;
    body.castShadow = true;
    scene.add(body);
  }
}

function addRampMarkings(scene, samples) {
  const markMat = new THREE.MeshStandardMaterial({
    color: 0xe0c15a,
    roughness: 0.48,
    metalness: 0.08,
  });
  const chevronGeo = new THREE.BoxGeometry(ROAD_HALF * 1.15, 0.03, 0.28);

  for (let i = 0; i < samples.length; i += 6) {
    const s = samples[i];
    const next = samples[(i + 3) % samples.length];
    if (Math.abs(next.point.y - s.point.y) < 0.18) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const chevron = new THREE.Mesh(chevronGeo, markMat);
    chevron.position.set(s.point.x, s.point.y + 0.07, s.point.z);
    chevron.rotation.y = yaw;
    scene.add(chevron);
  }
}

function addGarageAccents(scene) {
  const accentGeo = new THREE.BoxGeometry(0.18, 1.15, 0.12);
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.15,
    roughness: 0.34,
  });
  const accents = new THREE.InstancedMesh(accentGeo, accentMat, FLOOR_COUNT * 6);
  const colors = [0x52c8ff, 0xffc15a, 0xff668a];
  const dummy = new THREE.Object3D();
  let index = 0;
  for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
    const y = floor * FLOOR_H + 0.82;
    for (let i = 0; i < 6; i += 1) {
      dummy.position.set(-42 + i * 16.8, y, -GARAGE_D * 0.5 + 0.28);
      dummy.updateMatrix();
      accents.setMatrixAt(index, dummy.matrix);
      accents.setColorAt(index, new THREE.Color(colors[floor]));
      index += 1;
    }
  }
  accents.instanceMatrix.needsUpdate = true;
  accents.instanceColor.needsUpdate = true;
  scene.add(accents);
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

const BAY_LINE_MAT = new THREE.MeshStandardMaterial({ color: 0xe6e2d4, roughness: 0.55 });
const BAY_GEO = new THREE.BoxGeometry(2.5, 0.03, 4.4);
const BAY_STOP_GEO = new THREE.BoxGeometry(2.2, 0.12, 0.16);
const SIGN_GEO = new THREE.PlaneGeometry(2.4, 1.2);

function addBayRow(scene, samples, y, z, x0, x1, facing) {
  for (let x = x0; x <= x1; x += 3.1) {
    const bayZ = z + facing * 2.2;
    if (nearRoad(x, bayZ, samples, ROAD_HALF + 2.4)) continue;
    const bay = new THREE.Mesh(BAY_GEO, BAY_LINE_MAT);
    bay.position.set(x, y + 0.035, bayZ);
    scene.add(bay);
    const stop = new THREE.Mesh(BAY_STOP_GEO, BAY_LINE_MAT);
    stop.position.set(x, y + 0.08, z + facing * 4.35);
    scene.add(stop);
  }
}

function addSign(scene, texture, x, y, z, yaw) {
  const sign = new THREE.Mesh(
    SIGN_GEO,
    new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.45,
      metalness: 0.1,
      emissive: 0x222018,
      emissiveIntensity: 0.25,
    }),
  );
  sign.position.set(x, y, z);
  sign.rotation.y = yaw;
  scene.add(sign);
}

function addGarageShell(scene, samples) {
  const columns = [];
  const slabMaps = makeConcreteMaps("#7a8189", "#3d434b");
  const wallTex = makeWallMaps();
  const columnTex = makeColumnMaps();
  const beamMaps = makeConcreteMaps("#5f666e", "#343a42");
  wallTex.repeat.set(6, 2.4);
  columnTex.repeat.set(1, 3);
  beamMaps.map.repeat.set(2, 1);
  beamMaps.roughnessMap.repeat.set(2, 1);

  const concrete = new THREE.MeshStandardMaterial({
    map: slabMaps.map,
    roughnessMap: slabMaps.roughnessMap,
    color: 0x9aa0a8,
    roughness: 0.88,
    metalness: 0.04,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: wallTex,
    color: 0x9aa1aa,
    roughness: 0.9,
    metalness: 0.04,
  });
  const beamMat = new THREE.MeshStandardMaterial({
    map: beamMaps.map,
    roughnessMap: beamMaps.roughnessMap,
    color: 0x9299a2,
    roughness: 0.84,
    metalness: 0.06,
  });
  const columnMat = new THREE.MeshStandardMaterial({
    map: columnTex,
    color: 0xa2a9b2,
    roughness: 0.86,
    metalness: 0.05,
  });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xe8f3ff,
    emissive: 0xd7e8ff,
    emissiveIntensity: 1.35,
    roughness: 0.35,
  });
  const parapetMat = wallMat;

  const slabH = 0.32;
  const wallH = FLOOR_H * FLOOR_COUNT + 1.15;

  function makeSlabGeometry(floor) {
    const holes = rampHolesForFloor(floor);
    const halfW = GARAGE_W * 0.5;
    const halfD = GARAGE_D * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, -halfD);
    shape.lineTo(halfW, -halfD);
    shape.lineTo(halfW, halfD);
    shape.lineTo(-halfW, halfD);
    shape.closePath();
    for (const hole of holes) {
      const path = new THREE.Path();
      path.moveTo(hole.x0, hole.z0);
      path.lineTo(hole.x1, hole.z0);
      path.lineTo(hole.x1, hole.z1);
      path.lineTo(hole.x0, hole.z1);
      path.closePath();
      shape.holes.push(path);
    }
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: slabH, bevelEnabled: false });
    geometry.rotateX(Math.PI / 2);
    applyWorldUVs(geometry, 6);
    return geometry;
  }
  const columnGeo = new THREE.BoxGeometry(COLUMN_SIZE, wallH - 0.4, COLUMN_SIZE);
  const postGeo = new THREE.BoxGeometry(0.7, wallH, 0.7);
  const parapetXGeo = new THREE.BoxGeometry(GARAGE_W, 1.05, 0.42);
  const parapetZGeo = new THREE.BoxGeometry(0.42, 1.05, GARAGE_D);
  const headerXGeo = new THREE.BoxGeometry(GARAGE_W, 0.38, 0.42);
  const headerZGeo = new THREE.BoxGeometry(0.42, 0.38, GARAGE_D);
  const beamXGeo = new THREE.BoxGeometry(GARAGE_W - 2.4, 0.38, 0.42);
  const beamZGeo = new THREE.BoxGeometry(0.42, 0.38, GARAGE_D - 2.4);
  const lampGeo = new THREE.BoxGeometry(2.6, 0.08, 0.2);

  for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
    const y = floor * FLOOR_H;
    const slab = new THREE.Mesh(makeSlabGeometry(floor), concrete);
    slab.position.set(0, y, 0);
    slab.receiveShadow = true;
    slab.castShadow = true;
    scene.add(slab);

    addBayRow(scene, samples, y, -GARAGE_D / 2 + 0.7, -46, 46, 1);
    addBayRow(scene, samples, y, GARAGE_D / 2 - 0.7, -46, 46, -1);
    addBayRow(scene, samples, y, -8.5, -22, 22, 1);
    addBayRow(scene, samples, y, 8.5, -22, 22, -1);

    if (floor < FLOOR_COUNT - 1) {
      const ceilingY = y + FLOOR_H - 0.42;
      for (let x = -48; x <= 48; x += 12) {
        const beam = new THREE.Mesh(beamZGeo, beamMat);
        beam.position.set(x, ceilingY, 0);
        scene.add(beam);
      }
      for (let z = -36; z <= 36; z += 12) {
        const beam = new THREE.Mesh(beamXGeo, beamMat);
        beam.position.set(0, ceilingY - 0.02, z);
        scene.add(beam);
      }
    }
  }

  for (let x = -48; x <= 48; x += 12) {
    for (let z = -30; z <= 30; z += 10) {
      if (nearRoad(x, z, samples, ROAD_HALF + 1.35)) continue;
      const column = new THREE.Mesh(columnGeo, columnMat);
      column.position.set(x, (wallH - 0.4) / 2 - 0.1, z);
      column.castShadow = true;
      column.receiveShadow = true;
      scene.add(column);
      columns.push({ x, z, half: COLUMN_SIZE * 0.5 });
    }
  }

  const parapetH = 1.05;
  const sides = [
    { axis: "x", sign: -1, length: GARAGE_W, pos: -GARAGE_D / 2 },
    { axis: "x", sign: 1, length: GARAGE_W, pos: GARAGE_D / 2 },
    { axis: "z", sign: -1, length: GARAGE_D, pos: -GARAGE_W / 2 },
    { axis: "z", sign: 1, length: GARAGE_D, pos: GARAGE_W / 2 },
  ];

  for (const side of sides) {
    for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
      const y = floor * FLOOR_H;
      const parapet = new THREE.Mesh(
        side.axis === "x" ? parapetXGeo : parapetZGeo,
        parapetMat,
      );
      if (side.axis === "x") parapet.position.set(0, y + parapetH / 2, side.pos);
      else parapet.position.set(side.pos, y + parapetH / 2, 0);
      parapet.receiveShadow = true;
      scene.add(parapet);

      const header = new THREE.Mesh(
        side.axis === "x" ? headerXGeo : headerZGeo,
        wallMat,
      );
      if (side.axis === "x") header.position.set(0, y + FLOOR_H - 0.28, side.pos);
      else header.position.set(side.pos, y + FLOOR_H - 0.28, 0);
      scene.add(header);
    }

    const posts = side.axis === "x" ? 9 : 7;
    for (let i = 0; i <= posts; i += 1) {
      const t = i / posts - 0.5;
      const along = t * side.length;
      const post = new THREE.Mesh(postGeo, columnMat);
      if (side.axis === "x") post.position.set(along, wallH / 2 - 0.15, side.pos);
      else post.position.set(side.pos, wallH / 2 - 0.15, along);
      post.castShadow = true;
      scene.add(post);
    }
  }

  const roof = new THREE.Mesh(new THREE.BoxGeometry(52, 0.22, 28), concrete);
  roof.position.set(0, FLOOR_H * FLOOR_COUNT + 0.2, 0);
  scene.add(roof);

  const sign1 = makeSignTexture("1F", "START");
  const sign2 = makeSignTexture("2F", "NORTH");
  const sign3 = makeSignTexture("3F", "ROOF");
  const rampUp = makeSignTexture("UP", "RAMP");
  const rampDown = makeSignTexture("DN", "RAMP");
  addSign(scene, sign1, -18, 2.4, -GARAGE_D / 2 + 0.4, 0);
  addSign(scene, sign2, 18, FLOOR_H + 2.4, GARAGE_D / 2 - 0.4, Math.PI);
  addSign(scene, sign3, -18, FLOOR_H * 2 + 2.4, -GARAGE_D / 2 + 0.4, 0);
  addSign(scene, rampUp, EAST_UP_X - 3.4, 2.6, -10, -Math.PI / 2);
  addSign(scene, rampUp, WEST_UP_X + 3.4, FLOOR_H + 2.6, 10, Math.PI / 2);
  addSign(scene, rampDown, EAST_DOWN_X - 3.4, FLOOR_H * 2 + 2.6, -10, -Math.PI / 2);
  addSign(scene, rampDown, WEST_DOWN_X + 3.4, FLOOR_H + 2.6, 10, Math.PI / 2);

  for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
    const lampY = floor === FLOOR_COUNT - 1 ? floor * FLOOR_H + 4.6 : floor * FLOOR_H + FLOOR_H - 0.62;
    const lightY = lampY - 0.12;
    const xs = [-36, -12, 12, 36];
    const zs = floor === 1 ? [26, 16, 6] : [-26, -8];
    if (floor === 1) zs.push(34);
    else zs.push(-34);

    for (const x of xs) {
      for (const z of zs) {
        const tube = new THREE.Mesh(lampGeo, lampMat);
        tube.position.set(x, lampY, z);
        scene.add(tube);
      }
    }

    for (const x of [-28, 28]) {
      for (const z of [-18, 18]) {
        const light = new THREE.PointLight(0xdde8ff, 22, 44, 2);
        light.position.set(x, lightY, z);
        scene.add(light);
      }
    }
    const rampLight = new THREE.PointLight(0xffe6c2, 12, 24, 2);
    rampLight.position.set(floor === 1 ? WEST_UP_X : EAST_UP_X, lightY, 0);
    scene.add(rampLight);
    const downLight = new THREE.PointLight(0xffe6c2, 10, 22, 2);
    downLight.position.set(floor === 1 ? WEST_DOWN_X : EAST_DOWN_X, lightY, 0);
    scene.add(downLight);
  }

  return columns;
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

function bounceAxis(state, nx, nz) {
  const vn = state.vx * nx + state.vz * nz;
  if (vn > 0) {
    state.vx -= nx * vn * 1.15;
    state.vz -= nz * vn * 1.15;
  }
}

function resolveAabb(state, cx, cz, half, radius) {
  const minX = cx - half - radius;
  const maxX = cx + half + radius;
  const minZ = cz - half - radius;
  const maxZ = cz + half + radius;
  if (state.x <= minX || state.x >= maxX || state.z <= minZ || state.z >= maxZ) return false;

  const penL = state.x - minX;
  const penR = maxX - state.x;
  const penD = state.z - minZ;
  const penU = maxZ - state.z;
  const least = Math.min(penL, penR, penD, penU);
  if (least === penL) {
    state.x = minX;
    bounceAxis(state, -1, 0);
  } else if (least === penR) {
    state.x = maxX;
    bounceAxis(state, 1, 0);
  } else if (least === penD) {
    state.z = minZ;
    bounceAxis(state, 0, -1);
  } else {
    state.z = maxZ;
    bounceAxis(state, 0, 1);
  }
  return true;
}

function makeDrive(samples, columns) {
  const nearest = makeNearest(samples);
  const halfW = GARAGE_W * 0.5 - WALL_INSET;
  const halfD = GARAGE_D * 0.5 - WALL_INSET;

  function recover(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    return {
      x: hit.sample.point.x,
      y: hit.sample.point.y,
      z: hit.sample.point.z,
      yaw: Math.atan2(hit.sample.tangent.x, hit.sample.tangent.z),
    };
  }

  const corridors = rampCorridors();

  function findRamp(state) {
    const y = state.y || 0;
    for (const ramp of corridors) {
      if (Math.abs(state.x - ramp.x) > ROAD_HALF + 0.55) continue;
      const zMin = Math.min(ramp.z0, ramp.z1) - 1.4;
      const zMax = Math.max(ramp.z0, ramp.z1) + 1.4;
      if (state.z < zMin || state.z > zMax) continue;
      const expected = rampHeightAt(ramp, state.z);
      const fromDeparture = Math.abs(y - ramp.y0) < 1.05;
      const nearEnd = Math.abs(state.z - ramp.z1) < 5.2 && Math.abs(y - ramp.y1) < 1.15;
      const onSurface = Math.abs(y - expected) < RAMP_CATCH + 0.35;
      if (fromDeparture || nearEnd || onSurface) return { ramp, expected };
    }
    return null;
  }

  function constrain(state, input, dt) {
    const radius = (state.spec?.width || 1.8) * 0.42;
    const floorY = floorHeightFromY(state.y || 0);
    const rampHit = findRamp(state);
    const onRamp = Boolean(rampHit);

    let crashed = false;
    const speed = Math.hypot(state.vx, state.vz);

    if (onRamp) {
      state.y = rampHit.expected;
      const limit = ROAD_HALF - radius;
      const lateral = state.x - rampHit.ramp.x;
      if (Math.abs(lateral) > limit) {
        state.x = rampHit.ramp.x + Math.sign(lateral) * limit;
        bounceAxis(state, Math.sign(lateral), 0);
        crashed = speed > 12;
      }
      return { crashed, onRoad: Math.abs(lateral) <= limit, onRamp: true };
    }

    state.y = floorY;
    const maxX = halfW - radius;
    const maxZ = halfD - radius;
    if (state.x > maxX) {
      state.x = maxX;
      bounceAxis(state, 1, 0);
      crashed = speed > 12;
    } else if (state.x < -maxX) {
      state.x = -maxX;
      bounceAxis(state, -1, 0);
      crashed = speed > 12;
    }
    if (state.z > maxZ) {
      state.z = maxZ;
      bounceAxis(state, 0, 1);
      crashed = speed > 12;
    } else if (state.z < -maxZ) {
      state.z = -maxZ;
      bounceAxis(state, 0, -1);
      crashed = speed > 12;
    }

    for (const column of columns) {
      if (resolveAabb(state, column.x, column.z, column.half, radius)) {
        crashed = crashed || speed > 10;
      }
    }

    return { crashed, onRoad: true, onRamp: false };
  }

  return { nearest, constrain, recover };
}

export function createWorld(scene) {
  const curve = createDriftCurve();
  const samples = sampleDriftCurve(curve, 520);
  const driftZone = createDriftZone(samples, ROAD_HALF);
  const asphalt = makeAsphaltMaps();

  scene.background = new THREE.Color(0x07090f);
  scene.fog = new THREE.Fog(0x0a0d14, 62, 250);

  scene.add(new THREE.HemisphereLight(0xb7c4e0, 0x1a1c22, 0.95));
  const moon = new THREE.DirectionalLight(0xc5d0ea, 0.42);
  moon.position.set(-28, 48, 16);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 6;
  moon.shadow.camera.far = 180;
  moon.shadow.camera.left = -80;
  moon.shadow.camera.right = 80;
  moon.shadow.camera.top = 64;
  moon.shadow.camera.bottom = -64;
  scene.add(moon);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.95, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.36;
  ground.receiveShadow = true;
  scene.add(ground);

  const columns = addGarageShell(scene, samples);
  addRoadMesh(scene, samples, asphalt);
  addRampBodies(scene, samples);
  addCurbsAndBarriers(scene, samples);
  addRampMarkings(scene, samples);
  addGarageAccents(scene);
  addCones(scene, driftZone.clipMarkers);
  const drive = makeDrive(samples, columns);

  const start = findSpawnSample(samples);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 1.05),
    new THREE.MeshBasicMaterial({ color: 0xf4f1e8 }),
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(start.point.x, start.point.y + 0.06, start.point.z);
  startLine.rotation.z = -Math.atan2(start.tangent.x, start.tangent.z);
  scene.add(startLine);

  return {
    samples,
    roadHalf: ROAD_HALF,
    spawn: {
      x: start.point.x,
      y: start.point.y,
      z: start.point.z,
      yaw: Math.atan2(start.tangent.x, start.tangent.z),
    },
    nearest: drive.nearest,
    constrain: drive.constrain,
    recover: drive.recover,
    columns,
    driftZone,
    kind: "parking",
  };
}
