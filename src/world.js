import { addCones } from "./clipMarkers.js";
import { markCircuit } from "./parkingLine.js";
import { garageLights } from "./trackDetail.js";
import { parkingConcreteSets, addParkingArchitecture, addParkingBays } from "./parkingArchitecture.js";
import { addParkingAuthenticity } from "./parkingAuthenticity.js";
import { addParkingServiceDetail } from "./parkingServiceDetail.js";
import { addParkingCity } from "./parkingCity.js";
import { columnContact, reach } from "./contact.js";
import { bounce } from "./physics.js";
import * as THREE from "three";
import {
  COLUMN_SIZE,
  EAST_DOWN_X,
  EAST_UP_X,
  FLOOR_COUNT,
  FLOOR_H,
  GARAGE_D,
  GARAGE_W,
  RAMP_CATCH,
  ROAD_HALF,
  WALL_INSET,
  WEST_DOWN_X,
  WEST_UP_X,
  createDriftCurve,
  createDriftZone,
  findSpawnSample,
  floorHeightFromY,
  rampCorridors,
  rampHeightAt,
  rampHolesForFloor,
  sampleDriftCurve,
  sampleIsRamp,
} from "./driftZone.js";

function applyWorldUVs(geometry, metersPerTile = 6) {
  geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(normal.getX(i));
    const ny = Math.abs(normal.getY(i));
    const nz = Math.abs(normal.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, x / metersPerTile, z / metersPerTile);
    else if (nx >= nz) uv.setXY(i, z / metersPerTile, y / metersPerTile);
    else uv.setXY(i, x / metersPerTile, y / metersPerTile);
  }
  uv.needsUpdate = true;
}

function nearRoad(x, z, samples, clearance) {
  const limit = clearance * clearance;
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i].point;
    const dx = p.x - x;
    const dz = p.z - z;
    if (dx * dx + dz * dz < limit) return true;
  }
  return false;
}

function addRoadMesh(scene, samples, sets) {
  const positions = [];
  const uvs = [];
  const lane = [];
  const indices = [];
  let distance = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (i > 0) distance += s.point.distanceTo(samples[i - 1].point);
    const left = s.point.clone().addScaledVector(s.normal, ROAD_HALF);
    const right = s.point.clone().addScaledVector(s.normal, -ROAD_HALF);
    positions.push(left.x, s.point.y + 0.04, left.z, right.x, s.point.y + 0.04, right.z);
    uvs.push(left.x/4,left.z/4,right.x/4,right.z/4);
    lane.push(0,distance,1,distance);
    const next = (i + 1) % samples.length;
    const a = i * 2;
    const b = next * 2;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  roadGeo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uvs), 2));
  roadGeo.setAttribute("parkingLane",new THREE.Float32BufferAttribute(lane,2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();

  const road=new THREE.Mesh(roadGeo,sets.floor(0xcfd0c8,true));
  road.name="parking concrete driving lane";
  road.receiveShadow = true;
  scene.add(road);
}

function segmentOnRamp(sample, next) {
  return (
    Math.abs(next.point.y - sample.point.y) > 0.05 ||
    sampleIsRamp(sample.point.y) ||
    sampleIsRamp(next.point.y)
  );
}

function addCurbsAndBarriers(scene,samples,sets) {
  const dummy=new THREE.Object3D();
  const curbMat=sets.material(0x9ea29d);
  const railMat=new THREE.MeshStandardMaterial({color:0xbfc6bf,metalness:.43,roughness:.48});
  const railGeo=new THREE.BoxGeometry(.09,.12,1),curbGeo=new THREE.BoxGeometry(.42,.36,1),postGeo=new THREE.BoxGeometry(.11,.84,.11);
  const curbs=[],rails=[],posts=[];
  function matrix(target,x,y,z,yaw,pitch,len=1){
    dummy.position.set(x,y,z);dummy.rotation.set(-pitch,yaw,0,"YXZ");dummy.scale.set(1,1,len);dummy.updateMatrix();target.push(dummy.matrix.clone());
  }
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i],next=samples[(i+2)%samples.length];
    if(!segmentOnRamp(s,next))continue;
    for(const side of [-1,1]){
      const push=offset=>{
        const a=s.point.clone().addScaledVector(s.normal,side*(ROAD_HALF+offset));
        const b=next.point.clone().addScaledVector(next.normal,side*(ROAD_HALF+offset));
        return {p:a.clone().lerp(b,.5),a,d:b.clone().sub(a)};
      };
      const c=push(.22),r=push(.56);
      const yaw=Math.atan2(r.d.x,r.d.z),pitch=Math.atan2(r.d.y,Math.hypot(r.d.x,r.d.z)),len=r.d.length()+.045;
      matrix(curbs,c.p.x,c.p.y+.15,c.p.z,yaw,pitch,c.d.length()+.045);
      for(const h of [.53,.91])matrix(rails,r.p.x,r.p.y+h,r.p.z,yaw,pitch,len);
      matrix(posts,r.a.x,r.a.y+.54,r.a.z,yaw,0);
    }
  }
  for(const [geo,mat,parts,name] of [[curbGeo,curbMat,curbs,"ramp concrete curb"],[railGeo,railMat,rails,"ramp double steel guardrails"],[postGeo,railMat,posts,"ramp barrier posts"]]){
    const mesh=new THREE.InstancedMesh(geo,mat,parts.length);
    parts.forEach((v,i)=>mesh.setMatrixAt(i,v));
    mesh.receiveShadow=true;mesh.castShadow=true;mesh.name=name;mesh.computeBoundingSphere();scene.add(mesh);
  }
}

