import * as THREE from "three";

function addInstanced(scene, geometry, material, spots, shadows = false) {
  if (!spots.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((spot, index) => {
    dummy.position.set(spot.x, spot.y, spot.z);
    dummy.rotation.set(spot.rx || 0, spot.yaw || 0, spot.rz || 0);
    dummy.scale.set(spot.sx || 1, spot.sy || 1, spot.sz || 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = false;
  scene.add(mesh);
  return mesh;
}

function addDistantLights(scene, spots, color) {
  const geo = new THREE.SphereGeometry(0.35, 6, 6);
  const mat = new THREE.MeshBasicMaterial({ color });
  addInstanced(scene, geo, mat, spots);
}

export function addTougeDistantScenery(scene, samples) {
  const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x10161c });
  const ridgeFar = new THREE.MeshBasicMaterial({ color: 0x0b1016 });
  const ridges = [];
  const farRidges = [];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    ridges.push({
      x: Math.sin(a) * 210 - 40,
      y: 8 + (i % 5) * 3.4,
      z: Math.cos(a) * 230 - 80,
      sx: 28 + (i % 4) * 8,
      sy: 18 + (i % 3) * 6,
      sz: 16,
      yaw: a,
    });
    farRidges.push({
      x: Math.sin(a + 0.2) * 310 - 40,
      y: 4 + (i % 4) * 4,
      z: Math.cos(a + 0.2) * 330 - 80,
      sx: 46,
      sy: 26 + (i % 3) * 8,
      sz: 18,
      yaw: a,
    });
  }
  addInstanced(scene, new THREE.ConeGeometry(1, 1, 5), ridgeMat, ridges);
  addInstanced(scene, new THREE.ConeGeometry(1, 1, 5), ridgeFar, farRidges);

  const valley = [];
  for (let i = 0; i < samples.length; i += 28) {
    const s = samples[i];
    valley.push({
      x: s.point.x + s.normal.x * 78,
      y: s.point.y - 10,
      z: s.point.z + s.normal.z * 78,
    });
  }
  addDistantLights(scene, valley, 0xffc98a);

  const trees = [];
  for (let i = 0; i < samples.length; i += 11) {
    const s = samples[i];
    const side = i % 2 === 0 ? 1 : -1;
    trees.push({
      x: s.point.x + s.normal.x * side * 28,
      y: s.point.y + 3.2,
      z: s.point.z + s.normal.z * side * 28,
      sy: 1.4 + (i % 4) * 0.15,
      sx: 1.1,
      sz: 1.1,
    });
  }
  addInstanced(
    scene,
    new THREE.ConeGeometry(1.4, 5.2, 6),
    new THREE.MeshBasicMaterial({ color: 0x132018 }),
    trees,
  );
}

export function addWanganDistantScenery(scene, samples) {
  const craneMat = new THREE.MeshBasicMaterial({ color: 0x1a222c });
  const buildingMat = new THREE.MeshBasicMaterial({ color: 0x121820 });
  const cranes = [];
  const buildings = [];
  const stacks = [];
  for (let i = 0; i < 8; i += 1) {
    cranes.push({ x: -150 + i * 18, y: 18, z: -210, sy: 28, sx: 1.4, sz: 1.4 });
    cranes.push({ x: -146 + i * 18, y: 30, z: -210, sx: 16, sy: 1.1, sz: 1.1, yaw: 0.2 });
  }
  for (let i = 0; i < 14; i += 1) {
    buildings.push({
      x: -180 + i * 26,
      y: 6 + (i % 3) * 2,
      z: 190,
      sx: 16,
      sy: 10 + (i % 4) * 3,
      sz: 12,
    });
  }
  for (let i = 0; i < 20; i += 1) {
    stacks.push({
      x: 150,
      y: 2.2 + (i % 3) * 2.6,
      z: -160 + i * 8,
      sx: 2.6,
      sy: 2.6,
      sz: 6.2,
    });
  }
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), craneMat, cranes);
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), buildingMat, buildings);
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x243044 }), stacks);

  const beacons = [];
  const windows = [];
  for (let i = 0; i < 10; i += 1) {
    beacons.push({ x: -140 + i * 28, y: 34, z: -208 });
    windows.push({ x: -170 + i * 28, y: 10, z: 184, sx: 0.4, sy: 0.4, sz: 0.4 });
  }
  addDistantLights(scene, beacons, 0xff4d4d);
  addDistantLights(scene, windows, 0xffe2a8);

  const masts = [];
  for (let i = 8; i < samples.length; i += 70) {
    const s = samples[i];
    masts.push({
      x: s.point.x + s.normal.x * 22,
      y: s.point.y + 9,
      z: s.point.z + s.normal.z * 22,
      sy: 18,
      sx: 0.35,
      sz: 0.35,
    });
  }
  addInstanced(scene, new THREE.CylinderGeometry(1, 1, 1, 6), craneMat, masts);
}

export function addParkingScaleDetails(scene, floorCount, floorH, garageW, garageD) {
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x6d7682, metalness: 0.45, roughness: 0.38 });
  const ventMat = new THREE.MeshStandardMaterial({ color: 0x4d5560, metalness: 0.3, roughness: 0.5 });
  const trayMat = new THREE.MeshStandardMaterial({ color: 0x3c4450, metalness: 0.4, roughness: 0.46 });
  const pipes = [];
  const vents = [];
  const trays = [];
  for (let floor = 0; floor < floorCount; floor += 1) {
    const y = floor === floorCount - 1 ? floor * floorH + 4.2 : floor * floorH + floorH - 0.9;
    for (let x = -42; x <= 42; x += 14) {
      pipes.push({ x, y, z: -garageD * 0.28, sx: 0.16, sy: 0.16, sz: garageD * 0.52, rx: Math.PI / 2 });
      trays.push({ x: x + 2.4, y: y - 0.18, z: garageD * 0.22, sx: 0.5, sy: 0.08, sz: 8 });
    }
    vents.push({ x: -garageW * 0.28, y: y - 0.4, z: 0, sx: 1.6, sy: 0.7, sz: 1.2 });
    vents.push({ x: garageW * 0.28, y: y - 0.4, z: 8, sx: 1.6, sy: 0.7, sz: 1.2 });
  }
  addInstanced(scene, new THREE.CylinderGeometry(1, 1, 1, 8), pipeMat, pipes);
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), ventMat, vents);
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), trayMat, trays);

  const emergencyMat = new THREE.MeshStandardMaterial({
    color: 0xff3b3b,
    emissive: 0xff2a2a,
    emissiveIntensity: 1.1,
    roughness: 0.35,
  });
  const lamps = [];
  for (let floor = 0; floor < floorCount; floor += 1) {
    lamps.push({ x: -garageW * 0.46, y: floor * floorH + 2.2, z: 0, sx: 0.18, sy: 0.18, sz: 0.18 });
    lamps.push({ x: garageW * 0.46, y: floor * floorH + 2.2, z: 0, sx: 0.18, sy: 0.18, sz: 0.18 });
  }
  addInstanced(scene, new THREE.BoxGeometry(1, 1, 1), emergencyMat, lamps);
}
