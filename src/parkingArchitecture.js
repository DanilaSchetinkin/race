import {skipUnlitPixels} from "./localLighting.js";
import {panelBatch} from "./textureAtlas.js";
import {cullStaticInstances} from "./staticVisibility.js";
import {makeWearUniform, roadWearGLSL} from './pbrWearV62.js';
import * as T from "three";
import { randomStream } from "./random.js";
import { makeConcreteMaps, configureCanvasTexture, makeCanvas } from "./materials.js";
import { rampHolesForFloor, FLOOR_H, FLOOR_COUNT, GARAGE_W, GARAGE_D, ROAD_HALF } from "./driftZone.js";

const UP=new T.Vector3(0,1,0);
const colors=[0x67909e,0xc0a16c,0x80998d];
// Fine concrete grain for Low/Medium without transferring the full normal map.
// Use the same tangent-space shader at every tier, including upgrades to High.
function concreteGrain(){
  const size=256,data=new Uint8Array(size*size*4),rand=randomStream(8929);
  for(let i=0;i<data.length;i+=4){
    data[i]=128+Math.round((rand()-rand())*16);
    data[i+1]=128+Math.round((rand()-rand())*16);
    data[i+2]=254;
    data[i+3]=255;
  }
  const tex=new T.DataTexture(data,size,size);
  tex.repeat.set(4,4);
  tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;
  tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// Bake the stationary ceiling bounce over one repeating 12 m bay. R and
// G hold the two deck layouts. The 1/8 m grid hits every light centre
// and midpoint exactly. Keep the CPU data across visits, not the GPU map.
let deckLightData;
export function bakeDeckLighting(){
  const width=96,height=625;
  if(!deckLightData){
    const data=new Uint16Array(width*height*2);
    const rows=[[-36,-14,10,34],[-34,-10,16,34]];
    const across=Array.from({length:width},(_,x)=>Math.exp(-((x/8-6)**2)/46));
    for(let y=0;y<height;y++)for(let level=0;level<2;level++){
      const z=y/8-39, dz=Math.min(...rows[level].map(row=>Math.abs(z-row)));
      const along=Math.exp(-dz*dz/60);
      for(let x=0;x<width;x++)data[(y*width+x)*2+level]=T.DataUtils.toHalfFloat(across[x]*along);
    }
    deckLightData=data;
  }
  const map=new T.DataTexture(deckLightData,width,height,T.RGFormat,T.HalfFloatType);
  map.name="Parking · indirect light";
  map.wrapS=T.RepeatWrapping;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function parkingConcreteSets(scene){
  // User's archive remains offline-capable: the three generated seamless
  // maps are shipped inside the game and reused on all the concrete.
  let tex,normal=null,rough;
  const concrete=[];
  if(typeof window!=="undefined"){
    const loader=new T.TextureLoader();
    const dir=import.meta.env.BASE_URL+"parking/";
    tex=loader.load(dir+"concrete-color.jpg");
    normal=concreteGrain();
    scene.userData.upgradeConcrete=()=>{
      delete scene.userData.upgradeConcrete;
      const full=loader.load(dir+"concrete-normal.png",()=>{
        // A map change can dispose these resources during the transfer.
        if(scene.userData.parkingMaterials!==concrete){full.dispose();return;}
        for(const m of concrete)m.normalMap=full;
        normal.dispose();
      });
      full.wrapS=full.wrapT=T.RepeatWrapping;
      full.anisotropy=8;
    };
    scene.userData.parkingMaterials=concrete;
    rough=loader.load(dir+"concrete-roughness.jpg");
    rough.format=T.RGFormat;
    tex.colorSpace=T.SRGBColorSpace;
    for(const t of [tex,normal,rough]){t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;}
  }else{
    const maps=makeConcreteMaps("#999a94","#686762");
    tex=maps.map;rough=maps.roughnessMap;
  }
  function material(color,extra={}){
    const m=new T.MeshStandardMaterial({map:tex,normalMap:normal,roughnessMap:rough,
      color,roughness:.83,metalness:.015,normalScale:new T.Vector2(.26,.26),...extra});
    concrete.push(m);
    return m;
  }
  const deckLighting=bakeDeckLighting();
  function floor(color,road=false){
    const m=material(color,{roughness:.74,metalness:.012,normalScale:new T.Vector2(.36,.36)});
    // collectResources discovers shared textures via material properties.
    m.deckLighting=deckLighting;
    const wear62=makeWearUniform(m,"road-wear.png");
    m.onBeforeCompile=shader=>{
      skipUnlitPixels(shader);
      shader.uniforms.v62RoadWear=wear62;
      shader.uniforms.deckLighting={value:deckLighting};
      // Fine sealed joints and directional tire wear follow actual world-space
      // concrete. A weak static irradiance term accounts for reflected light
      // from the unshadowed ceiling battens (not extra expensive dynamic lights).
      shader.vertexShader="varying vec3 vParkingWorld; varying float vParkingUp;\n"+shader.vertexShader
        .replace("#include <begin_vertex>","#include <begin_vertex>\nvParkingWorld=(modelMatrix*vec4(transformed,1.)).xyz; vParkingUp=normal.y;");
      shader.fragmentShader=roadWearGLSL+"uniform sampler2D deckLighting; varying vec3 vParkingWorld; varying float vParkingUp;\n"+shader.fragmentShader;
      if(road){
        shader.vertexShader="attribute vec2 parkingLane; varying vec2 vParkingLane;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvParkingLane=parkingLane;");
        shader.fragmentShader="varying vec2 vParkingLane;\n"+shader.fragmentShader;
      }
      shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
        vec2 grid=abs(fract(vMapUv*.6666667+.5)-.5);
        float seamD=min(grid.x,grid.y);
        float seam=1.-smoothstep(.0015,.0048,seamD);
        float seamEdge=(1.-smoothstep(.005,.009,seamD))*(1.-seam);
        float slabTone=.964+.036*cos(floor(vMapUv.x*.6666667)*13.2+floor(vMapUv.y*.6666667)*27.1);
        diffuseColor.rgb*=slabTone*(1.-seam*.49+seamEdge*.045);
        vec3 wear62=roadWear62(vParkingWorld.xz+floor(vParkingWorld.y/6.+.15)*vec2(3.2,8.1))*max(0.,vParkingUp);
        diffuseColor.rgb*=1.-wear62.r*.42-wear62.g*.09-wear62.b*.39;
        ${road?`
          float wheel=abs(abs(vParkingLane.x-.5)-(.12+.013*sin(vParkingLane.y*.082)));
          float rubber=1.-smoothstep(.022,.071,wheel);
          float swept=(.54+.20*sin(vParkingLane.y*.67)+.12*sin(vParkingLane.y*1.41));
          diffuseColor.rgb*=1.-rubber*swept*.26;
          float edge=abs(abs(vParkingLane.x-.5)-.46);
          float paint=1.-smoothstep(.0045,.007,edge);
          float broken=.78+.12*sin(vParkingLane.y*9.1);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.56,.36),paint*broken*.57);
        `:""}
      `).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
        roughnessFactor=clamp(roughnessFactor+wear62.r*.12-wear62.b*.095+seam*.10-.026*sin(vMapUv.x*21.+sin(vMapUv.y*19.))${road?"-rubber*.115":""},.36,.98);
      `).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        normal=roadWearNormal62(-vViewPosition,normal,-wear62.r);
      `).replace("#include <opaque_fragment>",`
        float level=floor((vParkingWorld.y+.1)/6.);
        float rz=vParkingWorld.z;
        vec2 deckUV=(vec2(vParkingWorld.x,rz+39.)*8.+.5)/vec2(96.,625.);
        vec2 decks=texture2D(deckLighting,deckUV).rg;
        float parkingIrradiance=level<.5?decks.r:decks.g;
        float within=step(abs(vParkingWorld.x),83.)*step(abs(rz),39.);
        float bounce=parkingIrradiance*within*step(level,1.5)*(max(0.,vParkingUp)+.21*max(0.,-vParkingUp));
        outgoingLight+=diffuseColor.rgb*vec3(.071,.083,.100)*bounce;
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey=()=>road?"parking-concrete-road-v62":"parking-concrete-slab-v62";
    return m;
  }
  return {material,floor};
}

function isHole(floor,x,z,margin=0){
  return rampHolesForFloor(floor).some(h=>x>=h.x0-margin&&x<=h.x1+margin&&z>=h.z0-margin&&z<=h.z1+margin);
}
function clearFloor(floor,x,z,rx=0,rz=0){
  return !rampHolesForFloor(floor).some(h=>x+rx>h.x0-.15&&x-rx<h.x1+.15&&z+rz>h.z0-.15&&z-rz<h.z1+.15);
}

function batch(scene,geometry,material,name,cast=false){
  const mats=[],tints=[],dummy=new T.Object3D();
  function add(x,y,z,sx,sy,sz,yaw=0,color=0xffffff){
    dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);
    if(typeof yaw==="number")dummy.rotation.set(0,yaw,0);
    else dummy.quaternion.copy(yaw);
    dummy.updateMatrix();mats.push(dummy.matrix.clone());tints.push(new T.Color(color));
  }
  function link(a,b,r,tint=0xffffff){
    const d=b.clone().sub(a),p=a.clone().lerp(b,.5);
    add(p.x,p.y,p.z,r,d.length(),r,new T.Quaternion().setFromUnitVectors(UP,d.normalize()),tint);
  }
  function flush(){
    if(!mats.length){geometry.dispose();material.dispose();return;}
    const mesh=new T.InstancedMesh(geometry,material,mats.length);
    mats.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,tints[i]);});
    mesh.receiveShadow=true;mesh.castShadow=cast;mesh.name=name;mesh.computeBoundingSphere();scene.add(mesh);
    cullStaticInstances(scene,mesh);
  }
  return {add,link,flush};
}