function addRampBodies(scene, samples, sets) {
  const concrete=sets.material(0xa6a7a0);
  const geo=new THREE.BoxGeometry(ROAD_HALF*2,.28,1);
  applyWorldUVs(geo,4);
  const matrices=[],dummy=new THREE.Object3D();
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i],next=samples[(i+2)%samples.length];
    if(!segmentOnRamp(s,next))continue;
    const d=next.point.clone().sub(s.point),h=Math.hypot(d.x,d.z)||1;
    dummy.position.copy(s.point).lerp(next.point,.5);dummy.position.y-=.20;
    dummy.rotation.set(-Math.atan2(d.y,h),Math.atan2(d.x,d.z),0,"YXZ");
    dummy.scale.set(1,1,Math.max(1.2,d.length()+.08));dummy.updateMatrix();matrices.push(dummy.matrix.clone());
  }
  const mesh=new THREE.InstancedMesh(geo,concrete,matrices.length);
  matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
  mesh.receiveShadow=true;mesh.castShadow=true;mesh.name="prefabricated concrete ramp bodies";mesh.computeBoundingSphere();scene.add(mesh);
}

function addRampMarkings(scene, samples) {
  const markMat = new THREE.MeshStandardMaterial({
    color: 0xe0c15a,
    roughness: 0.48,
    metalness: 0.08,
  });
  const chevronGeo = new THREE.BoxGeometry(ROAD_HALF * 1.15, 0.03, 0.28);

  for (let i = 0; i < samples.length; i += 6) {
    const s = samples[i];
    const next = samples[(i + 3) % samples.length];
    if (Math.abs(next.point.y - s.point.y) < 0.18) continue;
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const chevron = new THREE.Mesh(chevronGeo, markMat);
    chevron.position.set(s.point.x, s.point.y + 0.07, s.point.z);
    chevron.rotation.y = yaw;
    scene.add(chevron);
  }
}

