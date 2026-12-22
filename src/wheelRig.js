import * as THREE from "three";

export function createWheelRig(steer = false) {
  const steerNode = new THREE.Group();
  const spinNode = new THREE.Group();
  steerNode.add(spinNode);
  steerNode.userData.spin = spinNode;
  steerNode.userData.steer = steer;
  return steerNode;
}
