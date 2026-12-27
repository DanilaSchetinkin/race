import { addForestFloor } from "./landscape.js";
import { preparePassVisibility } from "./passVisibility.js";
import { applyTougePbr, applyTougeTerrainPbr } from "./tougeTextures.js";
import { addCones } from "./clipMarkers.js";
import { addSceneryRoadside, roadsideSiteFootprints } from "./sceneryRoadside.js";
import { randomStream } from "./random.js";
import { passGate } from "./landmarks.js";
import { addNightSky } from "./night.js";
import { plantTrees, dressRoad, addCurveBoards, bendAt, addRetainingWalls, addRoadDrainage, addRoadSurfaceMarkings } from "./mountain.js";
import { reach } from "./contact.js";
import { bounce } from "./physics.js";
import * as THREE from "three";
import {
  configureCanvasTexture,
  makeAsphaltMaps,
  makeCanvas,
  makeTougeGroundMaps,
} from "./materials.js";

export const TOUGE_ROAD_HALF = 6.2;
export const TOUGE_SAMPLE_COUNT = 320;
export const TOUGE_CORNER_COUNT = 8;

const START_X = -48;
const START_Z = -50;
const START_Y = 0.3;
const CORNER_R = 20;
const HAIRPIN_R = 16;

function makeRailMaps() {
  const canvas=makeCanvas(512),ctx=canvas.getContext("2d"),rnd=randomStream(5019);
  ctx.fillStyle="#a2a5a4";ctx.fillRect(0,0,512,512);
  // Zinc crystallization: small irregular flat facets, not visible repeating
  // bands. Muted abrasion and wet streaks run along the rolled steel.
  for(let i=0;i<8500;i++){
    const x=rnd()*512,y=rnd()*512,r=1.1+rnd()*5.6,shade=132+Math.floor(rnd()*48);
    ctx.fillStyle=`rgba(${shade},${shade+2},${shade+1},.22)`;ctx.beginPath();
    const a=rnd()*Math.PI*2;
    for(let k=0;k<6;k++){const a1=a+k*Math.PI/3,rr=r*(.58+rnd()*.62),px=x+Math.cos(a1)*rr,py=y+Math.sin(a1)*rr;if(k===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
    ctx.closePath();ctx.fill();
  }
  for(let i=0;i<190;i++){
    const y=rnd()*512,x=rnd()*512,w=10+rnd()*120;
    ctx.fillStyle=rnd()>.5?"rgba(232,234,228,.10)":"rgba(74,76,71,.12)";ctx.fillRect(x,y,w,1+rnd()*1.3);
  }
  const map=configureCanvasTexture(new THREE.CanvasTexture(canvas),1,1);map.anisotropy=8;return map;
}

function dirFromHeading(heading) {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

function rightFromHeading(heading) {
  return { x: Math.cos(heading), z: -Math.sin(heading) };
}

function leftFromHeading(heading) {
  return { x: -Math.cos(heading), z: Math.sin(heading) };
}

function sideFromTangent(tangent) {
  return new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
}

function buildControlPoints() {
  const pts = [];
  let x = START_X;
  let y = START_Y;
  let z = START_Z;
  let heading = Math.PI / 2;

  const push = () => pts.push([x, y, z]);
  push();

  const straight = (len, dy = 0, step = 4.2) => {
    const n = Math.max(1, Math.round(Math.abs(len) / step));
    const d = dirFromHeading(heading);
    const x0 = x;
    const y0 = y;
    const z0 = z;
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      x = x0 + d.x * len * t;
      z = z0 + d.z * len * t;
      y = y0 + dy * t;
      push();
    }
  };

  const turn = (radius, angle, dy = 0, step = 2.8) => {
    const sign = Math.sign(angle) || 1;
    const side0 = sign > 0 ? rightFromHeading(heading) : leftFromHeading(heading);
    const cx = x + side0.x * radius;
    const cz = z + side0.z * radius;
    const y0 = y;
    const h0 = heading;
    const n = Math.max(8, Math.round((Math.abs(angle) * radius) / step));
    for (let i = 1; i <= n; i += 1) {
      const t = i / n;
      heading = h0 + angle * t;
      const side = sign > 0 ? rightFromHeading(heading) : leftFromHeading(heading);
      x = cx - side.x * radius;
      z = cz - side.z * radius;
      y = y0 + dy * t;
      push();
    }
  };

  // Closed night pass: valley straight, east climb, ridge, west descent.
  straight(62, 0.7);
  turn(CORNER_R, Math.PI / 2, 1.4);
  straight(36, 2.0);
  turn(HAIRPIN_R, Math.PI, 2.0);
  straight(18, 2.0);
  turn(HAIRPIN_R, -Math.PI, 2.0);
  straight(34, 2.1);
  turn(CORNER_R, Math.PI / 2, 1.1);
  straight(62, -0.5);
  turn(CORNER_R, Math.PI / 2, -1.2);
  straight(34, -2.1);
  turn(HAIRPIN_R, Math.PI, -2.0);
  straight(18, -2.0);
  turn(HAIRPIN_R, -Math.PI, -2.0);
  straight(36, -2.2);
  turn(CORNER_R, Math.PI / 2, START_Y - y);

  const cleaned = [];
  for (const point of pts) {
    if (!cleaned.length || Math.hypot(point[0] - cleaned[cleaned.length - 1][0], point[2] - cleaned[cleaned.length - 1][2]) > 1.05) {
      cleaned.push(point);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[2] - last[2]) < 1.6) cleaned.pop();
  }
  return cleaned;
}

function createTougeCurve() {
  const points = buildControlPoints().map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(points, true, "centripetal");
  curve.arcLengthDivisions = 1200;
  return curve;
}

function sampleTougeCurve(curve, count = TOUGE_SAMPLE_COUNT) {
  const points = [];
  const point = new THREE.Vector3();
  for (let i = 0; i < count; i += 1) {
    curve.getPointAt(i / count, point);
    points.push(point.clone());
  }

  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    const tangent = new THREE.Vector3(next.x - prev.x, 0, next.z - prev.z);
    if (tangent.lengthSq() < 1e-8) tangent.set(1, 0, 0);
    tangent.normalize();
    samples.push({
      t: i / count,
      point: points[i],
      tangent,
      normal: sideFromTangent(tangent),
    });
  }
  return samples;
}

