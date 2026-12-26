import * as THREE from "three";
import { heading } from "./chase.js";

export const DRIVER = 3;
export function nextCamera(mode, cockpit) {
  return (cockpit ? [DRIVER, 2, 0, 1] : [1, 2, 0, 0])[mode];
}

// Seat coordinates in metres, relative to the sprung chassis (+Z is forward).
export function createDriverView() {
  let glance = 0;
  const local = new THREE.Euler(0, 0, 0, "YXZ");
  const rotation = new THREE.Quaternion();
  return function drive(camera, chassis, state, dt, reset, behind, eye) {
    const target = THREE.MathUtils.clamp((heading(state) - state.yaw) * .32, -.21, .21);
    glance += (target - glance) * (reset ? 1 : -Math.expm1(-5 * dt));
    chassis.updateWorldMatrix(true, false);
    if (behind) camera.position.set(0, 1.105, -1.02);
    else if(eye) camera.position.copy(eye);
    else camera.position.set(-.356, 1.123, -.262);
    camera.position.applyMatrix4(chassis.matrixWorld);
    chassis.getWorldQuaternion(rotation);
    local.set(behind ? -.055 : -.155, behind ? 0 : Math.PI + glance, 0);
    camera.quaternion.setFromEuler(local).premultiply(rotation);
    camera.near = .035;
    camera.fov = behind ? 66 : THREE.MathUtils.clamp(76 + 13 * (1.72 - camera.aspect), 67, 91);
    camera.updateProjectionMatrix();
  };
}

// Update a small rear camera independently of the main view and its post-processing.
export function createRearMirror(renderer, scene) {
  const rear = new THREE.PerspectiveCamera(28, 4, .18, 220);
  const target = new THREE.WebGLRenderTarget(384, 96, {type: renderer.extensions.has("EXT_color_buffer_float") ? THREE.HalfFloatType : THREE.UnsignedByteType});
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(.217, .054),
    new THREE.MeshBasicMaterial({map:target.texture,side:THREE.BackSide}));
  pane.position.set(0,1.18,.144);
  pane.rotation.x=.14;
  pane.visible=false;
  let previous=-Infinity;
  return function update(chassis, now, quality, eye) {
    pane.visible=false;
    if (!chassis || quality==="low") return;
    if (pane.parent!==chassis) {
      if(eye)pane.position.set(0,eye.y+.097,eye.z+.53);
      else pane.position.set(0,1.18,.144);
      chassis.add(pane);
      previous=-Infinity;
    }
    if (now-previous >= (quality==="high" ? 50 : 90)) {
      previous=now;
      rear.position.set(0,1.15,-2.49).applyMatrix4(chassis.matrixWorld);
      chassis.getWorldQuaternion(rear.quaternion);
      rear.rotateX(-.07);
      const old=renderer.getRenderTarget();
      const shadows=renderer.shadowMap.autoUpdate;
      try {
        renderer.shadowMap.autoUpdate=false;
        renderer.setRenderTarget(target);
        renderer.render(scene,rear);
      } finally {
        renderer.setRenderTarget(old);
        renderer.shadowMap.autoUpdate=shadows;
      }
    }
    pane.visible=true;
  };
}
