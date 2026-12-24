# План углубления физики дрифта

## Статус документа

Это предложение по следующему отдельному проходу физики Drift King. Оно не является готовым патчем и не меняет код само по себе.

Рекомендуемый момент внедрения — после завершения текущего прохода уровня и текстур. Физика должна проверяться отдельно от геометрии гаража, чтобы баги `world.constrain`, высоты этажей и сцепления шин не смешивались в один неразбираемый результат.

План уточнён после разбора формул. В этой версии:

- нагрузка кормит ёмкость круга и только частично боковой grip, иначе газ на скорости может сделать зад цельче;
- ручник после входа в занос режется одним механизмом;
- моментный слой описан как аркадная смесь цели и инерции, с глушением на низкой скорости;
- визуальный pitch/roll требует общий `bodyVisual` у всех четырёх источников меша, включая AOYAMA;
- шаг с `dt <= 0` пропускается и не подменяет время фиктивным `1/240`.

---

## 1. Короткое решение

Не подключать Rapier, Cannon.js или другой тяжёлый физический движок. Не переписывать игру в полноценный raycast vehicle.

Оставить текущую аркадную модель и добавить в неё физически понятные причины поведения:

1. **Фильтр продольного ускорения и перенос нагрузки** — торможение и сброс газа разгружают заднюю ось, разгон нагружает её.
2. **Combined slip / friction circle** — продольная тяга и торможение расходуют общий бюджет сцепления шины.
3. **Слабый моментный слой для yaw** — перекладка получает инерцию, а угол машины появляется не только из мгновенной цели `yawRate`.
4. **Визуальный pitch/roll кузова** — машина приседает, клюёт и кренится от тех же данных, которые уже используются физикой.
5. **Небольшой слой аналоговости во вводе позже** — сначала мышь или геймпад, затем плавное управление газом и рулём; клавиатура и телефон должны продолжить работать.

Главный принцип:

> Физика должна объяснять поведение машины, но не мешать игроку уверенно входить в занос, удерживать его газом и ловить контррулём.

Это не симулятор. Это аркадная модель с ограниченным числом физических причин и явными ручками баланса.

---

## 2. Что уже есть и что нельзя потерять

Текущая модель в [`src/vehicle.js`](src/vehicle.js) уже содержит хорошую основу:

- разложение мировой скорости на `vLong` и `vLat` относительно кузова;
- отдельные `frontGrip` и `rearGrip`;
- переднюю ось, которая держится лучше задней;
- ручник как средство входа в занос, а не постоянный режим льда;
- окно удержания дрифта примерно между 16 и 47 градусами;
- `throttleYaw`, который помогает держать угол на газу;
- контрруль через `catchGrip` и `catchAlign`;
- ограничение `yawRate` в диапазоне `[-2.85, 2.85]`;
- движение только по `x/z`;
- передачу высоты, стены, колонны и рампы в `world.constrain`.

Эти свойства нужно сохранить. Особенно важно не ломать контракт мира:

```js
{
  samples,
  roadHalf,
  spawn: { x, y, z, yaw },
  nearest(x, z, y),
  constrain(state, input, dt),
  recover(state),
  columns,
  driftZone: { contains(x, z), clipMarkers },
  kind: "parking" | "touge" | "wangan"
}
```

Новая физика не должна:

- менять `nearest`;
- менять `world.constrain`;
- переносить расчёт высоты в `vehicle.js`;
- заставлять машину ездить по 3D-подвеске;
- заменять свободную езду по плитам гаража рельсовой моделью;
- требовать новых коллайдеров или изменения геометрии мира.

---

## 3. Целевое ощущение

После прохода машина должна вести себя следующим образом.

### Разгон

- задняя часть слегка приседает;
- задняя ось получает больше тягового ресурса;
- при прямом разгоне машина остаётся стабильной;
- в уже начатом дрифте полный газ расширяет дугу, а не просто добавляет произвольный yaw;
- ранний газ не должен мгновенно разворачивать машину.

### Сброс газа

- тяга исчезает;
- задняя ось частично разгружается;
- боковое сцепление задних шин возвращается;
- машина начинает собираться и поворачивать внутрь дуги;
- эффект должен быть заметным, но не превращаться в резкий snap обратно на траекторию.

### Торможение и trail braking

- передняя ось нагружается;
- вход в поворот становится острее;
- задняя ось легче срывается при торможении перед поворотом;
- ручник остаётся отдельным быстрым способом инициировать занос.

### Перекладка

- смена направления не происходит мгновенно;
- более тяжёлая машина сопротивляется резкой перекладке;
- лёгкая машина остаётся живой;
- контрруль и ручник помогают изменить направление;
- если игрок слишком долго держит контрруль или переходит за безопасный угол, машина теряет стабильность.

### Сохранение аркадности

- клавиатура с бинарным газом продолжает быть играбельной;
- сенсорные кнопки не требуют новой схемы управления;
- на низкой скорости физика не создаёт дёрганый yaw;
- после столкновения и `R` все фильтры сбрасываются корректно;
- одна машина не должна быть случайно сломана балансом, предназначенным для другой.

---

## 4. Архитектура изменений

### Файлы первого физического прохода

Обязательные:

- [`src/vehicle.js`](src/vehicle.js) — расчёт состояния, нагрузки, сцепления и yaw;
- [`src/cars.js`](src/cars.js) — новые параметры характера машин.

Для визуального слоя этапа 4 обязательны все источники меша. Сейчас игра собирает машину четырьмя путями, и у каждого должен появиться одинаковый `bodyVisual`:

- [`src/vehicle.js`](src/vehicle.js) — pitch/roll в `syncVehicleMesh` и запасная коробка в `createVehicleMesh`;
- [`src/carMesh.js`](src/carMesh.js) — процедурный кузов KAZE / GUREN / SORYU / KUROGANE;
- [`src/rx7Mesh.js`](src/rx7Mesh.js) — GLB RX-7; внутри загрузчика модель уже крутится `rotation.x = -Math.PI / 2`, поэтому наклон нельзя вешать на этот внутренний узел вслепую;
- [`src/aoyamaMesh.js`](src/aoyamaMesh.js) — GLB AOYAMA.

Колёса, фары и корневой `group` остаются на физической позе. Наклонять всю `mesh.group` нельзя даже временно: колёса уедут вместе с кузовом.

Не трогать в первом проходе:

- [`src/world.js`](src/world.js);
- [`src/touge.js`](src/touge.js);
- [`src/driftZone.js`](src/driftZone.js);
- сетевой протокол;
- систему очков;
- карты и геометрию.

---

## 5. Новые поля состояния

В `createVehicleState` добавить только локальные поля физического фильтра:

```js
export function createVehicleState(spec, spawn) {
  return {
    spec,
    x: spawn.x,
    y: spawn.y || 0,
    z: spawn.z,
    yaw: spawn.yaw,
    vx: 0,
    vz: 0,
    speed: 0,
    slip: 0,
    yawRate: 0,
    steerVisual: 0,

    // Новые физические фильтры.
    prevVLat: 0,
    longAccel: 0,
    loadShift: 0,
    lateralAccel: 0,

    // Только для плавной визуальной реакции кузова.
    bodyPitch: 0,
    bodyRoll: 0,
  };
}
```

В `resetVehicle` сбрасывать их вместе с остальным состоянием:

```js
state.prevVLat = 0;
state.longAccel = 0;
state.loadShift = 0;
state.lateralAccel = 0;
state.bodyPitch = 0;
state.bodyRoll = 0;
```

Зачем это нужно:

- `prevVLat` — измерение поперечного ускорения для визуального крена;
- `longAccel` — сглаженное продольное ускорение, вычисленное из тяги, тормоза и drag, без загрязнения от yaw;
- `loadShift` — нормализованный перенос нагрузки от `-max` до `+max`;
- `lateralAccel` — сглаженная оценка бокового ускорения для визуального roll;
- `bodyPitch` и `bodyRoll` — сглаженная визуальная поза, чтобы меш не дёргался.

`lateralAccel` в первой версии не входит в расчёт yaw. Моментный слой берёт slip angle и силы осей.

Эти поля не нужно отправлять другим игрокам в первой версии. Сетевой код уже получает позу, скорость, slip и steer; удалённые машины могут оставить обычный визуальный наклон или вовсе не использовать его.

---

## 6. Новые параметры машин

В `src/cars.js` добавить параметры ниже. Это стартовые значения для настройки, не окончательный баланс.

```js
weightTransfer: 0.16,
loadTransferAccel: 34,
loadResponse: 9.5,
maxLoadShift: 0.2,
latLoadShare: 0.55,
combinedSlipAccel: 48,
handbrakeCircle: 0.48,
yawInertia: 1.0,
yawMomentBlend: 0.2,
cornerStiffness: 2.6,
yawDamping: 0.12,
visualMass: 1.0,
```

### Назначение параметров

| Параметр | Назначение |
|---|---|
| `weightTransfer` | Максимальная доля переноса нагрузки при ускорении |
| `loadTransferAccel` | Ускорение, при котором достигается указанная доля |
| `loadResponse` | Скорость фильтра нагрузки |
| `maxLoadShift` | Жёсткий предел нагрузки, обычно 0.16–0.22 |
| `latLoadShare` | Какая доля переноса нагрузки доходит до бокового grip. Меньше `1`, чтобы газ не перекрывал круг трения |
| `combinedSlipAccel` | Условная ёмкость продольного сцепления |
| `handbrakeCircle` | Сколько бокового бюджета остаётся задней оси, пока ручник зажат после входа в занос |
| `yawInertia` | Сопротивление изменению угловой скорости |
| `yawMomentBlend` | Доля моментного прогноза в аркадной цели yaw |
| `cornerStiffness` | Насколько быстро slip angle превращается в боковую силу |
| `yawDamping` | Затухание угловой скорости внутри моментного прогноза |
| `visualMass` | Сила визуального pitch/roll |

### Предлагаемый характер машин

Параметры нужно балансировать не по одному числу, а по ощущениям:

| Машина | `weightTransfer` | `yawInertia` | `yawMomentBlend` | Намерение |
|---|---:|---:|---:|---|
| KAZE | 0.15 | 0.86 | 0.18 | Лёгкая и быстро ловится |
| SORYU | 0.14 | 0.78 | 0.16 | Резкая перекладка, короткий кузов |
| GUREN | 0.18 | 1.02 | 0.20 | Длинная дуга, больше работы газом |
| RX-7 | 0.17 | 1.05 | 0.22 | Широкая, требует аккуратного контрруля |
| AOYAMA | 0.18 | 1.12 | 0.23 | Спокойная длинная машина |
| KUROGANE | 0.20 | 1.24 | 0.25 | Тяжёлая и инерционная |

Если существующие спеки не должны разрастаться, допустимо сначала использовать общие значения и добавить только `weightTransfer`, `latLoadShare`, `combinedSlipAccel`, `yawInertia` и `yawMomentBlend`. Остальные параметры можно вычислять с безопасными fallback-значениями.

---

## 7. Формулы

### 7.1. Локальные скорости

Текущую систему координат нужно сохранить:

```js
const forwardX = Math.sin(state.yaw);
const forwardZ = Math.cos(state.yaw);
const rightX = Math.cos(state.yaw);
const rightZ = -Math.sin(state.yaw);

const vLong = state.vx * forwardX + state.vz * forwardZ;
const vLat = state.vx * rightX + state.vz * rightZ;
```

`vLong` — скорость вдоль кузова, `vLat` — скорость поперёк кузова.

Все новые формулы должны использовать эти величины, а не работать напрямую с мировыми `vx/vz`.

---

### 7.2. Фильтр продольного ускорения

Сначала отсечь пустой шаг. Нельзя подменять нулевой `dt` фиктивным `1/240`: иначе машина продолжит ехать, даже если кадр не продвинулся.

```js
if (!(dt > 0)) {
  return { crashed: false, onRoad: true };
}

const safeDt = dt;
const measureDt = Math.max(dt, 1e-4);
```

`main.js` уже ограничивает `dt` сверху `0.033`. Для измерения ускорения достаточно защитить знаменатель, не раздувая сам шаг физики.

После применения двигателя, тормоза и сопротивления не нужно измерять ускорение как разницу проекций `vLong` между кадрами: после yaw такая разница будет включать изменение ориентации кузова. Для переноса нагрузки использовать продольные воздействия текущего шага:

```js
let driveAccel = 0;
let brakeAccel = 0;

if (input.throttle) {
  const power = spec.power * (
    1 - Math.min(Math.max(vLong, 0) / spec.maxSpeed, 1) ** 1.25
  );
  driveAccel = Math.max(0, power);
  vLong += driveAccel * safeDt;
}

if (input.brake) {
  brakeAccel = vLong > 0.5 ? spec.brake : spec.brake * 0.38;
  vLong -= brakeAccel * safeDt;
}

const dragAccel = Math.max(0, Math.abs(vLong) * spec.drag);
const rawLongAccel = clamp(
  driveAccel - brakeAccel - Math.sign(vLong || 1) * dragAccel,
  -60,
  60,
);

const loadResponse = spec.loadResponse ?? 9.5;
const loadBlend = 1 - Math.exp(-loadResponse * safeDt);
state.longAccel += (rawLongAccel - state.longAccel) * loadBlend;
```