function headingDelta(a, b) {
  let dh = Math.atan2(b.tangent.x, b.tangent.z) - Math.atan2(a.tangent.x, a.tangent.z);
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  return dh;
}

function clipMarkersFromSamples(samples, roadHalf) {
  const markers = [];
  const count = samples.length;
  let inCorner = false;
  let acc = 0;
  let start = 0;

  const flush = (end) => {
    if (Math.abs(acc) < 0.5) return;
    const mid = Math.round((start + end) * 0.5);
    const sample = samples[mid];
    const innerSign = acc > 0 ? -1 : 1;
    const inner = sample.point.clone().addScaledVector(sample.normal, innerSign * (roadHalf - 1.15));
    markers.push({ x: inner.x, y: sample.point.y, z: inner.z });
  };

  for (let i = 0; i < count; i += 1) {
    const turn = headingDelta(samples[i], samples[(i + 1) % count]);
    if (Math.abs(turn) > 0.03) {
      if (!inCorner) {
        inCorner = true;
        acc = 0;
        start = i;
      }
      acc += turn;
    } else if (inCorner) {
      flush(i - 1);
      inCorner = false;
    }
  }
  if (inCorner) flush(count - 1);
  return markers;
}

function findSpawnSample(samples) {
  let best = 0;
  let bestScore = Infinity;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    if (sample.point.y > 1.35) continue;
    if (sample.tangent.x < 0.86) continue;
    if (Math.abs(sample.point.z - START_Z) > 3.5) continue;
    const score = Math.abs(sample.point.x + 18) + Math.abs(sample.point.z - START_Z) * 0.4;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return samples[best];
}

function roadBounds(samples, pad) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const sample of samples) {
    minX = Math.min(minX, sample.point.x);
    maxX = Math.max(maxX, sample.point.x);
    minZ = Math.min(minZ, sample.point.z);
    maxZ = Math.max(maxZ, sample.point.z);
  }
  return {
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
  };
}

function createTougeZone(samples, roadHalf) {
  const bounds = roadBounds(samples, roadHalf + 10);
  return {
    clipMarkers: clipMarkersFromSamples(samples, roadHalf),
    combinationMarkers: [],
    contains(x, z) {
      return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
    },
  };
}

