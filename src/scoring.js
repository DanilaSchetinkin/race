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
    let points = 0;
    const rewards = [];
    if (crashed) {
      if (combo > 1) rewards.push("Удар · серия сброшена");
      reset();
    } else if (repeated) {
      direction = candidate = held = duration = 0;
      combo = 1;
      rewards.push("Смени траекторию");
    } else if (drifting) {
      duration += dt;
      gap = 0;
      combo = Math.min(5, 1 + Math.floor(duration / 1.4));
      points = car.speed * angle * combo * dt * 18 * (1 + tandem);
      // Confirm both sides of a transition. Brief steering taps don't count.
      const side = angle >= 0.28 && angle <= 0.9 ? Math.sign(car.slip) : 0;
      if (side !== candidate) held = 0;
      candidate = side;
      held += dt;
      if (side && held >= 0.3) {
        if (direction && direction !== side) {
          points += 250 * combo;
          rewards.push("Перекладка +" + 250 * combo);
        }
        direction = side;
      }
    } else {
      candidate = held = 0;
      gap += dt;
      if (gap >= 0.8 || angle >= 1.15 || car.speed < 3) {
        direction = duration = 0;
        combo = 1;
      }
    }
    if (clip && !crashed && !repeated) {
      const precise = drifting && angle >= 0.28 && angle <= 0.9;
      const amount = (precise ? 360 : 180) * combo;
      points += amount;
      rewards.push((precise ? "Клип в заносе +" : "Клип +") + amount);
    }
    if (rewards.length) {
      message = rewards.join(" · ");
      visible = 1.25;
    }
    const result = { points, combo, drifting, message: visible > 0 ? message : "" };
    visible -= dt;
    return result;
  }

  return { update, reset };
}
