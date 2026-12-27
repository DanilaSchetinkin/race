import * as T from "three";

// Static roadside props use world-space transforms. Keep one draw per material,
// packing shadow casters first, then any additional instances the camera sees.
export function roadsideBatch(mesh, range = Infinity) {
  const size = mesh.count;
  const matrices = mesh.instanceMatrix.array.slice();
  const colors = mesh.instanceColor?.array.slice();
  const bounds = [], transform = new T.Matrix4();
  mesh.computeBoundingSphere(); // retain the complete bound, even after an empty view
  for (let i = 0; i < size; i++) {
    mesh.getMatrixAt(i, transform);
    bounds.push(mesh.geometry.boundingSphere.clone().applyMatrix4(transform));
  }
  const flags = new Uint8Array(size);
  flags.fill(255);
  let shadowCount = 0, total = size;
  if (mesh.castShadow) {
    mesh.onBeforeShadow = () => { mesh.count = shadowCount; };
    mesh.onAfterShadow = () => { mesh.count = total; };
  }
  return (view, eye, shadow) => {
    let changed = false, casters = 0;
    for (let i = 0; i < size; i++) {
      const sphere = bounds[i];
      const cast = mesh.castShadow && shadow && shadow.intersectsSphere(sphere);
      const flag = cast ? 2 : view.intersectsSphere(sphere) &&
        eye.distanceToSquared(sphere.center) <= (range + sphere.radius) ** 2 ? 1 : 0;
      if (cast) casters++;
      if (flag !== flags[i]) { flags[i] = flag; changed = true; }
    }
    if (!changed) return;
    let a = 0, b = casters;
    for (let i = 0; i < size; i++) {
      if (!flags[i]) continue;
      const j = flags[i] === 2 ? a++ : b++;
      for (let k = 0; k < 16; k++) mesh.instanceMatrix.array[j*16+k] = matrices[i*16+k];
      if (colors) for (let k = 0; k < 3; k++) mesh.instanceColor.array[j*3+k] = colors[i*3+k];
    }
    shadowCount = casters;
    mesh.count = total = b;
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) mesh.instanceColor.needsUpdate = true;
  };
}

export function preparePassVisibility(scene, moon, lamps) {
  const batches = scene.children.filter(m => m.userData.roadsideRange)
    .map(m => roadsideBatch(m, m.userData.roadsideRange));
  const view = new T.Frustum(), matrix = new T.Matrix4();
  const before = scene.onBeforeRender;
  const lights = lamps.map(light => ({ light, power:light.intensity, distance:0 }));
  const byDistance = (a,b) => a.distance - b.distance;
  scene.onBeforeRender = function(renderer, world, camera, target) {
    before.call(this, renderer, world, camera, target);
    view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let shadow = null;
    if (renderer.shadowMap.enabled && (renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate)) {
      moon.shadow.updateMatrices(moon);
      shadow = moon.shadow.getFrustum();
    }
    for (const update of batches) update(view, camera.position, shadow);

    // Keep shader light counts stable across bends. The glowing fixtures and
    // mist remain visible even when the direct beam is outside the budget.
    for (const slot of lights) slot.distance = camera.position.distanceTo(slot.light.position);
    lights.sort(byDistance);
    const count = renderer.shadowMap.enabled ? 6 : 4;
    const edge = lights[count]?.distance ?? Infinity;
    for (let i = 0; i < lights.length; i++) {
      const { light, power, distance } = lights[i];
      light.visible = i < count;
      light.intensity = power * T.MathUtils.smoothstep(edge - distance, 0, 12);
    }
  };
  // The same scene is reused by other maps and by the mirror cameras.
  moon.addEventListener("removed", () => { scene.onBeforeRender = before; });
}