function texture(label,subtitle,kind="nav"){
  const c=makeCanvas(512),ctx=c.getContext("2d");c.height=256;
  ctx.fillStyle=kind==="exit"?"#154c38":kind==="warn"?"#d2a240":"#243748";ctx.fillRect(0,0,512,256);
  ctx.strokeStyle=kind==="warn"?"#28251a":"#d6ddd8";ctx.lineWidth=7;ctx.strokeRect(12,12,488,232);
  ctx.fillStyle=kind==="warn"?"#25241a":"#f1f1e8";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.font='bold 67px "Noto Sans CJK JP", "Yu Gothic", Arial, sans-serif';ctx.fillText(label,256,86,455);
  ctx.font='bold 32px Arial,sans-serif';ctx.fillText(subtitle,256,180,460);
  return configureCanvasTexture(new T.CanvasTexture(c),1,1);
}
function flatDecal(scene,map,x,y,z,w,h,rotation=0,opacity=.56){
  const mat=new T.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  mesh.rotation.set(-Math.PI/2,0,rotation);mesh.position.set(x,y,z);
  mesh.name="parking floor decal";scene.add(mesh);
}

// Interior finishes are mounted on existing structure, or lie on the slab.
// Additional bulky objects only exist outside the wall collision envelope.
export function addParkingArchitecture(scene,samples,columns,sets){
  const panels=panelBatch(scene,"garage signage",{double:true,receive:false});
  const rand=randomStream(154788);
  const metal=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0xbac0b9,metalness:.42,roughness:.55}),"ceiling service rails and supports");
  const pipes=batch(scene,new T.CylinderGeometry(1,1,1,10),new T.MeshStandardMaterial({color:0xffffff,metalness:.28,roughness:.58}),"sprinkler and electrical conduits");
  const slabTrim=batch(scene,new T.BoxGeometry(1,1,1),sets.material(0xa6a7a1),"weathered façade fins and service core",true);
  const black=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x303433,roughness:.75}),"door trims and rubber guards");
  const accent=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.69}),"restrained floor colour wayfinding");
  const louvers=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x626e72,roughness:.62,metalness:.3}),"ventilation louvers");
  const drain=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x303637,metalness:.54,roughness:.48}),"perimeter drain rails");
  const drainTexture=makeCanvas(512),drainCtx=drainTexture.getContext("2d");
  drainTexture.height=64;
  drainCtx.fillStyle="#262d2c";drainCtx.fillRect(0,0,512,64);
  for(let x=0;x<512;x+=13){
    drainCtx.fillStyle="#969b94";drainCtx.fillRect(x,3,7,58);
    drainCtx.fillStyle="#666d68";drainCtx.fillRect(x+6,3,1,58);
  }
  drainCtx.fillStyle="#757c75";drainCtx.fillRect(0,0,512,7);drainCtx.fillRect(0,57,512,7);
  const grate=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({map:configureCanvasTexture(new T.CanvasTexture(drainTexture),2,1),metalness:.45,roughness:.51}),"galvanized drain covers");
  const exterior=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x626e72,roughness:.62,metalness:.18}),"exterior facade structure",true);
  const windowFrame=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x26373e,metalness:.65,roughness:.23}),"urban glazing");
  const windowLamps=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffffff}),"distant office windows");
  const labels=[texture("１階","1F   SOUTH"),texture("２階","2F   NORTH"),texture("屋上","3F   ROOF")];
  const floorSigns=labels.map(map=>batch(scene,new T.PlaneGeometry(1,1),
    new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.14,roughness:.65,side:T.DoubleSide}),
    "Floor identification signs"));
  const exit=texture("非常口","EXIT  →","exit");
  const noEntry=texture("進入禁止","DO NOT ENTER","warn");
  const clearance=texture("高さ制限 3.8m","CLEARANCE 3.8 m","warn");
  const stairs=texture("階段","STAIRS  →","nav");

  // Column protection and numbered floor IDs sit exactly flush with the col.
  for(let f=0;f<FLOOR_COUNT;f++){
    const y=f*FLOOR_H;
    columns.forEach(({x,z,half},i)=>{
      if(isHole(f,x,z,.5))return;
      for(const side of [-1,1]){
        accent.add(x,y+1.01,z+side*(half+.006),half*2,.48,.012,0,colors[f]);
        accent.add(x+side*(half+.006),y+1.01,z,.012,.48,half*2,0,colors[f]);
        black.add(x,y+.28,z+side*(half+.005),half*2,.54,.01);
        black.add(x+side*(half+.005),y+.28,z,.01,.54,half*2);
      }
      if(i%3===0)floorSigns[f].add(x,y+(f===FLOOR_COUNT-1?1.12:1.65),z+half+.012,.68,.37,1);
    });
    floorSigns[f].flush();
    // Water drainage and galvanized slats within existing perimeter clearance.
    for(const side of [-1,1])for(let x=-84;x<85;x+=6){
      const z=side*(GARAGE_D*.5-.53);
      if(!clearFloor(f,x,z,2.93,.16))continue;
      drain.add(x,y+.013,z,5.86,.014,.29);
      grate.add(x,y+.027,z,5.86,.014,.28);
      if(Math.abs(x)%12===0){
        accent.add(x,y+.73,side*(GARAGE_D*.5-.217),5.35,.17,.018,0,colors[f]);
      }
    }
    // Cables, sprinkler and vent system: two ceilings ONLY. Ramp openings
    // are excluded so climbing cars cannot meet suspended objects.
    if(f<FLOOR_COUNT-1){
      const ceiling=(f+1)*FLOOR_H-.32, py=ceiling-.61;
      for(const z of [-38,-20,0,20,38])for(let x=-82;x<84;x+=6){
        if(!clearFloor(f+1,x,z,3.2,.95))continue;
        // A pipe segment along X; end flange and hanger.
        for(const [dz,r,tint] of [[-.40,.105,0x9c463d],[.03,.076,0xa9b4b1],[.30,.041,0xc9bd8f]]){
          const a=new T.Vector3(x-3,py,z+dz),b=new T.Vector3(x+3,py,z+dz);
          pipes.link(a,b,r,tint);pipes.add(x,py,z+dz,r*1.24,.12,r*1.24,new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI*.5),0x6a7071);
        }
        metal.add(x,ceiling-.27,z,.052,.56,.052);
        metal.add(x,py-.14,z,.07,.07,1.12);
        pipes.link(new T.Vector3(x,py,z-.4),new T.Vector3(x,py-.19,z-.4),.026,0x9c463d);
        pipes.add(x,py-.20,z-.4,.075,.025,.075,0,0xb0925d);
      }
      for(const x of [-36,0,36])for(let z=-36;z<=36;z+=8){
        if(!clearFloor(f+1,x,z,.7,4.1))continue;
        metal.add(x,py-.16,z,.45,.07,7.88);
        metal.add(x-.24,py-.11,z,.05,.15,7.88);
        metal.add(x+.24,py-.11,z,.05,.15,7.88);
        for(let j=0;j<8;j++)metal.add(x,py-.215,z-3.5+j,.5,.035,.044);
        black.add(x,ceiling-.07,z,1.2,.08,1.0);
        for(let j=0;j<7;j++)louvers.add(x,ceiling-.13,z-.42+j*.14,1.1,.05,.075);
      }
      // Suspended clearance signage, no supporting posts on playable floor.
      for(const [x,z,yaw] of [[-60,-34,Math.PI/2],[36,-34,-Math.PI/2],[0,34,Math.PI/2]]){
        if(!clearFloor(f+1,x,z,2,.75))continue;
        panels.add(clearance,x,y+4.6,z,yaw,2.5,.57);
      }
    }
    panels.add(exit,-88.5,y+2.2,0,Math.PI/2,1.4,.48,.65);
    panels.add(stairs,88.5,y+2.2,0,-Math.PI/2,1.4,.55);
    panels.add(noEntry,-17,y+2.0,-45.75,0,1.52,.62);
    // Service-door panels and fire boxes stay within the existing wall edge.
    for(const side of [-1,1]){
      const z=side*(GARAGE_D*.5+.42);
      slabTrim.add(side*26,y+1.55,z,2.8,3.1,.52);
      black.add(side*26,y+1.22,z-side*.275,1.8,2.44,.028);
      metal.add(side*26+.59,y+1.12,z-side*.30,.055,.12,.04);
      // Window panel and louvers along the perimeter outside the barricade.
      for(let x=-75;x<76;x+=15){
        exterior.add(x,y+.65,side*(GARAGE_D*.5+.38),.22,1.2,.22);
      }
      // Exterior stairwell/elevator mass. Never part of the driving floor.
      const sx=side*(GARAGE_W*.5+4.1),sz=side*17;
      slabTrim.add(sx,y+3.0,sz,7.2,FLOOR_H,7.8);
      windowFrame.add(sx-side*3.65,y+3.26,sz, .06,3.7,4.4);
      for(let j=0;j<6;j++)metal.add(sx-side*3.70,y+3.2,sz-2+j*.8,.065,3.4,.06);
    }
  }

  // Open rooftop: solid, realistic street lights at parapets instead of
  // unsupported fluorescent tubes hanging in the sky.
  const base=(FLOOR_COUNT-1)*FLOOR_H;
  for(const side of [-1,1])for(const x of [-69,-30,10,50,78]){
    const z=side*(GARAGE_D*.5-.25),pole=new T.Vector3(x,base+1.0,z),top=new T.Vector3(x,base+4.9,z);
    pipes.link(pole,top,.084,0x7d8587);
    pipes.link(top,new T.Vector3(x,base+4.9,z-side*2.9),.044,0x7d8587);
    metal.add(x,base+4.92,z-side*2.7,.34,.15,.86);
  }

  // The actual city blocks and street traffic are created by parkingCity.js.
  // Keep the facade structure on the garage itself only.
  panels.flush();
  for(const group of [metal,pipes,slabTrim,black,accent,louvers,drain,grate,exterior,windowFrame,windowLamps])group.flush();
}

