import {adaptiveQuality} from './adaptiveV7.js';
import * as THREE from "three";
import { tougeReflection } from "./lightAtmosphere.js";
import { garageReflection } from "./garageLightProbe.js";
import { isMobileRenderDevice,resolveInitialQuality,renderPreference,readSavedRenderQuality,MOBILE_RENDER_BUDGET,renderPixelRatio } from "./mobileRender.js";
export { resolveInitialQuality } from "./mobileRender.js";

const QUALITY = {
  low: {
    name: "low",
    pixelRatio: 1,
    shadows: false,
    bloom: true,
    bloomScale: 0.56,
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
    bloomScale: 0.83,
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
    bloom: 0.48,
    bloomRadius: 0.30,
    bloomThreshold: 1.16,
  },
  touge: {
    exposure: 1.04,
    background: 0x090f1b,
    fogColor: 0x16222d,
    fogNear: 33,
    fogFar: 225,
    bloom: 0.62,
    bloomRadius: 0.36,
    bloomThreshold: 1.10,
  },
  wangan: {
    exposure: 0.91,
    background: 0x04060b,
    fogColor: 0x1b2530,
    fogNear: 58,
    fogFar: 260,
    bloom: 0.66,
    bloomRadius: 0.34,
    bloomThreshold: 1.13,
  },
};

const mobile=isMobileRenderDevice();
const profiles=Object.fromEntries(Object.entries(QUALITY).map(([name,q])=>[name,Object.freeze({
  ...q,aa:name==="high"?"smaa":name==="medium"?"fxaa":"none",
  contactAO:name!=="low",contactTier:name==="high"?"high":"medium",lens:name!=="low",
  shadowSize:name==="high"?2048:name==="medium"?1024:0,
  ...(mobile?MOBILE_RENDER_BUDGET[name]:{})
})]));
// Only the game has an Auto selector. Studio and standalone consumers
// use the fixed device preset when no preference has been set.
const saved=readSavedRenderQuality();
const initial=globalThis.document?.getElementById?.("quality")
  ? renderPreference(saved) : resolveInitialQuality(saved,mobile);
const auto=adaptiveQuality(mobile?"low":"medium",mobile?"medium":"high",{deferHigh:true});
try{auto.setGoal(Number(globalThis.localStorage?.getItem("dk.autoGoal")));}catch{}
let autoActive=initial==="auto";
let currentQuality=autoActive?auto.tier:initial;
let currentMap = "parking";
// Keep the calibration separate from manual preferences. A heavy mountain
// run should not permanently lower the preset in the parking garage.
const profileKey=()=>`dk.auto.v1.${mobile?"touch":"desktop"}.${currentMap}.${auto.goal}`;
function recallProfile(){
  let name;
  try{name=globalThis.localStorage?.getItem(profileKey());}catch{}
  return ["low","medium","high"].includes(name)?name:(mobile?"low":"medium");
}
function saveProfile(){
  try{globalThis.localStorage?.setItem(profileKey(),auto.tier);}catch{}
}
export function autoStatus(){
  return {enabled:autoActive,goal:auto.goal,measurement:auto.measurement,pendingHigh:auto.pendingHigh};
}
export function changeAutoGoal(goal){
  auto.setGoal(goal);
  try{globalThis.localStorage?.setItem("dk.autoGoal",String(auto.goal));}catch{}
}
export function prepareAutoGarage(renderer,composer,bloom,scene,mapId){
  if(!autoActive)return;
  if(mapId){
    currentMap=mapId;
    auto.reset(recallProfile());
  }else if(auto.enterGarage())saveProfile();
  else return;
  applyRendererQuality(renderer,composer,bloom);
  applySceneQuality(scene);
  return true;
}
let hdrAvailable=true;
const composerRatios=new WeakMap();
export function setRenderHDRSupported(supported){hdrAvailable=Boolean(supported);}
const desktopPixels={low:950000,medium:1600000,high:2300000};
export function getRenderPixelRatio(name=currentQuality){
  const viewport=globalThis.window;
  const ratio=renderPixelRatio(name,viewport,mobile);
  if(!autoActive)return ratio;
  const area=Math.max(1,(viewport?.innerWidth||1)*(viewport?.innerHeight||1));
  const capped=mobile?ratio:Math.min(ratio,Math.sqrt(desktopPixels[name]/area));
  return capped*auto.scale;
}
export function applyRenderScale(renderer,composer){
  const ratio=getRenderPixelRatio();
  if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
  if(composer&&composerRatios.get(composer)!==ratio){composer.setPixelRatio(ratio);composerRatios.set(composer,ratio);}
  return ratio;
}

