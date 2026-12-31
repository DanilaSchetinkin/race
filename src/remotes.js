import {bindVehicleDetail} from "./vehicleDetail.js";
import {disposeTrees} from './resourcesV7.js';
import * as THREE from "three";
import { CARS } from "./cars.js";
import { syncVehicleMesh } from "./vehicle.js";

function makeLabel(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = "rgba(8, 10, 16, 0.72)";
  ctx.fillRect(16, 12, 224, 40);
  ctx.font = "600 28px Manrope, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.position.y = 1.85;
  return sprite;
}

function placeholderMesh(car) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(car.width, 0.5, car.length),
    new THREE.MeshStandardMaterial({ color: car.color, metalness: 0.5, roughness: 0.35 }),
  );
  body.position.y = 0.42;
  group.add(body);
  return { group, wheels: [] };
}

function lerpAngle(from, to, t) {
  if(!Number.isFinite(to)||!Number.isFinite(from))return 0;
  let delta = ((to-from+Math.PI)%(Math.PI*2)+Math.PI*2)%(Math.PI*2)-Math.PI;
  return from + delta * t;
}

export function createRemoteFleet(scene, buildMesh, waitReady, retained=()=>[scene]) {
  const remotes = new Map();

  function ensure(id, profile) {
    let remote = remotes.get(id);
    if (remote) return remote;
    const car = CARS.find((item) => item.id === profile?.car) || CARS[2];
    remote = {
      id,
      carId: car.id,
      mesh: placeholderMesh(car),
      label: makeLabel(profile?.name || "Друг"),
      pose: { x: 0, y: 0, z: 0, yaw: 0, speed: 0, slip: 0, steer: 0 },
      target: null,
      token: 0,
    };
    remote.mesh.group.userData.keep = true;
    remote.mesh.group.userData.remote = true;
    remote.mesh.group.add(remote.label);
    scene.add(remote.mesh.group);
    remotes.set(id, remote);
    loadCar(remote, car);
    return remote;
  }

  async function loadCar(remote, car) {
    const token = ++remote.token;
    try {
      if (waitReady) await waitReady();
      if (token !== remote.token || !remotes.has(remote.id)) return;
      const mesh = await buildMesh(car);
      if (token !== remote.token || !remotes.has(remote.id)){disposeTrees([mesh.group],retained());return;}
      mesh.detail=bindVehicleDetail(mesh,car.id,true);
      remote.mesh.detail?.restore();
      const old=remote.mesh.group;scene.remove(old);
      remote.mesh.group.remove(remote.label);
      mesh.group.userData.keep = true;
      mesh.group.userData.remote = true;
      mesh.group.add(remote.label);
      remote.mesh = mesh;
      scene.add(mesh.group);disposeTrees([old],retained());
    } catch (error) {
      console.error(error);
    }
  }

  function setProfile(id, profile) {
    const remote = ensure(id, profile);
    if (profile?.name && remote.label.userData.text !== profile.name) {
      remote.mesh.group.remove(remote.label);
      remote.label.material.map.dispose();
      remote.label.material.dispose();
      remote.label = makeLabel(profile.name);
      remote.label.userData.text = profile.name;
      remote.mesh.group.add(remote.label);
    }
    if (profile?.car && profile.car !== remote.carId) {
      const car = CARS.find((item) => item.id === profile.car);
      if (car) {
        remote.carId = car.id;
        loadCar(remote, car);
      }
    }
    return remote;
  }

  function setPose(id, pose) {
    const remote = remotes.get(id) || ensure(id, {});
    remote.target = pose;
    remote.received = performance.now();
    if (!remote.pose.ready) {
      remote.pose = { ...pose, spec: CARS.find(item => item.id === remote.carId), ready: true };
    }
  }

  function placeIfWaiting(id, pose) {
    const remote = remotes.get(id);
    if (!remote || remote.pose.ready || !pose) return;
    remote.mesh.group.position.set(pose.x, pose.y || 0, pose.z);
    remote.mesh.group.rotation.y = pose.yaw || 0;
  }

  function remove(id) {
    const remote = remotes.get(id);
    if (!remote) return;
    remote.token += 1;
    remote.mesh.detail?.restore();
    scene.remove(remote.mesh.group);
    remotes.delete(id);disposeTrees([remote.mesh.group],retained());
  }

  function clear() {
    for (const id of [...remotes.keys()]) remove(id);
  }

  function update(dt) {
    const blend = 1 - Math.exp(-10 * dt);
    for (const remote of remotes.values()) {
      if (!remote.target) continue;
      const pose = remote.pose;
      const target = remote.target;
      pose.x += (target.x - pose.x) * blend;
      pose.y += ((target.y || 0) - (pose.y || 0)) * blend;
      pose.z += (target.z - pose.z) * blend;
      pose.yaw = lerpAngle(pose.yaw, target.yaw, blend);
      pose.speed = target.speed || 0;
      for (const key of ["roll", "pitch", "wheelAngle", "roadPitch", "roadRoll", "rearSpin"]) {
        const value = Number.isFinite(target[key]) ? Math.max(-1.1, Math.min(1.1, target[key])) : 0;
        pose[key] = (pose[key] || 0) * (1 - blend) + value * blend;
      }
      pose.damage = Number.isFinite(target.damage) ? Math.min(1, Math.max(0, target.damage)) : 0;
      pose.burnout = !!target.burnout;
      pose.reverse = target.reverse === true;
      pose.rearLocked = target.rearLocked === true;
      pose.slip = target.slip || 0;
      pose.steerVisual = target.steer || 0;
      pose.spec = CARS.find((item) => item.id === remote.carId) || CARS[2];
      syncVehicleMesh(remote.mesh, pose, dt);
    }
  }

  function list() {
    return [...remotes.values()];
  }

  return { ensure, setProfile, setPose, placeIfWaiting, remove, clear, update, list };
}

export function spawnForSlot(spawn, slot) {
  const rightX = Math.cos(spawn.yaw);
  const rightZ = -Math.sin(spawn.yaw);
  const offset = (slot - 0.5) * 2.6;
  return {
    x: spawn.x + rightX * offset,
    y: spawn.y || 0,
    z: spawn.z + rightZ * offset,
    yaw: spawn.yaw,
  };
}
