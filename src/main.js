import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { CARS } from "./cars.js";
import { createWorld } from "./world.js";
import { createTougeWorld } from "./touge.js";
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

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 520);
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
];

const MODES = [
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
const audio = createAudio();

let selectedMap = MAPS[0];
let selectedMode = MODES[0];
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
const touch = { left: false, right: false, gas: false, brake: false, handbrake: false };
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
function wantsTouchPad() {
  return window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 720;
}
let playing = false;
let finished = false;
let cameraMode = 0;
let score = 0;
let combo = 1;
let driftHold = 0;
let linking = 0;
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
  partyRosterEl.innerHTML = roster
    .map((player) => {
      const car = CARS.find((item) => item.id === player.car);
      const role = player.host ? "хост" : "друг";
      const you = player.self ? " · вы" : "";
      return `<div>${player.name}${you} · ${role} · ${car?.name || player.car} · ${Math.floor(player.score || 0)}</div>`;
    })
    .join("");
  partyHud.classList.toggle("hidden", !inRoom);
  partyHudCode.textContent = inRoom ? net.code : "----";
  partyHudRoster.textContent = roster.length > 1 ? `В комнате ${roster.length}` : "Ждём друга";
}

function renderGarage() {
  renderParty();
  mapList.innerHTML = MAPS.map(
    (map) => `
      <button class="map-option${map.id === selectedMap.id ? " active" : ""}" data-map="${map.id}" type="button"${guestLocked() ? " disabled" : ""}>
        <strong>${map.name}</strong>
        <span>${map.blurb}</span>
      </button>
    `,
  ).join("");
  modeList.innerHTML = MODES.map(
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
  eventLabel.textContent = selectedMode.infinite ? "Бесконечные круги" : selectedMap.event;
  carList.innerHTML = CARS.map(
    (car) => `
      <button class="car-option${car.id === selected.id ? " active" : ""}" data-id="${car.id}" type="button">
        <span class="swatch" style="background:#${car.color.toString(16).padStart(6, "0")}"></span>
        <strong>${car.name}</strong>
        <span>${car.blurb}</span>
      </button>
    `,
  ).join("");
  carSpecs.innerHTML = `
    <div><span class="label">Мощность</span><strong>${selected.power}</strong></div>
    <div><span class="label">Сцепление</span><strong>${selected.grip.toFixed(1)}</strong></div>
    <div><span class="label">Ход</span><strong>${Math.round(selected.maxSpeed * 3.6)}</strong></div>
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

function showGarage() {
  playing = false;
  cameraMode = 0;
  hideFinish();
  audio.stop();
  resetVehicle(state, currentSpawn());
  syncVehicleMesh(mesh, state, 0);
  lapEvent.reset();
  garage.classList.remove("hidden");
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
  if (world.kind === "touge") return (y || 0) + 8;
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
  if (world.kind === "touge") {
    point.y = Math.min(point.y, cameraCeiling(state.y || 0));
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

function snapCamera() {
  const rig = cameraRig();
  const followYaw = cameraFollowYaw();
  const target = clampCameraPoint(
    new THREE.Vector3(
      state.x - Math.sin(followYaw) * rig.back,
      (state.y || 0) + rig.height,
      state.z - Math.cos(followYaw) * rig.back,
    ),
  );
  camera.position.copy(target);
  camera.lookAt(
    state.x + Math.sin(followYaw) * rig.lookAhead,
    (state.y || 0) + 1.1,
    state.z + Math.cos(followYaw) * rig.lookAhead,
  );
}

function resetRun() {
  resetVehicle(state, currentSpawn());
  score = 0;
  combo = 1;
  driftHold = 0;
  linking = 0;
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
  playing = true;
  garage.classList.add("hidden");
  hud.classList.remove("hidden");
  syncTouchPad();
  snapCamera();
  audio.start();
  if (net?.active) net.setProfile({ playing: true, score: 0, car: selected.id });
  if (net?.host) net.setSession({ phase: "drive", map: selectedMap.id, mode: selectedMode.id });
  renderParty();
}

function showFinish(eventState) {
  finished = true;
  finishScoreEl.textContent = Math.floor(score).toLocaleString("ru-RU");
  finishClipsEl.textContent = String(eventState.clips);
  finishLeadEl.textContent = `${selected.name}: ${selectedMap.finish}`;
  finishEl.classList.remove("hidden");
  touchEl.classList.add("hidden");
}

function readInput() {
  if (finished) {
    input.steer = 0;
    input.throttle = 0;
    input.brake = 1;
    input.handbrake = true;
    return;
  }
  const left = keys.has("KeyA") || keys.has("ArrowLeft") || touch.left;
  const right = keys.has("KeyD") || keys.has("ArrowRight") || touch.right;
  input.steer = (left ? 1 : 0) + (right ? -1 : 0);
  input.throttle = keys.has("KeyW") || keys.has("ArrowUp") || touch.gas ? 1 : 0;
  input.brake = keys.has("KeyS") || keys.has("ArrowDown") || touch.brake ? 1 : 0;
  input.handbrake = keys.has("Space") || touch.handbrake;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function cameraFollowYaw() {
  const velYaw = state.speed > 2 ? Math.atan2(state.vx, state.vz) : state.yaw;
  const slip = Math.abs(state.slip);
  const driftBlend = playing ? Math.max(0, Math.min(1, slip / 0.5)) : 0;
  const blend = 0.22 + driftBlend * 0.52;
  return state.yaw + wrapAngle(velYaw - state.yaw) * blend;
}

function updateCamera(dt) {
  const rig = cameraRig();
  const followYaw = cameraFollowYaw();
  const target = clampCameraPoint(
    new THREE.Vector3(
      state.x - Math.sin(followYaw) * rig.back,
      (state.y || 0) + rig.height,
      state.z - Math.cos(followYaw) * rig.back,
    ),
  );
  const follow = cameraMode === 2 ? 1 : 1 - Math.exp(-4.2 * dt);
  camera.position.x += (target.x - camera.position.x) * follow;
  camera.position.z += (target.z - camera.position.z) * follow;
  camera.position.y += (target.y - camera.position.y) * (cameraMode === 2 ? 1 : 1 - Math.exp(-10 * dt));
  camera.position.y = Math.min(camera.position.y, cameraCeiling(state.y || 0));
  clampCameraPoint(camera.position);
  const look = new THREE.Vector3(
    state.x + Math.sin(followYaw) * rig.lookAhead,
    (state.y || 0) + 1.1,
    state.z + Math.cos(followYaw) * rig.lookAhead,
  );
  camera.lookAt(look);
  const targetFov = 62 + Math.min(state.speed, 50) * 0.18;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 3 * dt);
  camera.updateProjectionMatrix();
}

function updateScore(dt, crashed) {
  const angle = Math.abs(state.slip);
  const drifting = playing && !finished && state.speed > 8 && angle > 0.16 && angle < 1.15;
  if (crashed) {
    combo = 1;
    driftHold = 0;
    linking = 0;
  } else if (drifting) {
    driftHold += dt;
    linking = 0.8;
    combo = Math.min(5, 1 + Math.floor(driftHold / 1.4));
    score += state.speed * angle * combo * dt * 18;
  } else if (linking > 0) {
    linking -= dt;
    if (linking <= 0) {
      driftHold = 0;
      combo = 1;
    }
  } else {
    driftHold = 0;
    combo = 1;
  }

  scoreEl.textContent = Math.floor(score).toLocaleString("ru-RU");
  comboEl.textContent = `Комбо x${combo}`;
  speedEl.textContent = String(Math.round(state.speed * 3.6));
  const deg = Math.round((angle * 180) / Math.PI);
  angleEl.textContent = `${deg}°`;
  meterFill.style.width = `${Math.min(100, (deg / 70) * 100)}%`;
  return drifting;
}

function updateEventHud(eventState) {
  eventProgressEl.textContent = `${Math.round(eventState.progress * 100)}%`;
  eventLapEl.textContent = `Круг ${eventState.lap}`;
  eventClipsEl.textContent = `Клипы ${eventState.clips}`;
}

function tick(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;
  readInput();

  if (playing && meshIsReady()) {
    const result = stepVehicle(state, input, dt, world);
    const drifting = updateScore(dt, result.crashed);
    const eventState = lapEvent.update(state, result.crashed, dt);
    if (eventState.lastClip) score += 180 * combo;
    updateEventHud(eventState);
    if (eventState.finished && !finished) showFinish(eventState);
    fx.emit(state, drifting, dt);
    audio.update(state.speed, state.slip, input.throttle);
    bumpRemotes();
    syncVehicleMesh(mesh, state, dt);
    updateCamera(dt);
    if (net?.active) {
      net.sendPose({
        x: state.x,
        y: state.y || 0,
        z: state.z,
        yaw: state.yaw,
        speed: state.speed,
        slip: state.slip,
        steer: state.steerVisual,
        score,
      });
      if (now - lastScorePush > 400) {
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
    fx.emit(pose, drifting, dt);
  }

  fx.update(dt);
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
  if (name === "recover" && playing && !finished) {
    resetVehicle(state, world.recover(state));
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
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  keys.add(event.code);
  if (event.code === "KeyR" && playing && !finished) {
    resetVehicle(state, world.recover(state));
    snapCamera();
  }
  if (event.code === "KeyC" && playing) {
    cameraMode = (cameraMode + 1) % 3;
    snapCamera();
  }
  if (event.code === "Escape") showGarage();
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

function bumpRemotes() {
  for (const remote of remotes.list()) {
    if (!remote.pose.ready) continue;
    const dx = state.x - remote.pose.x;
    const dz = state.z - remote.pose.z;
    const dist = Math.hypot(dx, dz);
    const min = 2.15;
    if (dist > 0.05 && dist < min && Math.abs((state.y || 0) - (remote.pose.y || 0)) < 1.4) {
      const push = (min - dist) * 0.55;
      state.x += (dx / dist) * push;
      state.z += (dz / dist) * push;
      state.vx *= 0.92;
      state.vz *= 0.92;
    }
  }
}

renderGarage();
setCar(selected);
window.__race = () => ({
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
