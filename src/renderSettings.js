import * as THREE from "three";
import { tougeReflection } from "./lightAtmosphere.js";
import { garageReflection } from "./garageLightProbe.js";
import { isMobileRenderDevice,resolveInitialQuality,readSavedRenderQuality,MOBILE_RENDER_BUDGET,renderPixelRatio } from "./mobileRender.js";
export { resolveInitialQuality } from "./mobileRender.js";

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
    exposure: 0.96,
    background: 0x06080e,
    fogColor: 0x0b1018,
    fogNear: 38,
    fogFar: 238,
    bloom: 0.15,
    bloomRadius: 0.42,
    bloomThreshold: 1.10,
  },
  touge: {
    exposure: 1.04,
    background: 0x090f1b,
    fogColor: 0x16222d,
    fogNear: 33,
    fogFar: 225,
    bloom: 0.16,
    bloomRadius: 0.42,
    bloomThreshold: 1.03,
  },
  wangan: {
    exposure: 0.91,
    background: 0x04060b,
    fogColor: 0x1b2530,
    fogNear: 72,
    fogFar: 390,
    bloom: 0.15,
    bloomRadius: 0.40,
    bloomThreshold: 1.12,
  },
};

const mobile=isMobileRenderDevice();
const profiles=Object.fromEntries(Object.entries(QUALITY).map(([name,q])=>[name,Object.freeze({
  ...q,aa:name==="high"?"smaa":name==="medium"?"fxaa":"none",
  contactAO:name!=="low",contactTier:name==="high"?"high":"medium",lens:name!=="low",
  shadowSize:name==="high"?2048:name==="medium"?1024:0,
  ...(mobile?MOBILE_RENDER_BUDGET[name]:{})
})]));
let currentQuality = resolveInitialQuality(readSavedRenderQuality(),mobile);
let currentMap = "parking";
let hdrAvailable=true;
const composerRatios=new WeakMap();
export function setRenderHDRSupported(supported){hdrAvailable=Boolean(supported);}
export function getRenderPixelRatio(name=currentQuality){return renderPixelRatio(name,globalThis.window,mobile);}
export function applyRenderScale(renderer,composer){
  const ratio=getRenderPixelRatio();
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  if(composer&&composerRatios.get(composer)!==ratio){composer.setPixelRatio(ratio);composerRatios.set(composer,ratio);}
  return ratio;
}

export function readQualityName() {
  const value = globalThis.document?.getElementById("quality")?.value;
  return QUALITY[value] ? value : currentQuality;
}

export function getQuality() {
  return profiles[currentQuality] || profiles[resolveInitialQuality(undefined,mobile)];
}

export function setQuality(name) {
  currentQuality = resolveInitialQuality(name,mobile);
  return getQuality();
}

export function applyRendererQuality(renderer, composer, bloom) {
  const quality = setQuality(readQualityName());
  applyRenderScale(renderer,composer);
  renderer.shadowMap.enabled = quality.shadows;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const look = MAP_LOOK[currentMap] || MAP_LOOK.parking;
  bloom.enabled = quality.bloom && hdrAvailable;
  bloom.strength = look.bloom * quality.bloomScale;
  bloom.radius = look.bloomRadius;
  bloom.threshold = look.bloomThreshold;
  return quality;
}

export function applyMapLook(scene, renderer, bloom, mapId) {
  currentMap = MAP_LOOK[mapId] ? mapId : "parking";
  const look = MAP_LOOK[currentMap];
  const quality = getQuality();
  // PMREM uses half-float render targets. On a device without the float
  // color-buffer extension, ambient and real direct lamps still work, but
  // skip the panoramic probe rather than creating incomplete framebuffers.
  if(!hdrAvailable){
    scene.environment=null;
    scene.environmentIntensity=0;
  } else {
  // Keep the original urban reflection probe for the other maps.
  if (!scene.userData.urbanEnvironment) scene.userData.urbanEnvironment = scene.environment;
  if (currentMap === "touge") {
    if (!scene.userData.tougeEnvironment) scene.userData.tougeEnvironment = tougeReflection();
    scene.environment = scene.userData.tougeEnvironment;
    scene.environmentIntensity = .60;
  } else if(currentMap === "parking") {
    if(!scene.userData.garageEnvironment) scene.userData.garageEnvironment=garageReflection();
    scene.environment=scene.userData.garageEnvironment;
    scene.environmentIntensity=.62;
  } else {
    scene.environment = scene.userData.urbanEnvironment;
    scene.environmentIntensity = .42;
  }
  }
  scene.background = new THREE.Color(look.background);
  scene.fog = new THREE.Fog(look.fogColor, look.fogNear, look.fogFar);
  scene.userData.weatherBlend=0;scene.userData.exteriorWet=false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = look.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  bloom.strength = look.bloom * quality.bloomScale;
  bloom.radius = look.bloomRadius;
  bloom.threshold = look.bloomThreshold;
  bloom.enabled = quality.bloom && hdrAvailable;
  applySceneQuality(scene);
}