`dragAccel` здесь является упрощённой оценкой сопротивления для переноса нагрузки. Не применять `rawLongAccel` повторно к `vLong`: скорость уже изменена выше. Нагрузка должна описывать продольное воздействие, а не второй раз двигать машину.

Почему нужен фильтр:

- цифровой газ создаёт скачок ускорения;
- yaw не загрязняет продольную оценку изменением проекции скорости;
- ограничение `[-60, 60]` защищает от первого кадра после загрузки и редкого большого `dt`;
- фильтр делает перенос нагрузки плавным, но не убирает реакцию на тормоз и сброс газа.

---

### 7.3. Перенос нагрузки

Положительное продольное ускорение означает разгон и перенос нагрузки назад. Отрицательное — торможение и перенос нагрузки вперёд:

```js
const transferAccel = spec.loadTransferAccel ?? 34;
const weightTransfer = spec.weightTransfer ?? 0.16;
const maxLoadShift = spec.maxLoadShift ?? 0.2;

const normalizedAccel = clamp(
  state.longAccel / Math.max(transferAccel, 1),
  -1,
  1,
);

state.loadShift = clamp(
  normalizedAccel * weightTransfer,
  -maxLoadShift,
  maxLoadShift,
);

const frontLoad = 1 - state.loadShift;
const rearLoad = 1 + state.loadShift;

const latLoadShare = spec.latLoadShare ?? 0.55;
const frontLatLoad = 1 - state.loadShift * latLoadShare;
const rearLatLoad = 1 + state.loadShift * latLoadShare;
```

Примеры:

- `state.longAccel > 0` → `rearLoad > 1`, `frontLoad < 1`;
- `state.longAccel < 0` → `frontLoad > 1`, `rearLoad < 1`;
- `state.longAccel = 0` → обе оси имеют базовую нагрузку `1`.

Нагрузка работает в двух разных местах:

- `frontLoad` / `rearLoad` меняют **ёмкость круга**. Нагруженная ось лучше держит продольный спрос;
- `frontLatLoad` / `rearLatLoad` слабо меняют боковой grip. Тормоз и сброс газа разгружают зад, разгон чуть добавляет ему боковой запас.

Полный `loadShift` нельзя сажать прямо на боковой grip вместе с кругом. На скорости мощность уже падает, круг режет слабо, а нагрузка назад остаётся. Тогда полный газ в дуге может сделать зад цельче, хотя цель плана обратная: газ расширяет занос.

`latLoadShare` около `0.55` оставляет trail braking и lift-off заметными, но не даёт нагрузке перекрыть combined slip.

Нагрузка не должна менять скорость напрямую. Нельзя добавлять отдельный искусственный boost к `vLong`.

---

### 7.4. Combined slip

Для первой версии не нужен полный Pacejka. Достаточно разделить продольный бюджет между передней и задней осью.

Перед кругом посчитать текущие флаги slip и ручника. `initiatingHb` нужен уже здесь, иначе вход ручником получит двойное урезание:

```js
const speedNow = Math.hypot(state.vx, state.vz);
const slipNow = speedNow > 1.4
  ? wrapAngle(state.yaw - Math.atan2(state.vx, state.vz))
  : 0;
const initiatingHb = Boolean(input.handbrake) && Math.abs(slipNow) < 0.52 && speedNow > 6;
```

Во время расчёта газа и тормоза сохранить фактические условные ускорения:

```js
let driveAccel = 0;
let brakeAccel = 0;

if (input.throttle) {
  const power = spec.power * (
    1 - Math.min(Math.max(vLong, 0) / spec.maxSpeed, 1) ** 1.25
  );
  driveAccel = Math.max(0, power);
  vLong += driveAccel * safeDt;
}

if (input.brake) {
  brakeAccel = vLong > 0.5 ? spec.brake : spec.brake * 0.38;
  if (vLong > 0.5) vLong -= brakeAccel * safeDt;
  else vLong -= brakeAccel * safeDt;
}
```

Затем вычислить спрос на продольное сцепление:

```js
const combinedCapacity = spec.combinedSlipAccel ?? 48;

const rearLongDemand = clamp(
  driveAccel / Math.max(combinedCapacity * rearLoad, 1),
  0,
  0.95,
);

const frontLongDemand = clamp(
  brakeAccel / Math.max(combinedCapacity * frontLoad, 1),
  0,
  0.95,
);

const rearCircle = Math.sqrt(Math.max(0, 1 - rearLongDemand ** 2));
const frontCircle = Math.sqrt(Math.max(0, 1 - frontLongDemand ** 2));
```

Ёмкость круга зависит от нагрузки: разгон увеличивает задний бюджет, тормоз увеличивает передний. Сам продольный спрос при этом никуда не девается, поэтому полный газ всё равно уменьшает оставшийся боковой круг.

Ручник урезает оставшийся задний боковой бюджет только после входа в занос. На фазе `initiatingHb` ручник по-прежнему работает через текущий `handbrakeGrip`, без второго урезания кругом:

```js
const handbrakeCircle = spec.handbrakeCircle ?? 0.48;
const rearCircleWithHandbrake =
  input.handbrake && !initiatingHb
    ? rearCircle * handbrakeCircle
    : rearCircle;
```

В текущем `stepVehicle` этот флаг считается позже, уже перед yaw. В новой реализации его нужно поднять выше combined slip. Вход ручником не должен получить сразу и `handbrakeGrip`, и `handbrakeCircle`.

Теперь эффективное сцепление осей:

```js
const frontGrip = spec.frontGrip ?? spec.grip * 1.08;
const rearGrip = spec.rearGrip ?? spec.grip * 0.78;

const effectiveFrontGrip = frontGrip * frontLatLoad * frontCircle;
const effectiveRearGrip = rearGrip * rearLatLoad * rearCircleWithHandbrake;
```

Это даёт нужное поведение:

- газ уменьшает боковой ресурс задней оси;
- тормоз уменьшает боковой ресурс передней оси;
- разгрузка задней оси на тормозе и сбросе газа помогает сорвать машину;
- нагрузка назад на разгоне чуть поддерживает тягу, но не отменяет круг;
- сброс газа не добавляет магический grip, а просто возвращает бюджет круга.

На клавиатуре газ бинарный, поэтому круг будет резать задний запас и на прямой. Это нормально: на прямой боковой спрос почти нулевой, машина должна оставаться стабильной. Проверять нужно дугу, не разгон по прямой.

### Важное ограничение

После внедрения combined slip нужно удалить или сильно ослабить старое прямое правило:

