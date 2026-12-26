import * as THREE from "three";
import { loadModel } from "./loadModel.js";
import { createWheelRig } from "./wheelRig.js";

export const classicS15 = new URLSearchParams(location.search).get("body") === "night";
export const S15_URL = `${import.meta.env.BASE_URL}models/s15/s15-${classicS15 ? "night" : "moon"}.glb`;
const WHEEL_SETS = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"]
  .map((pivot, index) => ({ pivot, steer: index < 2 }));
let templatePromise;

async function buildTemplate() {
  const { scene } = await loadModel(S15_URL);
  scene.traverse((node) => {
    if (!node.isMesh) return;
    const mat = node.material;
    node.castShadow = !mat.transparent;
    node.receiveShadow = true;
    if (mat.transparent) {
      mat.depthWrite = false;
      if (mat.name === "Smoke glass") {
        node.renderOrder = 3;
      } else {
        node.renderOrder = 2;
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -4;
        if (mat.map) mat.map.anisotropy = 4;
      }
    }
  });
  return scene;
}
function addS15Lights(group) {
  const tails = [];
  group.traverse((node) => {
    if (!node.isMesh) return;
    // Blender appends numeric suffixes when a material name already exists.
    const name = (node.material?.name || "").replace(/\.\d+$/, "");
    if (name === "Tail Light Red" || name === "LED White") {
      node.material = node.material.clone();
      node.material.emissiveIntensity = name === "Tail Light Red" ? 1.8 : 3.8;
      if (name === "Tail Light Red") tails.push(node.material);
    }
  });
  group.userData.tails = tails;

  const glow = new THREE.PointLight(0xe8f1ff, 0.45, 4, 2);
  glow.position.set(0, 0.22, 0);
  group.add(glow);

  const length = 4.88;
  const width = 2.18;
  const headlight = new THREE.SpotLight(0xfff1d0, 64, 32, 0.46, 0.68, 1.65);
  headlight.position.set(0, 0.56, length * 0.51);
  headlight.target.position.set(0, 0.02, length * 0.42 + 11);
  headlight.userData.headlight = true;
  headlight.userData.baseIntensity = 64;
  group.add(headlight);
  group.add(headlight.target);

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  grad.addColorStop(0, "#ff3319");
  grad.addColorStop(0.4, "#ec001884");
  grad.addColorStop(1, "#e6000000");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const mat = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas),
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  for (const side of [-1, 1]) {
    const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 2.7), mat);
    streak.rotation.x = -Math.PI / 2;
    streak.position.set(side * width * 0.3, 0.075, -length * 0.5 - 0.76);
    streak.userData.ground = true;
    group.add(streak);
  }
  group.userData.brakeReflection = mat;
}

function mountWheelRig(group, visual, name, steer) {
  const pivot = visual.getObjectByName(name);
  if (!pivot) return null;

  group.updateMatrixWorld(true);
  const rig = createWheelRig(steer);
  rig.position.copy(group.worldToLocal(pivot.getWorldPosition(new THREE.Vector3())));
  group.add(rig);
  rig.updateMatrixWorld(true);

  for (const part of [...pivot.children]) {
    (part.material?.name === "Caliper" ? rig : rig.userData.spin).attach(part);
  }
  pivot.parent.remove(pivot);
  return rig;
}

export async function loadS15Mesh() {
  if (!templatePromise) {
    templatePromise = buildTemplate().catch((error) => {
      templatePromise = null;
      throw error;
    });
  }
  const template = await templatePromise;
  const visual = template.clone(true);
  const group = new THREE.Group();
  group.add(visual);
  addS15Lights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountWheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  const glass = visual.getObjectByName("Greenhouse_Smoke_glass");
  if (glass) glass.material = glass.material.clone();
  function setInterior(active) {
    if (glass) glass.material.opacity = active ? .095 : classicS15 ? .74 : .78;
  }
  return { group, wheels, tails: group.userData.tails, updateCockpit: bindCockpit(visual), setInterior };
}

export function bindCockpit(visual) {
  const bind = (name, axis) => {
    const node = visual.getObjectByName("Driver_" + name);
    const rest = node.quaternion.clone();
    return angle => { node.quaternion.copy(rest); node.rotateOnAxis(axis, angle); };
  };
  const wheel = bind("Steering", new THREE.Vector3(1, .39, 0).normalize());
  const rpm = bind("Tach", new THREE.Vector3(1, 0, 0));
  const speed = bind("Speed", new THREE.Vector3(1, 0, 0));
  // The GLB dial markings run from -2.37 to +2.37 around local X.
  const angle = fraction => -2.37 + 4.74 * THREE.MathUtils.clamp(fraction, 0, 1);
  function updateCockpit(state) {
    wheel((state.wheelAngle ?? (state.steerVisual || 0) * .45) * 7.5);
    rpm(angle(Math.round((state.rpm || 0) / 50) * 50 / 9000));
    speed(angle(Math.round(Math.abs(state.speed || 0) * 3.6) / 240));
  }
  updateCockpit({});
  return updateCockpit;
}
