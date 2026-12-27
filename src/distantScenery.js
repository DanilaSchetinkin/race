import * as THREE from "three";
import { addWanganCityDistrict } from "./wanganCity.js";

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

export function addWanganDistantScenery(scene, samples) {
  addWanganCityDistrict(scene, samples);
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
