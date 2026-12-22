import * as THREE from "three";
import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { createWheelRig } from "./wheelRig.js";

const MODEL_PATH = `${import.meta.env.BASE_URL}models/rx7/`;
const WHEELBASE_UNITS = 305.3;
const TARGET_WHEELBASE = 2.425;

const WHEEL_SETS = [
  { pivot: "wheel_fl", parts: ["wheel02", "xlae02"], steer: true },
  { pivot: "wheel_fr", parts: ["wheel01", "xlae01"], steer: true },
  { pivot: "wheel_rl", parts: ["wheel03", "xlae03"], steer: false },
  { pivot: "wheel_rr", parts: ["wheel04", "xlae04"], steer: false },
];

const COLOR_MAPS = ["map", "emissiveMap"];
const DATA_MAPS = ["alphaMap", "aoMap", "bumpMap", "displacementMap", "metalnessMap", "normalMap", "roughnessMap", "specularMap"];

let templatePromise = null;

function findNamed(root, name) {
  let found = null;
  root.traverse((node) => {
    if (!found && node.name === name) found = node;
  });
  return found;
}

function materialKey(material) {
  return String(material?.name || "").toLowerCase();
}

function isGlassName(name) {
  return (
    name.includes("glass") ||
    name.includes("glss") ||
    name === "material__144" ||
    name.startsWith("veilside_white")
  );
}

function classifyMaterial(name) {
  if (isGlassName(name)) return "glass";
  if (name.startsWith("light_color")) return "paint";
  if (name.startsWith("dark_paint") || name === "material__77" || name.startsWith("matte__ff") || name.startsWith("bottom")) {
    return "carbon";
  }
  if (name.includes("chrome") || name.includes("mirror")) return "chrome";
  if (name.includes("plastic") || name === "cf" || name === "matte" || name === "matte0" || name === "matte3") {
    return "plastic";
  }
  if (name.includes("hdlight") || name.includes("brake") || name.includes("vehiclelight")) return "lamp";
  return "default";
}

function forceTextureColorSpace(material) {
  for (const key of COLOR_MAPS) {
    const texture = material[key];
    if (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
    }
  }
  for (const key of DATA_MAPS) {
    const texture = material[key];
    if (texture) {
      texture.colorSpace = THREE.NoColorSpace;
      texture.needsUpdate = true;
    }
  }
}

function standardFromSource(source) {
  const name = materialKey(source);
  const kind = classifyMaterial(name);
  const params = {
    name: source.name,
    color: source.color ? source.color.clone() : new THREE.Color(0xffffff),
    map: source.map || null,
    emissive: source.emissive ? source.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: source.emissiveMap || null,
    emissiveIntensity: source.emissiveIntensity ?? 1,
    transparent: Boolean(source.transparent),
    opacity: source.opacity ?? 1,
    alphaMap: source.alphaMap || null,
    bumpMap: source.bumpMap || null,
    bumpScale: source.bumpScale ?? 1,
    normalMap: source.normalMap || null,
    side: THREE.DoubleSide,
  };

  if (name.startsWith("wireframe_")) {
    params.color.setRGB(0.08, 0.1, 0.14, THREE.SRGBColorSpace);
    params.metalness = 0.18;
    params.roughness = 0.62;
  } else if (kind === "paint") {
    params.metalness = 0.58;
    params.roughness = 0.26;
    params.color.setRGB(0.93, 0.5, 0.09, THREE.SRGBColorSpace);
  } else if (kind === "carbon") {
    params.metalness = 0.32;
    params.roughness = 0.48;
    if (!params.map) params.color.setRGB(0.045, 0.045, 0.05, THREE.SRGBColorSpace);
  } else if (kind === "chrome") {
    params.metalness = 0.94;
    params.roughness = 0.14;
  } else if (kind === "plastic") {
    params.metalness = 0.12;
    params.roughness = 0.58;
  } else if (kind === "lamp") {
    params.metalness = 0.2;
    params.roughness = 0.28;
    params.emissive.copy(params.color);
    params.emissiveIntensity = 0.35;
  } else if (kind === "glass") {
    params.metalness = 0.08;
    params.roughness = 0.08;
    params.transparent = true;
    params.opacity = name.startsWith("glass") ? 0.26 : name === "hl_glss" ? 0.34 : 0.32;
    params.depthWrite = false;
    params.color.setRGB(0.18, 0.22, 0.26, THREE.SRGBColorSpace);
    if (name === "hl_glss") params.color.setRGB(0.28, 0.3, 0.34, THREE.SRGBColorSpace);
    if (name.startsWith("veilside_white")) params.color.setRGB(0.14, 0.16, 0.2, THREE.SRGBColorSpace);
  } else {
    const shininess = source.shininess ?? 30;
    params.metalness = source.map ? 0.18 : 0.28;
    params.roughness = THREE.MathUtils.clamp(1 - Math.sqrt(shininess / 140), 0.22, 0.72);
  }

  if (params.map && kind !== "glass") {
    const { r, g, b } = params.color;
    if (r + g + b < 0.08) params.color.setRGB(1, 1, 1);
  }

  const material = new THREE.MeshStandardMaterial(params);
  forceTextureColorSpace(material);
  material.needsUpdate = true;
  return material;
}