function roadGeometry(samples, roadHalf) {
  const positions = [];
  const uvs = [];
  const bends = [];
  const indices = [];
  let distance = 0;
  // Duplicate the join to avoid stretching hundreds of metres of paint
  // over the closing quad. Narrow strips limit UV shear on the hairpins.
  const strips = 12;
  for (let i = 0; i <= samples.length; i++) {
    const s = samples[i % samples.length];
    if (i > 0) distance += s.point.distanceTo(samples[i - 1].point);
    const bend = bendAt(samples, i);
    const approach = bendAt(samples, i + 6);
    for (let j = 0; j <= strips; j++) {
      const u = j / strips;
      const p = s.point.clone().addScaledVector(s.normal, roadHalf * (1 - 2*u));
      positions.push(p.x, p.y + .04, p.z);
      uvs.push(u, distance / (2 * roadHalf));
      bends.push(bend, approach);
      if (j === strips || i === samples.length) continue;
      const a = i * (strips + 1) + j;
      const b = a + strips + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  roadGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
  roadGeo.setAttribute("bend", new THREE.BufferAttribute(new Float32Array(bends), 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();
  return roadGeo;
}

function addRoadMesh(scene, samples, roadHalf, asphaltMaps) {
  const road = new THREE.Mesh(
    roadGeometry(samples, roadHalf),
    new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      color: 0xd5dde6,
      roughness: 0.76,
      metalness: 0.08,
    }),
  );
  road.name = "touge-asphalt";
  dressRoad(road, roadHalf * 2);
  road.receiveShadow = true;
  scene.add(road);
}

function addShoulders(scene, samples, roadHalf, terrain) {
  // Narrow paved verge, concrete drain ledge, then an irregular gravel seam.
  const positions=[], uvs=[], indices=[], colors=[];
  // PBR gravel albedo already carries the dark pigment. A near-neutral
  // vertex tint is necessary here: old dark tints multiplied the new map
  // into a black trench. Extend the gravel lip to meet exact terrain.
  const profile=[[0,.025,0xbcbab1],[.42,.012,0xcac6b8],[1.35,-.06,0xc4bfaf],[1.76,-.15,0xd4cbb9],[2.12,-.36,0xb9b3a5],[2.77,-.68,0x999e84]];
  const tint=new THREE.Color();
  for(const side of [-1,1]){
    let len=0;
    const base=positions.length/3;
    for(let i=0;i<=samples.length;i++){
      const s=samples[i%samples.length];
      if(i)len+=s.point.distanceTo(samples[i-1].point);
      for(let j=0;j<profile.length;j++){
        const [dist,dy,color]=profile[j];
        const uneven=j>2? .09*Math.sin(i*.68)+.06*Math.sin(i*1.72):0;
        const p=s.point.clone().addScaledVector(s.normal,side*(roadHalf+dist+uneven));
        const y=j===profile.length-1?terrain.height(p.x,p.z)+.032:p.y+dy;
        positions.push(p.x,y,p.z);
        uvs.push((dist+uneven)/1.9,len/2.5);
        tint.setHex(color).multiplyScalar(.87+.09*Math.sin(i*.41+j*1.4)+.04*Math.sin(i*2.7));
        colors.push(tint.r,tint.g,tint.b);
        if(i&&j){
          const d=base+i*profile.length+j,a=d-profile.length-1,b=d-profile.length,c=d-1;
          if(side<0)indices.push(a,c,b,c,d,b);else indices.push(a,b,c,c,b,d);
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  // Tileable grit at real-world scale, independently of the asphalt shader.
  const canvas=makeCanvas(128),ctx=canvas.getContext("2d"),rand=randomStream(918);
  ctx.fillStyle="#a5a29a";ctx.fillRect(0,0,128,128);
  for(let i=0;i<3200;i++){
    const c=65+Math.floor(rand()*165);
    ctx.fillStyle="rgb("+c+","+Math.max(0,c-3)+","+Math.max(0,c-9)+")";
    ctx.fillRect(rand()*128,rand()*128,.5+rand()*2.2,.7+rand()*1.7);
  }
  const map=configureCanvasTexture(new THREE.CanvasTexture(canvas),1,1);
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,vertexColors:true,side:THREE.DoubleSide,roughness:.89,metalness:.015}));
  applyTougePbr(mesh.material,"gravel",1.7);
  // Approximate soft bouncing light from the wet roadway onto the otherwise
  // fully occluded verge, retaining the textured albedo rather than a glow.
  mesh.material.customProgramCacheKey=()=>"gravel-soft-indirect-v4";
  mesh.material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb*.18+vec3(.001,.0011,.001);");
  };
  mesh.name="Paved shoulders and gravel verge";
  mesh.receiveShadow=true;scene.add(mesh);

  // The actual compacted edge strip sits just above the graded terrain.
  // This independent surface closes the dark lip alongside the rail even
  // where the lower shoulder is hidden by the coarse terrain triangulation.
  // It is visual only, begins outside the original road half-width, and has
  // a soft baked diffuse bounce in addition to the practical light response.
  const lipPos=[],lipUV=[],lipIndex=[],cross=[[.012,.052],[.36,.041],[.76,.013],[1.30,-.025]];
  for(const side of [-1,1]){
    const base=lipPos.length/3;let len=0;
    for(let i=0;i<=samples.length;i++){
      const s=samples[i%samples.length];
      if(i)len+=s.point.distanceTo(samples[i-1].point);
      for(let j=0;j<cross.length;j++){
        const [dist,dy]=cross[j];
        const d=dist+(j===cross.length-1?.065*Math.sin(i*.68):0);
        const p=s.point.clone().addScaledVector(s.normal,side*(roadHalf+d));
        lipPos.push(p.x,p.y+dy,p.z);lipUV.push(dist/1.6,len/2.1);
        if(i&&j){const q=base+i*cross.length+j,a=q-cross.length-1,b=q-cross.length,c=q-1;if(side<0)lipIndex.push(a,c,b,c,q,b);else lipIndex.push(a,b,c,c,b,q);}
      }
    }
  }
  const lipGeo=new THREE.BufferGeometry();lipGeo.setAttribute("position",new THREE.Float32BufferAttribute(lipPos,3));
  lipGeo.setAttribute("uv",new THREE.Float32BufferAttribute(lipUV,2));lipGeo.setIndex(lipIndex);lipGeo.computeVertexNormals();
  // A separate local texture copy remains valid when the PBR material swaps
  // its low-resolution fallback for the bundled gravel maps.
  const lipMap=configureCanvasTexture(new THREE.CanvasTexture(canvas),1,1);
  const lipMat=new THREE.MeshStandardMaterial({map:lipMap,color:0xb3ada1,emissive:0xb4ad9a,emissiveMap:lipMap,emissiveIntensity:.16,
    roughness:.92,metalness:0,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  if(typeof window!=="undefined"){
    let disposed=false;lipMat.addEventListener("dispose",()=>disposed=true);
    new THREE.TextureLoader().setPath(import.meta.env.BASE_URL+"touge-real/").loadAsync("gravel.jpg").then(tex=>{
      if(disposed){tex.dispose();return;}
      tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=8;
      lipMat.map=lipMat.emissiveMap=tex;lipMap.dispose();lipMat.needsUpdate=true;
    }).catch(()=>{});
  }
  const lip=new THREE.Mesh(lipGeo,lipMat);lip.name="Compacted gravel verge lip";lip.receiveShadow=true;scene.add(lip);
}

// A pressed galvanized W-rail, rather than a solid beam. The corrugated
// sheet, rolled edges, slight overlap and road-facing mounting side read
// correctly when viewed from the moving car or in the rear-view mirror.
function guardrailSheetGeometry(){
  const shape=[[-.152,.008],[-.143,.021],[-.116,.053],[-.093,.079],[-.063,.078],[-.032,.047],[0,.016],[.032,.047],[.063,.078],[.093,.079],[.116,.053],[.143,.021],[.152,.008]];
  const positions=[],uvs=[],index=[],n=shape.length;
  for(let layer=0;layer<2;layer++)for(let end=0;end<2;end++)for(let j=0;j<n;j++){
    const [y,x]=shape[j];positions.push(x-layer*.009,y,end-.5);uvs.push(end,j/(n-1));
  }
  for(let layer=0;layer<2;layer++)for(let j=0;j<n-1;j++){
    const a=layer*n*2+j,b=a+n;
    if(layer===0)index.push(a,a+1,b,b,a+1,b+1);else index.push(a,b,a+1,b,b+1,a+1);
  }
  for(const j of [0,n-1]){
    const a=j,b=n+j,c=2*n+j,d=3*n+j;
    index.push(a,c,b,b,c,d);
  }
  for(const end of [0,1])for(let j=0;j<n-1;j++){
    const a=end*n+j,b=a+2*n;
    index.push(a,a+1,b,b,a+1,b+1);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));geo.setIndex(index);geo.computeVertexNormals();return geo;
}
function addGuardrails(scene, samples, roadHalf) {
  const railMat = new THREE.MeshStandardMaterial({map:makeRailMaps(),color:0xd9d8d0,metalness:.48,roughness:.48,side:THREE.DoubleSide});
  const postMat = new THREE.MeshStandardMaterial({color:0xb1b5b4,metalness:.46,roughness:.59});
  const blockMat = new THREE.MeshStandardMaterial({color:0x858b88,metalness:.37,roughness:.62});
  const dummy=new THREE.Object3D(), railCount=samples.length*2, railWeather=randomStream(62953);
  const rails=new THREE.InstancedMesh(guardrailSheetGeometry(),railMat,railCount);
  const posts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.062,.076,.78,12),postMat,railCount);
  const caps=new THREE.InstancedMesh(new THREE.CylinderGeometry(.065,.067,.018,12),postMat,railCount);
  const mounts=new THREE.InstancedMesh(new THREE.BoxGeometry(.115,.19,.15),blockMat,railCount);
  const joints=new THREE.InstancedMesh(new THREE.BoxGeometry(.015,.22,.075),blockMat,railCount);
  rails.castShadow=true;rails.receiveShadow=true;posts.castShadow=true;posts.receiveShadow=true;
  let index=0;
  for(let i=0;i<samples.length;i++){
    const s=samples[i],next=samples[(i+1)%samples.length];
    for(const side of [1,-1]){
      const pos=s.point.clone().addScaledVector(s.normal,side*(roadHalf+.58));
      const end=next.point.clone().addScaledVector(next.normal,side*(roadHalf+.58));
      const delta=end.clone().sub(pos), yaw=Math.atan2(delta.x,delta.z), pitch=Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
      // Local +X is on the traffic side of both rails, sheet front outside
      // the original lane and unchanged barrier collision envelope.
      const facing=yaw+(side<0?Math.PI:0), turnPitch=side<0?pitch:-pitch;
      dummy.position.copy(pos).lerp(end,.5);dummy.position.y+=.58;dummy.rotation.set(turnPitch,facing,0,"YXZ");dummy.scale.set(1,1,delta.length()+.085);dummy.updateMatrix();rails.setMatrixAt(index,dummy.matrix);
      const weather=.83+.17*railWeather(), oxide=railWeather();rails.setColorAt(index,new THREE.Color().setRGB(weather,weather*(.97-.025*oxide),weather*(.90-.03*oxide)));
      const back=pos.clone().addScaledVector(s.normal,side*.09);
      dummy.rotation.set(0,facing,0);dummy.scale.set(1,1,1);dummy.position.copy(back).y+=.39;dummy.updateMatrix();posts.setMatrixAt(index,dummy.matrix);
      dummy.position.copy(back).y+=.792;dummy.updateMatrix();caps.setMatrixAt(index,dummy.matrix);
      dummy.position.copy(pos).addScaledVector(s.normal,side*.052).y+=.58;dummy.updateMatrix();mounts.setMatrixAt(index,dummy.matrix);
      dummy.position.copy(pos).addScaledVector(s.normal,-side*.027).y+=.58;dummy.rotation.set(turnPitch,facing,0,"YXZ");dummy.updateMatrix();joints.setMatrixAt(index,dummy.matrix);
      const steel=.83+.14*railWeather();posts.setColorAt(index,new THREE.Color().setRGB(steel,steel,steel*.94));index++;
    }
  }
  rails.name="Pressed galvanized W-beam rails";posts.name="Round guardrail support posts";caps.name="Post caps";mounts.name="Guardrail mounting blocks";joints.name="W-beam splice plates";
  for (const mesh of [rails, posts, caps, mounts, joints]) mesh.userData.roadsideRange = Infinity;
  scene.add(rails,posts,caps,mounts,joints);
}

function terrainModel(samples, roadHalf) {
  const centre=samples.reduce((a,s)=>a.add(s.point),new THREE.Vector3()).divideScalar(samples.length);
  const bounds=roadBounds(samples,80);
  const width=bounds.maxX-bounds.minX, depth=bounds.maxZ-bounds.minZ;
  const cols=Math.ceil(width/1.8), rows=Math.ceil(depth/1.8);
  const heights=new Float32Array((cols+1)*(rows+1));
  // Distance and grade interpolate along actual road segments, eliminating
  // artificial ledges from jumping between nearest sample nodes.
  function nearest(x,z){
    let best=Infinity,by=0,bx=0,bz=0;
    for(let i=0;i<samples.length;i++){
      const a=samples[i].point,b=samples[(i+1)%samples.length].point;
      const dx=b.x-a.x,dz=b.z-a.z;
      const u=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
      const px=a.x+u*dx,pz=a.z+u*dz,d=(x-px)**2+(z-pz)**2;
      if(d<best){best=d;by=a.y+(b.y-a.y)*u;bx=px;bz=pz;}
    }
    const nx=x-bx,nz=z-bz, cx=centre.x-bx,cz=centre.z-bz;
    const inward=(nx*cx+nz*cz)/Math.max(1,Math.hypot(nx,nz)*Math.hypot(cx,cz));
    return {dist:Math.sqrt(best),y:by,inward,bx,bz};
  }
  const ease=(a,b,t)=>THREE.MathUtils.smoothstep(t,a,b);
  function raw(x,z,n=nearest(x,z)){
    const d=n.dist;
    if(d<roadHalf+2.55)return n.y-.7;
    // Broad inner ridge, scalloped forest slopes and lower, open valley.
    const inner=ease(-.26,.68,n.inward);
    const verge=ease(roadHalf+2.55,roadHalf+14,d);
    const far=ease(roadHalf+12,roadHalf+58,d);
    // Add anisotropic gullies and eroded strata rather than regular round hills.
    const broken=Math.sin(x*.17+z*.035)*.60 + Math.sin(z*.12-x*.043)*.92 + Math.sin(x*.046+z*.071)*1.9
      + Math.sin(x*.32-z*.16+Math.sin(z*.065)*2.1)*.52+Math.sin((x+z)*.74)*.15;
    const massif=7.6+Math.sin((x-z)*.025)*4.3+Math.cos((x+z)*.034)*3.2;
    const inward=3.0+massif*.71+far*(9+massif*.62)+broken;
    const outward=-2.7-verge*2.0-far*(13+2.6*Math.sin(z*.04+x*.025))+broken*.56;
    return n.y-.70+verge*THREE.MathUtils.lerp(outward,inward,inner);
  }
  for(let iz=0;iz<=rows;iz++)for(let ix=0;ix<=cols;ix++){
    const x=bounds.minX+ix/cols*width,z=bounds.minZ+iz/rows*depth;
    heights[iz*(cols+1)+ix]=raw(x,z);
  }
  // Match exact triangulation, so trunks, rocks and roots sit on the mesh.
  function height(x,z){
    const u=THREE.MathUtils.clamp((x-bounds.minX)/width*cols,0,cols-.0001);
    const v=THREE.MathUtils.clamp((z-bounds.minZ)/depth*rows,0,rows-.0001);
    const ix=Math.floor(u),iz=Math.floor(v),f=u-ix,g=v-iz,a=iz*(cols+1)+ix;
    const h00=heights[a],h10=heights[a+1],h01=heights[a+cols+1],h11=heights[a+cols+2];
    return f+g<=1?h00+(h10-h00)*f+(h01-h00)*g:h11+(h01-h11)*(1-f)+(h10-h11)*(1-g);
  }
  return {centre,bounds,width,depth,cols,rows,heights,nearest,height,inward:(x,z)=>nearest(x,z).inward};
}

function addHillside(scene, samples, roadHalf, terrain) {
  const {bounds,width,depth,cols,rows,heights,centre}=terrain;
  const positions=[],uvs=[],indices=[],colors=[],rock=[];
  const tint=new THREE.Color();
  for(let iz=0;iz<=rows;iz++)for(let ix=0;ix<=cols;ix++){
    const x=bounds.minX+ix/cols*width,z=bounds.minZ+iz/rows*depth;
    const n=terrain.nearest(x,z),y=heights[iz*(cols+1)+ix];
    positions.push(x,y,z);
    uvs.push(x/4,z/4);
    const d=n.dist-roadHalf;
    const mottled=.88+.16*Math.sin(x*.24+z*.097)+.11*Math.sin(z*.38-x*.172);
    tint.setHex(d<3.0?0xe0d4c3:0xc2c5ad).multiplyScalar(mottled);
    colors.push(tint.r,tint.g,tint.b);
    const slopeX=(heights[iz*(cols+1)+Math.min(cols,ix+1)]-heights[iz*(cols+1)+Math.max(0,ix-1)])/(2*width/cols);
    const slopeZ=(heights[Math.min(rows,iz+1)*(cols+1)+ix]-heights[Math.max(0,iz-1)*(cols+1)+ix])/(2*depth/rows);
    const angle=Math.hypot(slopeX,slopeZ), pockets=.53+.34*Math.sin(x*.087+z*.137)+.13*Math.cos(x*.31-z*.21);
    rock.push(THREE.MathUtils.smoothstep(angle,.27,.87)*pockets*1.1*(.40+.60*THREE.MathUtils.smoothstep(d,2.1,4.7)));
  }
  for(let iz=0;iz<rows;iz++)for(let ix=0;ix<cols;ix++){
    const a=iz*(cols+1)+ix,b=a+1,c=a+cols+1,d=c+1;
    indices.push(a,c,b,b,c,d);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("rockBlend",new THREE.Float32BufferAttribute(rock,1));
  geo.setIndex(indices);geo.computeVertexNormals();
  const map=makeTougeGroundMaps();map.repeat.set(1,1);
  const hillside=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map,vertexColors:true,roughness:.95,metalness:.015}));
  applyTougeTerrainPbr(hillside.material);
  hillside.name="Sculpted mountain forest ridges and valley";
  hillside.receiveShadow=true;scene.add(hillside);
  addRetainingWalls(scene,samples,roadHalf,centre);
}

