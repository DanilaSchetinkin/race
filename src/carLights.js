import * as THREE from "three";
import { makeHeadPaint, makeTailPaint } from "./materials.js";

export function addCarLights(group, spec, ownLamps = false) {
  const length = spec.length || 4.4;
  const width = spec.width || 1.9;
  const headMat = makeHeadPaint();
  const tailMat = makeTailPaint();
  const tails = [];
  if (!ownLamps) for (const x of [-width * 0.3, width * 0.3]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.077, 0.06), headMat);
    head.position.set(x, spec.headY ?? 0.5, spec.headZ ?? length * 0.48);
    group.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.093, 0.06), tailMat);
    tail.position.set(x, spec.tailY ?? 0.47, -length * 0.5);
    tail.userData.tail = true;
    group.add(tail);
    tails.push(tailMat);
  }

  const glow = new THREE.PointLight(spec.glow || 0xd7e6ff, 0.45, 4, 2);
  glow.position.set(0, 0.22, 0);
  group.add(glow);

  const headlight = new THREE.SpotLight(0xfff1d0, 64, 32, 0.46, 0.68, 1.65);
  headlight.position.set(0, 0.56, length * 0.51);
  headlight.target.position.set(0, 0.02, length * 0.42 + 11);
  headlight.userData.headlight = true;
  headlight.userData.baseIntensity = 64;
  group.add(headlight);
  group.add(headlight.target);

  const c=document.createElement("canvas");
  c.width=c.height=64;
  const g=c.getContext("2d");
  const grad=g.createRadialGradient(32,32,1,32,32,32);
  grad.addColorStop(0,"#ff3319");grad.addColorStop(.4,"#ec001884");grad.addColorStop(1,"#e6000000");
  g.fillStyle=grad;g.fillRect(0,0,64,64);
  const mat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),blending:THREE.AdditiveBlending,transparent:true,opacity:.22,depthWrite:false});
  for(const side of [-1,1]){
    const streak=new THREE.Mesh(new THREE.PlaneGeometry(.76,2.7),mat);
    streak.rotation.x=-Math.PI/2;
    streak.position.set(side*width*.3,.075,-length*.5-.76);
    streak.userData.ground=true;
    group.add(streak);
  }
  group.userData.brakeReflection=mat;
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
