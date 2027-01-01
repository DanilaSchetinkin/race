import {bindVehicleDetail} from "./vehicleDetail.js";
import {mergeStaticRoots} from './staticMergeV7.js';
import {disposeTrees,boundedPromiseCache} from "./resourcesV7.js";
import {createCaptureBudget,createShadowBudget,driveStepDuration} from "./frameBudgetV7.js";
import {resolveHandling} from "./realisticHandling.js";
import {VolumetricLightPass} from "./volumetricLight.js";
import {createPlanarRoadReflection} from "./planarRoad.js";
import { createCoach } from "./coach.js";
import { preview } from "./preview.js";
import { createScoreTotals } from "./scoreTotals.js";
import { createFeedback } from "./feedback.js";
import { initTextures } from "./loadModel.js";
import { fleet, loadFleetCar, installInterior, preloadCockpit } from "./fleet.js";
import { DRIVER, nextCamera, createDriverView } from "./driverView.js";
import { createRearMirror } from "./cockpitMirror.js";
import { waitForWarmFrame } from "./warmFrame.js";
import { createSideMirrors } from "./sideMirrorsV5.js";
import { createPerformancePanel } from "./performanceV6.js";
import { createTouchState, portraitFovBonus } from "./mobileTouch.js";
import { isMobileRenderDevice } from "./mobileRender.js";
import { updateUrbanAtmosphere } from "./urbanMotion.js";
import { createChase, columnLimit } from "./chase.js";
import { attachLens } from "./lens.js";
import { nightEnvironment } from "./night.js";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { createContactAO, attachComposerDepth } from "./contactAO.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { FXAAPass } from "three/addons/postprocessing/FXAAPass.js";
import {NightBloomPass} from "./nightBloom.js";
import { NightGradeOutputPass } from "./nightGrade.js";
import { CARS } from "./cars.js";
import { ACTIVE_CARS } from "./activeFleet.js";
import { createWorld } from "./world.js";
import { createTougeWorld, hairpinCourse } from "./touge.js";
import { createWanganWorld } from "./wangan.js";
import { FLOOR_COUNT, FLOOR_H, GARAGE_D, GARAGE_W, floorHeightFromY } from "./driftZone.js";
import {
  createVehicleMesh,
  createVehicleState,
  resetVehicle,
  stepVehicle,
  syncVehicleMesh,
} from "./vehicle.js";
import { createFx } from "./fx.js";
import { createAudio } from "./audio.js";
import { loadRx7Mesh } from "./rx7Mesh.js";
import { loadAoyamaMesh } from "./aoyamaMesh.js";
import { loadS15Mesh } from "./s15Mesh.js";
import { createLapEvent } from "./events.js";
import { createNet, inviteUrl, normalizeRoomCode } from "./net.js";
import { createLanNet, fetchLanUrls } from "./lanNet.js";
import { createRemoteFleet, spawnForSlot } from "./remotes.js";
import "./style.css";
import "./lobby.css";
import "./visualPolish.css";
import "./mobile.css";
import "./uiV7.css";
import "./styling.css";
import { bindStyle, createStylePanel } from "./styling.js";

const canvas = document.querySelector("#game");
const garage = document.querySelector("#garage");
const inspect = document.getElementById("inspect-car");
const turn = inspect.querySelector("input");
const styling = createStylePanel(inspectCar);
function inspectCar(active) {
  inspect.hidden = !active;
  garage.classList.toggle("inspecting", active);
  turn.value = 0;
  frameGarage();
  if (active) turn.focus();
  else document.getElementById("paint-view").focus({preventScroll:true});
}
inspect.querySelector("button").onclick = () => inspectCar(false);
const hud = document.querySelector("#hud");
const finishEl = document.querySelector("#finish");
const carList = document.querySelector("#car-list");
const mapList = document.querySelector("#map-list");
const modeList = document.querySelector("#mode-list");
const partyList = document.querySelector("#party-list");
const partyPanel = document.querySelector("#party-panel");
const partyStatusEl = document.querySelector("#party-status");
const partyInviteEl = document.querySelector("#party-invite");
const partyCodeEl = document.querySelector("#party-code");
const partyRosterEl = document.querySelector("#party-roster");
const partyHud = document.querySelector("#party-hud");
const partyHudCode = document.querySelector("#party-hud-code");
const partyHudRoster = document.querySelector("#party-hud-roster");
const createRoomBtn = document.querySelector("#create-room-btn");
const joinRoomBtn = document.querySelector("#join-room-btn");
const leaveRoomBtn = document.querySelector("#leave-room-btn");
const copyInviteBtn = document.querySelector("#copy-invite-btn");
const roomCodeInput = document.querySelector("#room-code-input");
const garageLead = document.querySelector("#garage-lead");
const eventLabel = document.querySelector("#event-label");
const eventLapEl = document.querySelector("#event-lap");
const carSpecs = document.querySelector("#car-specs");
const startBtn = document.querySelector("#start-btn");
const againBtn = document.querySelector("#again-btn");
const garageBtn = document.querySelector("#garage-btn");
const scoreEl = document.querySelector("#score");
const comboEl = document.querySelector("#combo");
const speedEl = document.querySelector("#speed");
const carNameEl = document.querySelector("#car-name");
const angleEl = document.querySelector("#angle");
const meterFill = document.querySelector("#meter-fill");
const eventProgressEl = document.querySelector("#event-progress");
const eventClipsEl = document.querySelector("#event-clips");
const finishScoreEl = document.querySelector("#finish-score");
const finishClipsEl = document.querySelector("#finish-clips");
const finishLeadEl = document.querySelector("#finish-lead");
const loadStatusEl = document.querySelector("#load-status");
const touchEl = document.querySelector("#touch");

const mobileRenderDevice=isMobileRenderDevice();
let renderer;
try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:"high-performance"});
}catch(error){
  startBtn.disabled=true;
  loadStatusEl.hidden=false;
  loadStatusEl.textContent="Не удалось запустить 3D-графику. Нужен браузер с WebGL 2: обновите Chrome / Safari, включите аппаратное ускорение и перезагрузите страницу.";
  throw error;
}
const hdr=renderer.extensions.has("EXT_color_buffer_float");
setRenderHDRSupported(hdr);
initTextures(renderer);
renderer.setPixelRatio(getRenderPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const performancePanel=createPerformancePanel(renderer);
const scene = new THREE.Scene();
scene.userData.hdrAvailable=hdr;
if(hdr)scene.userData.makeUrbanEnvironment=nightEnvironment;
scene.environmentIntensity = .32;
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 2000);
const planarRoad=createPlanarRoadReflection(renderer,scene,mobileRenderDevice);
camera.position.set(0, 8, 18);

const fallbackTarget=hdr?undefined:new THREE.WebGLRenderTarget(
  Math.floor(window.innerWidth*renderer.getPixelRatio()),Math.floor(window.innerHeight*renderer.getPixelRatio()),
  {type:THREE.UnsignedByteType,depthBuffer:true});
const composer=new EffectComposer(renderer,fallbackTarget);
if(fallbackTarget)composer.setSize(window.innerWidth,window.innerHeight);
attachComposerDepth(composer);
composer.addPass(new RenderPass(scene, camera));
const volume=new VolumetricLightPass(scene,camera,hdr,mobileRenderDevice);
composer.addPass(volume);
const contactAO=createContactAO(camera,volume);contactAO.enabled=false;composer.addPass(contactAO);
const bloom = new NightBloomPass(hdr,mobileRenderDevice);
composer.addPass(bloom);
const nightGrade=new NightGradeOutputPass();
const lens=attachLens(nightGrade);
composer.addPass(nightGrade);
// The composer renders into a single-sample HDR buffer. Smooth the final
// display image so thin door seams, rails and light guides survive in motion.
const fxaa = new FXAAPass();
composer.addPass(fxaa);
const smaa=new SMAAPass();smaa.enabled=false;composer.addPass(smaa);

const MAPS = [
  {
    id: "parking",
    name: "Паркинг",
    blurb: "Шпилька на первом этаже, подъём на крышу и две перекладки на спуске.",
    lead: "Машина стоит в том же паркинге. Выберите купе и выезжайте на круг по трём этажам.",
    start: "Выехать на круг",
    event: "Круг в заносе",
    finish: "круг по трём этажам закрыт.",
    create: createWorld,
  },
  {
    id: "touge",
    name: "Тогэ",
    blurb: "Ночной серпантин, восемь поворотов, набор высоты.",
    lead: "Машина стоит на ночной горной дороге. Выберите купе и пройдите серпантин в заносе.",
    start: "Выехать на тогэ",
    event: "Тогэ в заносе",
    finish: "серпантин закрыт.",
    create: createTougeWorld,
  },
  {
    id: "wangan",
    name: "Магистраль и Порт",
    blurb: "Скоростные эстакады хайвея и лабиринты портового терминала.",
    lead: "Машина на старте порта. Выберите купе и выйдите на скоростной круг.",
    start: "Выехать на магистраль",
    event: "Круг по магистрали",
    finish: "магистраль закрыта.",
    create: createWanganWorld,
  },
];

const MODES = [
  { id: "duel", name: "Тандем · 2 × 45 с", blurb: "Смена ведущего после первого раунда.", infinite: true },
  {
    id: "once",
    name: "Один круг",
    blurb: "Финиш после первого круга.",
    infinite: false,
  },
  {
    id: "endless",
    name: "Без финиша",
    blurb: "Круги идут дальше, счёт не обрывается.",
    infinite: true,
  },
];

const hairpins = { id: "hairpins", name: "Две шпильки · 169 м", infinite: false,
  blurb: "Разгон на W. У конца красных полос зажмите A и коротко нажмите пробел. На дуге держите Shift + W. Для перекладки нажмите D. T — заново." };
