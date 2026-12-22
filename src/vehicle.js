import * as THREE from "three";
import { createCarMesh } from "./carMesh.js";
import { createWheelRig } from "./wheelRig.js";

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createVehicleMesh(spec) {
  if (spec.model !== "rx7" && spec.body === "coupe") {
    return createCarMesh(spec);
  }

  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    metalness: 0.62,
    roughness: 0.26,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    metalness: 0.4,
    roughness: 0.45,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1a2836,
    metalness: 0.7,
    roughness: 0.18,
  });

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

  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a3a });
  for (const x of [-spec.width * 0.32, spec.width * 0.32]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.08), headMat);
    head.position.set(x, 0.48, spec.length * 0.5);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.06), tailMat);
    tail.position.set(x, 0.48, -spec.length * 0.5);
    group.add(tail);
  }

  const glow = new THREE.PointLight(spec.glow, 3.2, 8, 2);
  glow.position.set(0, 0.18, 0);
  group.add(glow);

  const headlight = new THREE.SpotLight(0xfff1d0, 10, 36, 0.48, 0.55, 1.6);
  headlight.position.set(0, 0.55, spec.length * 0.42);
  headlight.target.position.set(0, 0.1, spec.length * 0.42 + 14);
  group.add(headlight);
  group.add(headlight.target);

  return { group, wheels };
}

export function createVehicleState(spec, spawn) {
  return {
    spec,
    x: spawn.x,
    y: spawn.y || 0,
    z: spawn.z,
    yaw: spawn.yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    slip: 0,
    yawRate: 0,
    steerVisual: 0,
  };
}

export function resetVehicle(state, spawn) {
  state.x = spawn.x;
  state.y = spawn.y || 0;
  state.z = spawn.z;
  state.yaw = spawn.yaw;
  state.vx = 0;
  state.vz = 0;
  state.speed = 0;
  state.slip = 0;
  state.yawRate = 0;
}