```js
if (input.throttle) grip *= 0.7;
```

Если оставить его без изменений, газ дважды уменьшит задний grip: сначала через friction circle, затем через старый множитель. Это сделает машины чрезмерно скользкими и разрушит баланс `GUREN` и `RX-7`.

На первом тесте старую строку лучше убрать совсем. Если газ после этого будет слишком цепким, добавлять небольшой коэффициент только в drift-режиме, например `0.92`, а не прежние `0.7`.

---

## 8. Расчёт сцепления в текущей аркадной модели

Текущую структуру режимов нужно сохранить, заменив только исходные grip-значения на эффективные:

```js
let grip;

if (initiatingHb) {
  grip = spec.handbrakeGrip * 0.82;
} else if (Math.abs(slip) > 0.16 || sliding) {
  grip = effectiveRearGrip * 0.4;

  if (Math.abs(slip) > 0.82) {
    grip = Math.max(grip, effectiveRearGrip * 0.7);
  }
} else {
  grip = effectiveFrontGrip * 0.42 + effectiveRearGrip * 0.58;
}

if (counterSteer) {
  grip *= spec.catchGrip ?? 1.35;
}
```

Почему не нужно сразу заменять весь блок:

- существующее окно дрифта уже настроено под игру;
- ручник на входе сохраняет знакомый `handbrakeGrip * 0.82`;
- после входа ручник уже учтён в `rearCircleWithHandbrake`, поэтому старое `grip *= 0.78` убирается;
- `catchGrip` — важная аркадная страховка;
- полная замена сразу усложнит поиск причины, если одна машина станет неуправляемой.

Если после входа ручник станет слишком слабым, начинать с диапазона `0.45–0.6` для `handbrakeCircle`, а не возвращать второй множитель `0.78`. Значение `0.28` оставить только как возможную более скользкую настройку после теста.

В первой версии меняется источник сцепления, а не вся логика режимов.

---

## 9. Моментный слой yaw

### 9.1. Зачем он нужен

Сейчас `yawRate` строится в основном как целевая угловая скорость:

```js
let yawRate = input.steer * spec.steer * speedFactor * noseHold;
```

Потом к ней добавляются ручник, разница grip, выравнивание по slip и `throttleYaw`.

Эта модель отзывчивая, но у неё слабое ощущение массы: направление угловой скорости может слишком быстро перейти из одного знака в другой.

Новый слой не должен удалить аркадную цель. Он должен слегка изменить её через момент от передней и задней оси.

---

### 9.2. Геометрия осей

Не использовать `spec.length` как точную колёсную базу. Для первой версии достаточно приблизительной базы:

```js
const wheelBase = spec.wheelBase ?? spec.length * 0.58;
const frontArm = wheelBase * 0.5;
const rearArm = wheelBase * 0.5;
```

`wheelBase`, как и `steerAngle`, не нужны как отдельные ручки для каждой машины в первом проходе. Если точная колёсная база не появится в спеках, оставить fallback выше. Для аркадного баланса важнее относительный `yawInertia`, чем сантиметровая точность.

Внутренние коэффициенты моментного слоя держать в `vehicle.js`, если для них не требуется отдельный баланс:

```js
const DEFAULT_STEER_ANGLE = 0.48;
const YAW_MOMENT_SCALE = 0.32;
```

Так `wheelBase`, `steerAngle` и `yawMomentScale` не раздувают публичную таблицу параметров машин. Добавлять их в spec только после отдельного теста, который докажет, что общий fallback недостаточен.

---

### 9.3. Slip angle и боковые силы

Использовать текущие `vLong`, `vLat` и угловую скорость машины. Минимальная скорость в знаменателе защищает от взрыва угла на месте:

```js
const lateralSpeedForces = vLat;
const forceSpeed = Math.max(Math.abs(vLong), 2.5);
const steerAngle = input.steer * DEFAULT_STEER_ANGLE;

const frontVelocityAngle = Math.atan2(
  lateralSpeedForces + state.yawRate * frontArm,
  forceSpeed,
);

const rearVelocityAngle = Math.atan2(
  lateralSpeedForces - state.yawRate * rearArm,
  forceSpeed,
);

const frontSlipAngle = steerAngle - frontVelocityAngle;
const rearSlipAngle = -rearVelocityAngle;
```

Преобразовать углы в нормализованный спрос на боковую силу:

```js
const cornerStiffness = spec.cornerStiffness ?? 2.6;

const frontDemand = clamp(
  frontSlipAngle * cornerStiffness,
  -1,
  1,
);

const rearDemand = clamp(
  rearSlipAngle * cornerStiffness,
  -1,
  1,
);

const frontForce = frontDemand * effectiveFrontGrip;
const rearForce = rearDemand * effectiveRearGrip;
```

Если первый тест покажет, что руль поворачивает в противоположную сторону, не менять всю систему координат. Проверить знак один раз в этом месте и инвертировать `steerAngle` или итоговый момент.

---

### 9.4. Момент и интеграция

Момент передней оси поворачивает кузов в сторону передней силы, задняя ось действует через противоположное плечо:

```js
const yawMoment = frontForce * frontArm - rearForce * rearArm;
const yawInertia = Math.max(spec.yawInertia ?? 1.0, 0.1);
const yawDamping = spec.yawDamping ?? 0.12;
const yawAccel =
  (yawMoment * YAW_MOMENT_SCALE) / yawInertia - state.yawRate * yawDamping;
```

`yawDamping` живёт только здесь. Он не должен отдельно тормозить уже смешанный аркадный `yawRate`.

Этот слой — аркадная смесь, не честный интегратор момента. Аркадная цель задаёт играбельный yaw, моментный прогноз добавляет сопротивление смене знака:

```js
const predictedMomentRate = state.yawRate + yawAccel * safeDt;
const lowSpeedMute = clamp((speed - 2.5) / 3.5, 0, 1);
const momentBlend =
  clamp(spec.yawMomentBlend ?? 0.2, 0, 0.45) * lowSpeedMute;

const blendedTarget = yawRate * (1 - momentBlend)
  + predictedMomentRate * momentBlend;

yawRate = clamp(blendedTarget, -2.85, 2.85);
```

На скорости ниже примерно `2.5` момент выключается полностью. Между `2.5` и `6` он нарастает плавно, чтобы yaw не дёргался на месте и в медленном шпиле.

Первый тест знака обязателен: руль влево на прямой должен поворачивать машину влево. Если знак обратный, инвертировать `steerAngle` или итоговый `yawMoment` один раз, не переписывая всю систему координат.

Далее оставить существующее сглаживание:

```js
state.yawRate += (
  yawRate - state.yawRate
) * Math.min(1, 10 * safeDt);
```

