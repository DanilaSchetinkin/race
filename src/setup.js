import { stock } from "./drivetrain.js";
import { chassisKit } from "./realisticKits.js";

const toggles = ["abs", "tc", "esp", "damage"];
const fields = [
  ["camber", "Развал", -5, 0, 0.1, "°"],
  ["toe", "Схождение", -0.5, 0.5, 0.1, "°"],
  ["spring", "Жёсткость", 60, 155, 5, "%"],
  ["front", "Передние шины", 1.6, 3.2, 0.1, "бар"],
  ["rear", "Задние шины", 1.6, 3.2, 0.1, "бар"],
  ["diff", "Блокировка", 0, 100, 5, "%"],
  ["preload", "Преднатяг LSD", 0, 300, 10, "Н·м"],
  ["lock", "Выворот", 30, 60, 1, "°"],
];
const byId = id => document.getElementById(id);
const manual = byId("manual");
const sliders = byId("sliders");
const rain = byId("rain");
const presets = new Map();
const kit = byId("chassis-kit");
let current, model, realistic = false;
for (const [key, name, min, max, step] of fields) {
  sliders.insertAdjacentHTML("beforeend", `<label>${name}
    <input id="${key}" type="range" min="${min}" max="${max}" step="${step}">
    <output id="${key}-value" for="${key}"></output></label>`);
}

function refresh() {
  const tune = presets.get(current);
  byId("lock").min = realistic ? 20 : 30;
  byId("preload").parentElement.hidden = !realistic;
  for (const key of toggles) byId(key).checked = tune[key];
  manual.value = tune.manual ? "manual" : "auto";
  for (const [key,,,,step,unit] of fields) {
    if (key === "preload" && !realistic) continue;
    byId(key).value = tune[key];
    byId(key + "-value").value = tune[key].toFixed(step < 1 ? 1 : 0) + " " + unit;
  }
  for (const name of ["up", "down"]) {
    document.querySelector('[data-touch="' + name + '"]').hidden = !tune.manual;
  }
}

function save(tune) {
  presets.set(current, tune);
  try { localStorage.setItem("race.setup." + current, JSON.stringify(tune)); } catch {}
  refresh();
}

byId("setup").oninput = () => {
  const tune = { manual: manual.value === "manual" };
  for (const key of toggles) tune[key] = byId(key).checked;
  for (const [key] of fields) {
    if (key !== "preload" || realistic) tune[key] = byId(key).valueAsNumber;
  }
  if (realistic) {
    kit.value = "custom";
    current = "realistic.custom." + model;
  }
  save(tune);
};
byId("stock").onclick = () => {
  if (!realistic) return save({ ...stock });
  kit.value = "factory";
  selectSetup(model,true);
};

function selectSetup(car, real) {
  const id = real ? "realistic." + kit.value + "." + car : car;
  if (current === id) return;
  model = car;
  realistic = real;
  current = id;
  if (!presets.has(id)) {
    const tune = real ? chassisKit(car, kit.value) : { ...stock };
    if (!real || kit.value === "custom") {
      let saved;
      try { saved = JSON.parse(localStorage.getItem("race.setup." + id)); } catch {}
      tune.manual = saved?.manual === true;
      for (const key of toggles) if (typeof saved?.[key] === "boolean") tune[key] = saved[key];
      for (const [key,,min,max] of fields) {
        if (key === "preload" && !real) continue;
        const low = real && key === "lock" ? 20 : min;
        const value = saved?.[key];
        if (Number.isFinite(value) && value >= low && value <= max) tune[key] = value;
      }
    }
    presets.set(id, tune);
  }
  refresh();
}

export function showSetup(car, outdoor, locked, real = false) {
  selectSetup(car,real);
  byId("weather").hidden = !outdoor;
  rain.disabled = locked;
}

export const setup = () => presets.get(current);
export const wet = () => rain.value === "wet";
export function setWeather(enabled) { rain.value = enabled ? "wet" : "dry"; }
export function onWeather(fn) { rain.onchange = () => fn(wet()); }

export function setHudText(el,value){
  const next=String(value);
  if(el.textContent!==next)el.textContent=next;
}
const bar = document.querySelector("#tach i");
export function dashboard(s, bonus, reason = "") {
  setHudText(byId("gear"), s.reverse ? "R" : (setup().manual ? "M" : "A") + s.gear);
  setHudText(byId("rpm"), Math.round(s.rpm / 50) * 50);
  bar.style.transform = "scaleX(" + s.rpm / s.spec.drive.redline + ")";
  bar.style.background = s.rpm > s.spec.drive.redline * 0.89 ? "var(--accent)" : "var(--cyan)";
  byId("revs").classList.toggle("cut", s.limiter);
  byId("gear").classList.toggle("upshift", setup().manual && s.rpm > s.spec.drive.redline * 0.91 && !s.reverse && s.gear < 6);
  byId("gear").classList.toggle("shifting", s.shiftTime > 0);
  const drive = s.spec.drive;
  const status = s.reverse ? "Задний ход" : s.reverseDelay > 0 ? "Включение R…" : s.burnout ? "Бернаут" : s.blip ? "Перегазовка" : s.kickTime > 0 ? "Сцепление" : s.rearLocked ? "Ручник" : s.limiter ? "Отсечка" : "";
  setHudText(byId("drive-status"), status || (drive.turbo ? "Наддув " + Math.round(100 * s.boost) + "%" :
    drive.layout === "AWD" ? "Перед " + Math.round(100 * s.frontShare) + "%" :
    "Газ " + Math.round(100 * s.throttle) + "%"));
  byId("tandem").hidden = !bonus && !reason;
  setHudText(byId("tandem"), bonus ? "Тандем +" + Math.round(100 * bonus) + "%" : reason);
}