function addTrees(scene,samples,roadHalf,terrain) {
  const spots=[], treeSpots=[], rand=randomStream(783654);
  function plant(x,z,d,scale,kind){
    const near=terrain.nearest(x,z);
    const woody=kind!=="shrub"&&kind!=="fern";
    if(terrain.visualExclusions?.some(p=>Math.hypot(x-p.x,z-p.z)<p.radius+(woody?1.1:.6)))return;
    if(near.dist<roadHalf+(woody?4.7:2.75))return;
    if(woody && treeSpots.some(p=>Math.hypot(p.x-x,p.z-z)<3.05))return;
    const groundY=terrain.height(x,z);
    const spot={x,y:groundY,z,groundY,scale,distance:near.dist,kind,groundHeight:terrain.height};
    spots.push(spot);if(woody)treeSpots.push(spot);
  }
  // Irregular clusters of mature trees, saplings and understory.
  for(let i=0;i<samples.length;i+=3){
    const s=samples[i];
    for(const side of [-1,1]){
      const xj=(rand()-.5)*5.5;
      for(let band=0;band<3;band++){
        if(band===2&&rand()<.4)continue;
        const off=roadHalf+5.25+band*9+rand()*7.8;
        const along=xj+(rand()-.5)*7.4;
        const p=s.point.clone().addScaledVector(s.normal,side*off).addScaledVector(s.tangent,along);
        // A tiny spring cherry stand near the overlook, not pink across the forest.
        const cherry=band===0 && side===1 && i>=48&&i<=66;
        plant(p.x,p.z,off,cherry?.68+rand()*.16:.8+rand()*.45+(band===2?.18:0),cherry?"cherry":undefined);
      }
      if(rand()<.95){
        const off=roadHalf+2.8+rand()*2.1;
        const p=s.point.clone().addScaledVector(s.normal,side*off).addScaledVector(s.tangent,(rand()-.5)*4.5);
        plant(p.x,p.z,off,.60+rand()*.90,rand()<.54?"shrub":"fern");
      }
    }
  }
  // Bound instance count independent of RNG and place far trees first only
  // when sufficient near roadside vegetation already exists.
  const trees=treeSpots.sort((a,b)=>a.distance-b.distance).slice(0,350);
  const low=spots.filter(p=>p.kind==="shrub"||p.kind==="fern").slice(0,225);
  plantTrees(scene,[...trees,...low]);
}