### Почему `yawMomentBlend` должен быть маленьким

При значении `1.0` моментный слой начнёт спорить с аркадными `throttleYaw`, `catchAlign` и `holdAlign`. Машина станет технически интереснее, но менее предсказуемой.

Стартовый диапазон:

- KAZE: `0.16–0.20`;
- RX-7: `0.20–0.24`;
- KUROGANE: `0.23–0.28`.

Если перекладки всё ещё слишком быстрые, сначала увеличить `yawInertia`, а не `yawMomentBlend`.

---

## 10. Поперечное ускорение и визуальная масса

Для визуального крена оценить боковое ускорение после пересчёта локальных скоростей. `vLat` живёт в осях кузова, поэтому одной разницы `vLat` между кадрами недостаточно: при повороте возникает центростремительная составляющая. Для картинки использовать фильтр:

```js
const lateralAccelRaw = clamp(
  (vLat - state.prevVLat) / measureDt
    + vLong * state.yawRate,
  -60,
  60,
);

state.lateralAccel += (
  lateralAccelRaw - state.lateralAccel
) * (1 - Math.exp(-10 * safeDt));
state.prevVLat = vLat;
```

Знак слагаемого `vLong * state.yawRate` проверить на KAZE и RX-7 в браузере. Если roll наклоняется наружу вместо ожидаемого внутрь/наружу по выбранному художественному правилу, инвертировать только `rollTarget`, а не физические скорости.

`prevVLat` сбрасывается в `resetVehicle` вместе с остальными фильтрами.

Визуальные цели должны быть маленькими:

```js
const visualMass = spec.visualMass ?? 1.0;
const pitchTarget = clamp(
  -state.longAccel * 0.0045 * visualMass,
  -0.08,
  0.08,
);

const rollTarget = clamp(
  -state.lateralAccel * 0.0032 * visualMass,
  -0.07,
  0.07,
);

const visualBlend = 1 - Math.exp(-8 * safeDt);
state.bodyPitch += (pitchTarget - state.bodyPitch) * visualBlend;
state.bodyRoll += (rollTarget - state.bodyRoll) * visualBlend;
```

На низком полигональном кузове даже `0.05` радиана заметно. Больше `0.1` радиана для первого прохода не нужно: кузов начнёт выглядеть как подвеска, а не как тяжёлая машина.

### Обязательный узел меша

Вращать только визуальный кузов:

```js
mesh.bodyVisual.rotation.x = state.bodyPitch;
mesh.bodyVisual.rotation.z = state.bodyRoll;
```

Колёса, корневой узел и свет остаются в физической позе. Все четыре сборщика машины должны возвращать одинаковое поле:

```js
return { group, wheels, bodyVisual };
```

Как собрать `bodyVisual`:

- процедурный кузов и запасная коробка: кузовные меши кладутся в `bodyVisual`, колёса и свет остаются на `group`;
- RX-7 и AOYAMA: текущий `visual` становится `bodyVisual`. Фары, которые сейчас вешаются на `group`, можно оставить на корне, чтобы они не клевали вместе с кузовом слишком сильно;
- у RX-7 внутренний `model.rotation.x = -Math.PI / 2` не трогать ради pitch. Наклон задаётся на `bodyVisual` уже в игровых осях.

Знак pitch/roll проверить на KAZE и RX-7 отдельно: разгон должен слегка приседать задом, тормоз — клевать носом. Если у GLB знак обратный, чинить его в сборке меша, не в `stepVehicle`.

---

## 11. Порядок внутри `stepVehicle`

Итоговый порядок расчётов должен быть таким:

### Шаг 0. Отсечь пустой `dt`

Если `dt <= 0`, сразу вернуть `{ crashed: false, onRoad: true }` и не двигать состояние.

### Шаг A. Без изменений вычислить локальные оси

```js
forwardX / forwardZ
rightX / rightZ
vLong / vLat
```

### Шаг B. Применить двигатель, торможение и drag

Сохранить `driveAccel` и `brakeAccel`. Не смешивать их с визуальной нагрузкой.

### Шаг C. Обновить фильтр ускорения

Рассчитать `rawLongAccel`, затем `state.longAccel`, `state.loadShift`, `frontLoad`, `rearLoad`, `frontLatLoad`, `rearLatLoad`.

### Шаг D. Посчитать флаги slip и ручника

Поднять выше текущие `slipNow`, `sliding`, `inDriftWindow`, `initiatingHb` и `counterSteer`. Они нужны combined slip и yaw.

### Шаг E. Рассчитать combined slip

Получить `frontCircle`, `rearCircle`, затем `effectiveFrontGrip` и `effectiveRearGrip`. Нагрузка входит в ёмкость круга и частично в `frontLatLoad` / `rearLatLoad`. На `initiatingHb` не применять `handbrakeCircle`.

### Шаг F. Оставить текущую аркадную yaw-логику

Сохранить:

- `sliding`;
- `inDriftWindow`;
- `initiatingHb`;
- `counterSteer`;
- `throttleYaw`;
- `catchAlign`;
- `holdAlign`;
- ограничение `[-2.85, 2.85]`.

Заменить только базу сцепления и добавить моментный прогноз. На низкой скорости момент глушить.

### Шаг G. Применить боковое сцепление

Использовать эффективные grip осей вместо постоянных `frontGrip` / `rearGrip`. Удалить двойное урезание газа и второй множитель ручника `0.78`.

### Шаг H. Обновить скорость и передать её миру

Оставить текущий цикл `world.constrain` и субшаги:

```js
const steps = speed > 18 ? 3 : speed > 8 ? 2 : 1;
```

### Шаг I. Обновить итоговые `speed` и `slip`

Контракт результата должен остаться прежним:

```js
return { crashed, onRoad };
```

Никаких новых обязательных полей для `main.js` в первой версии не нужно.

---

## 12. Псевдокод объединённой реализации

Ниже не копия функции целиком, а каркас, по которому удобно вносить изменения постепенно.