function addGarageShell(scene, samples, sets) {
  const columns = [];
  const concrete=sets.floor(0xd0d0c6);
  const wallMat=sets.material(0xc1c0b5);
  const beamMat=sets.material(0xbdb9ad);
  const columnMat=sets.material(0xcbc8bc);
  const parapetMat=wallMat;
  const slabH = 0.32;

  function makeSlabGeometry(floor) {
    const holes = rampHolesForFloor(floor);
    const halfW = GARAGE_W * 0.5;
    const halfD = GARAGE_D * 0.5;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, -halfD);
    shape.lineTo(halfW, -halfD);
    shape.lineTo(halfW, halfD);
    shape.lineTo(-halfW, halfD);
    shape.closePath();
    for (const hole of holes) {
      const path = new THREE.Path();
      path.moveTo(hole.x0, hole.z0);
      path.lineTo(hole.x1, hole.z0);
      path.lineTo(hole.x1, hole.z1);
      path.lineTo(hole.x0, hole.z1);
      path.closePath();
      shape.holes.push(path);
    }
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: slabH, bevelEnabled: false });
    geometry.rotateX(Math.PI / 2);
    applyWorldUVs(geometry, 4);
    return geometry;
  }
  const box = (w,h,d)=>{const g=new THREE.BoxGeometry(w,h,d);applyWorldUVs(g,4);return g;};
  const columnGeo = box(COLUMN_SIZE,FLOOR_H*2,COLUMN_SIZE);
  const roofColumnGeo=box(COLUMN_SIZE,1.35,COLUMN_SIZE);
  const postGeo=box(.7,FLOOR_H*2+1.05,.7);
  const parapetXGeo=box(GARAGE_W,1.05,.42);
  const parapetZGeo=box(.42,1.05,GARAGE_D);
  const headerXGeo=box(GARAGE_W,.48,.42);
  const headerZGeo=box(.42,.48,GARAGE_D);
  function beams(axis,floor,y) {
    const length=axis==="x"?GARAGE_W-2.4:GARAGE_D-2.4;
    const holes=rampHolesForFloor(floor+1);
    const max=axis==="x"?GARAGE_D*.5:GARAGE_W*.5;
    for(let cross=-max+10;cross<max-4;cross+=12){
      let intervals=[[-length*.5,length*.5]];
      for(const hole of holes){
        const crossMin=axis==="x"?hole.z0:hole.x0,crossMax=axis==="x"?hole.z1:hole.x1;
        if(cross+.24<crossMin||cross-.24>crossMax)continue;
        const lo=(axis==="x"?hole.x0:hole.z0)-.16,hi=(axis==="x"?hole.x1:hole.z1)+.16;
        intervals=intervals.flatMap(([a,b])=>hi<=a||lo>=b?[[a,b]]:[[a,Math.max(a,lo)],[Math.min(b,hi),b]].filter(([p,q])=>q-p>.5));
      }
      for(const [a,b] of intervals){
        const beam=new THREE.Mesh(axis==="x"?box(b-a,.46,.58):box(.58,.46,b-a),beamMat);
        beam.position.set(axis==="x"?(a+b)*.5:cross,y,axis==="x"?cross:(a+b)*.5);
        beam.receiveShadow=true;beam.castShadow=true;scene.add(beam);
      }
    }
  }

  for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
    const y = floor * FLOOR_H;
    const slab = new THREE.Mesh(makeSlabGeometry(floor), concrete);
    slab.position.set(0, y, 0);
    slab.receiveShadow = true;
    slab.castShadow = true;
    scene.add(slab);

    if(floor<FLOOR_COUNT-1){
      beams("z",floor,y+FLOOR_H-.53);
      beams("x",floor,y+FLOOR_H-.55);
    }
  }

  for (let x = -72; x <= 72; x += 12) {
    for (let z = -30; z <= 30; z += 10) {
      if (nearRoad(x, z, samples, ROAD_HALF + 1.35)) continue;
      const column = new THREE.Mesh(columnGeo, columnMat);
      column.position.set(x,FLOOR_H-.1,z);
      const cap=new THREE.Mesh(roofColumnGeo,columnMat);
      cap.position.set(x,FLOOR_H*2+.675,z);cap.castShadow=cap.receiveShadow=true;scene.add(cap);
      column.castShadow = true;
      column.receiveShadow = true;
      scene.add(column);
      // Narrow cast-in-place column head joints appear only overhead.
      // No new collider or pillar on the driving plane.
      for(let f=0;f<FLOOR_COUNT-1;f++){
        const capital=new THREE.Mesh(box(COLUMN_SIZE,.24,COLUMN_SIZE),beamMat);
        capital.position.set(x,(f+1)*FLOOR_H-.58,z);
        capital.castShadow=capital.receiveShadow=true;scene.add(capital);
      }
      columns.push({ x, z, half: COLUMN_SIZE * 0.5 });
    }
  }

  const parapetH = 1.05;
  const sides = [
    { axis: "x", sign: -1, length: GARAGE_W, pos: -GARAGE_D / 2 },
    { axis: "x", sign: 1, length: GARAGE_W, pos: GARAGE_D / 2 },
    { axis: "z", sign: -1, length: GARAGE_D, pos: -GARAGE_W / 2 },
    { axis: "z", sign: 1, length: GARAGE_D, pos: GARAGE_W / 2 },
  ];

  for (const side of sides) {
    for (let floor = 0; floor < FLOOR_COUNT; floor += 1) {
      const y = floor * FLOOR_H;
      const parapet = new THREE.Mesh(
        side.axis === "x" ? parapetXGeo : parapetZGeo,
        parapetMat,
      );
      if (side.axis === "x") parapet.position.set(0, y + parapetH / 2, side.pos);
      else parapet.position.set(side.pos, y + parapetH / 2, 0);
      parapet.receiveShadow = true;
      scene.add(parapet);

      if(floor===FLOOR_COUNT-1)continue;
      const header = new THREE.Mesh(
        side.axis === "x" ? headerXGeo : headerZGeo,
        wallMat,
      );
      if (side.axis === "x") header.position.set(0, y + FLOOR_H - 0.28, side.pos);
      else header.position.set(side.pos, y + FLOOR_H - 0.28, 0);
      scene.add(header);
    }

    const posts = side.axis === "x" ? 9 : 7;
    for (let i = 0; i <= posts; i += 1) {
      const t = i / posts - 0.5;
      const along = t * side.length;
      const post = new THREE.Mesh(postGeo, columnMat);
      if (side.axis === "x") post.position.set(along, (FLOOR_H*2+1.05)/2-.08, side.pos);
      else post.position.set(side.pos, (FLOOR_H*2+1.05)/2-.08, along);
      post.castShadow = true;
      scene.add(post);
    }
  }

  // Luminaires and physical fittings are installed in parkingArchitecture / garageLights.
  return columns;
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