// A little moisture scattering around individual rural luminaires. Unlike
// uniform screen fog, this inexpensive transparent shell is localized, fades
// at its edges and endpoints, and is only appreciable in wet weather.
function localLampMist(scene,origin,aim) {
  const dir=origin.clone().sub(aim), length=dir.length();
  if(length<.1)return;
  const geo=new THREE.ConeGeometry(3.05,length,32,8,true);
  const mat=new THREE.ShaderMaterial({
    uniforms:{mistWet:{value:0}},
    vertexShader:`varying vec3 vN;varying vec3 vToCam; varying vec2 vUV;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vToCam=-mv.xyz;vN=normalMatrix*normal;vUV=uv;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float mistWet; varying vec3 vN; varying vec3 vToCam; varying vec2 vUV;
      void main(){float softness=pow(abs(dot(normalize(vN),normalize(vToCam))),1.7);
        float vertical=sin(3.14159265*vUV.y);vertical=pow(max(0.,vertical),1.2);
        float distanceFade=1.-smoothstep(27.,66.,length(vToCam));
        gl_FragColor=vec4(.47,.30,.15,softness*vertical*distanceFade*(.004+.020*mistWet));}`,
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,blending:THREE.AdditiveBlending,toneMapped:false
  });
  const beam=new THREE.Mesh(geo,mat);beam.name="Street light rain mist";
  beam.position.copy(origin).lerp(aim,.5);beam.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());
  beam.renderOrder=3;
  let road=null;
  beam.onBeforeRender=(_,world)=>{road??=world.getObjectByName("touge-asphalt");mat.uniforms.mistWet.value=road?.material?.userData?.wet?1:0;};
  scene.add(beam);
}

