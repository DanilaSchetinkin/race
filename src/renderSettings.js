import * as THREE from "three";

const QUALITY = {
  low: {
    name: "low",
    pixelRatio: 1,
    shadows: false,
    bloom: false,
    bloomScale: 0.45,
    rain: false,
    distantLights: false,
    fovKick: false,
    fxScale: 0.55,
  },
  medium: {
    name: "medium",
    pixelRatio: 1.5,
    shadows: true,
    bloom: true,
    bloomScale: 0.75,
    rain: true,
    distantLights: true,
    fovKick: true,
    fxScale: 0.8,
  },
  high: {
    name: "high",
    pixelRatio: 2,
    shadows: true,
    bloom: true,
    bloomScale: 1,
    rain: true,
    distantLights: true,
    fovKick: true,
    fxScale: 1,
  },
};

export const MAP_LOOK = {
  parking: {
    exposure: 1.04,
    background: 0x06080e,
    fogColor: 0x0b1018,
    fogNear: 46,
    fogFar: 230,
    bloom: 0.22,
    bloomRadius: 0.48,
    bloomThreshold: 0.9,
  },
  touge: {
    exposure: 1.06,
    background: 0x05070d,
    fogColor: 0x3e516b,
    fogNear: 19,
    fogFar: 162,
    bloom: 0.245,
    bloomRadius: 0.54,
    bloomThreshold: 0.80,
  },
  wangan: {
    exposure: 0.98,
    background: 0x04060b,
    fogColor: 0x0a1018,
    fogNear: 118,
    fogFar: 410,
    bloom: 0.2,
    bloomRadius: 0.46,
    bloomThreshold: 0.9,
  },
};

let currentQuality = "high";
let currentMap = "parking";

export function readQualityName() {
  const value = document.getElementById("quality")?.value;
  return QUALITY[value] ? value : "high";
}

export function getQuality() {
  return QUALITY[currentQuality] || QUALITY.high;
}

export function setQuality(name) {
  currentQuality = QUALITY[name] ? name : "high";
  return getQuality();
}

export function applyRendererQuality(renderer, composer, bloom) {
  const quality = setQuality(readQualityName());
  const ratio = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  renderer.shadowMap.enabled = quality.shadows;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const look = MAP_LOOK[currentMap] || MAP_LOOK.parking;
  bloom.enabled = quality.bloom;
  bloom.strength = look.bloom * quality.bloomScale;
  bloom.radius = look.bloomRadius;
  bloom.threshold = look.bloomThreshold;
  return quality;
}

export function applyMapLook(scene, renderer, bloom, mapId) {
  currentMap = MAP_LOOK[mapId] ? mapId : "parking";
  const look = MAP_LOOK[currentMap];
  const quality = getQuality();
  scene.background = new THREE.Color(look.background);
  scene.fog = new THREE.Fog(look.fogColor, look.fogNear, look.fogFar);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = look.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  bloom.strength = look.bloom * quality.bloomScale;
  bloom.radius = look.bloomRadius;
  bloom.threshold = look.bloomThreshold;
  bloom.enabled = quality.bloom;
  applySceneQuality(scene);
}

export function applySceneQuality(scene) {
  const quality = getQuality();
  scene.traverse((node) => {
    if (!node.isLight) return;
    if (node.userData.distant) node.visible = quality.distantLights;
    if (node.userData.nearOnly) node.visible = quality.name !== "low";
    if (node.userData.headlight && quality.name === "low") {
      node.intensity = (node.userData.baseIntensity || node.intensity) * 0.72;
    } else if (node.userData.headlight && node.userData.baseIntensity) {
      node.intensity = node.userData.baseIntensity;
    }
  });
}

export function rainEnabled(wet) {
  return Boolean(wet && getQuality().rain);
}