const params = new URLSearchParams(location.search);
const profiles={arcade:"Arcade Drift",realistic:"Realistic",sport:"Sport",classic:"Classic"};
const handlingList=document.getElementById("handling-list");
const assist=document.getElementById("sport-assist");
const assistValue=document.getElementById("assist-value");
const transferAssist=document.getElementById("transfer-assist");
const transferChoices=new Map();
let preference=Object.hasOwn(profiles,params.get("handling"))?params.get("handling"):"realistic";
if(params.has("assist")&&Number.isFinite(+params.get("assist")))assist.value=params.get("assist");
let activeHandling="classic",activeAssist=0,activeTransfer=false;
const chosenHandling=()=>resolveHandling(preference,partyMode,!!net?.active);
function profileKey(){
  const profile=chosenHandling();
  if(profile==="realistic")return ".realistic."+document.getElementById("chassis-kit").value+(transferAssist.checked?".transfer.v2":"");
  return profile==="classic"?"":profile==="sport"?".sport.assist-"+assist.value:".arcade.v1";
}
function showHandling(){
  const solo=partyMode==="solo"&&!net?.active;
  const current=chosenHandling();
  const kit=document.getElementById("chassis-kit").value;
  const defaultAssist=params.has("transfer")?params.get("transfer")==="1":["drift","arc","sharp"].includes(kit);
  transferAssist.checked=transferChoices.get(selected.id+"."+kit)??defaultAssist;
  for(const button of handlingList.children){
    const active=button.dataset.handling===current;
    button.classList.toggle("active",active);
    button.setAttribute("aria-pressed",String(active));
    button.disabled=!solo;
  }
  document.getElementById("assist-row").hidden=current!=="sport";
  document.getElementById("kit-row").hidden=current!=="realistic";
  document.getElementById("transfer-row").hidden=current!=="realistic";
  assistValue.value=assist.value+"%";
  document.getElementById("handling-tip").textContent=!solo?"Для всех участников включён Classic.":
    current==="realistic"&&transferAssist.checked?"Смени A на D или наоборот. Когда стрелка сменится и угол достигнет 20–25°, отпусти руль. Помощь подхватит растущий занос.":
    current==="realistic"?selected.name+" · Шины "+setup().front.toFixed(1)+" / "+setup().rear.toFixed(1)+" бар · Блокировка "+setup().diff+"% · Выворот "+setup().lock+"°":
    current==="arcade"?"Shift + W — держать занос. Полный газ с вывернутым рулём может развернуть машину.":
    current==="sport"?"Помощь сглаживает занос под газом, пока отпущен ручник.":
    "Исходная физика Drift King. Доступна и в сетевых заездах.";
}
const practiceLink = params.get("practice") === "s15" && !params.has("room");

const fx = createFx(scene);
import { carContact } from "./contact.js";
import { readPad } from "./controls.js";
import { createChain } from "./scoring.js";
import { shift, tandemQuality, tandemReason } from "./drivetrain.js";
import { showSetup, setup, wet, setWeather, onWeather, dashboard, setHudText } from "./setup.js";
import { createRain } from "./rain.js";

import { createPaddock } from "./paddock.js";
import { applyMapLook, applyRendererQuality, getQuality, rainEnabled, updateNightShadows, getRenderPixelRatio, applyRenderScale, setRenderHDRSupported, updateAutoQuality, qualityLabel, updateLocalLights, applySceneQuality } from "./renderSettings.js";
import { autoStatus, changeAutoGoal, prepareAutoGarage } from "./renderSettings.js";
import { fpsGoals } from "./adaptiveV7.js";
import {createOverrun, createExhaust} from "./exhaust.js";
let overrun = createOverrun();
const audio = createAudio();
const garageTools = createPaddock(scene, camera, renderer, composer, bloom, audio);
let duelStart = 0;
const duelLabel = document.getElementById("duel");
const isDuel = () => selectedMode.id === "duel" && net?.active;
const updateRain = createRain(scene);
const raining = () => selectedMap.id === "touge" && wet();
const rainVisible = () => rainEnabled(raining());
onWeather(enabled => {
  garageTools.show(selected, course, raining(),profileKey());
  if (net?.host) net.setSession({ wet: enabled });
});

let selectedMap = practiceLink ? MAPS.find(map => map.id === "touge") : MAPS[0];
let selectedMode = practiceLink ? hairpins : MODES[1];
let partyMode = "solo";
// Fetch the cockpit during construction of the initial track.
if(!practiceLink || !["moon","night"].includes(params.get("body")))preloadCockpit();
function createMap(map){
  const next=map.create(scene);
  // The garage shell is compact and repeats the same few materials.
  // Keep the mountain split by distance, and the animated city separate.
  scene.userData.v7Merged=next.kind==="parking" ? mergeStaticRoots(scene,Infinity,{minCount:2})
    : next.kind==="touge" ? mergeStaticRoots(scene) : null;
  return next;
}
let world = createMap(selectedMap);
let course, lapEvent;
rebuildLapEvent();
let applyingSession = false;
let lastScorePush = 0;
let guestParked = false;
let net;

function rebuildLapEvent() {
  if (selectedMode === hairpins && (world.kind !== "touge" || partyMode !== "solo")) selectedMode = MODES[1];
  course = selectedMode === hairpins ? hairpinCourse(world) : world;
  if (world.sectorLine) world.sectorLine.visible = !!course.sector;
  lapEvent = createLapEvent(course, { infinite: selectedMode.infinite });
}

const garageLink=!params.has("room")&&!params.has("lan")&&!params.has("practice")&&
  ACTIVE_CARS.find(car=>car.id===params.get("garage"));
let selected = garageLink || ACTIVE_CARS.find((car) => car.id === (practiceLink ? "s15" : "kaze")) || ACTIVE_CARS[0];
let mesh = { group: new THREE.Group(), wheels: [] };
mesh.group.userData.keep = true;
scene.add(mesh.group);
let state = createVehicleState(selected, course.spawn);
syncVehicleMesh(mesh, state, 0);
let meshToken = 0;
let meshReady = false;
const cachedLocalRoots=new Set();
const localModels=boundedPromiseCache(4,old=>{cachedLocalRoots.delete(old.mesh.group);if(old.mesh!==mesh)disposeTrees([old.mesh.group],[scene,...cachedLocalRoots]);});
const captureBudget=createCaptureBudget();
const shadowBudget=createShadowBudget();

async function buildMesh(car) {
  if (fleet[car.id]) return loadFleetCar(car);
  if (car.model === "rx7") return loadRx7Mesh();
  if (car.model === "aoyama") return loadAoyamaMesh();
  if (car.model === "s15") return loadS15Mesh();
  return createVehicleMesh(car);
}