function makeDrive(samples, columns) {
  const nearest = makeNearest(samples);
  const halfW = GARAGE_W * 0.5 - WALL_INSET;
  const halfD = GARAGE_D * 0.5 - WALL_INSET;

  function recover(state) {
    const hit = nearest(state.x, state.z, state.y || 0);
    return {
      x: hit.sample.point.x,
      y: hit.sample.point.y,
      z: hit.sample.point.z,
      yaw: Math.atan2(hit.sample.tangent.x, hit.sample.tangent.z),
    };
  }

  const corridors = rampCorridors();

  function findRamp(state) {
    const y = state.y || 0;
    for (const ramp of corridors) {
      if (Math.abs(state.x - ramp.x) > ROAD_HALF + 0.55) continue;
      const zMin = Math.min(ramp.z0, ramp.z1) - 1.4;
      const zMax = Math.max(ramp.z0, ramp.z1) + 1.4;
      if (state.z < zMin || state.z > zMax) continue;
      const expected = rampHeightAt(ramp, state.z);
      const fromDeparture = Math.abs(state.z - ramp.z0) < 3 && Math.abs(y - ramp.y0) < 1.05;
      const nearEnd = Math.abs(state.z - ramp.z1) < 5.2 && Math.abs(y - ramp.y1) < 1.15;
      const onSurface = Math.abs(y - expected) < RAMP_CATCH + 0.35;
      if (fromDeparture || nearEnd || onSurface) return { ramp, expected };
    }
    return null;
  }

  function constrain(state, input, dt) {
    const radius = reach(state, 1, 0);
    const floorY = floorHeightFromY(state.y || 0);
    const rampHit = findRamp(state);
    const onRamp = Boolean(rampHit);

    let crashed = false;

    if (onRamp) {
      state.y = rampHit.expected;
      const limit = ROAD_HALF - radius;
      const lateral = state.x - rampHit.ramp.x;
      if (Math.abs(lateral) > limit) {
        state.x = rampHit.ramp.x + Math.sign(lateral) * limit;
        crashed = bounce(state, Math.sign(lateral), 0) > 12 || crashed;
      }
      const { y0, y1, z0, z1 } = rampHit.ramp;
      const gradeZ = (state.z - z0) * (state.z - z1) < 0 ? (y1 - y0) / (z1 - z0) : 0;
      return { crashed, onRoad: Math.abs(lateral) <= limit, onRamp: true, gradeZ };
    }

    state.y = floorY;
    const maxX = halfW - radius;
    const maxZ = halfD - reach(state, 0, 1);
    if (state.x > maxX) {
      state.x = maxX;
      crashed = bounce(state, 1, 0) > 12 || crashed;
    } else if (state.x < -maxX) {
      state.x = -maxX;
      crashed = bounce(state, -1, 0) > 12 || crashed;
    }
    if (state.z > maxZ) {
      state.z = maxZ;
      crashed = bounce(state, 0, 1) > 12 || crashed;
    } else if (state.z < -maxZ) {
      state.z = -maxZ;
      crashed = bounce(state, 0, -1) > 12 || crashed;
    }

    for (const column of columns) {
      crashed = columnContact(state, column) > 10 || crashed;
    }

    return { crashed, onRoad: true, onRamp: false };
  }

  return { nearest, constrain, recover };
}