```js
export function stepVehicle(state, input, dt, world) {
  if (!(dt > 0)) {
    return { crashed: false, onRoad: true };
  }

  const spec = state.spec;
  const safeDt = dt;
  const measureDt = Math.max(dt, 1e-4);

  // 1. Локальная скорость.
  let axes = getBodyAxes(state.yaw);
  let vLong = dot(state.vx, state.vz, axes.forward);
  let vLat = dot(state.vx, state.vz, axes.right);

  // 2. Продольное движение и фактический спрос.
  let driveAccel = 0;
  let brakeAccel = 0;

  if (input.throttle) {
    driveAccel = getEngineAccel(spec, vLong);
    vLong += driveAccel * safeDt;
  }

  if (input.brake) {
    brakeAccel = getBrakeAccel(spec, vLong);
    vLong -= brakeAccel * safeDt;
  }

  vLong *= Math.exp(-spec.drag * safeDt);
  vLat *= Math.exp(-0.35 * safeDt);

  // 3. Продольное ускорение для переноса нагрузки.
  // Не вычислять его через prevVLong: yaw меняет проекцию скорости.
  const dragAccel = Math.max(0, Math.abs(vLong) * spec.drag);
  const rawLongAccel = clamp(
    driveAccel - brakeAccel - Math.sign(vLong || 1) * dragAccel,
    -60,
    60,
  );
  state.longAccel = damp(state.longAccel, rawLongAccel, spec.loadResponse, safeDt);

  const loadShift = clamp(
    state.longAccel / (spec.loadTransferAccel ?? 34)
      * (spec.weightTransfer ?? 0.16),
    -(spec.maxLoadShift ?? 0.2),
    spec.maxLoadShift ?? 0.2,
  );
  state.loadShift = loadShift;

  const frontLoad = 1 - loadShift;
  const rearLoad = 1 + loadShift;
  const latLoadShare = spec.latLoadShare ?? 0.55;
  const frontLatLoad = 1 - loadShift * latLoadShare;
  const rearLatLoad = 1 + loadShift * latLoadShare;

  // Скорость нужна дальше для флагов slip и yaw.
  state.vx = axes.forward.x * vLong + axes.right.x * vLat;
  state.vz = axes.forward.z * vLong + axes.right.z * vLat;

  // 4. Флаги slip нужны до круга, чтобы ручник не резался дважды.
  const speed = Math.hypot(state.vx, state.vz);
  const slipNow = getSlipNow(state, speed);
  const sliding = input.handbrake || Math.abs(slipNow) > 0.16;
  const inDriftWindow = Math.abs(slipNow) >= 0.28 && Math.abs(slipNow) <= 0.82;
  const initiatingHb = input.handbrake && Math.abs(slipNow) < 0.52 && speed > 6;
  const counterSteer = isCounterSteer(input, slipNow);

  // 5. Combined slip.
  const capacity = spec.combinedSlipAccel ?? 48;
  const rearDemand = clamp(driveAccel / Math.max(capacity * rearLoad, 1), 0, 0.95);
  const frontDemand = clamp(brakeAccel / Math.max(capacity * frontLoad, 1), 0, 0.95);
  const frontCircle = Math.sqrt(Math.max(0, 1 - frontDemand ** 2));
  const rearCircle = Math.sqrt(Math.max(0, 1 - rearDemand ** 2));
  const rearHandbrakeCircle =
    input.handbrake && !initiatingHb
      ? rearCircle * (spec.handbrakeCircle ?? 0.48)
      : rearCircle;

  const effectiveFrontGrip = (spec.frontGrip ?? spec.grip * 1.08)
    * frontLatLoad * frontCircle;
  const effectiveRearGrip = (spec.rearGrip ?? spec.grip * 0.78)
    * rearLatLoad * rearHandbrakeCircle;

  let yawRate = getArcadeYawTarget({
    state,
    input,
    spec,
    speed,
    slipNow,
    sliding,
    inDriftWindow,
    initiatingHb,
    counterSteer,
  });

  // 6. Слабый моментный слой.
  const momentRate = getMomentYawRate({
    state,
    input,
    spec,
    vLong,
    vLat,
    effectiveFrontGrip,
    effectiveRearGrip,
    safeDt,
  });
  const lowSpeedMute = clamp((speed - 2.5) / 3.5, 0, 1);
  const momentBlend = clamp(spec.yawMomentBlend ?? 0.2, 0, 0.45) * lowSpeedMute;
  yawRate = yawRate * (1 - momentBlend) + momentRate * momentBlend;
  yawRate = clamp(yawRate, -2.85, 2.85);

  state.yawRate += (yawRate - state.yawRate) * Math.min(1, 10 * safeDt);
  state.yaw += state.yawRate * safeDt;

  // 7. Обновить оси после yaw.
  axes = getBodyAxes(state.yaw);
  vLong = dot(state.vx, state.vz, axes.forward);
  vLat = dot(state.vx, state.vz, axes.right);

  // 8. Использовать текущую drift-grip логику,
  // но effectiveFrontGrip/effectiveRearGrip вместо констант.
  const grip = getArcadeGrip({
    state,
    input,
    spec,
    vLong,
    vLat,
    effectiveFrontGrip,
    effectiveRearGrip,
    sliding,
    initiatingHb,
    counterSteer,
  });

  vLat *= Math.exp(-grip * safeDt);

  // Текущий scrub оставить, пока не появится отдельный тест.
  vLong *= getScrubFactor(state, input, spec, safeDt);

  state.vx = axes.forward.x * vLong + axes.right.x * vLat;
  state.vz = axes.forward.z * vLong + axes.right.z * vLat;

  // 9. Текущие субшаги и world.constrain оставить без изменений.
  moveAndConstrain(state, input, world, safeDt);

  state.speed = Math.hypot(state.vx, state.vz);
  state.slip = getFinalSlip(state);
  return { crashed, onRoad };
}
```

В этой схеме `measureDt` используется только для оценки визуального бокового ускорения. `longAccel` не должен вычисляться через разницу `vLong` между кадрами: изменение yaw меняет проекцию скорости и даёт ложный перенос нагрузки.

---

## 13. Пошаговое внедрение

### Этап 0. Базовая фиксация поведения

До изменений записать для каждой машины короткую ручную проверку:

- максимальная скорость на прямой;
- скорость входа в поворот;
- угол после ручника;
- время удержания на полном газу;
- поведение при полном сбросе газа;
- скорость перекладки;
- восстановление после контрруля.

Если есть возможность, временно добавить debug-строку в HUD или `console.table` с:

```js
{
  speed,
  slip,
  yawRate,
  longAccel,
  loadShift,
  frontGrip,
  rearGrip,
}
```

### Этап 1. Только перенос нагрузки

Изменить:

- `createVehicleState`;
- `resetVehicle`;
- `stepVehicle`;
- новые поля в `cars.js`.

На этом этапе нагрузка уже может слабо менять боковой grip через `latLoadShare`. Combined slip, yaw moment и визуальный roll пока не добавлять.

Критерии:

- прямой разгон не стал медленнее заметно;
- торможение перед поворотом действительно разгружает зад;
- машина не дёргается при FPS ниже 60;
- после `R` нет остаточного старого ускорения;
- на рампе и при смене этажа высота не меняется.

Расширение дуги полным газом на этом этапе ещё не критерий успеха. На разгоне зад даже может стать чуть цельче. Это нормально до этапа 2.

