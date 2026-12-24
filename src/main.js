import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CARS } from "./cars.js";
import { createWorld } from "./world.js";
import { createTougeWorld } from "./touge.js";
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
import { createLapEvent } from "./events.js";
import { createNet, inviteUrl, normalizeRoomCode } from "./net.js";
import { createRemoteFleet, spawnForSlot } from "./remotes.js";
import "./style.css";

const canvas = document.querySelector("#game");
const garage = document.querySelector("#garage");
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 2000);
camera.position.set(0, 8, 18);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.55, 0.88);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const MAPS = [
  {
    id: "parking",
    name: "Паркинг",
    blurb: "Три этажа, пандусы и круг в заносе.",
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
    name: "Бесконечные круги",
    blurb: "Круги идут дальше, счёт не обрывается.",
    infinite: true,
  },
];

const fx = createFx(scene);
import { carContact } from "./contact.js";
import { readPad } from "./controls.js";
import { createChain } from "./scoring.js";
import { shift, tandemQuality } from "./drivetrain.js";
import { showSetup, setup, wet, setWeather, onWeather, dashboard } from "./setup.js";
import { createRain } from "./rain.js";

import { createPaddock } from "./paddock.js";
import { applyMapLook, applyRendererQuality, getQuality, rainEnabled } from "./renderSettings.js";
const audio = createAudio();
const garageTools = createPaddock(scene, camera, renderer, composer, bloom, audio);
let duelStart = 0;
const duelLabel = document.getElementById("duel");
const isDuel = () => selectedMode.id === "duel" && net?.active;
const updateRain = createRain(scene);
const raining = () => selectedMap.id === "touge" && wet();
const rainVisible = () => rainEnabled(raining());
onWeather(enabled => {
  garageTools.show(selected, world, raining());
  if (net?.host) net.setSession({ wet: enabled });
});

let selectedMap = MAPS[0];
let selectedMode = MODES[1];
let partyMode = "solo";
let world = selectedMap.create(scene);
let lapEvent = createLapEvent(world, { infinite: selectedMode.infinite });
let applyingSession = false;
let lastScorePush = 0;
let net;

function rebuildLapEvent() {
  lapEvent = createLapEvent(world, { infinite: selectedMode.infinite });
}

let selected = CARS.find((car) => car.id === "kaze") || CARS[0];
let mesh = { group: new THREE.Group(), wheels: [] };
mesh.group.userData.keep = true;
scene.add(mesh.group);
let state = createVehicleState(selected, world.spawn);
syncVehicleMesh(mesh, state, 0);
let meshToken = 0;
let meshReady = false;

async function buildMesh(car) {
  if (car.model === "rx7") return loadRx7Mesh();
  if (car.model === "aoyama") return loadAoyamaMesh();
  return createVehicleMesh(car);
}

