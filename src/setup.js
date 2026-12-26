import { stock } from "./drivetrain.js";

const toggles = ["abs", "tc", "esp", "damage"];
const fields = [
  ["camber", "Развал", -5, 0, 0.1, "°"],
  ["toe", "Схождение", -0.5, 0.5, 0.1, "°"],
  ["spring", "Жёсткость", 60, 155, 5, "%"],
  ["front", "Передние шины", 1.6, 3.2, 0.1, "бар"],
  ["rear", "Задние шины", 1.6, 3.2, 0.1, "бар"],
  ["diff", "Блокировка", 0, 100, 5, "%"],
  ["lock", "Выворот", 30, 60, 1, "°"],
];
const byId = id => document.getElementById(id);
const manual = byId("manual");
const sliders = byId("sliders");
const rain = byId("rain");
const presets = new Map();
let current;
for (const [key, name, min, max, step] of fields) {
  sliders.insertAdjacentHTML("beforeend", `<label>${name}
    <input id="${key}" type="range" min="${min}" max="${max}" step="${step}">
    <output id="${key}-value" for="${key}"></output></label>`);
}

function refresh() {
  const tune = presets.get(current);
  for (const key of toggles) byId(key).checked = tune[key];
  manual.value = tune.manual ? "manual" : "auto";
  for (const [key,,,,step,unit] of fields) {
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
  for (const [key] of fields) tune[key] = byId(key).valueAsNumber;
  save(tune);
};
byId("stock").onclick = () => save({ ...stock });

export function showSetup(car, outdoor, locked) {
  if (current !== car) {
    current = car;
    if (!presets.has(car)) {
      let saved;
      try { saved = JSON.parse(localStorage.getItem("race.setup." + car)); } catch {}
      const tune = { ...stock, manual: saved?.manual === true };
      for (const key of toggles) if (typeof saved?.[key] === "boolean") tune[key] = saved[key];
      for (const [key,,min,max] of fields) {
        const value = saved?.[key];
        if (Number.isFinite(value) && value >= min && value <= max) tune[key] = value;
      }
      presets.set(car, tune);
    }
    refresh();
  }
  byId("weather").hidden = !outdoor;
  rain.disabled = locked;
}

export const setup = () => presets.get(current);
export const wet = () => rain.value === "wet";
export function setWeather(enabled) { rain.value = enabled ? "wet" : "dry"; }
export function onWeather(fn) { rain.onchange = () => fn(wet()); }

const bar = document.querySelector("#tach i");
export function dashboard(s, bonus, reason = "") {
  byId("gear").textContent = s.reverse ? "R" : (setup().manual ? "M" : "A") + s.gear;
  byId("rpm").textContent = Math.round(s.rpm / 50) * 50;
  bar.style.transform = "scaleX(" + s.rpm / s.spec.drive.redline + ")";
  bar.style.background = s.rpm > s.spec.drive.redline * 0.89 ? "var(--accent)" : "var(--cyan)";
  byId("revs").classList.toggle("cut", s.limiter);
  byId("gear").classList.toggle("upshift", setup().manual && s.rpm > s.spec.drive.redline * 0.91 && !s.reverse && s.gear < 6);
  byId("gear").classList.toggle("shifting", s.shiftTime > 0);
  const drive = s.spec.drive;
  const status = s.reverse ? "Задний ход" : s.reverseDelay > 0 ? "Включение R…" : s.burnout ? "Бернаут" : s.blip ? "Перегазовка" : s.kickTime > 0 ? "Сцепление" : s.rearLocked ? "Ручник" : s.limiter ? "Отсечка" : "";
  byId("drive-status").textContent = status || (drive.turbo ? "Наддув " + Math.round(100 * s.boost) + "%" :
    drive.layout === "AWD" ? "Перед " + Math.round(100 * s.frontShare) + "%" :
    "Газ " + Math.round(100 * s.throttle) + "%");
  byId("tandem").hidden = !bonus && !reason;
  byId("tandem").textContent = bonus ? "Тандем +" + Math.round(100 * bonus) + "%" : reason;
}