function addRoadsideLamps(scene, samples, roadHalf) {
  const lamps = [];
  const poleGeo = new THREE.CylinderGeometry(.065, .105, 6, 8);
  const armGeo = new THREE.CylinderGeometry(.048, .055, 1, 8);
  const headGeo = new THREE.BoxGeometry(.95, .15, .41);
  const steel = new THREE.MeshStandardMaterial({ color: 0x637084, metalness: .48, roughness: .45 });
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.02, 1.05) });
  const up = new THREE.Vector3(0,1,0);
  // Sparse rural luminaires, each with a matching physical pool of light.
  // Vary spacing to avoid a regular tunnel of lights through the forest.
  const spacings = [23, 31, 26, 19, 34, 24, 28];
  for (let i = 8, k = 0; i < samples.length; i += spacings[k % spacings.length], k++) {
    const s = samples[i];
    const side = Math.sign(bendAt(samples, i+2)) || (k % 2 ? 1 : -1);
    const base = s.point.clone().addScaledVector(s.normal, side*(roadHalf + 1.53));
    const pole = new THREE.Mesh(poleGeo, steel);
    pole.position.copy(base).y += 3;
    const top = base.clone().addScaledVector(up, 5.94);
    const end = top.clone().addScaledVector(s.normal, -side*3.86).addScaledVector(up,.58);
    const arm = new THREE.Mesh(armGeo, steel);
    arm.position.copy(top).lerp(end,.5);
    arm.scale.y = top.distanceTo(end);
    arm.quaternion.setFromUnitVectors(up, end.clone().sub(top).normalize());
    const hood = new THREE.Mesh(headGeo, steel);
    hood.position.copy(end);
    hood.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.copy(end).y -= .09;
    head.rotation.copy(hood.rotation);
    head.scale.set(.9,.38,.84);
    head.name = "street-lamp";
    scene.add(pole, arm, hood, head);
    // Shielded road luminaire: directed down and slightly toward the centre,
    // not an omnidirectional bulb that illuminates the treetops and sky.
    const light = new THREE.SpotLight(0xffc48e, 180, 34, .94, .72, 2);
    light.position.copy(end).y -= .22;
    light.target.position.copy(s.point).addScaledVector(s.normal, side*.9);
    lamps.push(light);
    scene.add(light,light.target);
    localLampMist(scene,light.position,light.target.position.clone().add(new THREE.Vector3(0,.35,0)));
  }
  return lamps;
}

