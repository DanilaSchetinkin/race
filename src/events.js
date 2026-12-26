function wrapIndexDelta(from, to, count) {
  let delta = to - from;
  if (delta < -count / 2) delta += count;
  if (delta > count / 2) delta -= count;
  return delta;
}

export function createLapEvent(world, options = {}) {
  const infinite = Boolean(options.infinite);
  const sampleCount = world.samples.length;
  const sector = world.sector;
  const targetCount = sector ? sector.last - sector.first : sampleCount;
  const gate = sector?.finish || world.spawn;
  const spawnHit = world.nearest(world.spawn.x, world.spawn.z, world.spawn.y || 0);
  const clipSeen = new Set();

  let lastIndex = spawnHit.index;
  let previousAlong = 0;
  let previousPosition;
  const visited = new Set();
  const forwardX = Math.sin(gate.yaw);
  const forwardZ = Math.cos(gate.yaw);
  let progress = 0;
  let armed = false;
  let finished = false;
  let clips = 0;
  let clipWait = 0;
  let lastClip = 0;
  let lap = 1;
  let lapJustCompleted = false;

  function snapshot() {
    return {
      progress: Math.min(finished ? 1 : .99, progress / targetCount),
      clips,
      lastClip,
      finished,
      armed,
      lap,
      infinite,
      lapJustCompleted,
    };
  }

  function resetMarkers() {
    clipSeen.clear();
    for (const marker of world.driftZone.clipMarkers) marker.setTaken?.(false);
  }

  function reset() {
    previousAlong = 0;
    previousPosition = null;
    visited.clear();
    lastIndex = spawnHit.index;
    progress = 0;
    armed = false;
    finished = false;
    clips = 0;
    clipWait = 0;
    lastClip = 0;
    lap = 1;
    lapJustCompleted = false;
    resetMarkers();
    return snapshot();
  }

  function update(state, crashed, dt) {
    lastClip = 0;
    lapJustCompleted = false;
    if (finished) return snapshot();

    clipWait = Math.max(0, clipWait - dt);
    const hit = world.nearest(state.x, state.z, state.y || 0);
    const nearRoute = hit.dist < world.roadHalf + 8;

    if (nearRoute) {
      const delta = wrapIndexDelta(lastIndex, hit.index, sampleCount);
      const travel = previousPosition ? Math.hypot(state.x - previousPosition.x, state.z - previousPosition.z) : 0;
      if (delta > 0 && delta < 28 && travel < 6) {
        for (let k = 1; k <= delta; k++) {
          const index = (lastIndex + k) % sampleCount;
          if (!sector || (index > sector.first && index <= sector.last)) visited.add(index);
        }
        progress = visited.size;
      }
      lastIndex = hit.index;
    }

    else lastIndex = hit.index;
    previousPosition = { x: state.x, z: state.z };
    if (progress > targetCount * 0.12) armed = true;

    const markers = world.driftZone.clipMarkers;
    for (let i = 0; i < markers.length; i += 1) {
      const marker = markers[i];
      if (clipSeen.has(i)) continue;
      if (Math.abs((state.y || 0) - marker.y) > 1.5) continue;
      const dist = Math.hypot(state.x - marker.x, state.z - marker.z);
      if (dist < 2.35 && dist > 0.62 && clipWait <= 0 && !crashed) {
        clipSeen.add(i);
        marker.setTaken?.(true);
        clips += 1;
        lastClip = 1;
        clipWait = 0.28;
      }
    }

    const dx = state.x - gate.x, dz = state.z - gate.z;
    const along = dx * forwardX + dz * forwardZ;
    const across = dx * forwardZ - dz * forwardX;
    const crossed = previousAlong < 0 && along >= 0 && along - previousAlong < 5;
    previousAlong = along;
    const sameFloor = Math.abs((state.y || 0) - (gate.y || 0)) < 1.2;
    if (armed && progress >= targetCount * 0.9 && crossed && Math.abs(across) <= world.roadHalf && sameFloor) {
      if (infinite) {
        lap += 1;
        visited.clear();
        lastIndex = hit.index;
        progress = 0;
        armed = false;
        resetMarkers();
        lapJustCompleted = true;
      } else {
        progress = targetCount;
        finished = true;
      }
    }

    return snapshot();
  }

  return { reset, update, snapshot };
}
