import { contactShadow } from "./trackDetail.js";
import { positionWheel, rideHeight } from "./stance.js";
import * as THREE from "three";
import { createCarMesh } from "./carMesh.js";
import { createWheelRig } from "./wheelRig.js";
import { makeBodyPaint, makeGlassPaint } from "./materials.js";
import { addCarLights, collectTailMaterials } from "./carLights.js";

export { createVehicleState, resetVehicle, stepVehicle } from "./physics.js";

export function createVehicleMesh(spec) {
  if (spec.model !== "rx7" && spec.body === "coupe") {
    return createCarMesh(spec);
  }

  const group = new THREE.Group();
  const bodyMat = makeBodyPaint(spec.color);
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    metalness: 0.4,
    roughness: 0.45,
  });
  const glassMat = makeGlassPaint();

  const body = new THREE.Mesh(new THREE.BoxGeometry(spec.width, 0.42, spec.length), bodyMat);
  body.position.y = 0.42;
  body.castShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.78, 0.38, spec.length * 0.4),
    glassMat,
  );
  cabin.position.set(0, 0.8, -spec.length * 0.05);
  cabin.castShadow = true;
  group.add(cabin);

  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.9, 0.1, spec.length * 0.3),
    bodyMat,
  );
  hood.position.set(0, 0.66, spec.length * 0.28);
  group.add(hood);

  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.05, 0.26), darkMat);
  spoiler.position.set(0, 0.86, -spec.length * 0.46);
  group.add(spoiler);

  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  const wheelOffsets = [
    [-spec.width * 0.48, 0.32, spec.length * 0.32],
    [spec.width * 0.48, 0.32, spec.length * 0.32],
    [-spec.width * 0.48, 0.32, -spec.length * 0.32],
    [spec.width * 0.48, 0.32, -spec.length * 0.32],
  ];
  for (const [index, [x, y, z]] of wheelOffsets.entries()) {
    const rig = createWheelRig(index < 2);
    rig.position.set(x, y, z);
    const wheel = new THREE.Mesh(wheelGeo, darkMat);
    wheel.castShadow = true;
    rig.userData.spin.add(wheel);
    group.add(rig);
    wheels.push(rig);
  }

  const tails = addCarLights(group, spec);
  return { group, wheels, tails };
}

export function syncVehicleMesh(mesh, state, dt) {
  if (!mesh?.group) return;
  mesh.group.position.set(state.x, state.y || 0, state.z);
  mesh.group.rotation.set(state.roadPitch || 0, state.yaw, state.roadRoll || 0, "YXZ");
  if (!mesh.chassis) {
    contactShadow(mesh.group,state.spec);
    mesh.chassis = new THREE.Group();
    for (const child of [...mesh.group.children]) {
      if (!child.isSprite && !child.userData.ground && !mesh.wheels?.includes(child)) mesh.chassis.add(child);
    }
    mesh.group.add(mesh.chassis);
  }
  mesh.chassis.scale.z = 1 - (state.damage || 0) * .065;
  if (mesh.appearance) rideHeight(mesh,dt);
  mesh.chassis.rotation.set(state.pitch || 0, 0, state.roll || 0);
  mesh.updateCockpit?.(state, dt);
  if (!mesh.wheels?.length) return;
  const rolling = state.vx == null ? (state.reverse ? -state.speed : state.speed) : state.vx * Math.sin(state.yaw) + state.vz * Math.cos(state.yaw);
  const spin = rolling * dt / 0.32;
  const rear = state.rearLocked ? 0 : spin * (1 + (state.rearSpin || 0) * 0.32);
  for (const [i, wheel] of mesh.wheels.entries()) {
    const spinNode = wheel.userData.spin || wheel;
    const tyre = state.wheels?.[i];
    wheel.userData.rideY ??= wheel.position.y;
    if(mesh.appearance) positionWheel(wheel,i,mesh.appearance,state.camber || 0);
    else wheel.rotation.z = (i % 2 ? -1 : 1) * (state.camber || 0);
    wheel.rotation.y = (i < 2 ? state.wheelAngle ?? state.steerVisual * .45 : 0) + (i % 2 ? -1 : 1) * (state.toe || 0);
    wheel.position.y = wheel.userData.rideY + (tyre?.travel || 0) * .42;
    spinNode.rotation.x += tyre ? tyre.omega * dt : wheel.userData.steer ? spin : rear;
  }

  const tails = mesh.tails || mesh.group.userData.tails || collectTailMaterials(mesh.group);
  mesh.tails = tails;
  const brake = Math.max(state.brakePressure || 0, state.rearLocked ? 1 : 0, (state.damage || 0) * 0.2);
  const reflection=mesh.group.userData.brakeReflection;
  if(reflection) reflection.opacity=(.11+brake*.48)*(state.wet?1:.27);
  for (const material of tails) {
    material.emissiveIntensity = 1.85 + brake * 3.5;
  }
}

