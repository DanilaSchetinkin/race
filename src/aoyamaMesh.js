import * as THREE from "three";
import { loadModel } from "./loadModel.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createWheelRig } from "./wheelRig.js";
import { fitWheels, lacquer } from "./finishes.js";
import { addCarLights as addSharedCarLights } from "./carLights.js";

const MODEL_PATH = `${import.meta.env.BASE_URL}models/aoyama/`;
const TARGET_LENGTH = 4.58;

const WHEEL_SETS = [
  { pivot: "wheel_fl", part: "Tire_2", steer: true },
  { pivot: "wheel_fr", part: "Tire", steer: true },
  { pivot: "wheel_rl", part: "Tire_3", steer: false },
  { pivot: "wheel_rr", part: "Tire_1", steer: false },
];

let templatePromise = null;
const paintCache = new Map();

function paintKind(name) {
  const key = String(name || "").toLowerCase();
  if (/^mesh(738|739|740|741)_|^mesh_3[6-9]$|^(left|right)_light$/.test(key)) return "rear-light";
  if (/^light_part|^mesh_2[56]$/.test(key)) return "body";
  if (/^brake(_[0-9])?$/.test(key)) return "caliper";
  if (/^disc|^brake_disc|^inner_part/.test(key)) return "alloy";
  if (key.startsWith("window")) return "glass";
  if (key.includes("light") || key.includes("break")) {
    return key.includes("break") || key.includes("rear") ? "rear-light" : "front-light";
  }
  if (key.startsWith("tire")) return "tire";
  return "body";
}

function paintFor(name) {
  const kind = paintKind(name);
  if (paintCache.has(kind)) return paintCache.get(kind);
  let material;
  if (kind==="alloy" || kind==="caliper") {
    material = new THREE.MeshStandardMaterial({color:kind==="alloy"?0x888f9a:0xbf1824, metalness:.7,roughness:.29});
  } else if (kind === "glass") {
    material = new THREE.MeshStandardMaterial({
      color: 0x142031,
      metalness: 0.08,
      roughness: 0.1,
      transparent: true,
      opacity: .91,
      depthWrite: false,
    });
  } else if (kind === "rear-light" || kind === "front-light") {
    const rear = kind === "rear-light";
    material = new THREE.MeshStandardMaterial({
      color: rear ? 0x690312 : 0x889cad,
      emissive: rear ? 0xff0614 : 0xb5dcff,
      emissiveIntensity: 0.62,
      metalness: 0.15,
      roughness: 0.28,
    });
  } else if (kind === "tire") {
    material = new THREE.MeshStandardMaterial({
      color: 0x111318,
      metalness: 0.18,
      roughness: 0.72,
    });
  } else {
    material = new THREE.MeshPhysicalMaterial({
      color: 0x627997,
      metalness: 0.5,
      roughness: 0.24,
      clearcoat: 0.4,
      clearcoatRoughness: 0.18,
    });
  }
  if(kind==="glass") material=lacquer(material,true);
  if(kind==="body") material.clearcoat=.95;
  material.name = kind;
  paintCache.set(kind, material);
  return material;
}

function prepareModel(root) {
  const rovina = root.getObjectByName("Rovina");
  if (rovina) rovina.parent.remove(rovina);

  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    node.material = paintFor(node.name);
  });
}

function attachWheelPivots(model) {
  const pivots = [];
  for (const set of WHEEL_SETS) {
    const part = model.getObjectByName(set.part);
    if (!part) continue;
    const box = new THREE.Box3().setFromObject(part);
    const center = box.getCenter(new THREE.Vector3());
    const pivot = new THREE.Group();
    pivot.name = set.pivot;
    pivot.position.copy(center);
    model.add(pivot);
    part.parent.remove(part);
    part.position.sub(center);
    pivot.add(part);
    const parts=[];
    model.traverse(o=>{
      if(!o.isMesh || !/^(Disc|Brake|Inner_part)/.test(o.name)) return;
      const p=new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
      if(p.distanceTo(center)<box.getSize(new THREE.Vector3()).length()*.32) parts.push(o);
    });
    for(const o of parts) pivot.attach(o);
    pivots.push(pivot);
  }
  return pivots;
}

function mergeStaticMeshes(root) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  const meshes = [];
  root.traverse((node) => {
    if (!node.isMesh) return;
    if (node.parent?.name?.startsWith("wheel_")) return;
    meshes.push(node);
  });

  for (const mesh of meshes) {
    // Some body panels have UVs and others don't. Only merge compatible buffers.
    const attributes = Object.keys(mesh.geometry.attributes).sort().join(",");
    const key = [mesh.material.uuid, Boolean(mesh.geometry.index), attributes].join(":");
    if (!buckets.has(key)) buckets.set(key, { material: mesh.material, geos: [], meshes: [] });
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld));
    buckets.get(key).geos.push(geometry);
    buckets.get(key).meshes.push(mesh);
  }

  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geos, false);
    for (const geometry of bucket.geos) geometry.dispose();
    if (!merged) continue;
    for (const mesh of bucket.meshes) {
      mesh.parent.remove(mesh);
      mesh.geometry.dispose();
    }
    const combined = new THREE.Mesh(merged, bucket.material);
    combined.castShadow = true;
    combined.receiveShadow = true;
    root.add(combined);
  }
}

function orientAndScale(model) {
  const holder = new THREE.Group();
  model.rotation.y = Math.PI - .05;
  holder.add(model);
  holder.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const scale = TARGET_LENGTH / Math.max(size.z, 0.001);
  holder.scale.setScalar(scale);
  holder.updateMatrixWorld(true);

  const scaled = new THREE.Box3().setFromObject(holder);
  const center = scaled.getCenter(new THREE.Vector3());
  holder.position.x -= center.x;
  holder.position.z -= center.z;
  holder.position.y -= scaled.min.y;
  holder.updateMatrixWorld(true);
  return holder;
}

async function buildTemplate() {
  const gltf = await loadModel(MODEL_PATH + "aoyama.glb");
  const model = gltf.scene;
  prepareModel(model);
  attachWheelPivots(model);
  mergeStaticMeshes(model);
  return orientAndScale(model);
}

function addAoyamaLights(group) {
  const tails = addSharedCarLights(group, { length: 4.58, width: 2.1, glow: 0x9ecbff, headY: 0.56, tailY: 0.62 }, true);
  group.traverse(o=>{if(o.material?.name==="rear-light"){o.material=o.material.clone();tails.push(o.material)}});
  group.userData.tails = tails;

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
    (part.material?.name==="caliper" ? rig : rig.userData.spin).attach(part);
  }
  pivot.parent.remove(pivot);
  return rig;
}

export async function loadAoyamaMesh() {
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
  addAoyamaLights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountWheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  fitWheels(wheels,"aoyama");
  return { group, wheels, tails: group.userData.tails };
}
