import * as THREE from "three";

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
    smoke.push({ mesh: puff, life: 0 });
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

  let smokeIndex = 0;
  let skidIndex = 0;
  let skidTimer = 0;

  return {
    emit(state, drifting, dt) {
      if (!drifting) return;
      skidTimer += dt;
      const rearZ = -state.spec.length * 0.32;
      const offsets = [-state.spec.width * 0.42, state.spec.width * 0.42];
      for (const ox of offsets) {
        const wx = state.x + Math.cos(state.yaw) * ox + Math.sin(state.yaw) * rearZ;
        const wz = state.z - Math.sin(state.yaw) * ox + Math.cos(state.yaw) * rearZ;
        const puff = smoke[smokeIndex];
        smokeIndex = (smokeIndex + 1) % smoke.length;
        puff.life = 0.52;
        puff.mesh.visible = true;
        puff.mesh.position.set(wx, (state.y || 0) + 0.18, wz);
        puff.mesh.scale.setScalar(0.28);
        puff.mesh.material.opacity = 0.2;

        if (skidTimer > 0.03) {
          const mark = skids[skidIndex];
          skidIndex = (skidIndex + 1) % skids.length;
          mark.life = SKID_LIFE;
          mark.maxLife = SKID_LIFE;
          mark.mesh.visible = true;
          mark.mesh.position.set(wx, (state.y || 0) + 0.05, wz);
          mark.mesh.rotation.y = state.yaw;
          mark.mesh.material.opacity = SKID_OPACITY;
        }
      }
      if (skidTimer > 0.03) skidTimer = 0;
    },
    update(dt) {
      for (const puff of smoke) {
        if (puff.life <= 0) continue;
        puff.life -= dt;
        puff.mesh.position.y += dt * 0.42;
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
    },
  };
}
