import * as THREE from "three";

export function addCones(scene, markers) {
  const shape = new THREE.ConeGeometry(.26,.68,10);
  for (const marker of markers) {
    const material = new THREE.MeshStandardMaterial({roughness:.45,emissive:0xff7a1a});
    const cone = new THREE.Mesh(shape,material);
    cone.position.set(marker.x,(marker.y || 0)+.34,marker.z);
    cone.castShadow = true;
    scene.add(cone);
    marker.setTaken = taken => {
      material.color.setHex(taken ? 0x595663 : 0xff8a21);
      material.emissiveIntensity = taken ? 0 : .38;
      cone.userData.taken = taken;
    };
    marker.setTaken(false);
  }
}
