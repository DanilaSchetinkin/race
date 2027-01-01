import {normalizeCareer,normalizeOptions,normalizeRecord} from './saveV7.js';
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { renderPreference } from "./mobileRender.js";
import { applyRendererQuality, applySceneQuality } from "./renderSettings.js";
const el = id => document.getElementById(id);
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem("dk." + key)) ?? fallback; } catch { return fallback; }
};
function save(key, value) {
  try { localStorage.setItem("dk." + key, JSON.stringify(value)); }
  catch { el("best").textContent = "Недостаточно места для сохранения"; }
}
export function format(time) {
  const ticks = Math.round(time * 100);
  const seconds = Math.floor(ticks / 100) % 60;
  return Math.floor(ticks / 6000) + ":" + String(seconds).padStart(2, "0") + "." + String(ticks % 100).padStart(2, "0");
}
const account = normalizeCareer(read("career", null));
const prices = { aoyama: 2500, rx7: 4500, guren: 4000, soryu: 1800, kurogane: 3500, s15: 3200 };
const upgrades = [
  ["power", "Мощность", 5, 20, 800],
  ["boost", "Наддув", 5, 15, 1100],
  ["finalDrive", "Главная пара", 2, 10, 600],
  ["response", "Отклик газа", 10, 40, 500],
];