export function stepVehicle(state, input, dt, world) {
  const spec = state.spec;
  let forwardX = Math.sin(state.yaw);
  let forwardZ = Math.cos(state.yaw);
  let rightX = Math.cos(state.yaw);
  let rightZ = -Math.sin(state.yaw);

  let vLong = state.vx * forwardX + state.vz * forwardZ;
  let vLat = state.vx * rightX + state.vz * rightZ;
  const speedNow = Math.hypot(state.vx, state.vz);

  if (input.throttle) {
    const power = spec.power * (1 - Math.min(Math.max(vLong, 0) / spec.maxSpeed, 1) ** 1.25);
    vLong += power * dt;
  }

  if (input.brake) {
    if (vLong > 0.5) vLong -= spec.brake * dt;
    else vLong -= spec.brake * 0.38 * dt;
  }

  vLong *= Math.exp(-spec.drag * dt);
  vLat *= Math.exp(-0.35 * dt);

  state.vx = forwardX * vLong + rightX * vLat;
  state.vz = forwardZ * vLong + rightZ * vLat;

  const speed = Math.hypot(state.vx, state.vz);
  const speedFactor = clamp(speed / 9, 0, 1.2);
  const slipNow = speed > 1.4 ? wrapAngle(state.yaw - Math.atan2(state.vx, state.vz)) : 0;
  const absSlip = Math.abs(slipNow);
  const sliding = input.handbrake || absSlip > 0.16;
  const inDriftWindow = absSlip >= 0.28 && absSlip <= 0.82;
  const initiatingHb = Boolean(input.handbrake) && absSlip < 0.52 && speed > 6;
  const frontGrip = spec.frontGrip ?? spec.grip * 1.08;
  const rearGrip = spec.rearGrip ?? spec.grip * 0.78;
  const throttleYaw = spec.throttleYaw ?? 0.5;
  const holdAlign = spec.holdAlign ?? 0.45;
  const catchAlign = spec.catchAlign ?? 2.6;
  const noseHold = clamp(frontGrip / Math.max(spec.grip, 0.1), 0.9, 1.22);

  let yawRate = input.steer * spec.steer * speedFactor * noseHold;
  if (sliding) yawRate *= 1.32;
  if (input.handbrake && speed > 7 && absSlip < 0.78) yawRate += input.steer * 0.72;
  if (sliding && input.steer !== 0 && speed > 7) {
    const rearLoose = clamp((frontGrip - rearGrip) / Math.max(frontGrip, 0.1), 0, 0.55);
    yawRate += input.steer * rearLoose * 0.85 * speedFactor;
  }

  const counterSteer = input.steer !== 0 && Math.sign(input.steer) !== Math.sign(slipNow) && absSlip > 0.12;
  if (initiatingHb) {
    const overAngle = Math.max(0, absSlip - 0.86);
    yawRate += -Math.sin(slipNow) * (0.28 + overAngle * 2.4);
  } else {
    let align = counterSteer ? catchAlign : sliding ? 0.82 : 1.7;
    if (!counterSteer && inDriftWindow) align *= holdAlign;
    else if (!counterSteer && absSlip > 0.82) align *= 1.45 + (absSlip - 0.82) * 1.8;
    yawRate += -Math.sin(slipNow) * spec.yawFromSlip * align;
  }

  if (sliding && input.throttle && speed > 6 && absSlip > 0.1) {
    const slipSign = Math.sign(slipNow) || Math.sign(state.yawRate) || Math.sign(input.steer) || 1;
    let hold = throttleYaw * clamp(speed / 14, 0.45, 1.2);
    if (inDriftWindow) hold *= 1.35;
    if (absSlip > 0.82) hold *= Math.max(0.12, 1 - (absSlip - 0.82) * 2.1);
    if (counterSteer) hold *= 0.28;
    yawRate += slipSign * hold;
  }

  yawRate = clamp(yawRate, -2.85, 2.85);
  state.yawRate += (yawRate - state.yawRate) * Math.min(1, 10 * dt);
  state.steerVisual += (input.steer - state.steerVisual) * Math.min(1, 12 * dt);
  state.yaw += state.yawRate * dt;

  forwardX = Math.sin(state.yaw);
  forwardZ = Math.cos(state.yaw);
  rightX = Math.cos(state.yaw);
  rightZ = -Math.sin(state.yaw);
  vLong = state.vx * forwardX + state.vz * forwardZ;
  vLat = state.vx * rightX + state.vz * rightZ;

  const slip = Math.atan2(vLat, Math.max(Math.abs(vLong), 0.2));
  const catchGrip = spec.catchGrip ?? 1.35;
  let grip;
  if (initiatingHb) {
    grip = spec.handbrakeGrip * 0.82;
  } else if (Math.abs(slip) > 0.16 || sliding) {
    grip = rearGrip * 0.4;
    if (input.throttle) grip *= 0.7;
    if (input.handbrake && !initiatingHb) grip *= 0.78;
    if (Math.abs(slip) > 0.82) grip = Math.max(grip, rearGrip * 0.7);
  } else {
    grip = frontGrip * 0.42 + rearGrip * 0.58;
  }
  if (counterSteer) grip *= catchGrip;

  vLat *= Math.exp(-grip * dt);
  const windowScrub = inDriftWindow && input.throttle && !initiatingHb ? 0.7 : 1;
  const hbScrub = initiatingHb ? 0.8 : 1;
  const scrub = Math.abs(Math.sin(slip)) * spec.scrub * hbScrub * windowScrub * dt;
  vLong *= Math.max(0.9, 1 - scrub);

  state.vx = forwardX * vLong + rightX * vLat;
  state.vz = forwardZ * vLong + rightZ * vLat;

  const steps = speed > 18 ? 3 : speed > 8 ? 2 : 1;
  const stepDt = dt / steps;
  let crashed = false;
  let onRoad = true;

  for (let i = 0; i < steps; i += 1) {
    state.x += state.vx * stepDt;
    state.z += state.vz * stepDt;
    const hit = world.constrain(state, input, stepDt);
    crashed = crashed || hit.crashed;
    onRoad = hit.onRoad;
  }

  state.speed = Math.hypot(state.vx, state.vz);
  state.slip = state.speed > 1.5 ? wrapAngle(state.yaw - Math.atan2(state.vx, state.vz)) : 0;

  return { crashed, onRoad };
}

export function syncVehicleMesh(mesh, state, dt) {
  if (!mesh?.group) return;
  mesh.group.position.set(state.x, state.y || 0, state.z);
  mesh.group.rotation.y = state.yaw;
  if (!mesh.wheels?.length) return;
  const spin = state.speed * dt * 2.4;
  for (const wheel of mesh.wheels) {
    const spinNode = wheel.userData.spin || wheel;
    spinNode.rotation.x += spin;
  }
  if (mesh.wheels[0]) mesh.wheels[0].rotation.y = state.steerVisual * 0.45;
  if (mesh.wheels[1]) mesh.wheels[1].rotation.y = state.steerVisual * 0.45;
}
