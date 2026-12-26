import * as THREE from "three";
import { getQuality } from "./renderSettings.js";
import { randomStream } from "./random.js";

const SKID_LIFE = 7.5;
const SKID_OPACITY = 0.58;

function makeSmokeTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const rand = randomStream(133);
  for (let i=0;i<120;i++){
    const a=rand()*Math.PI*2, d=rand()**.7*43;
    const x=64+d*Math.cos(a), y=64+d*Math.sin(a);
    const radius=(8+rand()*25)*(1-d/94);
    const g=ctx.createRadialGradient(x,y,0,x,y,radius);
    g.addColorStop(0,"rgba(201,210,226,.087)");
    g.addColorStop(.55,"rgba(169,182,203,.037)");
    g.addColorStop(1,"rgba(132,146,170,0)");
    ctx.fillStyle=g;
    ctx.fillRect(x-radius,y-radius,radius*2,radius*2);
  }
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

  // One draw for all tyre ribbons. Each car maintains its own contact pair.
  const limit = 320;
  const skids = Array.from({length:limit},()=>({life:0,matrix:new THREE.Matrix4()}));
  const skidGeo = new THREE.PlaneGeometry(.245,1);
  skidGeo.rotateX(-Math.PI/2);
  const fade = new THREE.InstancedBufferAttribute(new Float32Array(limit),1);
  skidGeo.setAttribute("fade",fade);
  const mat = new THREE.MeshBasicMaterial({color:0x03050a,transparent:true,depthWrite:false});
  mat.onBeforeCompile = shader => {
    shader.vertexShader = "attribute float fade; varying float skidFade;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n skidFade=fade;");
    shader.fragmentShader = "varying float skidFade;\n" +
      shader.fragmentShader.replace("#include <opaque_fragment>", "diffuseColor.a*=skidFade;\n #include <opaque_fragment>");
  };
  const tracks = new THREE.InstancedMesh(skidGeo,mat,limit);
  tracks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tracks.frustumCulled=false;
  tracks.userData.keep=true;
  tracks.count=0;
  scene.add(tracks);
  const segment = new THREE.Object3D();
  const previous = new WeakMap();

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
    reset() {
      for(const mark of skids) mark.life=0;
      for(const item of [...smoke,...splashes]) {
        item.life=0;
        item.mesh.visible=false;
      }
      tracks.count=0;
    },
    emit(state, drifting, dt, wet = false) {
      const sliding=drifting || state.burnout || state.rearLocked;
      if (!sliding) previous.delete(state);
      if (!sliding && !(wet && state.speed>8)) return;
      if (state.speed < 1 && !state.burnout) return;
      const quality = getQuality();
      const skidTimer = (timers.get(state) || 0) + dt;
      const length = state.spec?.length || 4.2;
      const width = state.spec?.width || 1.8;
      const rearZ = -length * 0.32;
      const offsets = [-width * 0.42, width * 0.42];
      const spin = Math.min(1.4, Math.abs(state.rearSpin || 0) + (state.rearLocked ? 0.7 : 0) + (state.burnout ? 0.8 : 0));
      const last = previous.get(state);
      const points=[];
      for (const ox of offsets) {
        const wx = state.x + Math.cos(state.yaw) * ox + Math.sin(state.yaw) * rearZ;
        const wz = state.z - Math.sin(state.yaw) * ox + Math.cos(state.yaw) * rearZ;
        if (sliding && (quality.fxScale > 0.6 || skidTimer > .03)) {
          const puff = smoke[smokeIndex];
          smokeIndex = (smokeIndex + 1) % smoke.length;
          puff.life = puff.duration = wet ? .49 : .94;
          puff.density = quality.fxScale * (wet ? .14 : .36) * (.58+spin*.42);
          const spread=Math.sign(ox)*(.28+.26*Math.cos(smokeIndex*1.72));
          puff.dx = spread*Math.cos(state.yaw)+(state.vx||0)*.055;
          puff.dz = -spread*Math.sin(state.yaw)+(state.vz||0)*.055;
          puff.mesh.material.rotation = smokeIndex*2.39;
          puff.rise = state.burnout ? 1.05 : .48+.26*Math.cos(smokeIndex*2.7);
          puff.mesh.visible = true;
          puff.mesh.position.set(wx, (state.y || 0) + 0.18, wz);
          puff.mesh.scale.setScalar(0.78 + spin * 0.42);
          puff.mesh.material.color.setHex(state.burnout ? 0xd8cfc0 : wet ? 0xb7c4cc : 0xc5cad2);
          puff.mesh.material.opacity = (wet ? 0.12 : 0.2) * quality.fxScale;
        }

        if (sliding && skidTimer > .03) {
          const y=(state.y||0)+.054-rearZ*Math.tan(state.roadPitch||0)+ox*Math.tan(state.roadRoll||0);
          const old=last?.[points.length];
          points.push({x:wx,y,z:wz});
          if(old) {
            const dx=wx-old.x, dz=wz-old.z, dy=y-old.y;
            const distance=Math.hypot(dx,dz);
            if(distance>.025 && distance<4 && Math.abs(dy)<1.2) {
              const mark=skids[skidIndex];
              skidIndex=(skidIndex+1)%limit;
              mark.life=mark.duration=wet ? SKID_LIFE*.65 : SKID_LIFE;
              segment.position.set((old.x+wx)/2,(old.y+y)/2,(old.z+wz)/2);
              segment.rotation.set(-Math.atan2(dy,distance),Math.atan2(dx,dz),0,"YXZ");
              segment.scale.z=Math.hypot(distance,dy)+.015;
              segment.updateMatrix();
              mark.matrix.copy(segment.matrix);
            }
          }
        }

        if (wet && state.speed > 8 && skidTimer > .03) {
          const splash = splashes[splashIndex];
          splashIndex = (splashIndex + 1) % splashes.length;
          splash.life = 0.38;
          splash.mesh.visible = true;
          splash.mesh.position.set(wx, (state.y || 0) + 0.12, wz);
          splash.mesh.scale.setScalar(0.6 + Math.min(state.speed*.02,.68));
          splash.mesh.material.opacity = 0.28 * quality.fxScale;
        }
      }
      if(points.length) previous.set(state,points);
      timers.set(state, skidTimer > 0.03 ? 0 : skidTimer);
    },
    update(dt) {
      for (const puff of smoke) {
        if (puff.life <= 0) continue;
        puff.life -= dt;
        puff.mesh.position.y += dt * puff.rise;
        puff.mesh.position.x += dt*puff.dx;
        puff.mesh.position.z += dt*puff.dz;
        puff.mesh.material.rotation+=dt*(puff.dz-puff.dx)*.5;
        puff.mesh.scale.addScalar(dt * 3.8);
        puff.mesh.material.opacity = Math.max(0, puff.life / puff.duration * puff.density);
        if (puff.life <= 0) puff.mesh.visible = false;
      }
      let count=0;
      for (const mark of skids) {
        if(mark.life<=0) continue;
        mark.life-=dt;
        if(mark.life<=0) continue;
        tracks.setMatrixAt(count,mark.matrix);
        fade.setX(count++,SKID_OPACITY*Math.min(1,mark.life/mark.duration*2));
      }
      tracks.count=count;
      tracks.visible=count>0;
      if(count) tracks.instanceMatrix.needsUpdate=fade.needsUpdate=true;
      for (const splash of splashes) {
        if (splash.life <= 0) continue;
        splash.life -= dt;
        splash.mesh.position.y += dt * 0.55;
        splash.mesh.scale.addScalar(dt * 0.4);
        splash.mesh.material.opacity = Math.max(0, splash.life * getQuality().fxScale * .95);
        if (splash.life <= 0) splash.mesh.visible = false;
      }
    },
  };
}
