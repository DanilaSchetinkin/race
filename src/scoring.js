export function createChain() {
  let direction, candidate, held, gap, duration, combo, message, visible;

  let origin, rotation = 0, lastYaw, repeated = false;
  function reset() {
    origin = undefined;
    rotation = 0;
    repeated = false;
    direction = candidate = held = gap = duration = visible = 0;
    combo = 1;
    message = "";
  }
  reset();

  function update(car, dt, crashed, tandem, clip) {
    const angle = Math.abs(car.slip);
    if (Number.isFinite(car.yaw)) {
      if (!origin || Math.hypot(car.x - origin.x, car.z - origin.z) > 56 || Math.abs(car.y - origin.y) > 2) {
        origin = { x: car.x, z: car.z, y: car.y };
        rotation = 0;
        repeated = false;
      } else {
        const delta = car.yaw - lastYaw;
        const change = Math.atan2(Math.sin(delta), Math.cos(delta));
        rotation += change;
        if (Math.abs(rotation) >= Math.PI * 1.93) repeated = true;
        if (Math.abs(rotation) < .02 || (repeated && Math.abs(car.slip) < .1 && Math.abs(change) < .01)) {
          rotation = 0;
          repeated = false;
          origin = { x: car.x, z: car.z, y: car.y };
        }
      }
      lastYaw = car.yaw;
    }
    const drifting = !crashed && car.speed > 8 && angle > 0.16 && angle < 1.15;
    const wasActive = duration > 0;
    const previousCombo = combo;
    const precise = drifting && angle >= 0.28 && angle <= 0.9;
    let points = 0, anglePoints = 0, transitionPoints = 0, clipPoints = 0;
    let reason = "";
    const rewards = [];
    if (crashed) {
      if (wasActive) reason = "Удар";
      if (combo > 1) rewards.push("Удар · серия сброшена");
      reset();
    } else if (repeated) {
      if (wasActive) reason = "Разворот";
      direction = candidate = held = duration = 0;
      combo = 1;
      rewards.push("Смени траекторию");
    } else if (drifting) {
      duration += dt;
      gap = 0;
      combo = Math.min(5, 1 + Math.floor(duration / 1.4));
      points = car.speed * angle * combo * dt * 18 * (1 + tandem);
      anglePoints = points;
      // Confirm both sides of a transition. Brief steering taps don't count.
      const side = precise ? Math.sign(car.slip) : 0;
      if (side !== candidate) held = 0;
      candidate = side;
      held += dt;
      if (side && held >= 0.3) {
        if (direction && direction !== side) {
          transitionPoints = 250 * combo;
          points += transitionPoints;
          rewards.push("Перекладка +" + 250 * combo);
        }
        direction = side;
      }
    } else {
      candidate = held = 0;
      gap += dt;
      if (gap >= 0.8 || angle >= 1.15 || car.speed < 3) {
        if (wasActive) reason = angle >= 1.15 ? "Слишком большой угол" :
          car.speed <= 8 ? "Малая скорость" : "Долго по прямой";
        direction = duration = 0;
        combo = 1;
      }
    }
    if (clip && !crashed && !repeated) {
      const amount = (precise ? 360 : 180) * combo;
      clipPoints = amount;
      points += amount;
      rewards.push((precise ? "Клип в заносе +" : "Клип +") + amount);
    }
    if (rewards.length) {
      message = rewards.join(" · ");
      visible = 1.25;
    }
    const zone = angle >= 1.15 ? "over" : !drifting || repeated ? "idle" : precise ? "precise" : "score";
    const result = {
      points, combo, drifting, message: visible > 0 ? message : "",
      anglePoints, transitionPoints, clipPoints, reason, zone,
      comboUp: combo > previousCombo,
      hold: duration > 0 ? Math.max(0, .8 - gap) : 0,
    };
    visible -= dt;
    return result;
  }

  return { update, reset };
}
