import {protectTree,protectResource} from './resourcesV7.js';
import * as THREE from "three";
import { loadModel } from "./loadModel.js";
import { createWheelRig } from "./wheelRig.js";
import { addCarLights } from "./carLights.js";
import { paintSurface, carbonSurface, tireSurface, ensureExteriorUV } from "./exteriorDetail.js";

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
    params.metalness = 0.55;
    params.roughness = 0.22;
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
    params.emissiveIntensity = name.includes("tail") || name.includes("brake") ? 0.7 : 0.55;
  } else if (kind === "glass") {
    params.metalness = 0.06;
    params.roughness = 0.07;
    params.transparent = true;
    params.opacity = name.startsWith("glass") ? 0.34 : name === "hl_glss" ? 0.4 : 0.38;
    params.depthWrite = false;
    params.color.setRGB(0.32, 0.4, 0.46, THREE.SRGBColorSpace);
    if (name === "hl_glss") params.color.setRGB(0.42, 0.46, 0.5, THREE.SRGBColorSpace);
    if (name.startsWith("veilside_white")) params.color.setRGB(0.28, 0.32, 0.36, THREE.SRGBColorSpace);
  } else {
    const shininess = source.shininess ?? 30;
    params.metalness = source.map ? 0.18 : 0.28;
    params.roughness = THREE.MathUtils.clamp(1 - Math.sqrt(shininess / 140), 0.22, 0.72);
  }

  if (params.map && kind !== "glass") {
    const { r, g, b } = params.color;
    if (r + g + b < 0.08) params.color.setRGB(1, 1, 1);
  }

  let material = new THREE.MeshStandardMaterial(params);
  if(kind==="paint") material=paintSurface(material,false,"rx7");
  if(kind==="carbon") carbonSurface(material);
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
      if(node.material.bumpMap)ensureExteriorUV(node);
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
      part.parent.remove(part);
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
  const gltf = await loadModel(MODEL_PATH + "rx7.glb");
  const model = gltf.scene;
  prepareMaterials(model);
  const pivots = attachWheelPivots(model);
  const holder = orientAndScale(model);
  holder.userData.wheelNames = pivots.map((pivot) => pivot.name);
  return holder;
}

function addRx7Lights(group) {
  const tails = addCarLights(group, { id: "rx7", length: 4.42, width: 1.98, glow: 0xffb347, headY: 0.58, tailY: 0.76 }, true);
  group.traverse(o=>{
    if(!o.isMesh)return;
    const name=o.material.name;
    if(name==="rx7_kit00_brake01" || name==="glass0" || name==="chrome_lake__sp01"){
      o.material=new THREE.MeshStandardMaterial({color:0x870415,emissive:0xff0818,emissiveIntensity:.65,roughness:.22,side:THREE.DoubleSide});
      tails.push(o.material);
    } else if(name.startsWith("hdlightbulbs") || name==="glass"){
      o.material=new THREE.MeshStandardMaterial({color:0xd9edff,emissive:0x9acfff,emissiveIntensity:1.55});
    } else if(name==="HL_glss"){
      o.material=o.material.clone();
      Object.assign(o.material,{transparent:true,opacity:.32,depthWrite:false});
    } else if(name.startsWith("window_glass")){
      o.material=o.material.clone();
      o.material.color.setHex(0x182338);
      o.material.opacity=.85;
    }
  });
  for(const side of [-1,1]){
    for (const [x,z] of [[.5,1.885],[.61,1.856],[.708,1.805]]) {
      const ring=new THREE.Mesh(new THREE.TorusGeometry(.031,.005,6,28),
        new THREE.MeshStandardMaterial({emissive:0xd9eeff,emissiveIntensity:1.55}));
      ring.position.set(x*side,.59,z);
      ring.rotation.y=side*(x-.36)*1.6;
      group.add(ring);
    }
  }
  group.userData.tails = tails;
  const fill = new THREE.PointLight(0xffe2b8, 0.12, 5, 2);
  fill.position.set(0, 1.9, 0.22);
  group.add(fill);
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
  const template = protectTree(await templatePromise);
  const visual = template.clone(true);
  const group = new THREE.Group();
  group.add(visual);
  addRx7Lights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountRx7WheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  return { group, wheels, tails: group.userData.tails };
}