function convertMaterial(material, cache) {
  if (!material) return material;
  if (cache.has(material)) return cache.get(material);
  const next = material.isMeshStandardMaterial ? material : standardFromSource(material);
  forceTextureColorSpace(next);
  next.side = THREE.DoubleSide;
  next.needsUpdate = true;
  cache.set(material, next);
  return next;
}

function prepareMaterials(root) {
  const cache = new Map();
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (Array.isArray(node.material)) {
      node.material = node.material.map((material) => convertMaterial(material, cache));
    } else {
      node.material = convertMaterial(node.material, cache);
    }
  });
}

function attachWheelPivots(model) {
  const pivots = [];
  for (const set of WHEEL_SETS) {
    const parts = set.parts.map((name) => findNamed(model, name)).filter(Boolean);
    if (!parts.length) continue;

    const box = new THREE.Box3();
    for (const part of parts) box.expandByObject(part);
    const center = box.getCenter(new THREE.Vector3());

    const pivot = new THREE.Group();
    pivot.name = set.pivot;
    pivot.position.copy(center);
    model.add(pivot);

    for (const part of parts) {
      model.remove(part);
      part.position.sub(center);
      pivot.add(part);
    }
    pivots.push(pivot);
  }
  return pivots;
}

function orientAndScale(model) {
  const holder = new THREE.Group();
  model.rotation.x = -Math.PI / 2;
  holder.add(model);
  holder.rotation.y = Math.PI;
  holder.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const scale = TARGET_WHEELBASE / WHEELBASE_UNITS;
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
  const mtlLoader = new MTLLoader().setPath(MODEL_PATH);
  const materials = await mtlLoader.loadAsync("rx7.mtl");
  materials.preload();

  const objLoader = new OBJLoader().setPath(MODEL_PATH);
  objLoader.setMaterials(materials);
  const model = await objLoader.loadAsync("rx7.obj");
  prepareMaterials(model);
  const pivots = attachWheelPivots(model);
  const holder = orientAndScale(model);
  holder.userData.wheelNames = pivots.map((pivot) => pivot.name);
  return holder;
}

function addRx7Lights(group) {
  const length = 4.42;
  const width = 1.98;
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4d2 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a3a });
  for (const x of [-width * 0.3, width * 0.3]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.06), headMat);
    head.position.set(x, 0.58, 1.82);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.05), tailMat);
    tail.position.set(x, 0.76, -2.03);
    group.add(tail);
  }

  const fill = new THREE.PointLight(0xffe2b8, 6, 8, 2);
  fill.position.set(0, 1.1, 0);
  group.add(fill);

  const headlight = new THREE.SpotLight(0xfff1d0, 10, 36, 0.48, 0.55, 1.6);
  headlight.position.set(0, 0.55, length * 0.42);
  headlight.target.position.set(0, 0.1, length * 0.42 + 14);
  group.add(headlight);
  group.add(headlight.target);
}

function mountRx7WheelRig(group, visual, name, steer) {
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

export async function loadRx7Mesh() {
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
  addRx7Lights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountRx7WheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  return { group, wheels };
}