function addRoadsideReflectors(scene, samples, roadHalf) {
  const count=samples.length;
  const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(.061,.18,.061),new THREE.MeshStandardMaterial({color:0x9ca19b,metalness:.37,roughness:.7}),count);
  const housings=new THREE.InstancedMesh(new THREE.CylinderGeometry(.051,.055,.046,14),new THREE.MeshStandardMaterial({color:0x393e3d,roughness:.67}),count);
  const lenses=new THREE.InstancedMesh(new THREE.CylinderGeometry(.043,.043,.012,16),new THREE.MeshStandardMaterial({color:0xffffff,emissive:0x9c7d45,emissiveIntensity:.23,roughness:.26,metalness:.15}),count);
  const dummy=new THREE.Object3D();let n=0;
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i],bend=bendAt(samples,i);if(Math.abs(bend)<.16&&i%4)continue;
    for(const side of [-1,1]){
      const p=s.point.clone().addScaledVector(s.normal,side*(roadHalf+.61));
      dummy.position.copy(p).y+=.80;dummy.rotation.set(0,0,0);dummy.updateMatrix();posts.setMatrixAt(n,dummy.matrix);
      // Two-way roadside reflectors face approaching traffic at a small
      // angle towards the appropriate lane, not horizontally into the sky.
      const face=s.tangent.clone().multiplyScalar(-1).addScaledVector(s.normal,-side*.22).normalize();
      dummy.position.copy(p).y+=.91;dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),face);dummy.updateMatrix();housings.setMatrixAt(n,dummy.matrix);
      dummy.position.addScaledVector(face,.028);dummy.updateMatrix();lenses.setMatrixAt(n,dummy.matrix);
      lenses.setColorAt(n++,new THREE.Color(side>0?0xffbd66:0xf2eee3));
    }
  }
  posts.count=housings.count=lenses.count=n;posts.name="Reflector rail mounting stems";housings.name="Delineator housings";lenses.name="Amber and white retroreflective lenses";
  for (const mesh of [posts, housings, lenses]) mesh.userData.roadsideRange = Infinity;
  scene.add(posts,housings,lenses);
}

function makeNearest(samples) {
  return function nearest(x, z, y = 0) {
    let best = 0;
    let bestDist = Infinity;
    let bestPoint = samples[0].point;
    let bestNormal = samples[0].normal;
    let bestTangent = samples[0].tangent;

    for (let i = 0; i < samples.length; i += 1) {
      const a = samples[i];
      const b = samples[(i + 1) % samples.length];
      const abx = b.point.x - a.point.x;
      const abz = b.point.z - a.point.z;
      const aby = b.point.y - a.point.y;
      const lenSq = abx * abx + abz * abz || 1;
      let t = ((x - a.point.x) * abx + (z - a.point.z) * abz) / lenSq;
      t = Math.max(0, Math.min(1, t));
      const px = a.point.x + abx * t;
      const pz = a.point.z + abz * t;
      const py = a.point.y + aby * t;
      const d = (px - x) ** 2 + (pz - z) ** 2 + ((py - y) * 3.1) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = i;
        bestPoint = { x: px, y: py, z: pz };
        bestNormal = a.normal;
        bestTangent = a.tangent;
      }
    }

    const dx = x - bestPoint.x;
    const dz = z - bestPoint.z;
    const lateral = dx * bestNormal.x + dz * bestNormal.z;
    return {
      sample: { point: bestPoint, normal: bestNormal, tangent: bestTangent },
      index: best,
      lateral,
      dist: Math.hypot(x - bestPoint.x, z - bestPoint.z),
    };
  };
}


function makeDrive(samples, roadHalf) {
  const nearest = makeNearest(samples);

  function recover(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    return {
      x: hit.sample.point.x,
      y: hit.sample.point.y,
      z: hit.sample.point.z,
      yaw: Math.atan2(hit.sample.tangent.x, hit.sample.tangent.z),
    };
  }

  function constrain(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    const { normal, tangent } = hit.sample;
    const radius = reach(state, normal.x, normal.z);
    const a = samples[hit.index].point;
    const b = samples[(hit.index + 1) % samples.length].point;
    const grade = (b.y - a.y) / Math.max(0.01, Math.hypot(b.x - a.x, b.z - a.z));
    state.y = hit.sample.point.y;
    const limit = roadHalf - radius;
    const lateral = hit.lateral;
    state.edge = lateral;
    state.edgeLimit = roadHalf - .6;
    state.edgeX = normal.x;
    state.edgeZ = normal.z;
    let crashed = false;

    if (Math.abs(lateral) > limit) {
      const sign = Math.sign(lateral) || 1;
      state.x = hit.sample.point.x + hit.sample.normal.x * sign * limit;
      state.z = hit.sample.point.z + hit.sample.normal.z * sign * limit;
      crashed = bounce(state, hit.sample.normal.x * sign, hit.sample.normal.z * sign) > 12 || crashed;
    }

    return {
      crashed,
      onRoad: Math.abs(lateral) <= limit,
      onRamp: false,
      gradeX: tangent.x * grade,
      gradeZ: tangent.z * grade,
    };
  }

  return { nearest, constrain, recover };
}