export function createPaddock(scene, camera, renderer, composer, bloom, audio) {
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enabled = false;
  orbit.minDistance = 1.5;
  orbit.maxDistance = 100;
  const settings = normalizeOptions(read("options", {}));
  function apply(id) {
    if(!id || id==="quality"){
      applyRendererQuality(renderer, composer, bloom);
      applySceneQuality(scene);
    }
    audio.volume(Number(el("volume").value) / 100);
    el("radar").hidden = !el("map-toggle").checked;
  }
  for (const id of ["quality","volume","ghost","map-toggle"]) {
    const field = el(id), key = field.type === "checkbox" ? "checked" : "value";
    if (id==="quality") field[key]=renderPreference(settings[id]);
    else if (settings[id] !== undefined) field[key] = settings[id];
    field.onchange = () => {
      settings[id] = field[key];
      save("options", settings);
      apply(id);
    };
  }
  apply();

  let spec, track, recordKey, record, rain, frames, elapsed, lastScore, earned, lastSample;
  let mode = "", replayTime = 0, savedCamera, baseScore, playback, runMesh, online;
  let ghost, samplePeriod = .049;
  function show(car, world, wet, profileKey="") {
    spec = car;
    track = world;
    rain = wet;
    recordKey = [car.id, (world.recordId || world.kind)+profileKey, wet ? "wet" : "dry"].join(".");
    record = normalizeRecord(read(recordKey, {}));
    const title = world.sector ? "Сектор" : "Круг";
    el("best").textContent = title + (record.time ? " " + format(record.time) : " ещё не пройден") +
      " · Лучший счёт " + (record.score || 0);
    const owned = account.cars[car.id];
    el("wallet").textContent = account.cash + " кр.";
    el("ownership").textContent = owned ? car.name + " · В гараже" : "Пробный заезд бесплатный. Покупка открывает тюнинг двигателя.";
    const buy = el("purchase");
    buy.hidden = !!owned;
    buy.disabled = account.cash < prices[car.id];
    buy.textContent = "Купить " + car.name + " · " + prices[car.id] + " кр.";
    buy.onclick = () => {
      if (account.cars[car.id] || account.cash < prices[car.id]) return;
      account.cash -= prices[car.id];
      account.cars[car.id] = {};
      save("career", account);
      show(car, world, wet, profileKey);
    };
    el("engine").replaceChildren();
    if (!owned) return;
    for (const [key,label,step,max,cost] of upgrades) {
      if (key === "boost" && !car.drive.turbo) continue;
      const row = document.createElement("label");
      const level = owned[key] || 0;
      row.textContent = label + " +" + level + "%";
      const btn = document.createElement("button");
      btn.className = "ghost-btn";
      btn.textContent = level >= max ? "Макс." : "+" + step + "% · " + cost;
      btn.disabled = level >= max || account.cash < cost;
      btn.onclick = () => {
        if (account.cash < cost || level >= max) return;
        account.cash -= cost;
        owned[key] = level + step;
        owned[key + 'Setting'] = owned[key];
        save("career", account);
        show(car, world, wet, profileKey);
      };
      row.append(btn);
      el("engine").append(row);
      if (level > 0) {
        const trim = document.createElement("label");
        const slider = document.createElement("input");
        const text = document.createElement("span");
        const setting = key + "Setting";
        slider.type="range"; slider.min=0; slider.max=level;
        slider.value=owned[setting] ?? level;
        const refresh = () => { text.textContent = "Установлено +" + slider.value + "%"; };
        slider.oninput = () => { owned[setting]=Number(slider.value); refresh(); save("career",account); };
        refresh();
        trim.append(text,slider);
        el("engine").append(trim);
      }
    }
    if (owned.power) {
      const curve = document.createElement("label");
      curve.textContent="Карта двигателя";
      const field = document.createElement("select");
      field.innerHTML='<option value="balanced">Баланс</option><option value="low">Низкие обороты</option><option value="high">Верхний диапазон</option>';
      field.value=owned.curve || "balanced";
      field.onchange=()=>{owned.curve=field.value;save("career",account);};
      curve.append(field);
      el("engine").append(curve);
    }
    const reset = document.createElement("label");
    reset.innerHTML = '<input type="checkbox"> Заводской двигатель';
    reset.firstChild.checked = !!owned.stock;
    reset.firstChild.onchange = e => { owned.stock = e.target.checked; save("career", account); };
    el("engine").append(reset);
  }

  function removeGhost() {
    if (!ghost) return;
    scene.remove(ghost);
    ghost.traverse(node => { if (node.isMesh) node.material.dispose(); });
    ghost = null;
  }
  function begin(mesh, network) {
    removeGhost();
    runMesh = mesh;
    online = network;
    lastScore = earned = 0;
    newLap(0);
    if (!online && el("ghost").checked && record.frames?.length) {
      // The translucent lap ghost only needs the driving geometry.
      mesh.detail?.update(Infinity);
      ghost = mesh.group.clone();
      mesh.detail?.restore();
      ghost.traverse(node => {
        if (node.isLight || node.isSprite || node.userData.underglow) node.visible = false;
        if (node.isMesh) {
          node.material = new THREE.MeshBasicMaterial({ color: 0x5ce1ff, transparent: true, opacity: .14, depthWrite: false });
          node.castShadow = false;
        }
      });
      scene.add(ghost);
    }
  }
  function newLap(score) {
    frames = [];
    elapsed = 0;
    lastSample = -1;
    samplePeriod=.049;
    baseScore = score;
  }
  const ctx = el("radar").getContext("2d");
  let radarTrack=null,radarLevel=null,radarPaths=null;
  function map(s, rivals) {
    if (el("radar").hidden) return;
    ctx.clearRect(0,0,320,240);
    ctx.save();
    ctx.translate(160,135);
    ctx.rotate(s.yaw);
    ctx.scale(-2.2,-2.2);
    ctx.translate(-s.x,-s.z);
    const pts=track.samples,level=Math.round((s.y||0)*2)/2;
    ctx.lineWidth=3;
    if(typeof Path2D!=="undefined"){
      if(radarTrack!==track||radarLevel!==level){
        radarTrack=track;radarLevel=level;radarPaths=[new Path2D(),new Path2D()];
        for(let i=0;i<pts.length;i++){const p=pts[i].point,q=pts[(i+1)%pts.length].point,path=radarPaths[Math.abs(p.y-level)<2.9?1:0];path.moveTo(p.x,p.z);path.lineTo(q.x,q.z);}
      }
      ctx.strokeStyle="#384053";ctx.stroke(radarPaths[0]);ctx.strokeStyle="#aed3e6";ctx.stroke(radarPaths[1]);
    }else{
      for(let i=0;i<pts.length;i++){const p=pts[i].point,q=pts[(i+1)%pts.length].point;ctx.strokeStyle=Math.abs(p.y-s.y)<2.9?"#aed3e6":"#384053";ctx.beginPath();ctx.moveTo(p.x,p.z);ctx.lineTo(q.x,q.z);ctx.stroke();}
    }
    ctx.fillStyle="#ffce61";
    for (const m of track.driftZone.clipMarkers) if (Math.abs(m.y-s.y)<2) ctx.fillRect(m.x-1,m.z-1,2,2);
    ctx.fillStyle="#ff5793";
    for (const r of rivals) if (r.pose.ready) ctx.fillRect(r.pose.x-2,r.pose.z-2,4,4);
    ctx.restore();
    ctx.fillStyle="#5ce1ff";
    ctx.beginPath();ctx.moveTo(160,122);ctx.lineTo(151,144);ctx.lineTo(169,144);ctx.fill();
  }
  function pose(group, data, time) {
    let a=0, b=data.length-1;
    while (b-a>1) {
      const mid=(a+b)>>1;
      if (data[mid][0]<time) a=mid; else b=mid;
    }
    const p=data[a], q=data[b];
    const t=Math.max(0,Math.min(1,(time-p[0])/(q[0]-p[0]||1)));
    const lerp=i=>p[i]+(q[i]-p[i])*t;
    group.position.set(lerp(1),lerp(2),lerp(3));
    group.rotation.set(lerp(5),lerp(4),lerp(6),"YXZ");
  }
  function update(s, dt, score, event, rivals, duel) {
    elapsed += dt;
    if (elapsed-lastSample >= samplePeriod) {
      frames.push([elapsed,s.x,s.y,s.z,s.yaw,s.roadPitch+s.pitch,s.roadRoll+s.roll].map(v=>Math.round(v*1000)/1000));
      lastSample=elapsed;
      if (frames.length>3600) {
        frames=frames.filter((_,i)=>i%2===0);
        samplePeriod*=2;
      }
      map(s,rivals);
      const w=s.wheels;
      const temp=i=>Math.round((w[i].temp+w[i+1].temp)/2);
      el("tyres").textContent = "П " + temp(0) + "°  З " + temp(2) + "° · Износ " +
        Math.round(Math.max(...w.map(t=>t.wear))*100) + "% · Урон " + Math.round(s.damage*100) + "%";
      el("tyres").style.color = s.damage > 0.45 ? "#ff6b6b" : s.damage > 0.18 ? "#ffc15a" : "";
    }
    el("clock").textContent = format(elapsed);
    if (ghost) {
      ghost.visible = elapsed < record.time;
      if (ghost.visible) pose(ghost, record.frames, elapsed);
    }
    const credits = Math.floor(score/25) - Math.floor(lastScore/25);
    if (credits > 0) {
      earned += credits;
      account.cash += credits;
      if (Math.floor(score/500)!==Math.floor(lastScore/500)) save("career",account);
    }
    lastScore=score;
    if (event.lapJustCompleted || event.finished) {
      const lapScore = Math.floor(score - baseScore);
      el("records").hidden = duel;
      if (!duel) {
        const betterScore = lapScore > (record.score || 0);
        const betterTime = !record.time || elapsed < record.time;
        for (const [id,label,better] of [["score-record","Счёт",betterScore],["time-record","Время",betterTime]]) {
          const badge = el(id);
          badge.textContent = label + (better ? " · рекорд!" : " · без рекорда");
          badge.classList.toggle("improved",better);
        }
        record.score = Math.max(record.score || 0, lapScore);
        if (!record.time || elapsed < record.time) {
          record.time=elapsed;
          record.frames=frames[0]?.[0]<.5 ? frames : null;
          if (!record.frames) removeGhost();
        }
        save(recordKey,record);
      }
      save("career",account);
      el("lap-result").textContent=format(elapsed)+" · +"+earned+" кр.";
      if (event.lapJustCompleted) newLap(score);
    }
  }
  function view(kind) {
    if (online || mode || !runMesh || !frames.length || (kind==="replay" && frames.length<2)) return;
    mode=kind;
    savedCamera=camera.clone();
    if (ghost) ghost.visible=false;
    for (const id of ["hud","finish","touch"]) {
      el(id).dataset.wasVisible=String(!el(id).classList.contains("hidden"));
      el(id).classList.add("hidden");
    }
    el("viewer").hidden=false;
    el("viewer-label").textContent=kind==="photo" ? "Фотокамера · мышь, колесо, ПКМ" : "Повтор";
    audio.stop();
    orbit.enabled=kind==="photo";
    orbit.target.copy(runMesh.group.position);
    orbit.target.y+=.8;
    playback=frames;
    replayTime=frames[0][0];
  }
  function resume() {
    if (!mode) return;
    mode="";
    orbit.enabled=false;
    camera.copy(savedCamera);
    el("viewer").hidden=true;
    for (const id of ["hud","finish","touch"]) el(id).classList.toggle("hidden",el(id).dataset.wasVisible!=="true");
    if (el("finish").classList.contains("hidden")) audio.start();
  }
  el("resume").onclick=resume;
  el("watch").onclick=()=>view("replay");
  let capture=false;
  el("capture").onclick=()=>{capture=true;};
  function render(dt,beforeRender) {
    if (mode==="photo") orbit.update();
    if (mode==="replay") {
      replayTime+=dt;
      if (replayTime>playback.at(-1)[0]) replayTime=playback[0][0];
      const g=runMesh.group;
      pose(g,playback,replayTime);
      camera.position.set(g.position.x-7*Math.sin(g.rotation.y),g.position.y+2.7,g.position.z-7*Math.cos(g.rotation.y));
      camera.lookAt(g.position.x,g.position.y+.8,g.position.z);
    }
    beforeRender?.(runMesh?.group?.position);
    composer.render();
    if (capture) {
      capture=false;
      const link=document.createElement("a");
      link.download="Drift-King-"+spec.name+".png";
      link.href=renderer.domElement.toDataURL();
      link.click();
    }
  }
  return {show, begin, update, render, view, resume,
    get active(){return !!mode;},
    parts() {
      const car = account.cars[spec.id];
      if (!car || car.stock) return {};
      const parts = {curve:car.curve};
      for (const [key] of upgrades) parts[key] = car[key+"Setting"] ?? car[key] ?? 0;
      return parts;
    },
    leave() { resume(); removeGhost(); runMesh=null; save("career", account); }
  };
}
