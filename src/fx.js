import * as THREE from "three";
import { getQuality } from "./renderSettings.js";

const SKID_LIFE = 7.5;
const SKID_OPACITY = 0.58;

function makeSmokeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(32, 32, 1.5, 32, 32, 30);
  gradient.addColorStop(0, "rgba(214, 218, 224, 0.5)");
  gradient.addColorStop(0.38, "rgba(176, 182, 192, 0.2)");
  gradient.addColorStop(1, "rgba(150, 156, 166, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createFx(scene) {
  const smoke = [];
  const smokeMap = makeSmokeTexture();
  for (let i = 0; i < 70; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: smokeMap,
      color: 0xc5cad2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const puff = new THREE.Sprite(mat);
    puff.visible = false;
    puff.userData.keep = true;
    scene.add(puff);
    smoke.push({ mesh: puff, life: 0, rise: 0.42 });
  }

  const skids = [];
  const skidGeo = new THREE.PlaneGeometry(0.36, 0.7);
  skidGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 280; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x05060a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mark = new THREE.Mesh(skidGeo, mat);
    mark.visible = false;
    mark.userData.keep = true;
    scene.add(mark);
    skids.push({ mesh: mark, life: 0, maxLife: SKID_LIFE });
  }

  const splashes = [];
  for (let i = 0; i < 28; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: smokeMap,
      color: 0xb9d4ea,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const drop = new THREE.Sprite(mat);
    drop.visible = false;
    drop.userData.keep = true;
    scene.add(drop);
    splashes.push({ mesh: drop, life: 0 });
  }

  let smokeIndex = 0;
  let skidIndex = 0;
  let splashIndex = 0;
  const timers = new WeakMap();

  return {
    emit(state, drifting, dt, wet = false) {
      if (!drifting && !state.burnout && !state.rearLocked) return;
      if (state.speed < 1 && !state.burnout) return;
      const quality = getQuality();
      const skidTimer = (timers.get(state) || 0) + dt;
      const length = state.spec?.length || 4.2;
      const width = state.spec?.width || 1.8;
      const rearZ = -length * 0.32;
      const offsets = [-width * 0.42, width * 0.42];
      const spin = Math.min(1.4, Math.abs(state.rearSpin || 0) + (state.rearLocked ? 0.7 : 0) + (state.burnout ? 0.8 : 0));
      for (const ox of offsets) {
        const wx = state.x + Math.cos(state.yaw) * ox + Math.sin(state.yaw) * rearZ;
        const wz = state.z - Math.sin(state.yaw) * ox + Math.cos(state.yaw) * rearZ;
        if (quality.fxScale > 0.6 || smokeIndex % 2 === 0) {
          const puff = smoke[smokeIndex];
          smokeIndex = (smokeIndex + 1) % smoke.length;
          puff.life = wet ? 0.34 : 0.52;
          puff.rise = state.burnout ? 0.5 : 0.36;
          puff.mesh.visible = true;
          puff.mesh.position.set(wx, (state.y || 0) + 0.18, wz);
          puff.mesh.scale.setScalar(0.24 + spin * 0.12);
          puff.mesh.material.color.setHex(state.burnout ? 0xd8cfc0 : wet ? 0xb7c4cc : 0xc5cad2);
          puff.mesh.material.opacity = (wet ? 0.12 : 0.2) * quality.fxScale;
        }

        if (skidTimer > 0.03) {
          const mark = skids[skidIndex];
          skidIndex = (skidIndex + 1) % skids.length;
          mark.life = wet ? SKID_LIFE * 1.15 : SKID_LIFE;
          mark.maxLife = mark.life;
          mark.mesh.visible = true;
          mark.mesh.position.set(wx, (state.y || 0) + 0.05, wz);
          mark.mesh.rotation.set(state.roadPitch || 0, state.yaw - state.slip, state.roadRoll || 0, "YXZ");
          mark.mesh.material.opacity = wet ? 0.7 : SKID_OPACITY;
          mark.mesh.material.color.setHex(wet ? 0x0a1218 : 0x05060a);
        }

        if (wet && state.speed > 8 && spin > 0.25) {
          const splash = splashes[splashIndex];
          splashIndex = (splashIndex + 1) % splashes.length;
          splash.life = 0.38;
          splash.mesh.visible = true;
          splash.mesh.position.set(wx, (state.y || 0) + 0.12, wz);
          splash.mesh.scale.setScalar(0.18 + spin * 0.08);
          splash.mesh.material.opacity = 0.28 * quality.fxScale;
        }
      }
      timers.set(state, skidTimer > 0.03 ? 0 : skidTimer);
    },
    update(dt) {
      for (const puff of smoke) {
        if (puff.life <= 0) continue;
        puff.life -= dt;
        puff.mesh.position.y += dt * puff.rise;
        puff.mesh.scale.addScalar(dt * 0.32);
        puff.mesh.material.opacity = Math.max(0, puff.life * 0.38);
        if (puff.life <= 0) puff.mesh.visible = false;
      }
      for (const mark of skids) {
        if (mark.life <= 0) continue;
        mark.life -= dt;
        const t = Math.max(0, mark.life / mark.maxLife);
        mark.mesh.material.opacity = SKID_OPACITY * t;
        if (mark.life <= 0) {
          mark.mesh.visible = false;
          mark.mesh.material.opacity = 0;
        }
      }
      for (const splash of splashes) {
        if (splash.life <= 0) continue;
        splash.life -= dt;
        splash.mesh.position.y += dt * 0.55;
        splash.mesh.scale.addScalar(dt * 0.4);
        splash.mesh.material.opacity = Math.max(0, splash.life * 0.7);
        if (splash.life <= 0) splash.mesh.visible = false;
      }
    },
  };
}
