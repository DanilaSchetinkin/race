import { skyline } from "./landscape.js";
import * as THREE from "three";

import {randomStream} from "./random.js";

function panorama() {
  const rand = randomStream(613);
  const c = document.createElement("canvas");
  const w = c.width = 4096, h = c.height = 1024;
  const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 100, 0, 530);
  sky.addColorStop(0, "#091329");
  sky.addColorStop(.58, "#263a59");
  sky.addColorStop(.92, "#667798");
  sky.addColorStop(1, "#be8b93");
  g.fillStyle = sky;
  g.fillRect(0,0,w,h);
  function glow(x,y,r,color) {
    const grad = g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);
    grad.addColorStop(1,"rgba(180,195,255,0)");
    g.fillStyle = grad;
    g.fillRect(x-r,y-r,2*r,2*r);
  }
  for(let i=0;i<1300;i++){
    g.fillStyle = "rgba(224,233,255," + rand()*.6 + ")";
    g.fillRect(rand()*w,rand()*420,1,1);
  }
  glow(2200,379,145,"#c4caf68c");
  glow(2200,379,34,"#fff4e9bb");
  g.fillStyle="#fff6ec";
  g.beginPath(); g.arc(2200,379,12,0,Math.PI*2); g.fill();
  // Thin banks of high cloud.
  g.save(); g.scale(1,.12);
  for(let i=0;i<290;i++) glow(rand()*w,(250+rand()*225)/.12,35+rand()*132,"#bac8e51a");
  g.restore();
  g.fillStyle="#192640";g.fillRect(0,510,w,h-510);
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=THREE.RepeatWrapping;
  return map;
}

export function addNightSky(scene, yaw, kind="touge") {
  skyline(scene,yaw,kind);
  const geo=new THREE.SphereGeometry(1450,128,64);
  // Match the panorama's horizontal and vertical angular scales at the horizon.
  geo.scale(-1,1,1);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setY(i, (uv.getY(i)-.5)*2+.5);
  const sky=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    map:panorama(),fog:false,depthWrite:false,toneMapped:false
  }));
  sky.rotation.y=yaw+Math.PI/2;
  sky.frustumCulled=false;
  sky.renderOrder=-100;
  sky.onBeforeRender=(_,__,cam)=>{
    sky.position.copy(cam.position);
    sky.updateMatrixWorld();
  };
  scene.add(sky);
}

// A small static environment for paint and wet surfaces, shared across tracks.
export function nightEnvironment() {
  const c=document.createElement("canvas");
  c.width=512;c.height=256;
  const g=c.getContext("2d");
  const grad=g.createLinearGradient(0,0,0,150);
  for(const [t,col] of [[0,"#25304a"],[.68,"#8199c0"],[.82,"#ccd6f5"],[.87,"#303951"],[1,"#131621"]]) grad.addColorStop(t,col);
  g.fillStyle=grad;g.fillRect(0,0,512,256);
  for(let i=0;i<12;i++){
    g.fillStyle=i%2?"#ffe1b4":"#ffffff";
    g.fillRect(42*i,85+i%3*9,21,5);
  }
  const tex=new THREE.CanvasTexture(c);
  tex.mapping=THREE.EquirectangularReflectionMapping;
  tex.colorSpace=THREE.SRGBColorSpace;
  return tex;
}
