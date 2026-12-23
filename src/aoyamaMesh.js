import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createWheelRig } from "./wheelRig.js";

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
  if (kind === "glass") {
    material = new THREE.MeshStandardMaterial({
      color: 0x1a2836,
      metalness: 0.2,
      roughness: 0.12,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
  } else if (kind === "rear-light" || kind === "front-light") {
    const rear = kind === "rear-light";
    material = new THREE.MeshStandardMaterial({
      color: rear ? 0xff2a3a : 0xfff4d2,
      emissive: rear ? 0xff2a3a : 0xfff1c9,
      emissiveIntensity: 0.45,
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
    material = new THREE.MeshStandardMaterial({
      color: 0xc5d0dc,
      metalness: 0.42,
      roughness: 0.34,
    });
  }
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
    const key = mesh.material.uuid;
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
  model.rotation.y = Math.PI;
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
  const loader = new GLTFLoader().setPath(MODEL_PATH);
  const gltf = await loader.loadAsync("aoyama.glb");
  const model = gltf.scene;
  prepareModel(model);
  attachWheelPivots(model);
  mergeStaticMeshes(model);
  return orientAndScale(model);
}

function addCarLights(group) {
  const fill = new THREE.PointLight(0xd7e6ff, 5, 8, 2);
  fill.position.set(0, 1.05, 0);
  group.add(fill);

  const headlight = new THREE.SpotLight(0xfff1d0, 10, 36, 0.48, 0.55, 1.6);
  headlight.position.set(0, 0.55, 1.9);
  headlight.target.position.set(0, 0.1, 16);
  group.add(headlight);
  group.add(headlight.target);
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
    rig.userData.spin.attach(part);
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
  addCarLights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountWheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  return { group, wheels };
}