async function waitForLocalMesh() {
  const started = performance.now();
  while (!meshReady && performance.now() - started < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

const remotes = createRemoteFleet(scene, buildMesh, waitForLocalMesh,()=>[scene,...cachedLocalRoots]);

function orderedRoster() {
  // LAN assigns slots on the server. Keep gaps compact after a player leaves.
  if (net === lanNet) return [...net.roster()].sort((a, b) => a.slot - b.slot);
  return [...(net?.roster?.() || [])].sort(
    (a, b) => Number(b.host) - Number(a.host) || a.id.localeCompare(b.id),
  );
}

function localSlot() {
  const index = orderedRoster().findIndex((player) => player.self);
  return index >= 0 ? index : 0;
}

function currentSpawn() {
  if (!net?.active) return course.spawn;
  return spawnForSlot(world.spawn, localSlot());
}

function guestLocked() {
  return Boolean(net?.active && !net.host);
}

const keys = new Set();
let lastPadShift = 0;
const touchInput=createTouchState((name,pressed)=>{
  const button=touchEl.querySelector(`[data-touch="${name}"]`);
  if(button)button.classList.toggle("active",pressed);
});
const touch=touchInput.state;
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
function wantsTouchPad() {
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 720;
}
let playing = false;
let pausedV7=false,pauseDirtyV7=false;
let finished = false;
let cameraMode = 0;
let score = 0;
const chain = createChain();
const totals = createScoreTotals();
const holdEl = document.getElementById("chain-hold");
const feedback = createFeedback(document.querySelector("#reward"), comboEl, audio);
let lastTime=performance.now(),contextSuspended=false;
let contextNotice=null;
canvas.addEventListener("webglcontextlost",event=>{
  event.preventDefault();
  contextSuspended=true;touchInput.clear();keys.clear();audio.stop();
  if(!contextNotice){
    contextNotice=document.createElement("div");
    contextNotice.className="context-notice";
    contextNotice.setAttribute("role","alert");
    const box=document.createElement("div");
    box.textContent="Графический контекст потерян. Ожидаем восстановления…";
    const button=document.createElement("button");
    button.type="button";button.textContent="Перезагрузить игру";
    button.onclick=()=>location.reload();
    contextNotice.append(box,button);document.body.append(contextNotice);
  }
  contextNotice.hidden=false;
});
canvas.addEventListener("webglcontextrestored",()=>{
  contextSuspended=false;lastTime=performance.now();touchInput.clear();planarRoad.invalidate();
  renderer.shadowMap.autoUpdate=false;renderer.shadowMap.enabled=getQuality().shadows;renderer.shadowMap.type=THREE.PCFShadowMap;
  applyRenderScale(renderer,composer);
  renderer.setSize(window.innerWidth,window.innerHeight);composer.setSize(window.innerWidth,window.innerHeight);
  if(contextNotice)contextNotice.hidden=true;
  if(playing&&!finished&&!garageTools.active)audio.start();
});

function renderParty() {
  partyList.querySelectorAll("[data-party]").forEach((button) => {
    button.classList.toggle("active", button.dataset.party === partyMode);
  });
  partyPanel.classList.toggle("hidden", partyMode === "solo");
  const inRoom = Boolean(net?.active);
  createRoomBtn.classList.toggle("hidden", inRoom);
  joinRoomBtn.classList.toggle("hidden", inRoom);
  roomCodeInput.classList.toggle("hidden", inRoom);
  leaveRoomBtn.classList.toggle("hidden", !inRoom);
  document.querySelector(".party-join")?.classList.toggle("hidden", inRoom);
  partyInviteEl.classList.toggle("hidden", !inRoom);
  partyCodeEl.textContent = inRoom ? net.code : "----";
  if (!inRoom && partyMode !== "solo" && !partyStatusEl.dataset.lock) {
    partyStatusEl.textContent =
      partyMode === "lan"
        ? "Локальная сеть: создайте комнату или введите код друга."
        : "Создайте комнату или введите код друга.";
  }
  const roster = net?.roster?.() || [];
  partyRosterEl.replaceChildren(...roster.map((player) => {
      const car = CARS.find((item) => item.id === player.car);
      const role = player.host ? "хост" : "друг";
      const you = player.self ? " · вы" : "";
      const row = document.createElement("div");
      row.textContent = `${player.name}${you} · ${role} · ${car?.name || player.car} · ${Math.floor(player.score || 0)}`;
      return row;
    }));
  partyHud.classList.toggle("hidden", !inRoom);
  partyHudCode.textContent = inRoom ? net.code : "----";
  const others = roster.filter((player) => !player.self);
  const waiting = others.filter((player) => !player.playing).length;
  if (!others.length) partyHudRoster.textContent = "Ждём друга";
  else if (playing && waiting) partyHudRoster.textContent = waiting === 1 ? "Друг ещё в гараже" : `${waiting} ещё в гараже`;
  else partyHudRoster.textContent = `В комнате ${roster.length} · Тандем до 14 м`;
}

const lobbyTabs = garage.querySelectorAll("[data-page]");
for (const tab of lobbyTabs) tab.addEventListener("click", () => {
  for (const other of lobbyTabs) {
    other.setAttribute("aria-pressed", String(tab === other));
    document.getElementById(other.dataset.page).hidden = tab !== other;
  }
  garage.querySelector(".pit-scroll").scrollTop = 0;
});

let coach;
const coachOption=document.getElementById("coach-option");
function availableModes() {
  if (net?.active) return MODES;
  const solo = MODES.filter(m => m.id !== "duel");
  if (partyMode === "solo" && world.kind === "touge") solo.push(hairpins);
  return solo;
}

function renderGarage() {
  showSetup(selected.id, selectedMap.id === "touge", guestLocked(), chosenHandling()==="realistic");
  showHandling();
  coachOption.hidden=world.kind!=="parking" || partyMode!=="solo" || !!net?.active;
  preview(course,selected,selectedMap);
  garage.querySelector(".current-car").textContent = selected.name;
  document.getElementById("v7-hero-img").src=import.meta.env.BASE_URL+"ui-v7/"+selectedMap.id+".jpg";
  document.getElementById("v7-hero-title").textContent=selectedMap.id==="wangan"?"ВАНГАН":selectedMap.name.toUpperCase();
  document.getElementById("v7-hero-car").textContent=selected.name;
  document.getElementById("v7-hero-model").src=import.meta.env.BASE_URL+"ui-v7/"+selected.id+".jpg";
  if (!net?.active && selectedMode.id === "duel") {
    selectedMode = MODES[1];
    rebuildLapEvent();
  }
  if (!playing) garageTools.show(selected, course, raining(),profileKey());
  document.getElementById("wangan-weather").hidden=selectedMap.id!=="wangan";
  renderParty();
  mapList.innerHTML = MAPS.map(
    (map) => `
      <button class="map-option map-${map.id}${map.id === selectedMap.id ? " active" : ""}" data-map="${map.id}" type="button"${guestLocked() ? " disabled" : ""}>
        <img class="v7-map-thumb" src="${import.meta.env.BASE_URL}ui-v7/${map.id}.jpg" alt=""><strong>${map.id === "wangan" ? "Ванган" : map.name}</strong>
        <span>${map.blurb}</span>
      </button>
    `,
  ).join("");
  modeList.innerHTML = availableModes().map(
    (mode) => `
      <button class="map-option${mode.id === selectedMode.id ? " active" : ""}" data-mode="${mode.id}" type="button"${guestLocked() ? " disabled" : ""}>
        <strong>${mode.name}</strong>
        <span>${mode.blurb}</span>
      </button>
    `,
  ).join("");
  garageLead.textContent = course.sector ? hairpins.blurb : selectedMap.blurb;
  if (guestLocked() && net.session().phase === "drive") startBtn.textContent = "Вернуться в заезд";
  else if (guestLocked()) startBtn.textContent = "Ждём старт хоста";
  else if (net?.active) startBtn.textContent = selectedMode.infinite ? "Выехать вместе без финиша" : "Выехать вместе";
  else if (course.sector) startBtn.textContent = "Старт · Две шпильки";
  else startBtn.textContent = selectedMode.infinite ? "Выехать без финиша" : selectedMap.start;
  startBtn.disabled = !canStartDrive();
  if (isDuel() && net.host) {
    startBtn.textContent = net.roster().length === 2 ? "Начать тандем" : "Для тандема нужны двое";
  }
  eventLabel.textContent = isDuel() ? "Тандем" : selectedMode.infinite ? "Бесконечные круги" : selectedMap.event;
  if (course.sector) eventLabel.textContent = "Две шпильки";
  carList.innerHTML = ACTIVE_CARS.map(
    (car) => `
      <button class="car-option${car.id === selected.id ? " active" : ""}" data-id="${car.id}" type="button">
        <img class="v7-car-thumb" src="${import.meta.env.BASE_URL}ui-v7/${car.id}.jpg" alt="">
        <strong>${car.name}</strong>
        <span>${car.blurb}</span>
      </button>
    `,
  ).join("");
  const drive = selected.drive;
  document.querySelector("#character").textContent = drive.engine + ". " + drive.tip;
  carSpecs.innerHTML = `
    <div><span class="label">Привод</span><strong>${drive.layout}</strong></div>
    <div><span class="label">Масса, кг</span><strong>${drive.mass}</strong></div>
    <div><span class="label">Отсечка</span><strong>${drive.redline}</strong></div>
  `;
}

function clearWorldScene() {
  fx.reset();captureBudget.reset();shadowBudget.reset();
  const drop=scene.children.filter(child=>!child.userData.keep);
  for(const child of drop)scene.remove(child);
  disposeTrees(drop,[scene,...cachedLocalRoots]);
  delete scene.userData.upgradeConcrete;
  delete scene.userData.parkingMaterials;
  scene.fog=null;scene.userData.volumetricLamps=[];scene.background=null;
}
function setMap(map) {
  if (map.id === selectedMap.id) return;
  if (guestLocked() && !applyingSession) return;
  selectedMap = map;
  planarRoad.invalidate();
  clearWorldScene();
  world = createMap(selectedMap);
  prepareAutoGarage(renderer,composer,bloom,scene,selectedMap.id);
  applyMapLook(scene, renderer, bloom, selectedMap.id);
  nightGrade.setMap(selectedMap.id);
  scene.userData.wanganWetness=undefined;
  rebuildLapEvent();
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  for (const child of scene.children) {
    if (child.userData.keep && child !== mesh.group && !child.userData.remote) child.visible = false;
  }
  if(!playing&&meshReady)prepareGarage();
  if (net?.host && !applyingSession) net.setSession({ map: map.id });
  renderGarage();
}

function setLoadStatus(text) {
  loadStatusEl.hidden = !text;
  loadStatusEl.textContent = text || "";
}

function meshIsReady() {
  return garageWarm && meshReady && mesh?.wheels?.length;
}

function canStartDrive() {
  if (!meshIsReady() || (guestLocked() && net.session().phase !== "drive")) return false;
  return !isDuel() || !net.host || net.roster().length === 2;
}

// Prepare the visible exterior for the same target used by RenderPass.
// Keep the menu interactive while the driver compiles the shaders.
async function warmGarage(ticket){
  const parallel=renderer.extensions.has("KHR_parallel_shader_compile");
  const car=mesh;
  car.exhaust??=createExhaust(car,selected.id);
  const visible=new THREE.Group();
  scene.traverseVisible(node=>{
    if(node.material)visible.children.push(node); // Read-only view, no reparenting.
  });
  fx.prepareDrive(renderer,visible.children);
  const previous=renderer.getRenderTarget();
  let ready;
  try{
    renderer.setRenderTarget(composer.readBuffer);
    if(parallel)ready=renderer.compileAsync(visible,camera,scene);
    else renderer.compile(visible,camera,scene);
  }finally{
    renderer.setRenderTarget(previous);
  }
  await ready;
  if(ticket!==preparation||mesh!==car||contextSuspended||playing)return;
  // The drive camera swaps wheel meshes and disables RX-7 refraction.
  // Compile that material permutation, not just the showroom one.
  const drive=new THREE.Group();
  const extra=car.exhaust.warmupObjects();
  const view=camera.clone();
  view.clearViewOffset();
  const at=car.group.position;
  const rig=cameraRig(),sx=Math.sin(state.yaw),sz=Math.cos(state.yaw);
  view.position.set(at.x-sx*rig.back,Math.min(cameraCeiling(at.y),at.y+rig.height),at.z-sz*rig.back);
  view.lookAt(at.x+sx*rig.lookAhead*.56,at.y+1.08,at.z+sz*rig.lookAhead*.56);
  view.fov=(world.kind==="touge"?55:62)+portraitFovBonus(view.aspect,mobileRenderDevice);
  view.updateProjectionMatrix();
  const target=renderer.getRenderTarget();
  try{
    car.detail?.update(6);
    car.group.traverseVisible(node=>{if(node.material)drive.children.push(node);});
    drive.children.push(...extra);
    renderer.setRenderTarget(composer.readBuffer);
    if(parallel)ready=renderer.compileAsync(drive,view,scene);
    else renderer.compile(drive,view,scene);
  }finally{
    renderer.setRenderTarget(target);
    car.detail?.restore();
  }
  await ready;
  if(ticket!==preparation||mesh!==car||contextSuspended||playing)return;
  // A real offscreen draw also primes driver pipelines and uploads geometry.
  const prev=renderer.getRenderTarget(),shadow=renderer.shadowMap.needsUpdate;
  try{
    car.detail?.update(6);
    renderer.setRenderTarget(composer.readBuffer);
    renderer.shadowMap.needsUpdate=getQuality().shadows;
    updateNightShadows(scene,view,state,getQuality().name);
    renderer.render(scene,view);
  }finally{
    car.detail?.restore();
    renderer.shadowMap.needsUpdate=shadow;
    renderer.setRenderTarget(prev);
  }
  await waitForWarmFrame(renderer.getContext(),()=>ticket!==preparation||playing||contextSuspended);
}

document.getElementById("quality").addEventListener("change",()=>{
  queueMicrotask(()=>{if(!playing&&meshReady)prepareGarage();});
});
let garageWarm=false;
let preparation=0,carWarning="";
async function prepareGarage(){
  const ticket=++preparation;
  garageWarm=false;
  startBtn.disabled=true;
  setLoadStatus("Подготовка графики…");
  updateLocalLights(scene,camera,performance.now());
  try{await warmGarage(ticket);}catch(error){console.warn("Shader warm-up skipped",error);}
  if(ticket!==preparation)return;
  garageWarm=true;
  scene.userData.v7LightTime=-Infinity;
  if(!meshReady)return;
  setLoadStatus(carWarning);
  startBtn.disabled=!canStartDrive();
  if(net?.active && net.session().phase==="drive" && !playing && !guestParked)startDrive();
}

async function setCar(car) {
  styling.loading();
  selected = car;
  const token = ++meshToken;
  carNameEl.textContent = selected.name;
  renderGarage();
  meshReady = false;
  startBtn.disabled = true;
  setLoadStatus(car.model === "rx7" || car.model === "aoyama" || car.model === "s15" ? `Загрузка ${car.name}…` : "Загрузка машины…");
  try {
    const {mesh:nextMesh,warning,applyStyle}=await localModels.get(car.id,async()=>{
      const nextMesh=await buildMesh(car);
      if(nextMesh.wheels?.length!==4){disposeTrees([nextMesh.group],[scene,...cachedLocalRoots]);throw new Error("не найдены четыре колеса");}
      let warning="";
      try{await installInterior(nextMesh,car);}catch(error){warning="Салон недоступен. Можно ехать с внешней камерой.";console.warn(warning,error);}
      // Write the nearby car's opaque depth before shading the track behind it.
      nextMesh.group.traverse(o=>{
        if(o.isMesh && o.renderOrder===0 && o.material?.depthWrite && !o.material.transparent)
          o.renderOrder=-2;
      });
      cachedLocalRoots.add(nextMesh.group);
      return {mesh:nextMesh,warning,applyStyle:bindStyle(nextMesh.group,car,nextMesh)};
    });
    if(token!==meshToken)return;
    mesh.detail?.restore();
    nextMesh.detail??=bindVehicleDetail(nextMesh,car.id);
    styling.show(car.id,applyStyle);
    mirror(null);sideMirrors(null);captureBudget.reset();
    mesh.setInterior?.(false);
    mesh.exhaust?.(false,1);
    scene.remove(mesh.group);
    mesh = nextMesh;
    mesh.group.userData.keep = true;
    scene.add(mesh.group);applySceneQuality(scene);
    state = createVehicleState(selected, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
    meshReady=true;
    carWarning=warning;
    if(!playing)prepareGarage();
    else setLoadStatus(warning);
    if (net?.active) net.setProfile({ car: selected.id, name: net.host ? "Хост" : "Друг" });
  } catch (error) {
    if (token !== meshToken) return;
    console.error(error);
    setLoadStatus(`${selected.name} · ${error.message}. Нажмите на машину для повтора.`);
  } finally {
    if (token === meshToken && garageWarm) {
      startBtn.disabled = !canStartDrive();
      if (meshIsReady() && net?.active && net.session().phase === "drive" && !playing) startDrive();
    }
  }
}

function hideFinish() {
  finished = false;
  finishEl.classList.add("hidden");
}

function frameGarage() {
  if (!inspect.hidden) return camera.clearViewOffset();
  const width = window.innerWidth, height = window.innerHeight;
  const panel = garage.querySelector(".garage-card").getBoundingClientRect();
  if (width - panel.right > 290) camera.setViewOffset(width, height, -panel.right / 2, 0, width, height);
  else camera.clearViewOffset();
}

function showGarage() {
  mesh.detail?.restore();
  mesh.lifted=false;
  closePauseV7(false);
  captureBudget.reset();shadowBudget.reset();mirror(null);sideMirrors(null);
  touchInput.clear();
  garageTools.leave();
  feedback.clear();
  playing = false;
  const qualityChanged=prepareAutoGarage(renderer,composer,bloom,scene);
  cameraMode = 0;
  mesh.setInterior?.(false);
  hud.classList.remove("driver");
  hideFinish();
  audio.stop();
  mesh.exhaust?.(false,1);
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  lapEvent.reset();
  garage.classList.remove("hidden");
  camera.near = .1;
  camera.fov = 49;
  camera.updateProjectionMatrix();
  frameGarage();
  hud.classList.add("hidden");
  touchEl.classList.add("hidden");
  if (net?.active) net.setProfile({ playing: false, score });
  if (net?.host && (net !== lanNet || net.session().phase !== "lobby")) net.setSession({ phase: "lobby" });
  else if (net?.active && net.session().phase === "drive") guestParked = true;
  renderGarage();
  if(qualityChanged && meshReady)prepareGarage();
}

function syncTouchPad() {
  const show = playing && !finished && !pausedV7 && !garageTools.active && wantsTouchPad();
  if(!show)touchInput.clear();
  touchEl.classList.toggle("hidden", !show);
  const restart=touchEl.querySelector('[data-touch="restart"]');
  if(restart)restart.hidden=!course?.sector;

}

function cameraCeiling(y) {
  if (world.kind === "touge" || world.kind === "wangan") return (y || 0) + 8;
  const floorY = floorHeightFromY(y);
  const onRamp = Math.abs((y || 0) - floorY) > 0.3;
  if (onRamp) return (y || 0) + 4.6;
  if (floorY >= (FLOOR_COUNT - 1) * FLOOR_H) return floorY + 5.2;
  return floorY + FLOOR_H - 0.55;
}

function cameraRig() {
  const compact = window.innerHeight < 520 || window.innerWidth < 720;
  if (cameraMode === 2) {
    return compact ? { back: 3.1, height: 1.28, lookAhead: 10 } : { back: 3.4, height: 1.46, lookAhead: 12 };
  }
  if (cameraMode === 1) return compact ? { back: 3.6, height: 1.42, lookAhead: 10 } : { back: 4.2, height: 1.7, lookAhead: 12 };
  return compact ? { back: 5.4, height: 2.05, lookAhead: 9 } : { back: 7.65, height: 2.55, lookAhead: 9 };
}

const chase = createChase();
const driverView = createDriverView();
const mirror = createRearMirror(renderer, scene);
const sideMirrors = createSideMirrors(renderer, scene);
function changeCamera(direct = false) {
  const hasSeat = !!mesh.updateCockpit;
  if (direct && !hasSeat) return;
  captureBudget.reset();shadowBudget.reset();
  cameraMode = direct ? (cameraMode === DRIVER ? 0 : DRIVER) : nextCamera(cameraMode, hasSeat);
  snapCamera();
}
let clearance = Infinity;
function snapCamera() {
  if(cameraMode===DRIVER)mesh.detail?.restore();
  mesh.setInterior?.(cameraMode === DRIVER);
  hud.classList.toggle("driver", cameraMode === DRIVER);
  chase.reset(state);
  clearance = Infinity;
  updateCamera(0, true);
}

function clearSeries() {
  chain.reset();
  feedback.clear();
  holdEl.style.transform = "scaleX(0)";
  comboEl.textContent = "Комбо x1";
  meterFill.style.width = "0%";
  meterFill.closest("#drift-meter").dataset.zone = "idle";
  angleEl.textContent = "0°";
}

function recoverVehicle() {
  clearSeries();
  feedback.notify("break","Возврат · серия сброшена",false);
  coach?.reset();
  const { wheels, damage, dent } = state;
  resetVehicle(state, world.recover(state));
  state.damage = damage;
  state.dent = dent;
  state.wheels = wheels.map(w => ({ ...w, omega: 0, slip: 0, travel: 0, velocity: 0 }));
}

function resetRun() {
  mesh.lifted=false;
  fx.reset();
  resetVehicle(state, currentSpawn());
  score = 0;
  totals.reset();
  scoreEl.textContent = "0";
  clearSeries();
  lapEvent.reset();
  hideFinish();
  eventProgressEl.textContent = "0%";
  eventLapEl.textContent = course.sector ? "T · заново" : "Круг 1";
  eventClipsEl.textContent = "Клипы 0";
}

function startDrive() {
  if (!canStartDrive()) return;
  if (!inspect.hidden) inspectCar(false);
  activeHandling=chosenHandling();
  activeTransfer=activeHandling==="realistic"&&transferAssist.checked;
  activeAssist=activeHandling==="sport"?assist.valueAsNumber/100:0;
  carNameEl.textContent=selected.name+" · "+profiles[activeHandling];
  closePauseV7(false);
  captureBudget.reset();shadowBudget.reset();
  touchInput.clear();
  resetRun();
  coach=!coachOption.hidden && document.getElementById("coach-toggle").checked ? createCoach() : null;
  eventLabel.parentElement.classList.toggle("training",!!coach);
  garageTools.show(selected, course, raining(),profileKey());
  garageTools.begin(mesh, Boolean(net?.active));
  duelLabel.textContent = "";
  duelStart = net?.host ? Date.now() : net?.session().start || Date.now();
  guestParked = false;
  playing = true;
  garage.classList.add("hidden");
  camera.clearViewOffset();
  hud.classList.remove("hidden");
  syncTouchPad();
  snapCamera();
  overrun = createOverrun();
  audio.start();
  if (net?.active) net.setProfile({ playing: true, score: 0, car: selected.id });
  if (net?.host) net.setSession({ phase: "drive", start: duelStart, wet: wet(), map: selectedMap.id, mode: selectedMode.id });
  if (net?.active) setPartyStatus(net.host ? "Заезд начался. Друзья появляются рядом на старте." : "Хост начал заезд.");
  renderParty();
  lastTime = performance.now();
}

function showFinish(eventState) {
  closePauseV7(false);
  touchInput.clear();
  finished = true;
  mesh.exhaust?.(false,1);
  audio.stop();
  document.getElementById("watch").hidden = !!net?.active;
  againBtn.hidden = !!net?.active;
  if (net?.active) net.setProfile({ score, playing: false });
  finishScoreEl.textContent = scoreFormat.format(Math.floor(score));
  const values = totals.display(score);
  ["angle-total","transition-total","clip-total"].forEach((id,i)=>{
    document.getElementById(id).textContent = values[i].toLocaleString("ru-RU");
  });
  document.getElementById("role-note").hidden = !isDuel();
  finishClipsEl.textContent = String(eventState.clips);
  finishLeadEl.textContent = isDuel() ? "Тандем завершён" : `${selected.name}: ${selectedMap.finish}`;
  finishEl.querySelector(".eyebrow").textContent = course.sector ? "Сектор пройден" : "Круг закрыт";
  againBtn.textContent = course.sector ? "Ещё попытка · T" : "Ещё круг";
  if (course.sector) finishLeadEl.textContent = selected.name + " · Две шпильки";
  if(coach) finishLeadEl.textContent+=" · "+coach.view().join(" · ");
  finishEl.classList.remove("hidden");
  touchEl.classList.add("hidden");
}

function readInput() {
  input.kick = false;
  if (finished) {
    input.steer = 0;
    input.throttle = 0;
    input.brake = 1;
    input.handbrake = true;
    return;
  }
  if(pausedV7){input.steer=0;input.throttle=0;input.brake=0;input.handbrake=false;return;}
  const left = keys.has("KeyA") || keys.has("ArrowLeft") || touch.left;
  const right = keys.has("KeyD") || keys.has("ArrowRight") || touch.right;
  const pad = playing && document.hasFocus() && navigator.getGamepads ?
    readPad(Array.from(navigator.getGamepads()).find(p => p?.mapping === "standard")) : null;
  const partial = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const gas = keys.has("KeyW") || keys.has("ArrowUp") || touch.gas;
  const stop = keys.has("KeyS") || keys.has("ArrowDown") || touch.brake;
  input.digitalSteer=Boolean(left||right);
  input.steer = left || right ? Number(left) - Number(right) : pad?.steer || 0;
  input.throttle = gas ? (partial ? selected.drive.arcThrottle : 1) : pad?.throttle || 0;
  input.brake = stop ? (partial ? 0.4 : 1) : pad?.brake || 0;
  input.handbrake = keys.has("Space") || touch.handbrake || pad?.handbrake;
  input.kick = keys.has("KeyF") || touch.kick || pad?.kick;
  if (pad?.shift && pad.shift !== lastPadShift && setup().manual) shift(state, pad.shift);
  lastPadShift = pad?.shift || 0;
}

function updateCamera(dt, reset = false) {
  if (cameraMode === DRIVER && mesh.updateCockpit) {
    mesh.setInterior?.(true);
    return driverView(camera, mesh.chassis, state, dt, reset, keys.has("KeyB"), mesh.eye);
  }
  camera.near = .1;
  const rig = cameraRig();
  const {yaw, pitch, pace, back} = chase.step(state, dt, cameraMode, rig);
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
  const parking = world.kind === "parking";
  let allowed = back;
  if (parking) {
    allowed = columnLimit(world.columns, state.x, state.z, dx, dz, back);
    for (const [pos, dir, span] of [[state.x, dx, GARAGE_W], [state.z, dz, GARAGE_D]]) {
      if (Math.abs(dir) > .001) allowed = Math.min(allowed,
        Math.max(.45, (span*.5-.6-Math.sign(dir)*pos)/Math.abs(dir)));
    }
  }
  // Recover distance slowly after an obstruction, without lagging behind
  // the car's translation or switching the aim to a different road sample.
  clearance = Math.min(allowed, clearance + dt*5);
  const target = new THREE.Vector3(state.x + dx*clearance, 0, state.z + dz*clearance);
  if (!parking) {
    const hit = world.nearest(target.x, target.z, state.y);
    const amount = Math.max(0, Math.abs(hit.lateral)-world.roadHalf+.45);
    target.addScaledVector(hit.sample.normal, -Math.sign(hit.lateral)*amount);
  }
  const base = state.y || 0;
  const y = Math.min(cameraCeiling(base), base + rig.height + Math.max(-1.25, Math.tan(pitch)*clearance));
  target.y = reset ? y : camera.position.y + (y-camera.position.y)*(-Math.expm1(-12*dt));
  camera.position.copy(target);
  const lead = rig.lookAhead * .56;
  camera.lookAt(state.x-dx*lead, base+1.08-Math.tan(pitch)*lead*.66, state.z-dz*lead);
  const fov = (world.kind === "touge" && cameraMode === 0 ? 55 : 62)
    + (getQuality().fovKick ? 2.4*pace : 0) + portraitFovBonus(camera.aspect,mobileRenderDevice);
  camera.fov += (fov-camera.fov)*(reset ? 1 : -Math.expm1(-3*dt));
  camera.updateProjectionMatrix();
}

let hudFrame=null;
function updateScore(dt, crashed, clip) {
  const angle = Math.abs(state.slip);
  const drifting = !finished && state.speed > 8 && angle > 0.16 && angle < 1.15;
  let bonus = 0;
  let partner, nearest = Infinity;
  if (net?.active) {
    for (const other of remotes.list()) {
      if (!other.pose.ready || other.target?.playing === false || performance.now() - other.received > 350) continue;
      const distance = Math.hypot(state.x-other.pose.x,state.z-other.pose.z);
      if (distance < nearest) { nearest = distance; partner = other.pose; }
      if (drifting && !crashed) bonus = Math.max(bonus, tandemQuality(state, other.pose));
    }
  }
  const reason=net?.active&&!bonus?tandemReason(state,partner):"";
  if (finished) return false;
  const result = chain.update(state, dt, crashed, bonus, clip);
  let factor = 1;
  if (isDuel()) {
    const elapsed = (Date.now() - duelStart) / 1000;
    const lead = (elapsed < 45) === net.host;
    duelLabel.textContent = (lead ? "Веди" : "Преследуй") + " · " + Math.max(0, Math.ceil((elapsed < 45 ? 45 : 90) - elapsed)) + " с";
    factor = lead ? .6 + .4 * bonus : 1.6 * bonus;
  }
  score += result.points * factor;
  totals.add(result,factor);
  feedback.update(result);
  hudFrame={result,bonus,reason};
  return result.drifting;
}
const driftMeter=document.getElementById("drift-meter");
const scoreFormat=new Intl.NumberFormat("ru-RU");
function flushScoreHud(){
  if(!hudFrame)return;
  const {result,bonus,reason}=hudFrame;hudFrame=null;
  dashboard(state,bonus,reason);
  holdEl.style.transform = `scaleX(${result.hold / .8})`;
  if(driftMeter.dataset.zone!==result.zone)driftMeter.dataset.zone=result.zone;
  setHudText(scoreEl, scoreFormat.format(Math.floor(score)));
  setHudText(comboEl, `Комбо x${result.combo}`);
  setHudText(speedEl, String(Math.round(Math.abs(state.speed) * 3.6)));
  const deg=Math.round(Math.abs(state.slip)*180/Math.PI);
  const side=activeTransfer && !state.reverse && deg>=4 && deg<90 ? (state.slip>0?"←":"→") : "";
  setHudText(angleEl, `${side}${deg}°`);
  meterFill.style.width=`${Math.min(100,(deg/70)*100)}%`;
}

function updateEventHud(eventState) {
  if(coach){
    const [label,value,detail]=coach.view();
    setHudText(eventLabel,label);
    setHudText(eventProgressEl, value);
    setHudText(eventLapEl, detail);
    setHudText(eventClipsEl, "Круг "+eventState.lap+" · "+Math.round(eventState.progress*100)+"%");
    return;
  }
  setHudText(eventProgressEl, `${Math.round(eventState.progress * 100)}%`);
  setHudText(eventLapEl, course.sector ? "T · заново" : `Круг ${eventState.lap}`);
  setHudText(eventClipsEl, `Клипы ${eventState.clips}`);
}

// Reflective Wangan is asphalt after rain, not a driving-physics weather
// toggle. Preserve the existing rain(), input.wet, scores and LAN.
function updateVisualRoad(dt){
  if(world.kind!=="wangan")return;
  const goal=document.getElementById("wangan-surface").value==="dry"?0:.94;
  const old=scene.userData.wanganWetness??goal;
  scene.userData.wanganWetness=THREE.MathUtils.lerp(old,goal,1-Math.exp(-dt*3.2));
  scene.userData.weatherBlend=scene.userData.wanganWetness;
}
function renderRoadReflection(now,quality,dt,anchor=state){
  const water=world.kind==="wangan"?(scene.userData.wanganWetness??.94):world.kind==="touge"?(scene.userData.weatherBlend??0):0;
  if(quality==="low"){
    // Keep the road shader and weather, skip the extra scene camera.
    planarRoad.invalidate();
    contactAO.setRoad(world,anchor,raining(),scene.userData.weatherBlend,0,water);
    return;
  }
  const roadY=world.nearest(anchor.x,anchor.z,anchor.y||0)?.sample?.point?.y??(anchor.y||0);
  volume.setContext(world.kind,roadY,water,quality);
  const strength=planarRoad(world,anchor,camera,now,quality,water,dt,()=>captureBudget.claim("road"));
  contactAO.setRoad(world,anchor,raining(),scene.userData.weatherBlend,strength,water);
}
let lastGarageDraw=-Infinity;
function tick(now) {
  if(contextSuspended){lastTime=now;requestAnimationFrame(tick);return;}
  // Avoid compiling the whole scene twice (with and without headlamps).
  if(!garageWarm){lastTime=now;requestAnimationFrame(tick);return;}
  if(!playing&&!garageTools.active&&now-lastGarageDraw<(mobileRenderDevice&&innerWidth<innerHeight?200:33)){requestAnimationFrame(tick);return;}
  if(!playing)lastGarageDraw=now;
  captureBudget.begin();
  if(pausedV7&&!net?.active){lastTime=now;if(pauseDirtyV7){pauseDirtyV7=false;composer.render();}requestAnimationFrame(tick);return;}
  performancePanel.begin();
  const dt = Math.max(0, Math.min(0.35, (now - lastTime) / 1000));
  lastTime = now;
  updateUrbanAtmosphere(scene,dt);
  updateVisualRoad(dt);
  if(playing&&!pausedV7&&!finished&&!garageTools.active&&!document.hidden)updateAutoQuality(dt*1000,renderer,composer,bloom,scene,true);
  const q=getQuality(),qualityName=q.name;
  if(playing||garageTools.active)updateLocalLights(scene,camera,now);
  const qualityStatus=document.getElementById("quality-status");if(qualityStatus&&qualityStatus.textContent!==qualityLabel())qualityStatus.textContent=qualityLabel();
  const endPerf=()=>performancePanel.enabled&&performancePanel.end({map:world.kind,quality:qualityName,car:selected.id,camera:cameraMode,wet:raining(),playing,mode:garageTools.active?"photo/replay":finished?"finished":"normal"});
  volume.enabled=q.name!=="low";
  lens.lensEnabled.value=q.lens;
  contactAO.enabled=q.contactAO;
  contactAO.setQuality(q.contactTier);
  smaa.enabled=q.aa==="smaa";
  fxaa.enabled=q.aa==="fxaa";
  lens.speed.value=0;
  lens.wetGlass.value=playing && cameraMode===DRIVER && !keys.has("KeyB") && raining() ? 1 : 0;
  lens.time.value+=dt;
  if (garageTools.active) {
    mesh.detail?.restore();
    for(const remote of remotes.list())remote.mesh.detail?.restore();
    updateRain(raining(), camera, dt, 0, rainVisible(), world);
    updateNightShadows(scene,camera,null,qualityName);
    renderer.shadowMap.needsUpdate=q.shadows&&shadowBudget.claim(now,qualityName,world,playing?state:camera.position,state.yaw);
    garageTools.render(dt,anchor=>renderRoadReflection(now,qualityName,dt,anchor||state));
    endPerf();
    requestAnimationFrame(tick);
    return;
  }
  if (finished && playing) {
    updateRain(raining(), camera, dt, 0, rainVisible(), world);
    if (isDuel()) {
      const rival = net.roster().find(p => !p.self);
      if (rival) {
        const diff = Math.floor(score) - Math.floor(rival.score);
        finishLeadEl.textContent = (diff > 0 ? "Победа" : diff < 0 ? "Поражение" : "Ничья") +
          " · соперник " + Math.floor(rival.score);
      }
    }
    updateNightShadows(scene,camera,state,qualityName);
    renderer.shadowMap.needsUpdate=q.shadows&&shadowBudget.claim(now,qualityName,world,playing?state:camera.position,state.yaw);
    renderRoadReflection(now,qualityName,dt);
    composer.render();
    endPerf();
    requestAnimationFrame(tick);
    return;
  }
  readInput();

  if (playing && meshIsReady()) {
    input.handling=resolveHandling(activeHandling,partyMode,!!net?.active);
    input.transferAssist=activeTransfer && input.handling==="realistic";
    input.driftAssist=input.handling==="sport"?activeAssist:0;
    input.tune = { ...setup(), ...garageTools.parts() };
    input.wet = raining();
    const impact = net?.active ? bumpRemotes(now) : 0;
    // Keep clips, score and finish detection in sync on slow displays.
    const driveDt=driveStepDuration(dt,!!net?.active);
    const ticks = Math.max(1, Math.ceil(driveDt * 30));
    const h = driveDt / ticks;
    let lastEventHud=null;
    for (let i = 0; i < ticks && !finished; i++) {
      const result = stepVehicle(state, input, h, world);
      result.crashed ||= i === 0 && impact > 10;
      const eventState = lapEvent.update(state, result.crashed, h);
      if (isDuel()) {
        eventState.finished = Date.now() - duelStart >= 90000;
        eventState.lapJustCompleted = false;
      }
      const drifting = updateScore(h, result.crashed, eventState.lastClip);
      garageTools.update(state, dt/ticks, score, eventState, remotes.list(), isDuel());
      if (eventState.lapJustCompleted) totals.newLap();
      coach?.step(state,h,result.crashed);
      lastEventHud=eventState;
      if (eventState.finished) showFinish(eventState);
      fx.emit(state, drifting, h, raining(), mesh.appearance?.smoke);
    }
    flushScoreHud();if(lastEventHud)updateEventHud(lastEventHud);
    const pop = overrun(state, dt, mesh.appearance?.fire==="shift");
    audio.update(state, input.wet, dt, pop, {interior: cameraMode===DRIVER, surface: world.kind});
    const flame=pop && mesh.appearance?.fire!=="off";
    if (flame && !mesh.exhaust) mesh.exhaust = createExhaust(mesh, state.spec.id);
    mesh.exhaust?.(flame, dt);
    state.wet = input.wet;
    syncVehicleMesh(mesh, state, driveDt);
    updateCamera(driveDt);
    if (net?.active) {
      net.sendPose({
        x: state.x,
        y: state.y || 0,
        z: state.z,
        yaw: state.yaw,
        playing: !finished,
        speed: state.speed,
        slip: state.slip,
        steer: state.steerVisual,
        wheelAngle: state.wheelAngle,
        roll: state.roll,
        pitch: state.pitch,
        roadPitch: state.roadPitch,
        roadRoll: state.roadRoll,
        rearSpin: state.rearSpin,
        rearLocked: state.rearLocked,
        damage: state.damage, burnout: state.burnout,
        reverse: state.reverse,
        score,
      });
      if (!finished && now - lastScorePush > 400) {
        lastScorePush = now;
        net.setProfile({ score, playing: true, car: selected.id });
      }
    }
  } else if (mesh?.group) {
    const distance = inspect.hidden ? 1 : Math.max(.74, .94 / camera.aspect);
    camera.position.set(
      course.spawn.x - 4.9 * distance,
      Math.min((course.spawn.y || 0) + (inspect.hidden ? 3.05 : 2.05), cameraCeiling(course.spawn.y || 0)),
      course.spawn.z - 5.1 * distance,
    );
    camera.lookAt(course.spawn.x, (course.spawn.y || 0) + 0.85, course.spawn.z);
    updateLocalLights(scene,camera,now);
    mesh.group.rotation.y = state.yaw + (inspect.hidden ? Math.sin(now * 0.0004) * 0.12 : turn.valueAsNumber * Math.PI / 180);
    if (net?.active) {
      net.sendPose({
        x: state.x,
        y: state.y || 0,
        z: state.z,
        yaw: state.yaw,
        playing: false,
        speed: 0,
        slip: 0,
        steer: 0,
        score,
      });
    }
  }

  if (net?.active && !net.host && !playing && !guestParked && meshIsReady() && net.session().phase === "drive") {
    startDrive();
  }
  if(playing&&cameraMode!==DRIVER)mesh.detail?.update(camera.position.distanceTo(mesh.group.position));
  remotes.update(dt);
  for (const remote of remotes.list()) {
    remote.mesh.detail?.update(playing?camera.position.distanceTo(remote.mesh.group.position):0);
    const pose = remote.pose;
    if (!pose.ready) continue;
    const drifting = pose.speed > 8 && Math.abs(pose.slip) > 0.16 && Math.abs(pose.slip) < 1.15;
    fx.emit(pose, drifting, dt, raining());
  }

  fx.update(dt);
  if(playing && cameraMode !== DRIVER) lens.speed.value=THREE.MathUtils.smoothstep(state.speed, 18, 53);
  lens.wiperPhase.value=mesh?.wiperPhase?.()||0;
  updateRain(raining(), camera, dt, state.speed || 0, rainVisible(), world);
  mirror(playing && cameraMode === DRIVER && !keys.has("KeyB") ? mesh.chassis : null, now, getQuality().name, mesh.eye,urgent=>{if(urgent)captureBudget.reset();return captureBudget.claim("rear");});
  sideMirrors(playing && cameraMode === DRIVER && !keys.has("KeyB") ? mesh.chassis : null, camera, now, getQuality().name,()=>captureBudget.claim("side"));
  const sideBounds=sideMirrors.screenBounds();
  lens.sideMirrorRectA.value.copy(sideBounds[0]);
  lens.sideMirrorRectB.value.copy(sideBounds[1]);
  lens.mirrorRect.value.copy(mirror.screenBounds(camera));
  updateNightShadows(scene,camera,playing?state:null,qualityName);
  renderer.shadowMap.needsUpdate=q.shadows&&shadowBudget.claim(now,qualityName,world,playing?state:camera.position,state.yaw);
  renderRoadReflection(now,qualityName,dt);
  composer.render();
  endPerf();
  requestAnimationFrame(tick);
}

mapList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-map]");
  if (!button) return;
  const map = MAPS.find((item) => item.id === button.dataset.map);
  if (map) setMap(map);
});