async function waitForLocalMesh() {
  const started = performance.now();
  while (!meshReady && performance.now() - started < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

const remotes = createRemoteFleet(scene, buildMesh, waitForLocalMesh);

function orderedRoster() {
  return [...(net?.roster?.() || [])].sort(
    (a, b) => Number(b.host) - Number(a.host) || a.id.localeCompare(b.id),
  );
}

function localSlot() {
  const index = orderedRoster().findIndex((player) => player.self);
  return index >= 0 ? index : 0;
}

function currentSpawn() {
  if (!net?.active) return world.spawn;
  return spawnForSlot(world.spawn, localSlot());
}

function guestLocked() {
  return Boolean(net?.active && !net.host);
}

const keys = new Set();
let lastPadShift = 0;
const touch = { kick: false, left: false, right: false, gas: false, brake: false, handbrake: false };
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
function wantsTouchPad() {
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 720;
}
let playing = false;
let finished = false;
let cameraMode = 0;
let score = 0;
const chain = createChain();
const reward = document.querySelector("#reward");
let lastTime = performance.now();

function renderParty() {
  partyList.querySelectorAll("[data-party]").forEach((button) => {
    button.classList.toggle("active", button.dataset.party === partyMode);
  });
  partyPanel.classList.toggle("hidden", partyMode !== "friends");
  const inRoom = Boolean(net?.active);
  createRoomBtn.classList.toggle("hidden", inRoom);
  joinRoomBtn.classList.toggle("hidden", inRoom);
  roomCodeInput.classList.toggle("hidden", inRoom);
  leaveRoomBtn.classList.toggle("hidden", !inRoom);
  document.querySelector(".party-join")?.classList.toggle("hidden", inRoom);
  partyInviteEl.classList.toggle("hidden", !inRoom);
  partyCodeEl.textContent = inRoom ? net.code : "----";
  if (!inRoom && partyMode === "friends" && !partyStatusEl.dataset.lock) {
    partyStatusEl.textContent = "Создайте комнату или введите код друга.";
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
  partyHudRoster.textContent = roster.length > 1 ? `В комнате ${roster.length} · Тандем до 14 м` : "Ждём друга";
}

function renderGarage() {
  if (!net?.active && selectedMode.id === "duel") {
    selectedMode = MODES[1];
    rebuildLapEvent();
  }
  if (!playing) garageTools.show(selected, world, raining());
  showSetup(selected.id, selectedMap.id === "touge", guestLocked());
  renderParty();
  mapList.innerHTML = MAPS.map(
    (map) => `
      <button class="map-option map-${map.id}${map.id === selectedMap.id ? " active" : ""}" data-map="${map.id}" type="button"${guestLocked() ? " disabled" : ""}>
        <strong>${map.name}</strong>
        <span>${map.blurb}</span>
      </button>
    `,
  ).join("");
  modeList.innerHTML = MODES.filter(m => m.id !== "duel" || net?.active).map(
    (mode) => `
      <button class="map-option${mode.id === selectedMode.id ? " active" : ""}" data-mode="${mode.id}" type="button"${guestLocked() ? " disabled" : ""}>
        <strong>${mode.name}</strong>
        <span>${mode.blurb}</span>
      </button>
    `,
  ).join("");
  garageLead.textContent = selectedMode.infinite
    ? `${selectedMap.lead} Режим без финиша: круги идут дальше.`
    : selectedMap.lead;
  if (guestLocked() && net.session().phase === "drive") startBtn.textContent = "Вернуться в заезд";
  else if (guestLocked()) startBtn.textContent = "Ждём старт хоста";
  else if (net?.active) startBtn.textContent = selectedMode.infinite ? "Выехать вместе без финиша" : "Выехать вместе";
  else startBtn.textContent = selectedMode.infinite ? "Выехать без финиша" : selectedMap.start;
  startBtn.disabled = !meshIsReady() || (guestLocked() && net.session().phase !== "drive");
  if (isDuel() && net.host) {
    startBtn.disabled ||= net.roster().length !== 2;
    startBtn.textContent = net.roster().length === 2 ? "Начать тандем" : "Для тандема нужны двое";
  }
  eventLabel.textContent = isDuel() ? "Тандем" : selectedMode.infinite ? "Бесконечные круги" : selectedMap.event;
  carList.innerHTML = CARS.map(
    (car) => `
      <button class="car-option${car.id === selected.id ? " active" : ""}" data-id="${car.id}" type="button">
        <span class="swatch" style="background:#${car.color.toString(16).padStart(6, "0")}"></span>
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

function disposeObject(object) {
  object.traverse((node) => {
    if (node.geometry) node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value?.isTexture) value.dispose();
      }
      material.dispose();
    }
  });
}

function clearWorldScene() {
  const keep = scene.children.filter((child) => child.userData.keep);
  for (const child of [...scene.children]) {
    if (child.userData.keep) continue;
    scene.remove(child);
    disposeObject(child);
  }
  for (const child of keep) {
    if (!scene.children.includes(child)) scene.add(child);
  }
  scene.fog = null;
  scene.background = null;
}

function setMap(map) {
  if (map.id === selectedMap.id) return;
  if (guestLocked() && !applyingSession) return;
  selectedMap = map;
  clearWorldScene();
  world = selectedMap.create(scene);
  applyMapLook(scene, renderer, bloom, selectedMap.id);
  rebuildLapEvent();
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  for (const child of scene.children) {
    if (child.userData.keep && child !== mesh.group && !child.userData.remote) child.visible = false;
  }
  if (net?.host && !applyingSession) net.setSession({ map: map.id });
  renderGarage();
}

function setLoadStatus(text) {
  loadStatusEl.hidden = !text;
  loadStatusEl.textContent = text || "";
}

function meshIsReady() {
  return meshReady && mesh?.wheels?.length;
}

async function setCar(car) {
  selected = car;
  const token = ++meshToken;
  carNameEl.textContent = selected.name;
  renderGarage();
  meshReady = false;
  startBtn.disabled = true;
  setLoadStatus(car.model === "rx7" || car.model === "aoyama" ? `Загрузка ${car.name}…` : "Загрузка машины…");
  try {
    const nextMesh = await buildMesh(selected);
    if (token !== meshToken) return;
    scene.remove(mesh.group);
    mesh = nextMesh;
    mesh.group.userData.keep = true;
    scene.add(mesh.group);
    state = createVehicleState(selected, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
    meshReady = true;
    setLoadStatus("");
    if (net?.active) net.setProfile({ car: selected.id, name: net.host ? "Хост" : "Друг" });
  } catch (error) {
    if (token !== meshToken) return;
    console.error(error);
    setLoadStatus(`${selected.name} не загрузилась. Выберите другую машину или обновите страницу.`);
  } finally {
    if (token === meshToken) {
      startBtn.disabled = !meshIsReady() || (guestLocked() && net.session().phase !== "drive");
      if (meshIsReady() && net?.active && net.session().phase === "drive" && !playing) startDrive();
    }
  }
}

function hideFinish() {
  finished = false;
  finishEl.classList.add("hidden");
}

function frameGarage() {
  const width = window.innerWidth, height = window.innerHeight;
  const panel = garage.querySelector(".garage-card").getBoundingClientRect();
  if (width - panel.right > 290) camera.setViewOffset(width, height, -panel.right / 2, 0, width, height);
  else camera.clearViewOffset();
}

function showGarage() {
  garageTools.leave();
  playing = false;
  cameraMode = 0;
  hideFinish();
  audio.stop();
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  lapEvent.reset();
  garage.classList.remove("hidden");
  frameGarage();
  hud.classList.add("hidden");
  touchEl.classList.add("hidden");
  if (net?.active) net.setProfile({ playing: false, score });
  if (net?.host) net.setSession({ phase: "lobby" });
  renderGarage();
}

function syncTouchPad() {
  const show = playing && wantsTouchPad();
  touchEl.classList.toggle("hidden", !show);
}

function cameraCeiling(y) {
  if (world.kind === "touge" || world.kind === "wangan") return (y || 0) + 8;
  const floorY = floorHeightFromY(y);
  const onRamp = Math.abs((y || 0) - floorY) > 0.3;
  if (onRamp) return (y || 0) + 4.6;
  if (floorY >= (FLOOR_COUNT - 1) * FLOOR_H) return floorY + 5.2;
  return floorY + FLOOR_H - 0.55;
}

function cameraHitsColumn(x, z) {
  const pad = 0.62;
  for (const column of world.columns) {
    if (Math.abs(x - column.x) < column.half + pad && Math.abs(z - column.z) < column.half + pad) {
      return true;
    }
  }
  return false;
}

function clampCameraPoint(point) {
  if (world.kind === "touge" || world.kind === "wangan") {
    const hit = world.nearest(point.x, point.z, state.y);
    const edge = Math.sign(hit.lateral) * Math.max(0, Math.abs(hit.lateral) - world.roadHalf + .35);
    point.x -= edge * hit.sample.normal.x;
    point.z -= edge * hit.sample.normal.z;
    point.y = Math.max(hit.sample.point.y + .8, Math.min(point.y, cameraCeiling(state.y || 0)));
    return point;
  }
  const halfW = GARAGE_W * 0.5 - 0.7;
  const halfD = GARAGE_D * 0.5 - 0.7;
  point.x = Math.max(-halfW, Math.min(halfW, point.x));
  point.z = Math.max(-halfD, Math.min(halfD, point.z));
  point.y = Math.min(point.y, cameraCeiling(state.y || 0));
  for (let i = 0; i < 10; i += 1) {
    if (!cameraHitsColumn(point.x, point.z)) break;
    point.x += (state.x - point.x) * 0.22;
    point.z += (state.z - point.z) * 0.22;
    point.x = Math.max(-halfW, Math.min(halfW, point.x));
    point.z = Math.max(-halfD, Math.min(halfD, point.z));
  }
  return point;
}

function cameraRig() {
  const compact = window.innerHeight < 520 || window.innerWidth < 720;
  if (cameraMode === 2) {
    return compact ? { back: 3.1, height: 1.28, lookAhead: 10 } : { back: 3.4, height: 1.46, lookAhead: 12 };
  }
  if (cameraMode === 1) return compact ? { back: 3.6, height: 1.42, lookAhead: 10 } : { back: 4.2, height: 1.7, lookAhead: 12 };
  return compact ? { back: 5.4, height: 2.05, lookAhead: 9 } : { back: 8.4, height: 3.3, lookAhead: 8 };
}

let cameraSlip = 0;
let cameraShake = 0;
let lastDamage = 0;
function lookYaw() {
  if (state.speed > 5 && state.vx != null && state.vz != null) {
    return Math.atan2(state.vx, state.vz);
  }
  return cameraFollowYaw();
}
function snapCamera() {
  cameraSlip = state.slip;
  cameraShake = 0;
  lastDamage = state.damage || 0;
  camera.fov = 62;
  camera.updateProjectionMatrix();
  const rig = cameraRig();
  const followYaw = cameraFollowYaw();
  const target = clampCameraPoint(
    new THREE.Vector3(
      state.x - Math.sin(followYaw) * rig.back,
      (state.y || 0) + rig.height + Math.max(-1.3, Math.tan(state.roadPitch) * rig.back),
      state.z - Math.cos(followYaw) * rig.back,
    ),
  );
  camera.position.copy(target);
  camera.lookAt(
    state.x + Math.sin(followYaw) * rig.lookAhead,
    (state.y || 0) + 1.1 - Math.tan(state.roadPitch) * rig.lookAhead * 0.62,
    state.z + Math.cos(followYaw) * rig.lookAhead,
  );
}

function recoverVehicle() {
  const { wheels, damage, dent } = state;
  resetVehicle(state, world.recover(state));
  state.damage = damage;
  state.dent = dent;
  state.wheels = wheels.map(w => ({ ...w, omega: 0, slip: 0, travel: 0, velocity: 0 }));
}

function resetRun() {
  resetVehicle(state, currentSpawn());
  score = 0;
  chain.reset();
  reward.textContent = "";
  lapEvent.reset();
  hideFinish();
  eventProgressEl.textContent = "0%";
  eventLapEl.textContent = "Круг 1";
  eventClipsEl.textContent = "Клипы 0";
}

function startDrive() {
  if (!meshIsReady()) return;
  if (guestLocked() && net.session().phase !== "drive") return;
  resetRun();
  garageTools.show(selected, world, raining());
  garageTools.begin(mesh, Boolean(net?.active));
  duelLabel.textContent = "";
  duelStart = net?.host ? Date.now() : net?.session().start || Date.now();
  playing = true;
  garage.classList.add("hidden");
  camera.clearViewOffset();
  hud.classList.remove("hidden");
  syncTouchPad();
  snapCamera();
  audio.start();
  if (net?.active) net.setProfile({ playing: true, score: 0, car: selected.id });
  if (net?.host) net.setSession({ phase: "drive", start: duelStart, wet: wet(), map: selectedMap.id, mode: selectedMode.id });
  renderParty();
}

function showFinish(eventState) {
  finished = true;
  audio.stop();
  document.getElementById("watch").hidden = !!net?.active;
  againBtn.hidden = !!net?.active;
  if (net?.active) net.setProfile({ score, playing: false });
  finishScoreEl.textContent = Math.floor(score).toLocaleString("ru-RU");
  finishClipsEl.textContent = String(eventState.clips);
  finishLeadEl.textContent = isDuel() ? "Тандем завершён" : `${selected.name}: ${selectedMap.finish}`;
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
  const left = keys.has("KeyA") || keys.has("ArrowLeft") || touch.left;
  const right = keys.has("KeyD") || keys.has("ArrowRight") || touch.right;
  const pad = playing && document.hasFocus() && navigator.getGamepads ?
    readPad(Array.from(navigator.getGamepads()).find(p => p?.mapping === "standard")) : null;
  const partial = keys.has("ShiftLeft") || keys.has("ShiftRight");
  const gas = keys.has("KeyW") || keys.has("ArrowUp") || touch.gas;
  const stop = keys.has("KeyS") || keys.has("ArrowDown") || touch.brake;
  input.steer = left || right ? Number(left) - Number(right) : pad?.steer || 0;
  input.throttle = gas ? (partial ? selected.drive.arcThrottle : 1) : pad?.throttle || 0;
  input.brake = stop ? (partial ? 0.4 : 1) : pad?.brake || 0;
  input.handbrake = keys.has("Space") || touch.handbrake || pad?.handbrake;
  input.kick = keys.has("KeyF") || touch.kick || pad?.kick;
  if (pad?.shift && pad.shift !== lastPadShift && setup().manual) shift(state, pad.shift);
  lastPadShift = pad?.shift || 0;
}

function cameraFollowYaw() {
  const slip = Math.abs(cameraSlip);
  const driftBlend = playing ? Math.max(0, Math.min(1, slip / 0.5)) : 0;
  const blend = 0.22 + driftBlend * 0.52;
  return state.yaw - cameraSlip * blend + Math.min(1, state.speed / 20) * state.yawRate * 0.045;
}

function updateCamera(dt) {
  cameraSlip += (state.slip - cameraSlip) * (1 - Math.exp(-9 * dt));
  const rig = cameraRig();
  const drift = Math.min(1, Math.abs(cameraSlip) / 0.8);
  const pace = Math.min(1, state.speed / 40);
  const corner = Math.min(1, Math.abs(state.yawRate || 0) / 1.35);
  if (cameraMode !== 2) {
    rig.back += 0.85 * drift + pace * 0.6;
    rig.height += 0.32 * drift;
    rig.lookAhead += pace * (world.kind === "wangan" ? 5.2 : 3);
    rig.lookAhead *= 1 - corner * 0.42;
  }
  const followYaw = lookYaw();
  const target = clampCameraPoint(
    new THREE.Vector3(
      state.x - Math.sin(followYaw) * rig.back,
      (state.y || 0) + rig.height + Math.max(-1.3, Math.tan(state.roadPitch) * rig.back),
      state.z - Math.cos(followYaw) * rig.back,
    ),
  );
  const follow = cameraMode === 2 ? 1 : 1 - Math.exp(-4.2 * dt);
  camera.position.x += (target.x - camera.position.x) * follow;
  camera.position.z += (target.z - camera.position.z) * follow;
  camera.position.y += (target.y - camera.position.y) * (cameraMode === 2 ? 1 : 1 - Math.exp(-10 * dt));
  camera.position.y = Math.min(camera.position.y, cameraCeiling(state.y || 0));
  clampCameraPoint(camera.position);
  // Walk the line of sight, not just the camera endpoint.
  if (world.kind === "parking") {
    const dx = camera.position.x - state.x, dz = camera.position.z - state.z;
    const distance = Math.hypot(dx, dz);
    for (let r = .6; r < distance; r += .32) {
      const t = r / distance;
      if (cameraHitsColumn(state.x + dx * t, state.z + dz * t)) {
        const safe = Math.max(0, r - .35) / distance;
        camera.position.x = state.x + dx * safe;
        camera.position.z = state.z + dz * safe;
        break;
      }
    }
  }
  const look = new THREE.Vector3(
    state.x + Math.sin(followYaw) * rig.lookAhead,
    (state.y || 0) + 1.1 - Math.tan(state.roadPitch) * rig.lookAhead * 0.62,
    state.z + Math.cos(followYaw) * rig.lookAhead,
  );
  if (world.kind !== "parking") {
    const hit = world.nearest(look.x, look.z, state.y);
    if (Math.abs(hit.lateral) > world.roadHalf * 1.15) {
      look.x = hit.sample.point.x + hit.sample.normal.x * Math.sign(hit.lateral) * world.roadHalf * 0.35;
      look.z = hit.sample.point.z + hit.sample.normal.z * Math.sign(hit.lateral) * world.roadHalf * 0.35;
      look.y = hit.sample.point.y + 1.1;
    }
  }
  if ((state.damage || 0) > lastDamage + 0.012) cameraShake = Math.min(0.16, cameraShake + 0.07);
  lastDamage = state.damage || 0;
  cameraShake *= Math.exp(-9 * dt);
  camera.position.x += Math.sin(performance.now() * 0.041) * cameraShake;
  camera.position.y += Math.cos(performance.now() * 0.037) * cameraShake * 0.45;
  camera.lookAt(look);
  const roll = THREE.MathUtils.clamp((state.roll || 0) * 0.35 + (state.yawRate || 0) * 0.015, -0.05, 0.05);
  camera.rotateZ(roll);
  const kick = getQuality().fovKick ? 5 * pace : 0;
  const targetFov = 62 + kick;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 3 * dt);
  camera.updateProjectionMatrix();
}

function updateScore(dt, crashed, clip) {
  const angle = Math.abs(state.slip);
  const drifting = !finished && state.speed > 8 && angle > 0.16 && angle < 1.15;
  let bonus = 0;
  if (drifting && !crashed && net?.active) {
    for (const other of remotes.list()) {
      if (!other.pose.ready || other.target?.playing === false || performance.now() - other.received > 350) continue;
      bonus = Math.max(bonus, tandemQuality(state, other.pose));
    }
  }
  dashboard(state, bonus);
  if (finished) return false;
  const result = chain.update(state, dt, crashed, bonus, clip);
  if (isDuel()) {
    const elapsed = (Date.now() - duelStart) / 1000;
    const lead = (elapsed < 45) === net.host;
    duelLabel.textContent = (lead ? "Веди" : "Преследуй") + " · " + Math.max(0, Math.ceil((elapsed < 45 ? 45 : 90) - elapsed)) + " с";
    score += result.points * (lead ? .6 + .4 * bonus : 1.6 * bonus);
  } else score += result.points;
  reward.textContent = result.message;
  scoreEl.textContent = Math.floor(score).toLocaleString("ru-RU");
  comboEl.textContent = `Комбо x${result.combo}`;
  speedEl.textContent = String(Math.round(state.speed * 3.6));
  const deg = Math.round((angle * 180) / Math.PI);
  angleEl.textContent = `${deg}°`;
  meterFill.style.width = `${Math.min(100, (deg / 70) * 100)}%`;
  return result.drifting;
}

function updateEventHud(eventState) {
  eventProgressEl.textContent = `${Math.round(eventState.progress * 100)}%`;
  eventLapEl.textContent = `Круг ${eventState.lap}`;
  eventClipsEl.textContent = `Клипы ${eventState.clips}`;
}

function tick(now) {
  const dt = Math.max(0, Math.min(0.35, (now - lastTime) / 1000));
  lastTime = now;
  if (garageTools.active) {
    garageTools.render(dt);
    requestAnimationFrame(tick);
    return;
  }
  if (finished && playing) {
    if (isDuel()) {
      const rival = net.roster().find(p => !p.self);
      if (rival) {
        const diff = Math.floor(score) - Math.floor(rival.score);
        finishLeadEl.textContent = (diff > 0 ? "Победа" : diff < 0 ? "Поражение" : "Ничья") +
          " · соперник " + Math.floor(rival.score);
      }
    }
    composer.render();
    requestAnimationFrame(tick);
    return;
  }
  readInput();

  if (playing && meshIsReady()) {
    input.tune = { ...setup(), ...garageTools.parts() };
    input.wet = raining();
    const impact = net?.active ? bumpRemotes(now) : 0;
    // Keep clips, score and finish detection in sync on slow displays.
    const ticks = Math.max(1, Math.ceil(dt * 30));
    const h = dt / ticks;
    for (let i = 0; i < ticks && !finished; i++) {
      const result = stepVehicle(state, input, h, world);
      result.crashed ||= i === 0 && impact > 10;
      const eventState = lapEvent.update(state, result.crashed, h);
      if (isDuel()) {
        eventState.finished = Date.now() - duelStart >= 90000;
        eventState.lapJustCompleted = false;
      }
      const drifting = updateScore(h, result.crashed, eventState.lastClip);
      garageTools.update(state, h, score, eventState, remotes.list(), isDuel());
      updateEventHud(eventState);
      if (eventState.finished) showFinish(eventState);
      fx.emit(state, drifting, h, raining());
    }
    audio.update(state, input.wet, dt);
    syncVehicleMesh(mesh, state, dt);
    updateCamera(dt);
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
    camera.position.set(
      world.spawn.x + 7.6,
      Math.min((world.spawn.y || 0) + 3.05, cameraCeiling(world.spawn.y || 0)),
      world.spawn.z - 8.2,
    );
    camera.lookAt(world.spawn.x, (world.spawn.y || 0) + 0.85, world.spawn.z);
    mesh.group.rotation.y = state.yaw + Math.sin(now * 0.0004) * 0.12;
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

  remotes.update(dt);
  for (const remote of remotes.list()) {
    const pose = remote.pose;
    if (!pose.ready) continue;
    const drifting = pose.speed > 8 && Math.abs(pose.slip) > 0.16 && Math.abs(pose.slip) < 1.15;
    fx.emit(pose, drifting, dt, raining());
  }

  fx.update(dt);
  updateRain(raining(), camera, dt, state.speed || 0, rainVisible());
  composer.render();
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
  const mode = MODES.find((item) => item.id === button.dataset.mode);
  if (!mode || mode.id === selectedMode.id) return;
  if (guestLocked()) return;
  selectedMode = mode;
  rebuildLapEvent();
  if (net?.host) net.setSession({ mode: mode.id });
  renderGarage();
});

carList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-id]");
  if (!button) return;
  const car = CARS.find((item) => item.id === button.dataset.id);
  if (car) setCar(car);
});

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
  if (session.phase === "drive" && !playing && meshIsReady()) startDrive();
  if (session.phase === "lobby" && playing && !net.host) showGarage();
  if (session.phase === "lobby" && !playing) {
    resetVehicle(state, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
  }
  if (!net.host && session.hostId && session.phase === "lobby") {
    setPartyStatus("Вы в комнате. Хост выбирает карту и стартует.");
  }
  applyingSession = false;
  renderGarage();
}

function syncRemoteRoster(roster) {
  const mySlot = localSlot();
  const me = roster.find((player) => player.self);
  if (me && me.slot !== mySlot) net.setProfile({ slot: mySlot });
  if (!playing) {
    resetVehicle(state, currentSpawn());
    syncVehicleMesh(mesh, state, 0);
  }
  const seen = new Set();
  for (const player of roster) {
    if (player.self) continue;
    seen.add(player.id);
    remotes.setProfile(player.id, player);
  }
  for (const remote of remotes.list()) {
    if (!seen.has(remote.id)) remotes.remove(remote.id);
  }
  renderGarage();
}

net = createNet({
  getMap: () => selectedMap.id,
  getMode: () => selectedMode.id,
  getWet: wet,
  onStatus(status, detail) {
    if (status === "idle") {
      setPartyStatus("Создайте комнату или введите код друга.");
      return;
    }
    setPartyStatus(detail || status, status === "error" || status === "connecting");
  },
  onRoster: syncRemoteRoster,
  onSession: applySession,
  onPose(id, pose) {
    remotes.setPose(id, pose);
  },
  onLeave(id) {
    remotes.remove(id);
  },
});

partyList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-party]");
  if (!button) return;
  partyMode = button.dataset.party;
  if (partyMode === "solo" && net.active) {
    net.leave();
    remotes.clear();
    sessionStorage.removeItem("drift-king-room");
  }
  renderGarage();
});

function setTouch(name, pressed) {
  if (name in touch) touch[name] = pressed;
  const button = touchEl.querySelector(`[data-touch="${name}"]`);
  if (button) button.classList.toggle("active", pressed);
}

touchEl.addEventListener("pointerdown", (event) => {
  const button = event.target.closest("[data-touch]");
  if (!button) return;
  event.preventDefault();
  button.setPointerCapture(event.pointerId);
  const name = button.dataset.touch;
  if (name === "up" || name === "down") {
    if (playing && !finished && setup().manual) shift(state, name === "up" ? 1 : -1);
    return;
  }
  if (name === "recover" && playing && !finished) {
    chain.reset();
    recoverVehicle();
    snapCamera();
    return;
  }
  if (name === "camera" && playing) {
    cameraMode = (cameraMode + 1) % 3;
    snapCamera();
    return;
  }
  if (name === "garage") {
    showGarage();
    return;
  }
  setTouch(name, true);
});

touchEl.addEventListener("pointerup", (event) => {
  const button = event.target.closest("[data-touch]");
  if (!button) return;
  setTouch(button.dataset.touch, false);
});

touchEl.addEventListener("pointercancel", (event) => {
  const button = event.target.closest("[data-touch]");
  if (!button) return;
  setTouch(button.dataset.touch, false);
});

window.addEventListener("keydown", (event) => {
  if (garageTools.active) {
    if (["Escape","KeyP","KeyV"].includes(event.code) && !event.repeat) garageTools.resume();
    return;
  }
  if (playing && !event.repeat && ["KeyP","KeyV"].includes(event.code)) {
    garageTools.view(event.code === "KeyP" ? "photo" : "replay");
    return;
  }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (playing && !finished && !event.repeat && setup().manual) {
    if (event.code === "KeyE") shift(state, 1);
    if (event.code === "KeyQ") shift(state, -1);
  }
  if (!event.repeat && event.code === "KeyR" && playing && !finished) {
    chain.reset();
    recoverVehicle();
    snapCamera();
  }
  if (!event.repeat && event.code === "KeyC" && playing) {
    cameraMode = (cameraMode + 1) % 3;
    snapCamera();
  }
  if (event.code === "Escape") showGarage();
});

window.addEventListener("blur", () => {
  keys.clear();
  for (const name of Object.keys(touch)) setTouch(name, false);
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  if (!playing) frameGarage();
});

function bumpRemotes(now) {
  let impact = 0;
  for (const remote of remotes.list()) {
    if (!remote.pose.ready || remote.target?.playing === false || now - remote.received > 350) continue;
    impact = Math.max(impact, carContact(state, remote.pose));
  }
  return impact;
}

applyMapLook(scene, renderer, bloom, selectedMap.id);
applyRendererQuality(renderer, composer, bloom);
renderGarage();
frameGarage();
setCar(selected);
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
  score,
  event: lapEvent.snapshot(),
  car: selected.id,
  map: selectedMap.id,
  mode: selectedMode.id,
  kind: world.kind,
  cameraMode,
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
  else sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code: net.code, host: net.host }));
}

function savedRoom() {
  try {
    return JSON.parse(sessionStorage.getItem(ROOM_KEY) || "null");
  } catch {
    sessionStorage.removeItem(ROOM_KEY);
    return null;
  }
}

async function enterRoom(code, asHost) {
  partyMode = "friends";
  const ok = asHost ? await net.rejoinRoom(code, true) : await net.joinRoom(code);
  if (ok) {
    saveRoom();
    net.setProfile({ car: selected.id, name: asHost ? "Хост" : "Друг" });
    if (asHost) setPartyStatus("Отправьте другу код или ссылку.");
    else if (!net.session().hostId) setPartyStatus("Вы в комнате. Ждём хоста.");
    else setPartyStatus("Вы в комнате. Хост выбирает карту и стартует.");
    if (!asHost) {
      window.setTimeout(() => {
        if (!net.active || net.host || net.session().hostId) return;
        setPartyStatus("Хост пока не найден. Пусть он создаст комнату с этим кодом.", true);
      }, 7000);
    }
  }
  renderGarage();
  return ok;
}

createRoomBtn.addEventListener("click", async () => {
  partyMode = "friends";
  setPartyStatus("Создаём комнату…", true);
  const ok = await net.createRoom();
  if (ok) {
    saveRoom();
    net.setProfile({ car: selected.id, name: "Хост" });
    setPartyStatus("Отправьте другу код или ссылку.");
  }
  renderGarage();
});

joinRoomBtn.addEventListener("click", async () => {
  const code = normalizeRoomCode(roomCodeInput.value);
  if (code.length < 4) {
    setPartyStatus("Введите код из четырёх символов.", true);
    return;
  }
  setPartyStatus("Подключаемся к комнате…", true);
  await enterRoom(code, false);
});

leaveRoomBtn.addEventListener("click", async () => {
  await net.leave();
  remotes.clear();
  saveRoom();
  partyMode = "friends";
  setPartyStatus("Создайте комнату или введите код друга.");
  renderGarage();
});

copyInviteBtn.addEventListener("click", async () => {
  if (!net.active) return;
  const link = inviteUrl(net.code);
  try {
    await navigator.clipboard.writeText(link);
    setPartyStatus("Ссылка скопирована.");
  } catch {
    setPartyStatus(link, true);
  }
});

const invitedRoom = normalizeRoomCode(new URLSearchParams(location.search).get("room"));
if (invitedRoom.length >= 4) {
  partyMode = "friends";
  roomCodeInput.value = invitedRoom;
  const saved = savedRoom();
  enterRoom(invitedRoom, Boolean(saved?.host && saved.code === invitedRoom));
} else {
  const saved = savedRoom();
  if (saved?.code) enterRoom(saved.code, Boolean(saved.host));
}
