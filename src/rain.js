import * as THREE from "three";

export function createRain(scene) {
  const count = 1200;
  const points = new Float32Array(count * 6);
  for (let i = 0; i < points.length; i += 6) {
    points[i] = Math.random() * 40 - 20;
    points[i + 1] = Math.random() * 15 - 4;
    points[i + 2] = Math.random() * 40 - 20;
  }
  const geo = new THREE.BufferGeometry();
  const attr = new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position", attr);
  const drops = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
    color: 0xa9c8e6, opacity: 0.3, transparent: true, depthWrite: false,
  }));
  drops.userData.keep = true;
  drops.frustumCulled = false;
  drops.visible = false;
  scene.add(drops);
  let road;
  let sheen;
  let enabled = false;
  return function update(wet, camera, dt, speed = 0, particles = true) {
    if (wet !== enabled || (wet && !road?.parent)) {
      road = scene.getObjectByName("touge-asphalt");
      sheen = scene.getObjectByName("touge-wet-sheen");
      if (road) {
        road.material.roughness = wet ? 0.18 : 0.46;
        road.material.metalness = wet ? 0.2 : 0.08;
        road.material.color.setHex(wet ? 0x8ea0b4 : 0xd5dde6);
      }
      if (sheen) sheen.visible = Boolean(wet);
    }
    enabled = wet;
    drops.visible = Boolean(wet && particles);
    if (!wet || !particles) return;
    const { x, y, z } = camera.position;
    const slant = 0.035 + Math.min(0.12, speed * 0.003);
    const opacity = 0.22 + Math.min(0.16, speed * 0.004);
    drops.material.opacity = opacity;
    for (let i = 0; i < points.length; i += 6) {
      points[i] = x + THREE.MathUtils.euclideanModulo(points[i] + 2 * dt - x + 20, 40) - 20;
      points[i + 1] = y + THREE.MathUtils.euclideanModulo(points[i + 1] - 23 * dt - y + 4, 15) - 4;
      points[i + 2] = z + THREE.MathUtils.euclideanModulo(points[i + 2] - z + 20, 40) - 20;
      points[i + 3] = points[i] - slant;
      points[i + 4] = points[i + 1] + 0.4;
      points[i + 5] = points[i + 2] - slant * 0.4;
    }
    attr.needsUpdate = true;
  };
}