modeList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-mode]");
  if (!button) return;
  const mode = availableModes().find((item) => item.id === button.dataset.mode);
  if (!mode || mode.id === selectedMode.id) return;
  if (guestLocked()) return;
  selectedMode = mode;
  rebuildLapEvent();
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  if (net?.host) net.setSession({ mode: mode.id });
  renderGarage();
});

carList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  const car = ACTIVE_CARS.find((item) => item.id === button.dataset.id);
  if (car) setCar(car);
});

handlingList.addEventListener("click",event=>{
  const button=event.target.closest("[data-handling]");
  if(!button||button.disabled||playing)return;
  preference=button.dataset.handling;
  renderGarage();
});
assist.addEventListener("input",()=>{assistValue.value=assist.value+"%";});
assist.addEventListener("change",()=>{if(!playing)renderGarage();});
document.getElementById("chassis-kit").addEventListener("change",renderGarage);
transferAssist.addEventListener("change",()=>{
  transferChoices.set(selected.id+"."+document.getElementById("chassis-kit").value,transferAssist.checked);
  refreshKit();
});
function refreshKit(){
  if(!playing&&chosenHandling()==="realistic"){
    showHandling();
    garageTools.show(selected,course,raining(),profileKey());
  }
}
document.getElementById("setup").addEventListener("change",refreshKit);
document.getElementById("stock").addEventListener("click",refreshKit);
startBtn.addEventListener("click", startDrive);
againBtn.addEventListener("click", startDrive);
garageBtn.addEventListener("click", showGarage);

