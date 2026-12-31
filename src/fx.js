import * as THREE from "three";
import { getQuality } from "./renderSettings.js";
import { randomStream } from "./random.js";

// Stable visual emission clocks; physics continues to use its original step.
const SKID_LIFE = 19;
const SKID_OPACITY = 0.57;
const EMISSION_HZ = {low: 13, medium: 21, high: 30};
export function visualEmissionClock(remainder, dt, hz) {
  const total = remainder + Math.max(0, dt) * hz;
  const count = Math.floor(total + 1e-8);
  return {count, remainder: Math.max(0, total - count)};
}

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
  for (let i = 0; i < 80; i += 1) {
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
  const limit = 768;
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
  let previous = new WeakMap();

  const splashes = [];
  for (let i = 0; i < 40; i += 1) {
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
  let timers = new WeakMap();

  return {
    reset() {
      for(const mark of skids) mark.life=0;
      for(const item of [...smoke,...splashes]) {
        item.life=0;
        item.mesh.visible=false;
      }
      tracks.count=0;
      tracks.visible=false;
      previous=new WeakMap();
      timers=new WeakMap();
      smokeIndex=skidIndex=splashIndex=0;
    },
    emit(state, drifting, dt, wet = false, smokeColor = "") {
      const sliding=drifting || state.burnout || state.rearLocked;
      const spray=wet && state.speed>8;
      if (!sliding) previous.delete(state);
      if ((!sliding && !spray) || (state.speed<1 && !state.burnout)) {
        previous.delete(state);
        timers.delete(state);
        return;
      }
      const quality = getQuality();
      const cadence=visualEmissionClock(timers.get(state)||0,dt,EMISSION_HZ[quality.name]);
      timers.set(state,cadence.remainder);
      if (!cadence.count) return;
      // Do not stack duplicate sprites at the same position if a frame was late.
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
        const roadY=(state.y||0)-rearZ*Math.tan(state.roadPitch||0)+ox*Math.tan(state.roadRoll||0);
        if (sliding) {
          const puff = smoke[smokeIndex];
          smokeIndex = (smokeIndex + 1) % smoke.length;
          puff.life = puff.duration = wet ? .59 : 1.33;
          puff.density = (wet ? .12 : .31) * (.58+spin*.42);
          const spread=Math.sign(ox)*(.28+.26*Math.cos(smokeIndex*1.72));
          puff.dx = spread*Math.cos(state.yaw)+(state.vx||0)*.055;
          puff.dz = -spread*Math.sin(state.yaw)+(state.vz||0)*.055;
          puff.mesh.material.rotation = smokeIndex*2.39;
          puff.rise = state.burnout ? 1.05 : .48+.26*Math.cos(smokeIndex*2.7);
          puff.mesh.visible = true;
          puff.mesh.position.set(wx, roadY + .14, wz);
          puff.mesh.scale.set(.73+spin*.38,.41+spin*.23,1);
          puff.mesh.material.color.set(smokeColor || (state.burnout ? 0xd8cfc0 : wet ? 0xb7c4cc : 0xc5cad2));
          puff.mesh.material.opacity = 0;
        }

        if (sliding) {
          const y=roadY+.045;
          const old=last?.[points.length];
          points.push({x:wx,y,z:wz});
          if(old) {
            const dx=wx-old.x, dz=wz-old.z, dy=y-old.y;
            const distance=Math.hypot(dx,dz);
            if(distance>.025 && distance<Math.max(4,Math.min(7,state.speed/EMISSION_HZ[quality.name]*1.8)) && Math.abs(dy)<1.2) {
              const mark=skids[skidIndex];
              skidIndex=(skidIndex+1)%limit;
              mark.life=mark.duration=wet ? SKID_LIFE*.40 : SKID_LIFE;
              mark.opacity=wet ? .24 : SKID_OPACITY;
              segment.position.set((old.x+wx)/2,(old.y+y)/2,(old.z+wz)/2);
              segment.rotation.set(-Math.atan2(dy,distance),Math.atan2(dx,dz),0,"YXZ");
              segment.scale.z=Math.hypot(distance,dy)+.015;
              segment.updateMatrix();
              mark.matrix.copy(segment.matrix);
            }
          }
        }

        if (spray) {
          const splash = splashes[splashIndex];
          splashIndex = (splashIndex + 1) % splashes.length;
          splash.life = splash.duration = .43;
          const speed=Math.min(1.0,state.speed/38);
          splash.density=.19+speed*.16;
          splash.dx=(state.vx||0)*.035-Math.sin(state.yaw)*(.3+speed*2)+Math.cos(state.yaw)*Math.sign(ox)*.52;
          splash.dz=(state.vz||0)*.035-Math.cos(state.yaw)*(.3+speed*2)-Math.sin(state.yaw)*Math.sign(ox)*.52;
          splash.rise=.30+speed*.82;
          splash.mesh.visible = true;
          splash.mesh.position.set(wx, roadY+.095,wz);
          splash.mesh.scale.set(.64+speed*.79,.28+speed*.42,1);
          splash.mesh.material.rotation=Math.sign(ox)*.20;
          splash.mesh.material.opacity=0;
        }
      }
      if(points.length) previous.set(state,points);

    },
    update(dt) {
      for (const puff of smoke) {
        if (puff.life <= 0) continue;
        puff.life -= dt;
        puff.mesh.position.y += dt * puff.rise;
        puff.mesh.position.x += dt*puff.dx;
        puff.mesh.position.z += dt*puff.dz;
        puff.mesh.material.rotation+=dt*(puff.dz-puff.dx)*.5;
        puff.mesh.scale.x +=dt*2.45;
        puff.mesh.scale.y +=dt*1.72;
        const age=1-puff.life/puff.duration;
        puff.mesh.material.opacity = Math.max(0,Math.min(1,age*9)*Math.max(0,1-age)**1.4*puff.density);
        if (puff.life <= 0) puff.mesh.visible = false;
      }
      let count=0;
      for (const mark of skids) {
        if(mark.life<=0) continue;
        mark.life-=dt;
        if(mark.life<=0) continue;
        tracks.setMatrixAt(count,mark.matrix);
        fade.setX(count++,mark.opacity*Math.min(1,mark.life/(mark.duration*.35)));
      }
      tracks.count=count;
      tracks.visible=count>0;
      if(count) tracks.instanceMatrix.needsUpdate=fade.needsUpdate=true;
      for (const splash of splashes) {
        if (splash.life <= 0) continue;
        splash.life -= dt;
        splash.mesh.position.x += dt*splash.dx;
        splash.mesh.position.z += dt*splash.dz;
        splash.mesh.position.y += dt*splash.rise;
        splash.mesh.scale.x += dt*1.1;
        splash.mesh.scale.y += dt*.84;
        const age=1-splash.life/splash.duration;
        splash.mesh.material.opacity=Math.max(0,Math.min(1,age*14)*(1-age)*splash.density);
        if (splash.life <= 0) splash.mesh.visible = false;
      }
    },
  };
}
