import {protectTree,protectResource} from './resourcesV7.js';
import * as THREE from "three";
import { loadModel } from "./loadModel.js";
import { createWheelRig } from "./wheelRig.js";
import { addHeadlightBeams, makeTailReflectionTexture } from "./carLights.js";
import { paintSurface, detailNativeS15Wheels, tireSurface, carbonSurface, rotorSurface, sealSurface, ensureExteriorUV, softenPaintNormals } from "./exteriorDetail.js";
import { coatVehiclePanel, exteriorGlazing, recessedGrille } from "./exteriorV3.js";

const body = new URLSearchParams(location.search).get("body");
export const classicS15 = body === "night";
const road = !classicS15 && body !== "moon";
export const S15_URL = `${import.meta.env.BASE_URL}models/s15/s15-${road ? "road" : classicS15 ? "night" : "moon"}.glb`;
const size = road ? {width:1.75, length:4.445, height:1.285} : {width:2.18, length:4.88, height:1.25};
const WHEEL_SETS = ["wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"]
  .map((pivot, index) => ({ pivot, steer: index < 2 }));
let templatePromise;

async function buildTemplate() {
  const { scene } = await loadModel(S15_URL);
  const spec={id:"s15",...size,finish:classicS15?"night":"moon"};
  scene.updateMatrixWorld(true);
  scene.traverse((node) => {
    if (!node.isMesh) return;
    let mat = node.material;
    const exterior = !/^(Cockpit|Driver_|Interior)/i.test(node.name);
    if(exterior) {
      const name=mat.name;
      if (/^(Forged titanium|Gold Rim)$/.test(name)) mat.userData.rimPaint=true;
      if (name === "Moonstone" || name === "Obsidian pearl" || name === "Graphite" && !node.name.startsWith("wheel_")) {
        softenPaintNormals(node);ensureExteriorUV(node);
        mat=node.material=paintSurface(mat,false,"s15");
        coatVehiclePanel(node,scene,spec);mat=node.material;
      } else if (/^(Intake shadow|Recess)$/.test(name)) {
        mat=node.material=recessedGrille(mat.clone());
      } else if (name === "Polished edge") {
        mat=node.material=mat.clone();mat.metalness=.87;mat.roughness=.21;mat.envMapIntensity=.92;
      } else if (name === "Smoke glass") {
        mat=exteriorGlazing(node,.43);
      } else if(/^(Tyre|Tire Rubber)$/.test(name)) {
        ensureExteriorUV(node,'tyre');mat=node.material=tireSurface(mat.clone(),false,"s15");
      } else if(/^(Rotor|Brake Rotor)$/.test(name)) {
        ensureExteriorUV(node,'rotor');mat=node.material=rotorSurface(mat.clone(),"s15");
      } else if(/^(Carbon|Carbon satin)$/.test(name)) {
        ensureExteriorUV(node);mat=node.material=carbonSurface(mat.clone());
      } else if(/^(Optical cover|Cherry lens|Optic ruby|Refractor)$/.test(name)) {
        const lens=new THREE.MeshPhysicalMaterial();
        THREE.MeshStandardMaterial.prototype.copy.call(lens,mat);
        lens.clearcoat=.52;lens.clearcoatRoughness=.12;lens.roughness=.17;
        lens.metalness=name==="Refractor"?.78:.04;
        lens.ior=1.51;lens.envMapIntensity=1.03;
        if(name==="Optical cover") {lens.transparent=true;lens.opacity=.16;lens.depthWrite=false;lens.color.setHex(0x6d8294);}
        mat=node.material=lens;
      } else if(/^(Window seals|Rubber seal)$/.test(name)) {
        mat=node.material=sealSurface(mat.clone());
      }
    }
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
      node.material.emissiveIntensity = name === "Tail Light Red" ? 1.05 : 2.45;
      if(name==="LED White") node.material.userData.lowBeamLens=true;
      if (name === "Tail Light Red") tails.push(node.material);
    }
  });
  group.userData.tails = tails;

  const glow = new THREE.PointLight(0xe8f1ff, 0.16, 3.2, 2);
  glow.position.set(0, 0.22, 0);
  group.add(glow);

  const {length, width} = size;
  addHeadlightBeams(group, { id: "s15", length, width, headY: .56 });

  const mat = new THREE.MeshBasicMaterial({
    map: makeTailReflectionTexture(), blending: THREE.AdditiveBlending,
    transparent: true, opacity: .16, depthWrite: false,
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
  const template = protectTree(await templatePromise);
  const visual = template.clone(true);
  const group = new THREE.Group();
  group.add(visual);
  addS15Lights(group);
  group.updateMatrixWorld(true);

  const wheels = WHEEL_SETS
    .map((set) => mountWheelRig(group, visual, set.pivot, set.steer))
    .filter(Boolean);
  detailNativeS15Wheels(wheels);
  // Road has exterior seats but no instrument rig. installInterior supplies
  // the same animated driver view used by the other imported cars.
  if (road) return { group, wheels, tails: group.userData.tails, exhaustOutlets: [[-.073,.073], .292, -2.29, .45] };
  const glass = visual.getObjectByName("Greenhouse_Smoke_glass");
  if (glass) {
    const source=glass.material, material=source.clone();
    material.onBeforeCompile=source.onBeforeCompile;
    material.customProgramCacheKey=source.customProgramCacheKey;
    glass.material=material;
  }
  function setInterior(active) {
    if (glass) glass.material.opacity = active ? .095 : glass.material.userData.exteriorOpacity ?? .43;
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
