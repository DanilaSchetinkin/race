import * as THREE from "three";
import { createWheelRig } from "./wheelRig.js";
import { makeBodyPaint, makeGlassPaint } from "./materials.js";
import { addCarLights } from "./carLights.js";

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
  const archR = .366;
  const frontAxle = spec.length * 0.32;
  const rearAxle = -spec.length * 0.32;
  const belt = .77;
  const frontArch = archSweep(axleY, floor, archR);
  const rearArch = archSweep(axleY, floor, archR);

  const shape = new THREE.Shape();
  shape.moveTo(-halfL + 0.1, floor);
  shape.lineTo(-halfL, 0.32);
  shape.lineTo(-halfL + 0.08, 0.48);
  shape.quadraticCurveTo(-halfL + 0.19, 0.745, -halfL + 0.49, belt);
  shape.lineTo(halfL - 0.54, belt - 0.01);
  shape.quadraticCurveTo(halfL - 0.12, 0.69, halfL, 0.4);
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

  const tireGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 36);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  wheel.add(tire);

  const rimGeo = new THREE.CylinderGeometry(0.225, 0.225, 0.27, 36);
  rimGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(rimGeo, tireMat));
  const lip=new THREE.TorusGeometry(.205,.014,6,36);
  lip.rotateY(Math.PI/2);
  for(const sign of [-1,1]){
    const rim=new THREE.Mesh(lip,rimMat);
    rim.position.x=sign*.138;
    wheel.add(rim);
  }
  const spokes=new THREE.InstancedMesh(new THREE.BoxGeometry(.286,.398,.026),rimMat,5);
  for(let i=0;i<5;i++) spokes.setMatrixAt(i,new THREE.Matrix4().makeRotationX(Math.PI*i/5));
  wheel.add(spokes);

  const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.28, 10);
  hubGeo.rotateZ(Math.PI / 2);
  wheel.add(new THREE.Mesh(hubGeo, tireMat));

  return wheel;
}

export function createCarMesh(spec) {
  const group = new THREE.Group();

  const bodyMat = makeBodyPaint(spec.color);
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    metalness: 0.45,
    roughness: 0.42,
  });
  const glassMat = makeGlassPaint();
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

  const bodyWidth = spec.width * 1.01;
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
  spoiler.position.set(0, 0.98, -spec.length * 0.44);
  group.add(spoiler);
  function trim(w,h,d,x,y,z,material=darkMat){
    const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
    part.position.set(x,y,z);
    group.add(part);
  }
  const rear=-spec.length*.5;
  for(const side of [-1,1]){
    trim(.045,.31,.095,side*.48,.85,spoiler.position.z);
    trim(.034,.12,.21,side*spec.width*.35,.98,spoiler.position.z);
    trim(.07,.55,.09,side*spec.width*.328,.858,-.635,bodyMat);
    trim(.41,.14,.08,side*spec.width*.30,.47,rear+.047);
    const pipe=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.17,16),rimMat);
    pipe.rotation.x=Math.PI/2;
    pipe.position.set(side*.59,.19,rear+.043);
    group.add(pipe);
  }
  trim(spec.width*.92,.11,.14,0,.27,rear+.055,bodyMat);
  trim(spec.width*.81,.095,.15,0,.175,rear+.12);
  const plate=document.createElement("canvas");
  plate.width=256;plate.height=100;
  const g=plate.getContext("2d");
  g.fillStyle="#dededf";g.fillRect(0,0,256,100);
  g.fillStyle="#181e2e";g.font="bold 54px Arial";g.textAlign="center";
  g.fillText(spec.id.toUpperCase(),128,70,226);
  const plateMap=new THREE.CanvasTexture(plate);
  plateMap.colorSpace=THREE.SRGBColorSpace;
  trim(.42,.162,.024,0,.37,rear-.01,new THREE.MeshStandardMaterial({map:plateMap}));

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
  const track = spec.width * 0.47;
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

  const front=spec.length*.5;
  trim(spec.width*.58,.117,.052,0,.336,front,darkMat);
  trim(spec.width*.77,.072,.10,0,.212,front,darkMat);
  for(const side of [-1,1]){
    trim(.43,.134,.09,side*spec.width*.30,.502,front-.035,darkMat);
    trim(.045,.065,spec.length*.44,side*spec.width*.52,.184,0,darkMat);
    trim(.03,.034,.157,side*spec.width*.526,.652,-.485,darkMat);
    trim(.045,.42,.05,side*spec.width*.35,.915,-.23,darkMat);
  }
  const tails = addCarLights(group, {...spec,headY:.504,headZ:front+.019});
  return { group, wheels, tails };
}