function setPartyStatus(text, lock = false) {
  partyStatusEl.textContent = text;
  if (lock) partyStatusEl.dataset.lock = "1";
  else delete partyStatusEl.dataset.lock;
}

function applySession(session) {
  if (!session || !net?.active) return;
  applyingSession = true;
  if (!net.host && session.hostId) setWeather(session.wet === true);
  const map = MAPS.find((item) => item.id === session.map);
  const mode = MODES.find((item) => item.id === session.mode);
  if (map && map.id !== selectedMap.id) setMap(map);
  if (mode && mode.id !== selectedMode.id) {
    selectedMode = mode;
    rebuildLapEvent();
  }
  if (session.phase === "lobby") guestParked = false;
  if (session.phase === "drive" && !playing && meshIsReady() && (net.host || !guestParked)) startDrive();
  if (session.phase === "lobby" && playing && !net.host) showGarage();
  if (session.phase === "lobby" && !playing) {
    resetVehicle(state, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
  }
  if (!net.host && session.hostId && session.phase === "lobby") {
    setPartyStatus("Вы в комнате. Хост выбирает карту и стартует.");
  } else if (!net.host && net.active && !net.roster().some((player) => player.host)) {
    setPartyStatus("Вы в комнате. Ждём хоста.");
  }
  if (!net.host && session.hostId && session.phase === "drive" && playing) {
    setPartyStatus("Хост начал заезд.");
  }
  applyingSession = false;
  renderGarage();
}

function syncRemoteRoster(roster) {
  const mySlot = localSlot();
  const me = roster.find((player) => player.self);
  if (net !== lanNet && me && me.slot !== mySlot) net.setProfile({ slot: mySlot });
  if (!playing) {
    resetVehicle(state, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
  }
  const seen = new Set();
  const ordered = orderedRoster();
  for (const player of roster) {
    if (player.self) continue;
    seen.add(player.id);
    remotes.setProfile(player.id, player);
    const slot = Math.max(0, ordered.findIndex((item) => item.id === player.id));
    remotes.placeIfWaiting(player.id, spawnForSlot(world.spawn, slot));
  }
  for (const remote of remotes.list()) {
    if (!seen.has(remote.id)) remotes.remove(remote.id);
  }
  // Regular score updates shouldn't rebuild the hidden garage mid-race.
  if (!playing || !net.active) renderGarage();
}

const netHandlers = {
  getMap: () => selectedMap.id,
  getMode: () => selectedMode.id,
  getWet: wet,
  onStatus(status, detail) {
    if (status === "idle") {
      setPartyStatus(
        partyMode === "lan"
          ? "Локальная сеть: создайте комнату или введите код друга."
          : "Создайте комнату или введите код друга.",
      );
      return;
    }
    setPartyStatus(detail || status, status === "error" || status === "connecting");
  },
  onRoster: syncRemoteRoster,
  onSession: applySession,
  onHost() {
    if (net === lanNet && playing && net.session().phase === "lobby") showGarage();
    saveRoom();
    setPartyStatus("Отправьте другу ссылку из адресной строки или код комнаты.");
    renderGarage();
  },
  onPose(id, pose) {
    remotes.setPose(id, pose);
  },
  onLeave(id) {
    remotes.remove(id);
  },
};

const onlineNet = createNet(netHandlers);
const lanNet = createLanNet(netHandlers);
net = onlineNet;

async function switchPartyMode(nextMode) {
  if (nextMode === partyMode) return;
  if (net?.active || net?.status==="connecting") {
    await net.leave();
    remotes.clear();
    sessionStorage.removeItem(ROOM_KEY);
  }
  partyMode = nextMode;
  net = partyMode === "lan" ? lanNet : onlineNet;
  if (course.sector) {
    rebuildLapEvent();
    resetVehicle(state, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
  }
  syncRoomUrl();
  delete partyStatusEl.dataset.lock;
  renderGarage();
}

partyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-party]");
  if (!button) return;
  switchPartyMode(button.dataset.party);
});

