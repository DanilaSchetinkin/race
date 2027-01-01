import { buildsFor, wraps, graphicsGLSL } from "./garageBuilds.js";
import { bindStreetAero } from "./streetAero.js";
import { Color, Vector4 } from "three";
import { wheelFace } from "./finishes.js";
import { bindRoadAero } from "./roadAero.js";
import { bindUnderglow } from "./underglow.js";
import { bindStance, cleanStance, stanceRanges } from "./stance.js";

const beamColors = { warm:0xffce81, white:0xfff6e8, ice:0xb8dbff };
const designs = {
  aero: ["Обвес", {"":"Сток",street:"Street",track:"Track",wide:"Wide"}],
  wrap: ["Графика", {"":"Нет",carbon:"Капот",sprint:"Sprint",circuit:"Circuit",panda:"Panda",sunset:"Sunset"}],
  spokes: ["Дизайн дисков", {"":"Сток", five:"5 спиц", split:"5 двойных", three:"Трио", six:"6 спиц", seven:"Турбина",
    blades:"Лопасти", twin:"6 двойных", mesh:"Сетка", rally:"Ралли", wire:"Плетение", dish:"Глубокие"}],
  beam: ["Свет фар", {"":"Сток", warm:"3000 K", white:"5000 K", ice:"8000 K"}],
  fire: ["Пламя из выхлопа", {"":"Сток", shift:"На повышении", off:"Выкл."}],
  wing: ["Задний спойлер", {"":"Нет", duck:"Утиный хвост", street:"Спорт", gt:"GT"}],
  lip: ["Передняя губа", {"":"Сток", street:"В цвет кузова", track:"Трек"}],
  hood: ["Капот", {"":"В цвет кузова", carbon:"Карбон"}]
};

const coatings = {
  gloss: { metalness: .12, roughness: .23, clearcoat: 1, clearcoatRoughness: .09 },
  metal: { metalness: .68, roughness: .28, clearcoat: .95, clearcoatRoughness: .14 },
  matte: { metalness: .06, roughness: .72, clearcoat: .06, clearcoatRoughness: .45 }
};

export function cleanStyle(data) {
  const color = x => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : "";
  const valid = (options, value) => typeof value === "string" && Object.hasOwn(options,value) ? value : "";
  return {
    ...cleanStance(data),
    tint: Number.isFinite(data?.tint) ? Math.min(80,Math.max(0,Math.round(data.tint))) : 0,
    ring: color(data?.ring), smoke: color(data?.smoke),
    body: color(data?.body), rims: color(data?.rims), stripes: color(data?.stripes), neon: color(data?.neon),
    finish: valid(coatings, data?.finish),
    ...Object.fromEntries(Object.entries(designs).filter(([field])=>!["aero","wrap"].includes(field)||valid(designs[field][1],data?.[field])).map(([field,[,options]])=>[field,valid(options,data?.[field])]))
  };
}

export function readStyle(id) {
  try { return cleanStyle(JSON.parse(localStorage.getItem("drift.style.v1." + id))); }
  catch { return cleanStyle(null); }
}

