import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createWheelRig } from "./wheelRig.js";

const MODEL_PATH = `${import.meta.env.BASE_URL}models/s15/`;
const MODEL_FILE = "s15-game.glb";
const BODY_NAME = "S15_body";
const TARGET_LENGTH = 4.88;

const WHEEL_SETS = [
  { pivot: "wheel_fl", prefix: "Front 1 ", steer: true },
  { pivot: "wheel_fr", prefix: "Front -1 ", steer: true },
  { pivot: "wheel_rl", prefix: "Rear 1 ", steer: false },
  { pivot: "wheel_rr", prefix: "Rear -1 ", steer: false },
];

// Model space: length along X with the nose at -X, width along Z, up along Y.
const WHEEL_HUBS = [
  { prefix: "Front 1 ", x: -0.535, z: -0.35 },
  { prefix: "Front -1 ", x: -0.535, z: 0.35 },
  { prefix: "Rear 1 ", x: 0.554, z: -0.345 },
  { prefix: "Rear -1 ", x: 0.554, z: 0.345 },
];
const HUB_Y = -0.121;
const TIRE_RADIUS = 0.138;
const TIRE_WIDTH = 0.13;
const RIM_RADIUS = 0.098;

const SIDE = { pos: [0, 0, 0], neg: [0, Math.PI, 0] };
const FRONT = [0, -Math.PI / 2, 0];
const REAR = [0, Math.PI / 2, 0];

let templatePromise = null;

function prepareModel(root) {
  root.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (!node.geometry.attributes.normal) node.geometry.computeVertexNormals();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material) continue;
      material.side = THREE.DoubleSide;
      if (material.transparent || material.opacity < 1) {
        material.transparent = true;
        material.depthWrite = false;
      }
      if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
      if (node.geometry.attributes.color) material.vertexColors = true;
      material.needsUpdate = true;
    }
  });
}

function collectPrefixed(root, prefix) {
  const parts = [];
  root.traverse((node) => {
    if (node.isMesh && node.name.startsWith(prefix)) parts.push(node);
  });
  return parts;
}

