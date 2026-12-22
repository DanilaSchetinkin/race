import * as THREE from "three";
import { createWheelRig } from "./wheelRig.js";

function orientExtrusion(geometry, depth) {
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateY(-Math.PI / 2);
}

function archSweep(axleY, floor, radius) {
  const dy = floor - axleY;
  const dx = Math.sqrt(Math.max(radius * radius - dy * dy, 0.0001));
  let start = Math.atan2(dy, dx);
  let end = Math.atan2(dy, -dx);
  if (end < start) end += Math.PI * 2;
  return { start, end, dx };
}

function extrudeShape(shape, depth, extras = {}) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 12,
    steps: 1,
    ...extras,
  });
  orientExtrusion(geometry, depth);
  return geometry;
}

function lowerBodyShape(spec) {
  const halfL = spec.length * 0.5;
  const floor = 0.18;
  const axleY = 0.32;
  const archR = 0.4;
  const frontAxle = spec.length * 0.32;
  const rearAxle = -spec.length * 0.32;
  const belt = 0.62;
  const frontArch = archSweep(axleY, floor, archR);
  const rearArch = archSweep(axleY, floor, archR);

  const shape = new THREE.Shape();
  shape.moveTo(-halfL + 0.1, floor);
  shape.lineTo(-halfL, 0.32);
  shape.lineTo(-halfL + 0.08, 0.48);
  shape.quadraticCurveTo(-halfL + 0.28, 0.56, -halfL + 0.55, belt);
  shape.lineTo(halfL - 0.72, belt + 0.02);
  shape.quadraticCurveTo(halfL - 0.28, 0.58, halfL, 0.4);
  shape.lineTo(halfL, floor);
  shape.lineTo(frontAxle + frontArch.dx, floor);
  shape.absarc(frontAxle, axleY, archR, frontArch.start, frontArch.end, false);
  shape.lineTo(rearAxle + rearArch.dx, floor);
  shape.absarc(rearAxle, axleY, archR, rearArch.start, rearArch.end, false);
  shape.lineTo(-halfL + 0.1, floor);
  return shape;
}

function greenhouseShape(spec) {
  const roof = spec.height;
  const shape = new THREE.Shape();
  shape.moveTo(-0.72, 0.6);
  shape.lineTo(-0.58, roof - 0.12);
  shape.quadraticCurveTo(-0.22, roof, 0.18, roof);
  shape.quadraticCurveTo(0.62, roof - 0.04, 1.02, 0.7);
  shape.lineTo(0.92, 0.6);
  shape.closePath();
  return shape;
}

function makeWheel(tireMat, rimMat) {
  const wheel = new THREE.Group();

  const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  const rimGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.27, 16);
  rimGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(rimGeo, rimMat));

  const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 10);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, tireMat));

  return wheel;
}

export function createCarMesh(spec) {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: spec.color,
    metalness: 0.72,
    roughness: 0.22,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    metalness: 0.45,
    roughness: 0.42,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    metalness: 0.85,
    roughness: 0.1,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xc5ced8,
    metalness: 0.88,
    roughness: 0.18,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.glow,
    metalness: 0.3,
    roughness: 0.28,
    emissive: spec.glow,
    emissiveIntensity: 0.4,
  });

  const bodyWidth = spec.width * 0.9;
  const body = new THREE.Mesh(extrudeShape(lowerBodyShape(spec), bodyWidth), bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(
    extrudeShape(greenhouseShape(spec), spec.width * 0.68, {
      bevelThickness: 0.018,
      bevelSize: 0.014,
    }),
    glassMat,
  );
  cabin.castShadow = true;
  group.add(cabin);

  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.62, 0.04, 0.72),
    bodyMat,
  );
  roofCap.position.set(0, spec.height - 0.02, -0.08);
  group.add(roofCap);

  const splitter = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.82, 0.05, 0.16),
    darkMat,
  );
  splitter.position.set(0, 0.15, spec.length * 0.48);
  group.add(splitter);

  const spoiler = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.7, 0.035, 0.14),
    darkMat,
  );
  spoiler.position.set(0, 0.66, -spec.length * 0.44);
  group.add(spoiler);

  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(spec.width * 0.92, 0.02, spec.length * 0.5),
    accentMat,
  );
  stripe.position.set(0, 0.28, 0.02);
  group.add(stripe);

  for (const x of [-spec.width * 0.47, spec.width * 0.47]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.14), bodyMat);
    mirror.position.set(x, 0.74, 0.38);
    group.add(mirror);
  }

  const wheels = [];
  const track = spec.width * 0.5;
  const wheelOffsets = [
    [-track, 0.32, spec.length * 0.32],
    [track, 0.32, spec.length * 0.32],
    [-track, 0.32, -spec.length * 0.32],
    [track, 0.32, -spec.length * 0.32],
  ];
  for (const [index, [x, y, z]] of wheelOffsets.entries()) {
    const rig = createWheelRig(index < 2);
    rig.position.set(x, y, z);
    rig.userData.spin.add(makeWheel(darkMat, rimMat));
    group.add(rig);
    wheels.push(rig);
  }

  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a3a });
  for (const x of [-spec.width * 0.3, spec.width * 0.3]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.06), headMat);
    head.position.set(x, 0.46, spec.length * 0.5);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), tailMat);
    tail.position.set(x, 0.5, -spec.length * 0.5);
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