### Этап 2. Combined slip

Заменить прямое `grip *= 0.7` на бюджет сцепления.

Критерии:

- газ в дрифте расширяет дугу, в том числе на скорости, когда мощность уже ниже стартовой;
- полный газ в дуге не делает зад цельче, чем езда без газа;
- сброс газа помогает собрать машину;
- ручник всё ещё инициирует занос;
- после входа ручник не режется одновременно кругом и множителем `0.78`;
- прямой газ не превращает машину в лёд;
- тормоз не уничтожает передний grip на каждом кадре.

### Этап 3. Момент перекладки

Добавить slip angle, боковые силы и маленький `yawMomentBlend`.

Критерии:

- смена знака `input.steer` не меняет yaw мгновенно;
- руль влево на прямой поворачивает влево;
- на месте и ниже примерно `2.5` скорости yaw не дёргается;
- KAZE остаётся резкой, KUROGANE — тяжёлой;
- контрруль продолжает ловить машину;
- `yawRate` не выходит за прежний предел;
- ручник помогает перекладке, а не блокирует её.

### Этап 4. Визуальный pitch/roll

Добавить только после стабильной физики.

Критерии:

- кузов реагирует на разгон, тормоз и боковое ускорение;
- визуальный наклон не превышает примерно 4–5 градусов;
- колёса не отрываются от кузова;
- KAZE, RX-7 и AOYAMA получают один и тот же знак наклона;
- у всех четырёх сборщиков меша есть `bodyVisual`;
- удалённые машины и комната не ломаются.

### Этап 5. Аналоговый ввод

Это отдельный небольшой проход, не обязательная часть первой физической версии.

Текущий ввод должен остаться совместимым:

```js
input.steer = -1 | 0 | 1;
input.throttle = 0 | 1;
input.brake = 0 | 1;
```

Позже можно разрешить диапазоны:

```js
input.steer = clamp(rawSteer, -1, 1);
input.throttle = clamp(rawThrottle, 0, 1);
input.brake = clamp(rawBrake, 0, 1);
```

Телефонные кнопки могут продолжить выдавать `0` или `1`, а геймпад и мышь получат плавное управление без изменения физического API.

---

## 14. Ручки баланса и порядок настройки

Не менять все параметры одновременно. Настройка должна идти в таком порядке.

### Сначала базовое сцепление

Проверить существующие:

- `frontGrip`;
- `rearGrip`;
- `handbrakeGrip`;
- `scrub`.

Новые слои не должны использоваться, чтобы исправлять базовое соотношение передней и задней оси.

### Затем перенос нагрузки

Менять только:

- `weightTransfer`;
- `latLoadShare`;
- `loadTransferAccel`;
- `loadResponse`.

Если зад срывается слишком резко при торможении — уменьшить `weightTransfer` или `latLoadShare`, а не повышать `rearGrip` у каждой машины.

Если полный газ на скорости делает дугу цельче, сначала уменьшить `latLoadShare`, не увеличивая `rearGrip`.

Если реакция запаздывает — увеличить `loadResponse`, но не делать фильтр мгновенным.

### Затем combined slip

Менять:

- `combinedSlipAccel`;
- `handbrakeCircle`.

Если полный газ слишком сильно расширяет дугу — увеличить `combinedSlipAccel`.

Если ручник не вводит в занос — увеличивать `handbrakeGrip` или менять текущую логику `initiatingHb`, а не давать ручнику нулевой friction circle навсегда.

Если ручник после входа слишком слабый — поднять `handbrakeCircle`, не возвращая второй множитель `0.78`.

### Затем перекладка

Менять:

- `yawInertia`;
- `yawMomentBlend`;
- `cornerStiffness`.

Порядок:

1. сначала `yawInertia`;
2. затем `yawMomentBlend`;
3. только потом `cornerStiffness`.

`cornerStiffness` влияет сразу на силу реакции осей и легко делает машину нервной.

### В конце визуальный слой

Параметры `visualMass`, pitch и roll не должны использоваться для маскировки плохой физики. Если машина выглядит тяжёлой только из-за наклона, но мгновенно меняет yaw, сначала исправить yaw.

---

## 15. Проверка в браузере

После каждого этапа запускать:

```powershell
npm run build
```

Затем проверять игру в браузере на обеих картах.

### Паркинг

1. старт на первом этаже;
2. прямой разгон;
3. торможение перед поворотом;
4. ручник на прямой;
5. удержание дуги полным газом;
6. сброс газа в середине дуги;
7. перекладка влево-вправо;
8. выезд к краю плиты;
9. рампа вверх;
10. рампа вниз;
11. `R` на каждом этаже;
12. удар в стену или колонну;
13. возврат в гараж через `Esc`.

### Тогэ

1. первая прямая;
2. медленный шпиль;
3. длинный быстрый поворот;
4. смена высоты;
5. контрруль на выходе;
6. полный круг до финиша;
7. бесконечные круги;
8. дым, следы, счёт и HUD.

### Машины

Минимум по одному кругу на:

- KAZE;
- RX-7;
- GUREN;
- SORYU;
- KUROGANE;
- AOYAMA.

Проверить отдельно:

- RX-7 после загрузки GLB;
- процедурный кузов;
- колесо и передний визуальный steer;
- мобильные сенсорные кнопки;
- комната с друзьями.

### Консоль

Не должно быть:

- `NaN` в `state.x`, `state.z`, `state.yaw`, `state.yawRate`;
- бесконечного `yawRate`;
- ошибок загрузки мешей;
- исключений в `world.constrain`;
- ошибок в сетевом callback после появления новых локальных полей.

---

## 16. Минимальные автоматические sanity-checks

Полноценный тестовый движок для физики здесь не нужен, но полезно добавить временный или постоянный набор чистых проверок для helper-функций.

Проверить:

```js
clamp(NaN, ...) // не допускать попадания NaN до clamp
```

На практике важнее проверять функции без Three.js:

1. при `longAccel = 0` `frontLoad === 1`, `rearLoad === 1`, `frontLatLoad === 1` и `rearLatLoad === 1`;
2. при положительном ускорении `rearLoad > frontLoad`;
3. при отрицательном ускорении `frontLoad > rearLoad`;
4. `frontCircle` и `rearCircle` находятся в `[0, 1]`;
5. при нулевой тяге combined slip не уменьшает grip;
6. при максимальном тяговом спросе боковой бюджет не становится отрицательным;
7. в активном дрифте на полном газу боковой ресурс задней оси не выше, чем при сбросе газа в сопоставимых условиях; проверять это при одинаковых `speed`, `slip` и `loadShift`, а не на предельной скорости;
8. на `initiatingHb` ручник не умножает круг на `handbrakeCircle`;
9. `yawRate` всегда находится в `[-2.85, 2.85]`;
10. при `speed < 2.5` моментный blend равен нулю;
11. `resetVehicle` возвращает все фильтры к нулю, включая `prevVLat`;
12. `handbrakeCircle` стартует в диапазоне `0.45–0.6`, если браузерный тест не покажет обратное;