function attachWheelPivots(model) {
  const pivots = [];
  for (const set of WHEEL_SETS) {
    const parts = collectPrefixed(model, set.prefix);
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

function paintBody(body) {
  body.material = new THREE.MeshPhysicalMaterial({
    name: "S15 Paint",
    vertexColors: true,
    metalness: 0.45,
    roughness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    side: THREE.DoubleSide,
  });
}

function axleAligned(geometry, z = 0) {
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, z);
  return geometry;
}

function wheelGeometries() {
  const half = TIRE_WIDTH / 2;
  const profile = [
    [RIM_RADIUS, -half],
    [TIRE_RADIUS - 0.009, -half],
    [TIRE_RADIUS, -half + 0.015],
    [TIRE_RADIUS, half - 0.015],
    [TIRE_RADIUS - 0.009, half],
    [RIM_RADIUS, half],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tire = new THREE.LatheGeometry(profile, 40).rotateX(Math.PI / 2);

  const spokes = [];
  for (let i = 0; i < 10; i++) {
    const spoke = new THREE.BoxGeometry(0.011, RIM_RADIUS * 0.78, 0.01);
    spoke.translate(0, 0.022 + RIM_RADIUS * 0.39, 0);
    spoke.rotateZ((i / 10) * Math.PI * 2);
    spoke.translate(0, 0, half - 0.02);
    spokes.push(spoke);
  }
  const gold = mergeGeometries([
    axleAligned(new THREE.CylinderGeometry(RIM_RADIUS, RIM_RADIUS, TIRE_WIDTH * 0.92, 32, 1, true)),
    axleAligned(new THREE.CylinderGeometry(0.024, 0.03, 0.022, 16), half - 0.018),
    ...spokes,
  ], false);

  const lip = new THREE.RingGeometry(RIM_RADIUS * 0.86, RIM_RADIUS * 1.02, 40).translate(0, 0, half - 0.004);
  const back = new THREE.CircleGeometry(RIM_RADIUS * 0.98, 32).translate(0, 0, -half * 0.4);
  const rotor = axleAligned(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 32), -0.01);
  return { tire, gold, lip, back, rotor };
}

function wheelMaterials() {
  return {
    tire: new THREE.MeshStandardMaterial({ name: "Tire Rubber", color: 0x111113, roughness: 0.92, side: THREE.DoubleSide }),
    gold: new THREE.MeshStandardMaterial({ name: "Gold Rim", color: 0xc8962e, metalness: 0.9, roughness: 0.28, side: THREE.DoubleSide }),
    lip: new THREE.MeshStandardMaterial({ name: "Polished Lip", color: 0xd8d2c4, metalness: 1, roughness: 0.18, side: THREE.DoubleSide }),
    back: new THREE.MeshStandardMaterial({ name: "Wheel Well", color: 0x15161a, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide }),
    rotor: new THREE.MeshStandardMaterial({ name: "Brake Rotor", color: 0x6a6d72, metalness: 0.85, roughness: 0.38 }),
  };
}

function addWheels(model) {
  const outward = wheelGeometries();
  const inward = Object.fromEntries(
    Object.entries(outward).map(([key, geometry]) => [key, geometry.clone().rotateY(Math.PI)]),
  );
  const materials = wheelMaterials();
  for (const hub of WHEEL_HUBS) {
    const set = hub.z > 0 ? outward : inward;
    for (const [part, geometry] of Object.entries(set)) {
      const mesh = new THREE.Mesh(geometry, materials[part]);
      mesh.name = `${hub.prefix}${part}`;
      mesh.position.set(hub.x, HUB_Y, hub.z);
      mesh.castShadow = part === "tire";
      model.add(mesh);
    }
  }
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function goldFill(ctx, h) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#f3d27a");
  grad.addColorStop(0.55, "#c8962e");
  grad.addColorStop(1, "#8a6216");
  return grad;
}

function textTexture(text, width, height, fill, font) {
  return canvasTexture(width, height, (ctx, w, h) => {
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = fill === "gold" ? goldFill(ctx, h) : fill;
    ctx.fillText(text, w / 2, h / 2 + 2, w * 0.96);
  });
}

function doorArtTexture() {
  return canvasTexture(1024, 384, (ctx, w, h) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < 26; i++) {
      const x = 80 + ((i * 397) % 760);
      const y = 60 + ((i * 211) % 260);
      const r = 10 + (i % 5) * 5;
      ctx.fillStyle = i % 3 ? "rgba(214, 120, 190, 0.85)" : "rgba(255, 214, 236, 0.9)";
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + i;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.7, r * 0.42, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const bolt = [[30, 210], [230, 150], [300, 200], [520, 90], [600, 150], [780, 60], [850, 120], [1000, 70]];
    for (const [width, color, blur] of [[26, "rgba(60, 140, 255, 0.55)", 30], [12, "#7fb6ff", 16], [5, "#ffffff", 0]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.shadowColor = "#3d8bff";
      ctx.shadowBlur = blur;
      ctx.beginPath();
      bolt.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  });
}

function lampTexture(kind) {
  return canvasTexture(384, 128, (ctx, w, h) => {
    const rect = (x, y, rw, rh, r) => {
      ctx.beginPath();
      ctx.roundRect(x, y, rw, rh, r);
      ctx.fill();
    };
    if (kind === "head") {
      ctx.fillStyle = "#1a1d22";
      rect(6, 14, w - 12, h - 28, 40);
      for (const x of [w * 0.32, w * 0.62]) {
        const grad = ctx.createRadialGradient(x, h / 2, 2, x, h / 2, 38);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.55, "#dfeaff");
        grad.addColorStop(1, "#5d6878");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, h / 2, 36, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#ffb347";
      rect(w - 70, h / 2 - 14, 52, 28, 10);
    } else {
      ctx.fillStyle = "#3a0606";
      rect(6, 16, w - 12, h - 32, 30);
      for (const x of [w * 0.28, w * 0.55, w * 0.8]) {
        const grad = ctx.createRadialGradient(x, h / 2, 2, x, h / 2, 40);
        grad.addColorStop(0, "#ff6a4d");
        grad.addColorStop(0.6, "#e0140f");
        grad.addColorStop(1, "#5c0303");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, h / 2, 38, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

function decalMaterial(map, options = {}) {
  return new THREE.MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    metalness: 0.3,
    roughness: 0.35,
    ...options,
  });
}

function lampMaterial(name, map) {
  return decalMaterial(map, { name, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.6 });
}

function projectorBounds(position, rotation, size) {
  const matrix = new THREE.Matrix4().compose(
    position,
    new THREE.Quaternion().setFromEuler(rotation),
    new THREE.Vector3(1, 1, 1),
  );
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    corner.set((i & 1 ? 0.5 : -0.5) * size.x, (i & 2 ? 0.5 : -0.5) * size.y, (i & 4 ? 0.5 : -0.5) * size.z);
    box.expandByPoint(corner.applyMatrix4(matrix));
  }
  return box;
}

function trianglesInBox(geometry, box) {
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const positions = [];
  const normals = [];
  const point = new THREE.Vector3();
  for (let i = 0; i < count; i += 3) {
    const ids = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
    if (!ids.some((id) => box.containsPoint(point.fromBufferAttribute(position, id)))) continue;
    for (const id of ids) {
      positions.push(position.getX(id), position.getY(id), position.getZ(id));
      normals.push(normal.getX(id), normal.getY(id), normal.getZ(id));
    }
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return result;
}

function addDecal(model, body, material, position, rotation, size) {
  const center = new THREE.Vector3(...position);
  const euler = new THREE.Euler(...rotation);
  const extent = new THREE.Vector3(...size);
  const proxy = new THREE.Mesh(trianglesInBox(body.geometry, projectorBounds(center, euler, extent)));
  proxy.updateMatrixWorld(true);
  const decal = new THREE.Mesh(new DecalGeometry(proxy, center, euler, extent), material);
  decal.renderOrder = 2;
  model.add(decal);
}

function addDecals(model, body) {
  const head = lampMaterial("LED White", lampTexture("head"));
  const tail = lampMaterial("Tail Light Red", lampTexture("tail"));
  const teijin = decalMaterial(textTexture("TEIJIN", 512, 128, "gold", "italic 900 104px Arial Black, Arial, sans-serif"));
  const lip = decalMaterial(textTexture("TEIJIN", 512, 96, "#f2f2f2", "900 78px Arial Black, Arial, sans-serif"));
  const sponsor = decalMaterial(textTexture("ICHIHEI KAGAKU CORPORATION", 1024, 64, "gold", "800 46px Arial, sans-serif"));
  const art = decalMaterial(doorArtTexture(), { roughness: 0.3 });

  for (const s of [1, -1]) {
    const side = s > 0 ? SIDE.pos : SIDE.neg;
    addDecal(model, body, head, [-0.8, 0.015, 0.26 * s], FRONT, [0.15, 0.05, 0.14]);
    addDecal(model, body, tail, [0.88, 0.055, 0.26 * s], REAR, [0.15, 0.045, 0.14]);
    addDecal(model, body, teijin, [-0.22, -0.005, 0.37 * s], side, [0.26, 0.065, 0.2]);
    addDecal(model, body, art, [0.1, -0.06, 0.37 * s], side, [0.4, 0.15, 0.2]);
    addDecal(model, body, sponsor, [0, -0.19, 0.39 * s], side, [0.6, 0.035, 0.2]);
  }
  addDecal(model, body, lip, [-0.92, -0.2, 0], FRONT, [0.3, 0.05, 0.2]);
}

function orientAndScale(model) {
  const holder = new THREE.Group();
  holder.add(model);
  holder.rotation.y = Math.PI / 2;
  holder.updateMatrixWorld(true);

  const bodyBox = new THREE.Box3().setFromObject(model);
  const bodySize = bodyBox.getSize(new THREE.Vector3());
  const scale = TARGET_LENGTH / Math.max(bodySize.x, bodySize.z);
  holder.scale.setScalar(scale);
  holder.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(holder);
  const center = box.getCenter(new THREE.Vector3());
  holder.position.x -= center.x;
  holder.position.z -= center.z;
  holder.position.y -= box.min.y;
  holder.updateMatrixWorld(true);
  return holder;
}

function addFallbackWheels(group) {
  const wheels = [];
  const spots = [
    [-0.9, 0.34, 1.35, true],
    [0.9, 0.34, 1.35, true],
    [-0.9, 0.34, -1.35, false],
    [0.9, 0.34, -1.35, false],
  ];
  for (const [x, y, z, steer] of spots) {
    const rig = createWheelRig(steer);
    rig.position.set(x, y, z);
    group.add(rig);
    wheels.push(rig);
  }
  return wheels;
}

async function buildTemplate() {
  const loader = new GLTFLoader().setPath(MODEL_PATH);
  const gltf = await loader.loadAsync(MODEL_FILE);
  const model = gltf.scene;
  prepareModel(model);
  const body = model.getObjectByName(BODY_NAME);
  if (body?.isMesh) {
    paintBody(body);
    addDecals(model, body);
  }
  addWheels(model);
  attachWheelPivots(model);
  return orientAndScale(model);
}

function addS15Lights(group) {
  const tails = [];
  group.traverse((node) => {
    if (!node.isMesh) return;
    const name = node.material?.name || "";
    if (name === "Tail Light Red" || name === "LED White") {
      node.material = node.material.clone();
      node.material.emissiveIntensity = name === "Tail Light Red" ? 0.85 : 0.55;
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
    rig.userData.spin.attach(part);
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
  return { group, wheels: wheels.length ? wheels : addFallbackWheels(group), tails: group.userData.tails };
}