// A local car can share materials with a cached template or another player.
// Clone each relevant material once, keeping the original wet paint shader.
export function bindStyle(root, spec={width:1.85,length:4.45}, mesh) {
  const stance=mesh && bindStance(mesh);
  const lamps=[], windows=[];
  const parts = new Map();
  const faces = new Map();
  const wrapId={value:0};
  const stripe = { value: new Vector4(0,0,0,0) };
  root.traverse(node => {
    if(node.userData.headlight && node.isSpotLight) lamps.push([node.color,node.color.clone()]);
    const source = node.material;
    if (!node.isMesh || !source?.userData) return;
    if(source.userData.tintable || source.userData.lowBeamLens) {
      const m=node.material=source.clone();
      m.onBeforeCompile=source.onBeforeCompile;
      m.customProgramCacheKey=source.customProgramCacheKey;
      m.onBeforeRender=source.onBeforeRender;
      if(source.userData.tintable) windows.push([m,source.opacity]);
      else lamps.push([m.emissive,source.emissive.clone()]);
      return;
    }
    if (node.userData.spokeProfile) faces.set(node,node.geometry);
    const body = source.userData.v3Coat && source.name !== "Graphite";
    if (!body && !source.userData.rimPaint) return;
    if (!parts.has(source)) {
      const material = source.clone();
      if (body) {
        material.onBeforeRender = source.onBeforeRender;
        material.customProgramCacheKey = () => source.customProgramCacheKey() + "-garage-graphics-1";
        material.onBeforeCompile = (shader, renderer) => {
          source.onBeforeCompile(shader, renderer);
          shader.uniforms.stripeColor = stripe;
          shader.uniforms.wrapId = wrapId;
          // Use the existing vehicle coordinates so adjoining panels line up.
          shader.fragmentShader = "uniform float wrapId; uniform vec4 stripeColor;\n" + shader.fragmentShader.replace(
            "#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            ${graphicsGLSL}
            float bandDistance = abs(abs(vFinishCoord.x) - 0.125);
            float aaWidth = max(0.001, fwidth(vFinishCoord.x) * 0.5);
            float band = 1.0 - smoothstep(0.095-aaWidth, 0.095+aaWidth, bandDistance);
            band *= smoothstep(0.28, 0.37, vFinishCoord.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, stripeColor.rgb, stripeColor.a * band);`
          );
        };
      }
      parts.set(source, { body, material });
    }
    node.material = parts.get(source).material;
  });
  const aero = bindRoadAero(root);
  const paint=[...parts.values()].find(x=>x.body)?.material;
  const street=bindStreetAero(root,spec.id,mesh,paint?.color);
  const glow = bindUnderglow(root,aero?{width:1.75,length:4.445}:spec);
  const apply = data => {
    const style = cleanStyle(data);
    stance?.apply(style);
    for (const [light,base] of lamps) {
      if (style.beam) light.setHex(beamColors[style.beam]);
      else light.copy(base);
    }
    for (const [glass,base] of windows)
      glass.opacity=glass.userData.exteriorOpacity=base+(1-base)*style.tint/100;
    glow(style.neon);
    for (const [node,original] of faces) {
      node.geometry = style.spokes ? wheelFace(node.userData.spokeProfile,style.spokes) : original;
    }
    wrapId.value=Math.max(0,wraps.indexOf(style.wrap));
    aero?.(style);
    const ink = new Color(style.stripes || "#ffffff");
    stripe.value.set(ink.r, ink.g, ink.b, style.stripes ? 1 : 0);
    for (const [source, { body, material }] of parts) {
      const color = body ? style.body : style.rims;
      if (color) material.color.set(color);
      else material.color.copy(source.color);
      if (body) {
        const finish = coatings[style.finish] || source;
        for (const key of Object.keys(coatings.gloss)) material[key] = finish[key];
      }
    }
    street?.(style);
  };
  apply.hasStreet=!!street;
  apply.hasAero = !!aero;
  apply.hasSpokes = faces.size > 0;
  apply.hasFit = !!stance?.supported;
  apply.hasGlass = windows.length>0;
  return apply;
}

export function createStylePanel(onView) {
  const el = id => document.getElementById(id);
  const panel = el("styling");
  const controls = panel.querySelector("fieldset");
  const status = el("paint-status");
  const refresh = [];
  let style, key, apply;
  function change(patch) {
    style = cleanStyle({ ...style, ...patch });
    apply(style);
    refresh.forEach(update => update());
    try {
      localStorage.setItem(key, JSON.stringify(style));
      status.textContent = "Сохранено в этом браузере · видно только тебе";
    } catch {
      status.textContent = "Не удалось сохранить. Изменения действуют до перезагрузки.";
    }
  }
  function choice(row, field, value, label, swatch = false) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = label;
    btn.setAttribute("aria-label", label);
    if (swatch) btn.style.setProperty("--paint", value);
    else btn.textContent = label;
    btn.onclick = () => change({ [field]: value });
    refresh.push(() => btn.setAttribute("aria-pressed", (style[field]??"") === value));
    row.append(btn);
  }
  function palette(field, title, colors) {
    const block = el("paint-" + field);
    const label = document.createElement("div");
    const row = document.createElement("div");
    row.className = "swatches";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", title);
    block.append(label, row);
    const off = ["stripes","neon","ring"].includes(field) ? "Нет" : "Сток";
    choice(row, field, "", off);
    for (const [hex, name] of colors) choice(row, field, hex, name, true);
    const custom = document.createElement("input");
    custom.type = "color";
    custom.setAttribute("aria-label", title + " · свой цвет");
    custom.title = "Свой цвет";
    custom.oninput = () => change({ [field]: custom.value });
    row.append(custom);
    refresh.push(() => {
      const value = style[field];
      const preset = colors.find(([hex]) => hex === value);
      label.textContent = title + " · " + (preset?.[1] || value.toUpperCase() || off);
      custom.classList.toggle("picked", !!value && !preset);
      if (custom.value !== value) custom.value = value || "#ff9850";
    });
  }
  const white = ["#f1f0eb","Жемчуг"], black = ["#23252e","Графит"], red = ["#ef263e","Кармин"];
  const gold = ["#dfa658","Бронза"], ice = ["#49e0dd","Бирюза"];
  const rows = new Map();
  for (const [field,[title,options]] of Object.entries(designs)) {
    const block = document.createElement("div");
    const row = document.createElement("div");
    row.className = "part-row";
    row.setAttribute("role","group");
    row.setAttribute("aria-label", title);
    for (const [value,name] of Object.entries(options)) choice(row,field,value,name);
    block.append(title,row);
    const page=field==="wrap"?"colors":field==="spokes" ? "wheels" : ["beam","fire"].includes(field) ? "light" : "parts";
    el("style-"+page).append(block);
    rows.set(field,block);
  }
  const tabs=["builds","colors","parts","wheels","light"];
  function showTab(active) {
    for (const id of tabs) {
      el("style-"+id).hidden=id!==active;
      el("style-"+id+"-btn").setAttribute("aria-pressed",id===active);
    }
  }
  for (const id of tabs) el("style-"+id+"-btn").onclick=()=>showTab(id);
  function slider(field,[title,min,max,step,unit],parent) {
    const label=document.createElement("label");
    const readout=document.createElement("strong");
    const input=document.createElement("input");
    label.className="style-range";
    Object.assign(input,{type:"range",min,max,step});
    input.setAttribute("aria-label",title);
    input.oninput=()=>change({[field]:input.valueAsNumber});
    label.append(title,readout,input);
    parent.append(label);
    refresh.push(()=>{
      const n=style[field];
      input.value=field==="diameter" && !n ? min : n;
      const value=n===0 ? "Сток" : (n>0 && ["widthDelta","offset","ride"].includes(field)?"+":"")+n+unit;
      readout.textContent=value;
      input.setAttribute("aria-valuetext",value);
    });
    return label;
  }
  const fitOnly=[];
  for (const [field,range] of Object.entries(stanceRanges)) {
    const control=slider(field,range,el("style-wheels"));
    if(field==="diameter" || field==="widthDelta") fitOnly.push(control);
  }
  const tip=document.createElement("small");
  tip.textContent="J в заезде — поднять кузов или вернуть посадку. Настройки здесь меняют только внешний вид.";
  el("style-wheels").append(tip);
  const tint=slider("tint",["Затемнение стёкол",0,80,5,"%"],el("style-light"));
  palette("body","Кузов",[white,black,red,["#ff842f","Мандарин"],ice,["#366cff","Кобальт"],["#9857df","Аметист"]]);
  for (const [id,label] of [["","Сток"],["gloss","Глянец"],["metal","Металлик"],["matte","Матовый"]])
    choice(el("paint-finish"), "finish", id, label);
  palette("rims","Диски",[white,black,["#adb8c8","Серебро"],gold,red]);
  palette("stripes","Две полосы",[white,black,red,gold,ice]);
  for(const field of ["neon","ring","smoke"]){
    const block=document.createElement("div");
    block.id="paint-"+field;
    el("style-light").append(block);
    if(field==="ring") fitOnly.push(block);
  }
  palette("ring","Подсветка дисков",[white,ice,["#278bff","Синий"],["#af48ff","Фиолетовый"],red,gold]);
  palette("smoke","Дым от шин",[white,ice,["#af48ff","Фиолетовый"],["#ff2592","Розовый"],red]);
  palette("neon","Подсветка днища",[ice,["#278bff","Синий"],["#af48ff","Фиолетовый"],["#ff2592","Розовый"],red,["#99ff39","Лайм"]]);
  const list=el("garage-builds"), restore=el("garage-restore");
  const backups=new Map();
  let active=[];
  function renderBuilds(id) {
    list.replaceChildren();
    active=[];
    try {
      const raw=localStorage.getItem(key+".before");
      if(raw&&!backups.has(key)) backups.set(key,cleanStyle(JSON.parse(raw)));
    } catch {}
    for(const entry of buildsFor(id)){
      const sample=cleanStyle(entry.style);
      const b=document.createElement("button");
      b.type="button";
      b.className="build-card";
      b.style.setProperty("--base",sample.body);
      b.style.setProperty("--accent",sample.rims);
      const name=document.createElement("strong"), note=document.createElement("span");
      name.textContent=entry.name;
      note.textContent=entry.note;
      b.append(name,note);
      b.onclick=()=>{
        // Keep the last individual design across comparisons and browser restarts.
        if(!active.some(item=>item.button.getAttribute("aria-pressed")==="true")){
          backups.set(key,style);
          try { localStorage.setItem(key+".before",JSON.stringify(style)); } catch {}
        }
        change({...cleanStyle(null),aero:"",wrap:"",...sample});
      };
      list.append(b);
      active.push({button:b,signature:JSON.stringify(sample)});
    }
  }
  refresh.push(()=>{
    const signature=JSON.stringify(style);
    for(const {button,signature:s} of active) button.setAttribute("aria-pressed",signature===s);
    restore.disabled=!backups.has(key);
  });
  restore.onclick=()=>{
    if(backups.has(key))change({...cleanStyle(null),aero:"",wrap:"",...backups.get(key)});
  };
  el("paint-reset").onclick = () => change({...cleanStyle(null),aero:"",wrap:""});
  el("paint-view").onclick = () => onView(true);
  return {
    loading() { controls.disabled = true; status.textContent = "Загрузка модели…"; },
    show(id, update) {
      key = "drift.style.v1." + id;
      apply = update;
      style = readStyle(id);
      // The shareable garage link previews a look without modifying saved data.
      const query=new URLSearchParams(location.search);
      const slot=query.get("look");
      const preview=query.get("garage")===id && /^[0-3]$/.test(slot) &&
        !query.has("room") && !query.has("lan") && !query.has("practice") && buildsFor(id)[Number(slot)];
      let showingDemo=false;
      if(preview){
        try {
          if(localStorage.getItem(key)===null){
            style=cleanStyle(preview.style);
            showingDemo=true;
            backups.set(key,cleanStyle(null));
          }
        } catch {}
      }
      renderBuilds(id);
      rows.get("aero").hidden=!apply.hasStreet;
      for(const field of ["lip","hood","wing"])rows.get(field).hidden=!apply.hasAero;
      rows.get("spokes").hidden=!apply.hasSpokes;
      for (const control of fitOnly) control.hidden=!apply.hasFit;
      tint.hidden=!apply.hasGlass;
      el("style-parts-btn").hidden=!apply.hasAero&&!apply.hasStreet;
      if (!apply.hasStreet && !apply.hasAero && !el("style-parts").hidden) showTab("wheels");
      apply(style);
      refresh.forEach(render => render());
      controls.disabled = false;
      status.textContent = showingDemo?"Предпросмотр · нажми на сборку для сохранения":"Автосохранение для этой машины · видно только тебе";
    }
  };
}