// Pointer capture + per-pointer ownership prevents stuck acceleration on
// rotation, switching apps, lost capture, or lifting only one of two fingers.
touchEl.addEventListener("pointerdown", (event) => {
  const button=event.target.closest("[data-touch]");
  if(!button||button.hidden||button.disabled||!playing||finished||garageTools.active)return;
  if(event.pointerType==="mouse"&&event.button!==0)return;
  event.preventDefault();
  audio.resume?.();
  try{button.setPointerCapture(event.pointerId);}catch{/* Global release fallback below. */}
  const name=button.dataset.touch;
  if(name==="up"||name==="down"){
    if(setup().manual)shift(state,name==="up"?1:-1);
    return;
  }
  if(name==="recover"){
    recoverVehicle();snapCamera();return;
  }
  if(name==="restart"){
    if(course.sector)startDrive();return;
  }
  if(name==="camera"){changeCamera();return;}
  if(name==="garage"){showGarage();return;}
  touchInput.press(event.pointerId,name);
});
const releaseTouchPointer=event=>touchInput.release(event.pointerId);
touchEl.addEventListener("lostpointercapture",releaseTouchPointer);
window.addEventListener("pointerup",releaseTouchPointer,true);
window.addEventListener("pointercancel",releaseTouchPointer,true);
window.addEventListener("pagehide",()=>touchInput.clear());
document.addEventListener("visibilitychange",()=>{
  if(document.visibilityState==="hidden"){touchInput.clear();keys.clear();}
  else lastTime=performance.now();
});