// Humid-night visibility eases in/out rather than snapping at the weather
// toggle. Keep every other map's calibrated fog unchanged. Rain particles
// may be disabled by quality without changing the atmospheric weather.
const humidColor=new THREE.Color(0x20303a);
const dryTougeColor=new THREE.Color(MAP_LOOK.touge.fogColor);
export function applyWeatherLook(scene,world,wet,dt) {
  const touge=world?.kind==='touge';
  scene.userData.exteriorWet=Boolean(touge&&wet);
  if(!touge||!scene.fog?.isFog)return;
  const weather=scene.userData.weatherBlend??0;
  const blend=THREE.MathUtils.lerp(weather,wet?1:0,1-Math.exp(-Math.max(0,Math.min(.35,dt))*2.5));
  scene.userData.weatherBlend=blend;
  scene.fog.color.copy(dryTougeColor).lerp(humidColor,blend*.68);
  scene.fog.near=THREE.MathUtils.lerp(MAP_LOOK.touge.fogNear,25,blend);
  scene.fog.far=THREE.MathUtils.lerp(MAP_LOOK.touge.fogFar,168,blend);
}

export function applySceneQuality(scene) {
  const quality = getQuality();
  scene.userData.mobileDecorationScale = quality.name === "high" ? .88 : quality.name === "medium" ? .76 : .62;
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


// Local directional shadow clipmap. A small, texel-snapped footprint around
// the driven car gives useful contact resolution rather than allocating most
// shadow texels to untravelled kilometres. The moon's original direction is
// unchanged when translating its light/target together.
const shadowDirections=new WeakMap();
const shadowCenter=new THREE.Vector3(),shadowForward=new THREE.Vector3(),shadowRight=new THREE.Vector3(),shadowUp=new THREE.Vector3(),shadowAxis=new THREE.Vector3(0,1,0);
export function updateNightShadows(scene,camera,state,qualityName=getQuality().name) {
  if(qualityName==="low")return;
  const high=qualityName==="high",radius=mobile?(high?36:32):(high?39:45),size=profiles[qualityName]?.shadowSize||1024;
  // Map moon lights are scene roots; avoid traversing thousands of static
  // meshes, trees and car parts every frame just to locate one light.
  for(const light of scene.children){
    if(!light.isDirectionalLight||!light.castShadow)continue;
    let direction=shadowDirections.get(light);
    if(!direction){
      direction=light.position.clone().sub(light.target.position).normalize();
      if(direction.lengthSq()<.5)direction.set(-.35,.86,.37).normalize();
      shadowDirections.set(light,direction);
    }
    const sh=light.shadow,c=sh.camera;
    if(sh.mapSize.x!==size||sh.mapSize.y!==size){
      sh.map?.dispose();sh.map=null;sh.mapSize.set(size,size);
    }
    if(c.left!==-radius||c.right!==radius||c.top!==radius||c.bottom!==-radius||c.near!==4||c.far!==165){
      c.left=-radius;c.right=radius;c.top=radius;c.bottom=-radius;c.near=4;c.far=165;c.updateProjectionMatrix();
    }
    sh.normalBias=mobile?(high?.042:.060):(high?.025:.042);sh.bias=-.00009;sh.radius=high?2.1:1.55;
    shadowCenter.set(state?.x??camera.position.x,state?.y??camera.position.y,state?.z??camera.position.z);
    camera.getWorldDirection(shadowForward);shadowForward.y=0;shadowForward.normalize();
    // Ahead of the car but keeping its surroundings inside the coverage zone.
    shadowCenter.addScaledVector(shadowForward,7.5);
    shadowRight.crossVectors(shadowAxis,direction).normalize();
    if(shadowRight.lengthSq()<.1)shadowRight.set(1,0,0);
    shadowUp.crossVectors(direction,shadowRight).normalize();
    const texel=2*radius/size;
    for(const axis of [shadowRight,shadowUp]){
      const d=shadowCenter.dot(axis);
      shadowCenter.addScaledVector(axis,Math.round(d/texel)*texel-d);
    }
    light.target.position.copy(shadowCenter);light.target.updateMatrixWorld(true);
    light.position.copy(shadowCenter).addScaledVector(direction,75);
    light.updateMatrixWorld(true);
  }
}

export function rainEnabled(wet) {
  return Boolean(wet && getQuality().rain);
}
