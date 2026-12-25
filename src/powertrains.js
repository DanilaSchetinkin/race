// Fictional simcade calibrations. Speeds are km/h at redline per gear.
// Torque samples at 0, 20, 40, 60, 80 and 100% of redline, before boost.
export const powertrains = {
  aoyama: {
    layout: "RWD", engine: "Рядная шестёрка", mass: 1510, wheelbase: 2.81,
    redline: 7000, speeds: [62, 89, 111, 130, 149, 181],
    curve: [0.64, 0.88, 1.06, 1.08, 1, 0.85],
    shift: 0.20, response: 10, yawResponse: 10.4, transfer: 6.2,
    arcThrottle: 0.65, driftCarry: 0.76, brakeDrag: 2.5, coastLock: 0.36, lift: 0.11, flick: 0.95,
    tip: "Длинная база и блокировка на сбросе. Входи заранее, держи дугу ровной тягой.",
  },
  rx7: {
    layout: "RWD", engine: "Ротор · две турбины", mass: 1290, wheelbase: 2.43,
    redline: 9000, speeds: [68, 96, 120, 144, 170, 198],
    curve: [0.55, 0.76, 0.81, 0.82, 0.82, 0.77],
    turbo: { start: 2200, full: 4000, second: 5200, peak: 0.45, spool: 7.5, dump: 5 },
    shift: 0.14, response: 16, yawResponse: 13, transfer: 9,
    arcThrottle: 0.74, driftCarry: 0.79, brakeDrag: 1.75, coastLock: 0.08, lift: 0.13, flick: 1.06,
    tip: "Вторая турбина подключается с 5200 об/мин. Держи обороты, лови угол коротким контррулём.",
  },
  kaze: {
    layout: "RWD", revMatch: true, engine: "Атмосферная четвёрка", mass: 1210, wheelbase: 2.55,
    redline: 8000, speeds: [64, 87, 107, 126, 144, 174],
    curve: [0.59, 0.83, 0.96, 1, 1.04, 0.93],
    shift: 0.14, response: 19, yawResponse: 13, transfer: 9,
    arcThrottle: 0.72, driftCarry: 0.765, brakeDrag: 2.8, coastLock: 0, lift: 0.08, flick: 1,
    tip: "Перегазовка при понижении и быстрый контрруль. Для срыва в повороте нажми F под газом.",
  },
  guren: {
    layout: "RWD", engine: "Большая турбина", mass: 1420, wheelbase: 2.67,
    redline: 7600, speeds: [68, 102, 127, 151, 174, 206],
    curve: [0.58, 0.78, 0.81, 0.82, 0.79, 0.75],
    turbo: { start: 2750, full: 4800, peak: 0.71, spool: 2.6, dump: 3.4 },
    shift: 0.18, response: 11, yawResponse: 11.6, transfer: 7,
    arcThrottle: 0.71, driftCarry: 0.81, brakeDrag: 2.2, coastLock: 0.18, lift: 0.12, flick: 0.91,
    tip: "Наддув нарастает с задержкой. Дай газ до вершины поворота и заранее приготовь контрруль.",
  },
  soryu: {
    layout: "RWD", engine: "Короткая коробка", mass: 1060, wheelbase: 2.31,
    redline: 8400, speeds: [56, 81, 100, 116, 131, 158],
    curve: [0.62, 0.86, 0.96, 1.01, 1.02, 0.92],
    shift: 0.12, response: 17, yawResponse: 14.5, transfer: 12,
    arcThrottle: 0.8, driftCarry: 0.74, brakeDrag: 4.1, coastLock: 0, lift: 0.56, flick: 1.32,
    tip: "Резкий сброс газа разгружает заднюю ось. Коротко отпусти газ перед перекладкой.",
  },
  s15: {
    layout: "RWD", engine: "Турбо четвёрка", mass: 1240, wheelbase: 2.7,
    redline: 7600, speeds: [64, 96, 118, 140, 162, 192],
    curve: [0.57, 0.79, 0.9, 0.94, 0.9, 0.8],
    turbo: { start: 2400, full: 4300, peak: 0.52, spool: 5.4, dump: 4.2 },
    shift: 0.15, response: 15, yawResponse: 12.6, transfer: 8.4,
    arcThrottle: 0.73, driftCarry: 0.78, brakeDrag: 2.05, coastLock: 0.1, lift: 0.12, flick: 1.02,
    tip: "Турбина выходит к середине шкалы. Держи газ в дуге и лови угол коротким контррулём.",
  },
  kurogane: {
    layout: "AWD", engine: "Активный полный привод", mass: 1670, wheelbase: 2.87,
    redline: 6800, speeds: [64, 92, 115, 134, 152, 187],
    curve: [0.74, 0.95, 1.08, 1.06, 0.99, 0.87],
    shift: 0.17, response: 10, yawResponse: 10, transfer: 5.5,
    arcThrottle: 0.69, driftCarry: 0.77, brakeDrag: 3.1, coastLock: 0.12, lift: 0.08, flick: 0.85,
    tip: "Под тягой передняя ось вытягивает машину из заноса. Задай угол ручником, добавь газ на выходе.",
  },
};

export function torqueAt(engine, rpm) {
  const pos = Math.min(5, Math.max(0, rpm / engine.redline * 5));
  const i = Math.min(4, Math.floor(pos));
  return engine.curve[i] + (engine.curve[i + 1] - engine.curve[i]) * (pos - i);
}

export function boostTarget(engine, rpm, gas) {
  const turbo = engine.turbo;
  if (!turbo) return 0;
  const ramp = (start, end) => Math.min(1, Math.max(0, (rpm - start) / (end - start)));
  const low = ramp(turbo.start, turbo.full);
  const fill = turbo.second ? low * 0.52 + ramp(turbo.second, turbo.second + 1400) * 0.48 : low;
  return gas * fill;
}