window.addEventListener("keydown", (event) => {
  if (!inspect.hidden) {
    if (event.code === "Escape") inspectCar(false);
    return;
  }
  if (event.repeat && (event.code === "Escape" || event.code === "Pause")) return;
  if(pausedV7){if(event.code==="Escape"||event.code==="Pause")closePauseV7();return;}
  if(playing&&event.code==="Pause"&&!event.repeat){openPauseV7();return;}
  if (garageTools.active) {
    if (["Escape","KeyP","KeyV"].includes(event.code) && !event.repeat){garageTools.resume();syncTouchPad();}
    return;
  }
  if (playing && !event.repeat && ["KeyP","KeyV"].includes(event.code)) {
    garageTools.view(event.code === "KeyP" ? "photo" : "replay");
    if(garageTools.active){touchInput.clear();syncTouchPad();}
    if (garageTools.active && cameraMode === DRIVER) {
      mesh.setInterior?.(false);
      mirror(null);
      sideMirrors(null);
      camera.near = .1;
      camera.fov = 58;
      camera.updateProjectionMatrix();
      camera.position.set(4, 2.4, -5).applyMatrix4(mesh.group.matrixWorld);
    }
    return;
  }
  if (!playing && event.target.closest?.("input,select,button,textarea")) return;
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  if(playing && event.code==="KeyH" && !event.repeat) hud.classList.toggle("hidden");
  if(playing && !finished && !event.repeat && event.code==="KeyJ") {
    toggleLift();
  }
  keys.add(event.code);
  if (playing && course.sector && !event.repeat && event.code === "KeyT") startDrive();
  if (playing && !finished && !event.repeat && setup().manual) {
    if (event.code === "KeyE") shift(state, 1);
    if (event.code === "KeyQ") shift(state, -1);
  }
  if (!event.repeat && event.code === "KeyR" && playing && !finished) {
    recoverVehicle();
    snapCamera();
  }
  if (!event.repeat && event.code === "Digit1" && playing) changeCamera(true);
  if (!event.repeat && event.code === "KeyC" && playing) {
    changeCamera();
  }
  if (event.code === "Escape") showGarage();
});

window.addEventListener("blur", () => {
  keys.clear();
  touchInput.clear();
});

const resetRotatedTouch=()=>{touchInput.clear();syncTouchPad();};
window.addEventListener("orientationchange",resetRotatedTouch);
screen.orientation?.addEventListener?.("change",resetRotatedTouch);
window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

window.addEventListener("resize", () => {
  pauseDirtyV7=true;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyRenderScale(renderer,composer);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (!playing) frameGarage();
  syncTouchPad();
});

function bumpRemotes(now) {
  let impact = 0;
  for (const remote of remotes.list()) {
    if (!remote.pose.ready || remote.target?.playing === false || now - remote.received > 350) continue;
    impact = Math.max(impact, carContact(state, remote.pose));
  }
  return impact;
}