// Paint-only bays with real 2.5 × 5 m dimensions and number stencils.
// No wheel stops or props inside the driving envelope: existing collision
// logic keeps exactly the same columns, wall limits and recovery behaviour.
export function addParkingBays(scene,samples,columns){
  const paint=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.7,metalness:.015}),"parking bay outlines and stencils");
  const stops=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0xc2b26c,roughness:.86}),"painted stops");
  const rand=randomStream(771), labels=[];
  const number=(num,x,y,z,facing)=>labels.push([num,x,y,z,facing]);
  function row(f,z,x0,x1,facing,startNo){
    const y=f*FLOOR_H;
    let n=startNo;
    for(let x=x0;x<=x1;x+=2.8){
      const cz=z+facing*2.35,w=1.25,l=2.35;
      if(!clearFloor(f,x,cz,w+.15,l+.15))continue;
      if(columns.some(c=>Math.abs(c.x-x)<w+c.half+.11&&Math.abs(c.z-cz)<l+c.half+.11))continue;
      const near=samples.some(s=>Math.abs(s.point.y-y)<1.6 &&
        Math.hypot(Math.max(0,Math.abs(s.point.x-x)-w),Math.max(0,Math.abs(s.point.z-cz)-l))<ROAD_HALF+.62);
      if(near)continue;
      const tint=new T.Color().setRGB(.72+rand()*.12,.72+rand()*.12,.66+rand()*.12);
      for(const side of [-1,1])paint.add(x+side*w,y+.018,cz,.095,.008,4.7,0,tint);
      paint.add(x,y+.018,z,2.52,.008,.095,0,tint);
      // Original uncollidable solid blocks are represented solely as flat paint.
      stops.add(x,y+.018,z+facing*.42,2.1,.008,.13);
      number((f+1)*100+n++,x,y+.02,z+facing*3.65,facing);
    }
  }
  for(let f=0;f<FLOOR_COUNT;f++){
    row(f,-44.5,-84,84,1,1);row(f,44.5,-84,84,-1,50);
    row(f,-10,-46,46,1,101);row(f,10,-46,46,-1,151);
    row(f,26,-66,66,-1,191);row(f,-25,-66,66,1,221);
  }
  paint.flush();stops.flush();
  if(labels.length){
    // Store only actual bay numbers at the original 64 px cell resolution.
    // The paint is a constant colour, so a single coverage channel suffices.
    const slots=new Map();
    for(const [number] of labels)if(!slots.has(number))slots.set(number,slots.size);
    const cols=Math.ceil(Math.sqrt(slots.size)),rows=Math.ceil(slots.size/cols);
    const atlas=makeCanvas(cols*64);
    atlas.height=rows*64;
    const ctx=atlas.getContext("2d");
    ctx.fillStyle="#000";ctx.fillRect(0,0,atlas.width,atlas.height);
    ctx.font="bold 44px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillStyle="#fff";
    for(const [num,slot] of slots)ctx.fillText(String(num).padStart(3,"0"),(slot%cols)*64+32,Math.floor(slot/cols)*64+33,58);
    const map=configureCanvasTexture(new T.CanvasTexture(atlas),1,1,false);
    map.format=T.RedFormat;
    const geometry=new T.PlaneGeometry(.94,.94);
    const uvOffsets=new Float32Array(labels.length*2),obj=new T.Object3D();
    geometry.setAttribute("instanceAtlas",new T.InstancedBufferAttribute(uvOffsets,2));
    const mat=new T.MeshStandardMaterial({map,color:0xb9bbaf,alphaTest:.45,roughness:.7,side:T.DoubleSide});
    mat.onBeforeCompile=shader=>{
      shader.vertexShader="attribute vec2 instanceAtlas;\n"+shader.vertexShader.replace("#include <uv_vertex>","#include <uv_vertex>\nvMapUv=(vMapUv+instanceAtlas)/vec2("+cols+".,"+rows+".);");
      shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>","diffuseColor.a*=texture2D(map,vMapUv).r;");
    };
    mat.customProgramCacheKey=()=>"garage-number-mask-"+cols+"x"+rows;
    const text=new T.InstancedMesh(geometry,mat,labels.length);
    labels.forEach(([num,x,y,z,facing],i)=>{
      const slot=slots.get(num);
      uvOffsets[2*i]=slot%cols;
      uvOffsets[2*i+1]=rows-1-Math.floor(slot/cols);
      obj.position.set(x,y+.003,z);obj.rotation.set(-Math.PI/2,0,facing===1?0:Math.PI);
      obj.updateMatrix();text.setMatrixAt(i,obj.matrix);
    });
    text.name="parking bay number stencils";text.receiveShadow=true;text.computeBoundingSphere();scene.add(text);
  }
}
