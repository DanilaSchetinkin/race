import * as THREE from "three";
import { makeHeadPaint, makeTailPaint } from "./materials.js";

export function addCarLights(group, spec) {
  const length = spec.length || 4.4;
  const width = spec.width || 1.9;
  const headMat = makeHeadPaint();
  const tailMat = makeTailPaint();
  const tails = [];
  for (const x of [-width * 0.3, width * 0.3]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.06), headMat);
    head.position.set(x, spec.headY ?? 0.5, length * 0.48);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), tailMat);
    tail.position.set(x, spec.tailY ?? 0.52, -length * 0.49);
    tail.userData.tail = true;
    group.add(tail);
    tails.push(tailMat);
  }

  const glow = new THREE.PointLight(spec.glow || 0xd7e6ff, 2.4, 7, 2);
  glow.position.set(0, 0.22, 0);
  group.add(glow);

  const headlight = new THREE.SpotLight(0xfff1d0, 4.6, 20, 0.4, 0.68, 1.85);
  headlight.position.set(0, 0.55, length * 0.42);
  headlight.target.position.set(0, 0.02, length * 0.42 + 11);
  headlight.userData.headlight = true;
  headlight.userData.baseIntensity = 4.6;
  group.add(headlight);
  group.add(headlight.target);

  group.userData.tails = tails;
  return tails;
}

export function collectTailMaterials(group) {
  const tails = [];
  group.traverse((node) => {
    if (node.userData.tail && node.material) tails.push(node.material);
  });
  return tails;
}