export function createWorld(scene) {
  const curve = createDriftCurve();
  const samples = sampleDriftCurve(curve, 820);
  const driftZone = createDriftZone(samples, ROAD_HALF);
  const sets = parkingConcreteSets();

  scene.background = new THREE.Color(0x06080e);
  scene.fog = new THREE.Fog(0x0b1018, 46, 230);

  scene.add(new THREE.HemisphereLight(0xc3d0e7, 0x493e31, .70));
  const moon = new THREE.DirectionalLight(0xc5d0ea, 0.72);
  moon.position.set(-28, 48, 16);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.camera.near = 6;
  moon.shadow.camera.far = 180;
  moon.shadow.camera.left = -80;
  moon.shadow.camera.right = 80;
  moon.shadow.camera.top = 64;
  moon.shadow.camera.bottom = -64;
  scene.add(moon);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({ color: 0x10141c, roughness: 0.95, metalness: 0.05 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.36;
  ground.receiveShadow = true;
  scene.add(ground);

  const columns = addGarageShell(scene, samples,sets);
  garageLights(scene,columns,FLOOR_COUNT,FLOOR_H,GARAGE_W,GARAGE_D);
  addParkingArchitecture(scene,samples,columns,sets);
  addParkingBays(scene,samples,columns);
  addParkingAuthenticity(scene,samples,columns,sets);
  addParkingServiceDetail(scene,sets,samples,columns);
  addParkingCity(scene);
  addRoadMesh(scene, samples, sets);
  markCircuit(scene,samples);
  addRampBodies(scene, samples,sets);
  addCurbsAndBarriers(scene, samples,sets);
  addRampMarkings(scene, samples);
  addCones(scene, driftZone.clipMarkers);
  const drive = makeDrive(samples, columns);

  const start = findSpawnSample(samples);
  const startLine = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xe4e0d4, roughness: 0.55, emissive: 0x2a2618, emissiveIntensity: 0.12 }),
  );
  startLine.rotation.x = -Math.PI / 2;
  startLine.position.set(start.point.x, start.point.y + 0.06, start.point.z);
  startLine.rotation.z = -Math.atan2(start.tangent.x, start.tangent.z);
  scene.add(startLine);

  return {
    samples,
    roadHalf: ROAD_HALF,
    spawn: {
      x: start.point.x,
      y: start.point.y,
      z: start.point.z,
      yaw: Math.atan2(start.tangent.x, start.tangent.z),
    },
    nearest: drive.nearest,
    constrain: drive.constrain,
    recover: drive.recover,
    columns,
    driftZone,
    kind: "parking",
    recordId: "parking-circuit-2",
  };
}