export function readQualityName() {
  const value = globalThis.document?.getElementById("quality")?.value;
  if(value==="auto")return auto.tier;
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
  const nextAuto=globalThis.document?.getElementById("quality")?.value==="auto";
  if(nextAuto!==autoActive){autoActive=nextAuto;auto.reset(mobile?"low":"medium");}
  const quality = setQuality(readQualityName());
  applyRenderScale(renderer,composer);
  renderer.shadowMap.enabled = quality.shadows;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const look = MAP_LOOK[currentMap] || MAP_LOOK.parking;
  bloom.enabled = quality.bloom && hdrAvailable;
  bloom.setProfile?.(quality.name);
  bloom.strength = look.bloom * quality.bloomScale;
  bloom.radius = look.bloomRadius;
  bloom.threshold = look.bloomThreshold;
  return quality;
}

export function updateAutoQuality(ms,renderer,composer,bloom,scene,defer=false){
 if(!autoActive)return false;
 const scale=auto.scale;
 const previous=auto.measurement;
 const changed=auto.sample(ms,defer);
 if(changed||(!previous&&auto.measurement))saveProfile();
 if(!changed){
   if(scale===auto.scale)return false;
   applyRenderScale(renderer,composer);
   return true;
 }
 applyRendererQuality(renderer,composer,bloom);applySceneQuality(scene);return true;
}
export function qualityLabel(){return (autoActive?"Авто · ":"")+({low:"Низкое",medium:"Баланс",high:"Высокое"})[currentQuality];}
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
  if (!scene.userData.makeUrbanEnvironment && !scene.userData.urbanEnvironment) scene.userData.urbanEnvironment = scene.environment;
  if (currentMap === "touge") {
    if (!scene.userData.tougeEnvironment) scene.userData.tougeEnvironment = tougeReflection();
    scene.environment = scene.userData.tougeEnvironment;
    scene.environmentIntensity = .60;
  } else if(currentMap === "parking") {
    if(!scene.userData.garageEnvironment) scene.userData.garageEnvironment=garageReflection();
    scene.environment=scene.userData.garageEnvironment;
    scene.environmentIntensity=.62;
  } else {
    scene.userData.urbanEnvironment ??= scene.userData.makeUrbanEnvironment?.();
    scene.environment = scene.userData.urbanEnvironment;
    scene.environmentIntensity = .37;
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
  bloom.setProfile?.(quality.name);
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
  if(quality.name==="high")scene.userData.upgradeConcrete?.();
  for(const light of scene.userData.v7LocalLights||[])light.visible=true;
  scene.userData.v7LocalLights=[];
  scene.userData.v7Tier=quality.name;
  scene.userData.mobileDecorationScale=mobile&&quality.name==="low"?.62:1;
  scene.traverse((node) => {
    if (!node.isLight) return;
    if (node.userData.distant) node.visible = quality.distantLights;
    if (node.userData.nearOnly) node.visible = quality.name !== "low";
    if (node.userData.headlight && quality.name === "low") {
      node.intensity = (node.userData.baseIntensity || node.intensity) * 0.72;
    } else if (node.userData.headlight && node.userData.baseIntensity) {
      node.intensity = node.userData.baseIntensity;
    }
    if(node.visible&&!node.userData.headlight&&(node.isSpotLight||node.isPointLight))scene.userData.v7LocalLights.push(node);
  });
  scene.userData.v7LightTime=-Infinity;
}
const lightPositionV7=new THREE.Vector3();
export function updateLocalLights(scene,camera,now){
 const list=scene.userData.v7LocalLights;if(!list?.length||now-scene.userData.v7LightTime<150)return;
 scene.userData.v7LightTime=now;
 for(const type of ["SpotLight","PointLight"]){
  const lights=list.filter(l=>l.type===type&&l.parent).map(l=>({l,d:l.getWorldPosition(lightPositionV7).distanceToSquared(camera.position)*(l.visible?.90:1)})).sort((a,b)=>a.d-b.d);
  const tier=scene.userData.v7Tier;
  const limit=type==="SpotLight"?(tier==="high"?12:tier==="medium"?8:6):(tier==="high"?6:tier==="medium"?4:2);
  for(let i=0;i<lights.length;i++)lights[i].l.visible=i<limit;
 }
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