function toggleLift(){
  mesh.lifted=!mesh.lifted;
  feedback.notify("break",mesh.lifted?"Кузов поднят":"Посадка восстановлена",false);
}
const liftButton=document.createElement("button");
liftButton.type="button";
liftButton.className="ghost-btn";
liftButton.onclick=()=>{closePauseV7();toggleLift();};
document.getElementById("pause-camera").after(liftButton);
const goalField=document.createElement("select"),goalLabel=document.createElement("label");
goalField.id="auto-fps";
for(const fps of fpsGoals)goalField.add(new Option(String(fps)+" FPS",String(fps)));
goalLabel.append("Цель автонастройки",goalField);
const gpuLine=document.createElement("p"),autoLine=document.createElement("p");
gpuLine.id="gpu-info";autoLine.id="auto-info";
gpuLine.style.overflowWrap="anywhere";
document.getElementById("pause-quality").closest("label").after(goalLabel,autoLine,gpuLine);
function refreshGraphicsInfo(){
  const {enabled,goal,measurement,pendingHigh}=autoStatus();
  goalLabel.style.display=enabled?"flex":"none";
  goalField.value=String(goal);
  document.querySelector('#quality option[value="auto"]').textContent="Авто · цель "+goal+" FPS";
  autoLine.textContent=qualityLabel()+" · "+canvas.width+" × "+canvas.height;
  if(enabled){
    autoLine.textContent+=measurement?" · "+Math.round(measurement.fps)+" FPS за последние 2,6 с":" · замер во время езды";
    if(pendingHigh)autoLine.textContent+=". Высокое качество включится в гараже.";
  }
}
goalField.onchange=()=>{changeAutoGoal(Number(goalField.value));refreshGraphicsInfo();};
function describeGpu(){
  try{
    const gl=renderer.getContext(),ext=gl.getExtension("WEBGL_debug_renderer_info");
    const raw=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    if(raw){
      const name=raw.replace(/^ANGLE \([^,]+, /,"").replace(/\s*(?:\(0x[\dA-F]+\) )?(?:Direct3D|D3D|OpenGL|Vulkan).*/i,"");
      return "GPU · "+(name||raw);
    }
  }catch{}
  return "GPU · браузер не сообщил модель";
}
function openPauseV7(){
  if(!playing||finished||garageTools.active||pausedV7)return;
  liftButton.textContent=mesh.lifted?"Вернуть посадку":"Поднять кузов";
  pausedV7=true;keys.clear();touchInput.clear();syncTouchPad();
  document.getElementById("pause-menu").classList.remove("hidden");
  document.getElementById("pause-quality").value=document.getElementById("quality").value;
  gpuLine.textContent=describeGpu();
  refreshGraphicsInfo();
  document.getElementById("pause-restart").disabled=!!net?.active;
  document.getElementById("pause-note").textContent=net?.active?"Сетевой заезд продолжается.":"Текущий заезд сохранён.";
  if(!net?.active)audio.stop();
}
function closePauseV7(resume=true){
  if(!pausedV7)return;pausedV7=false;keys.clear();touchInput.clear();
  document.getElementById("pause-menu").classList.add("hidden");syncTouchPad();
  lastTime=performance.now();if(resume&&playing&&!finished&&!net?.active)audio.start();
}
document.getElementById("pause-btn").onclick=openPauseV7;
document.getElementById("pause-resume").onclick=()=>closePauseV7();
document.getElementById("pause-restart").onclick=()=>{closePauseV7(false);startDrive();};
document.getElementById("pause-garage").onclick=()=>showGarage();
document.getElementById("pause-camera").onclick=()=>{changeCamera();closePauseV7();};
document.getElementById("pause-quality").onchange=event=>{pauseDirtyV7=true;const el=document.getElementById("quality");el.value=event.target.value;el.dispatchEvent(new Event("change",{bubbles:true}));refreshGraphicsInfo();};

prepareAutoGarage(renderer,composer,bloom,scene,selectedMap.id);
applyMapLook(scene, renderer, bloom, selectedMap.id);
nightGrade.setMap(selectedMap.id);
applyRendererQuality(renderer, composer, bloom);
refreshGraphicsInfo();
renderGarage();
frameGarage();
if(garageLink) garage.querySelector('[data-page="car-page"]').click();
setCar(selected);
window.__roadReflection=()=>planarRoad.stats();
window.__nightBloom=()=>bloom.stats();
window.__nightVolume=()=>volume.stats();
window.__nightGrade=()=>nightGrade.stats();
window.__v7Performance=()=>({vehicle:mesh?.detail?.stats(),cache:localModels.size,merged:scene.userData.v7Merged,capture:captureBudget.stats(),geometry:renderer.info.memory.geometries,textures:renderer.info.memory.textures,quality:getQuality().name,draw:{...renderer.info.render},canvas:[renderer.domElement.width,renderer.domElement.height]});
// Optional, explicitly requested QA captures from the real game scene.
// Never active during ordinary gameplay, no scene replacement or art overlay.
if(new URLSearchParams(location.search).get("bloomQA")==="1"){
  window.__nightQA={
    signs:()=>{const result=[];scene.traverse(o=>{if(o.isMesh&&/market pylon sign|market original fascia|vertical neon sign|distinct sign/i.test(o.name))result.push({name:o.name,position:o.getWorldPosition(new THREE.Vector3()).toArray(),yaw:o.rotation.y});});return result;},
    lamps:()=> (scene.userData.volumetricLamps||[]).map(l=>({origin:l.origin.toArray(),aim:l.origin.clone().addScaledVector(l.axis,l.length).toArray(),spread:l.spread})),
    capture:({eye,target,useBloom=true,useVolume=true,useGrade=true}={})=>{
      const saved=camera.clone(),enabled=bloom.enabled,volumeEnabled=volume.enabled,gradeStrength=nightGrade.uniforms.nightGradeStrength.value;
      try{
        if(eye&&target){camera.position.fromArray(eye);camera.lookAt(new THREE.Vector3().fromArray(target));camera.updateMatrixWorld(true);}
        bloom.enabled=enabled&&useBloom;volume.enabled=volumeEnabled&&useVolume;nightGrade.setStrength(useGrade?gradeStrength:0);
        if(eye)renderRoadReflection(performance.now()+1000,getQuality().name,0);
        composer.render();
        return renderer.domElement.toDataURL("image/png");
      }finally{camera.copy(saved);bloom.enabled=enabled;volume.enabled=volumeEnabled;nightGrade.setStrength(gradeStrength);if(eye)planarRoad.invalidate();}
    }
  };
}
if(new URLSearchParams(location.search).get("reflectQA")==="1")window.__roadReflectionImage=()=>planarRoad.debugImage();
window.__race = () => ({
  boost: state.boost, frontShare: state.frontShare, kick: state.kickTime, throttle: state.throttle,
  gear: state.gear, rpm: state.rpm, wet: raining(), roll: state.roll, pitch: state.pitch,
  damage: state.damage, burnout: state.burnout, tyres: state.wheels,
  roadPitch: state.roadPitch,
  roadRoll: state.roadRoll,
  rearSpin: state.rearSpin,
  rearLocked: state.rearLocked,
  playing,
  finished,
  speed: state.speed,
  slip: state.slip,
  x: state.x,
  y: state.y,
  z: state.z,
  yaw: state.yaw,
  cam: camera.position.toArray(),
  cameraNear: camera.near,
  lookingBack: cameraMode === DRIVER && keys.has("KeyB"),
  score,
  event: lapEvent.snapshot(),
  car: selected.id,
  map: selectedMap.id,
  mode: selectedMode.id,
  kind: world.kind,
  cameraMode,
  handling:playing?input.handling:chosenHandling(),
  touch: touchEl?.className,
  room: net?.code || "",
  host: Boolean(net?.host),
  peers: remotes.list().length,
  remotes: remotes.list().map((remote) => ({
    id: remote.id,
    car: remote.carId,
    x: remote.pose.x,
    y: remote.pose.y,
    z: remote.pose.z,
    ready: Boolean(remote.pose.ready),
    visible: remote.mesh.group.visible,
  })),
  roster: net?.roster?.() || [],
});
requestAnimationFrame(tick);

const ROOM_KEY = "drift-king-room";

function saveRoom() {
  if (!net?.active) sessionStorage.removeItem(ROOM_KEY);
  else sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code: net.code, host: net.host, lan: partyMode === "lan" }));
}

function syncRoomUrl() {
  const url = new URL(location.href);
  if (net?.active && net.code) {
    url.searchParams.set("room", net.code);
    if (partyMode === "lan") url.searchParams.set("lan", "1");
    else url.searchParams.delete("lan");
  } else {
    url.searchParams.delete("room");
    url.searchParams.delete("lan");
  }
  history.replaceState(null, "", url);
}

function savedRoom() {
  try {
    return JSON.parse(sessionStorage.getItem(ROOM_KEY) || "null");
  } catch {
    sessionStorage.removeItem(ROOM_KEY);
    return null;
  }
}

async function enterRoom(code, asHost, asLan = partyMode === "lan") {
  partyMode = asLan ? "lan" : "friends";
  net = asLan ? lanNet : onlineNet;
  const ok = asHost ? await net.rejoinRoom(code, true) : await net.joinRoom(code);
  if (ok) {
    saveRoom();
    syncRoomUrl();
    net.setProfile({ car: selected.id, name: asHost ? "Хост" : "Друг" });
    if (net.host) setPartyStatus("Отправьте другу ссылку из адресной строки или код комнаты.");
    else if (!net.roster().some((player) => player.host)) setPartyStatus("Вы в комнате. Ждём хоста.");
    else setPartyStatus("Вы в комнате. Хост выбирает карту и стартует.");
    if (!net.host) {
      window.setTimeout(() => {
        if (!net.active || net.host || net.roster().some((player) => player.host)) return;
        setPartyStatus("Хост пока не найден. Пусть он создаст комнату с этим кодом.", true);
      }, 18000);
    }
  }
  renderGarage();
  return ok;
}

createRoomBtn.addEventListener("click", async () => {
  if (partyMode === "solo") partyMode = "friends";
  net = partyMode === "lan" ? lanNet : onlineNet;
  setPartyStatus("Создаём комнату…", true);
  const ok = await net.createRoom();
  if (ok) {
    saveRoom();
    syncRoomUrl();
    net.setProfile({ car: selected.id, name: "Хост" });
    setPartyStatus(
      partyMode === "lan"
        ? "Локальная комната открыта. Нажмите «Скопировать ссылку» и откройте её на другом устройстве в том же Wi-Fi."
        : "Отправьте другу ссылку из адресной строки или код комнаты.",
    );
  }
  renderGarage();
});

joinRoomBtn.addEventListener("click", async () => {
  const code = normalizeRoomCode(roomCodeInput.value);
  if (code.length < 4) {
    setPartyStatus("Введите код из четырёх символов или ссылку-приглашение.", true);
    return;
  }
  roomCodeInput.value = code;
  setPartyStatus("Подключаемся к комнате…", true);
  await enterRoom(code, false, partyMode === "lan");
});

leaveRoomBtn.addEventListener("click", async () => {
  await net.leave();
  remotes.clear();
  saveRoom();
  syncRoomUrl();
  if (partyMode === "solo") partyMode = "friends";
  setPartyStatus(
    partyMode === "lan"
      ? "Локальная сеть: создайте комнату или введите код друга."
      : "Создайте комнату или введите код друга.",
  );
  renderGarage();
});

copyInviteBtn.addEventListener("click", async () => {
  if (!net.active) return;
  let link = inviteUrl(net.code);
  if (partyMode === "lan") {
    const url = new URL(link);
    url.searchParams.set("lan", "1");
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      const lanUrls = await fetchLanUrls();
      if (lanUrls[0]) {
        const lanBase = new URL(lanUrls[0]);
        url.protocol = lanBase.protocol;
        url.host = lanBase.host;
      }
    }
    link = url.href;
  }
  try {
    await navigator.clipboard.writeText(link);
    setPartyStatus("Ссылка скопирована.");
  } catch {
    setPartyStatus(link, true);
  }
});

const invitedRoom = normalizeRoomCode(params.get("room"));
const invitedLan = params.get("lan") === "1";
if (invitedRoom.length >= 4) {
  partyMode = invitedLan ? "lan" : "friends";
  roomCodeInput.value = invitedRoom;
  const saved = savedRoom();
  enterRoom(invitedRoom, Boolean(saved?.host && saved.code === invitedRoom), invitedLan);
} else if (!practiceLink) {
  const saved = savedRoom();
  if (saved?.code) enterRoom(saved.code, Boolean(saved.host), Boolean(saved.lan));
}