function addNightLights(scene, samples) {
  scene.add(new THREE.HemisphereLight(0xb0c3dd, 0x302a2b, .57));
  const moon = new THREE.DirectionalLight(0xc3d7ee, 0.47);
  moon.position.set(-26, 85, 15);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.normalBias = .042;
  moon.shadow.bias = -.00012;
  moon.shadow.radius = 2;
  moon.shadow.camera.near = 6;
  moon.shadow.camera.far = 260;
  moon.shadow.camera.left = -120;
  moon.shadow.camera.right = 120;
  moon.shadow.camera.top = 110;
  moon.shadow.camera.bottom = -110;
  const bounds = roadBounds(samples, 0);
  moon.target.position.set((bounds.minX + bounds.maxX) * 0.5, 0, (bounds.minZ + bounds.maxZ) * 0.5);
  scene.add(moon);
  scene.add(moon.target);
  return moon;
}

// The two opposing uphill hairpins share the full pass's road and colliders.
// The start is ~25 m before turn-in, the finish ~23 m after the second arc.
const HAIRPIN_START = 53;
const HAIRPIN_FINISH = 139;

export function hairpinCourse(world) {
  const first = HAIRPIN_START;
  const last = HAIRPIN_FINISH;
  const gate = i => {
    const { point, tangent } = world.samples[i];
    return { x: point.x, y: point.y, z: point.z, yaw: Math.atan2(tangent.x, tangent.z) };
  };
  return {
    ...world, recordId: "touge-hairpins", spawn: gate(first),
    sector: { first, last, finish: gate(last) }
  };
}

export function createTougeWorld(scene) {
  const curve = createTougeCurve();
  const samples = sampleTougeCurve(curve, TOUGE_SAMPLE_COUNT);
  const roadHalf = TOUGE_ROAD_HALF;
  const driftZone = createTougeZone(samples, roadHalf);
  const asphalt = makeAsphaltMaps("touge");

  scene.background = new THREE.Color(0x05070d);
  scene.fog = new THREE.Fog(0x0c121a, 88, 350);

  const moon = addNightLights(scene, samples);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.MeshStandardMaterial({ color: 0x121810, roughness: 0.96, metalness: 0.04 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-50, -34, -96);
  ground.receiveShadow = true;
  scene.add(ground);

  const terrain=terrainModel(samples, roadHalf);
  terrain.visualExclusions=roadsideSiteFootprints(samples,roadHalf);
  addHillside(scene, samples, roadHalf, terrain);
  addRoadMesh(scene, samples, roadHalf, asphalt);
  addRoadSurfaceMarkings(scene,samples,roadHalf);
  addShoulders(scene, samples, roadHalf,terrain);
  addRoadDrainage(scene, samples, roadHalf);
  addGuardrails(scene, samples, roadHalf);
  addTrees(scene, samples, roadHalf, terrain);
  addForestFloor(scene,samples,roadHalf,terrain);
  addSceneryRoadside(scene, samples, roadHalf, terrain);
  passGate(scene,samples[29],roadHalf);
  const lamps = addRoadsideLamps(scene, samples, roadHalf);
  addRoadsideReflectors(scene, samples, roadHalf);
  preparePassVisibility(scene, moon, lamps);
  addCurveBoards(scene,samples,roadHalf);

  const view = findSpawnSample(samples).tangent;
  addNightSky(scene, Math.atan2(view.x, view.z));
  addCones(scene, driftZone.clipMarkers);

  const drive = makeDrive(samples, roadHalf);
  const start = findSpawnSample(samples);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(roadHalf * 2, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xe4e0d4, roughness: 0.55, emissive: 0x2a2618, emissiveIntensity: 0.12 }),
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(start.point.x, start.point.y + 0.06, start.point.z);
  startLine.rotation.z = -Math.atan2(start.tangent.x, start.tangent.z);
  scene.add(startLine);

  const last = HAIRPIN_FINISH;
  const finish = samples[last];
  const flag = makeCanvas(64);
  const ink = flag.getContext("2d");
  ink.fillStyle = "#18202c";
  ink.fillRect(0,0,64,64);
  ink.fillStyle = "#f4f4ed";
  ink.fillRect(0,0,32,32);
  ink.fillRect(32,32,32,32);
  const sectorLine = new THREE.Mesh(new THREE.PlaneGeometry(roadHalf*2,.88),
    new THREE.MeshBasicMaterial({map:configureCanvasTexture(new THREE.CanvasTexture(flag),14,1)}));
  const along = samples[last+1].point.clone().sub(samples[last-1].point);
  const grade = Math.atan2(along.y, Math.hypot(along.x, along.z));
  sectorLine.rotation.set(-Math.PI/2 - grade, Math.atan2(finish.tangent.x,finish.tangent.z),0,"YXZ");
  sectorLine.position.copy(finish.point).y += .057;
  sectorLine.visible = false;
  scene.add(sectorLine);

  return {
    samples,
    sectorLine,
    roadHalf,
    spawn: {
      x: start.point.x,
      y: start.point.y,
      z: start.point.z,
      yaw: Math.atan2(start.tangent.x, start.tangent.z),
    },
    nearest: drive.nearest,
    constrain: drive.constrain,
    recover: drive.recover,
    columns: [],
    driftZone,
    kind: "touge",
    length: curve.getLength(),
    cornerCount: TOUGE_CORNER_COUNT,
  };
}