Если постоянные unit-тесты не соответствуют текущей структуре проекта, эти проверки можно держать как короткий `node`-скрипт вне игрового bundle или выполнить вручную при разработке. Не добавлять тестовую зависимость только ради нескольких clamp-формул.

---

## 17. Риски и способы отката

### Машина стала слишком скользкой

Причина обычно в двойном уменьшении grip:

- friction circle уже уменьшил `effectiveRearGrip`;
- старое `if (input.throttle) grip *= 0.7` осталось;
- после входа ручник получил и `handbrakeCircle`, и `grip *= 0.78`.

Откат: убрать старые множители и проверить заново.

### Полный газ сделал дугу цельче

Причина: полный `loadShift` сел на боковой grip и перекрыл слабый круг на скорости.

Откат: вернуть схему «нагрузка кормит ёмкость круга, боковой grip получает только `latLoadShare`». Если этого мало, уменьшить `latLoadShare`.

### Машина стала ватной

Причины:

- слишком большой `yawInertia`;
- слишком маленький `yawMomentBlend`;
- слишком сильное сглаживание `state.yawRate`.

Откат: сначала вернуть `yawMomentBlend` к `0.16–0.2`, не трогая существующий lerp.

### Машина разворачивается при сбросе газа

Причины:

- слишком большой `weightTransfer`;
- задняя ось получает чрезмерный эффект разгрузки;
- `catchGrip` недостаточно компенсирует новый момент.

Откат: уменьшить `maxLoadShift` до `0.14–0.16`, затем проверить баланс по машинам.

### Машина дёргается на низкой скорости

Причины:

- slip angle рассчитывается без минимальной скорости;
- моментный слой активен на месте;
- фильтр ускорения использует слишком маленький `dt`.

Защита:

```js
const forceSpeed = Math.max(Math.abs(vLong), 2.5);
```

И при скорости ниже примерно `2.5` обнулять `yawMomentBlend`, а до `6` наращивать его плавно.

Не лечить нулевой `dt` фиктивным шагом `1/240`. Пустой кадр просто пропускать.

### Перестали работать рампы или этажи

Новая физика не должна менять `y`. Если высота сломалась, проблема не в combined slip, а в изменении вызова `world.constrain` или в случайном переносе старого кода. Сравнить контракт `state.x/z` и `world.constrain` с базовой версией.

### RX-7 или AOYAMA визуально наклоняется неправильно

Если у ассета другая иерархия, не пытаться чинить это в физике. Добавить общий `bodyVisual` в `rx7Mesh.js` и `aoyamaMesh.js`. Временно отключить pitch/roll можно только для одной сломанной модели, не наклоняя всю `group`.

---

## 18. Что сознательно не входит в этот проход

Не делать одновременно с этой физикой:

- полноценную подвеску на четырёх raycast;
- реальные точки контакта шин;
- передачу и сцепление;
- ABS, TCS и ручную коробку;
- давление в шинах и развал;
- полную формулу Pacejka;
- повреждения кузова;
- мокрое покрытие и отдельные коэффициенты дождя;
- новые карты;
- перестройку сетевого протокола;
- переработку очков и комбо;
- большой рефакторинг `main.js`.

Каждая из этих систем может быть полезна позже, но сейчас она затруднит ответ на вопрос: улучшилась ли именно базовая управляемость дрифта.

---

## 19. Критерии готовности

Физический проход можно считать принятым, когда одновременно выполнены все пункты:

- [ ] `npm run build` проходит;
- [ ] в консоли нет runtime-ошибок;
- [ ] все шесть машин стартуют и ездят;
- [ ] разгон и торможение дают различимый перенос нагрузки;
- [ ] газ в дрифте расходует боковой grip, но не превращает машину в лёд;
- [ ] полный газ на скорости не делает дугу цельче, чем езда без газа в сопоставимых условиях;
- [ ] ручник после входа использует стартовый `handbrakeCircle` около `0.45–0.6`, без второго множителя;
- [ ] сброс газа помогает собрать дугу;
- [ ] ручник остаётся быстрым и предсказуемым способом входа;
- [ ] после входа ручник не режется двумя множителями сразу;
- [ ] перед моментным yaw проверен знак: руль влево на прямой поворачивает влево;
- [ ] контрруль продолжает ловить машину;
- [ ] `yawRate` не выходит за установленный предел;
- [ ] паркинг, этажи, рампы и `world.constrain` не изменили контракт;
- [ ] тогэ полностью проезжается;
- [ ] `R` сбрасывает также фильтры нагрузки и yaw;
- [ ] кузов визуально реагирует на ускорение, если включён этап pitch/roll;
- [ ] KAZE, RX-7 и AOYAMA наклоняются в одну сторону, колёса остаются на месте;
- [ ] сенсорное управление продолжает работать;
- [ ] комната с друзьями не ломается из-за новых локальных полей;
- [ ] баланс машин проверен не только на KAZE.

---

## 20. Итоговая рекомендация

Внедрять изменения в четыре маленьких проверяемых прохода:

1. перенос нагрузки;
2. combined slip;
3. момент перекладки;
4. визуальный pitch/roll.

Не объединять их в один большой патч. Каждый слой должен быть обратимым и иметь отдельный критерий успеха.

Перед кодом держать три правила этой версии плана:

1. нагрузка кормит ёмкость круга, боковой grip получает только долю `latLoadShare`;
2. ручник на входе живёт через `handbrakeGrip`, после входа — через один `handbrakeCircle`;
3. pitch/roll идёт через общий `bodyVisual` у коробки, процедурного кузова, RX-7 и AOYAMA.

Главный ожидаемый результат — не «симуляторность» формул, а более ясная связь между действием игрока и поведением машины:

- затормозил — нос загрузился, зад стал легче;
- нажал газ в заносе — продольная тяга съела часть бокового ресурса;
- отпустил газ — боковой ресурс вернулся, машина собралась;
- резко перекладываешься — масса сопротивляется;
- поймал контррулём — машина стабилизируется;
- ошибся с углом — существующие аркадные ограничения всё ещё дают шанс восстановиться.

Такой слой соответствует текущей архитектуре Drift King и улучшает ощущение дрифта без разрушения карт, мобильного управления, сетевой комнаты и простого браузерного запуска.
