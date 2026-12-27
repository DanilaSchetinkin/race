// Original, offline procedural parking facility fittings. All ground-level
// solids are behind the existing perimeter collision envelope; suspended
// equipment is kept above the original ceiling height clearance.
import * as T from "three";
import { configureCanvasTexture } from "./materials.js";
import { randomStream } from "./random.js";
import { FLOOR_H,FLOOR_COUNT,GARAGE_W,GARAGE_D,ROAD_HALF,rampHolesForFloor } from "./driftZone.js";
const UP=new T.Vector3(0,1,0);
const FLOOR_COLORS=[0x658692,0x9f8460,0x748f7d];
function batch(scene,geometry,material,name,shadow=false){
  const m=[],c=[],o=new T.Object3D();
  function add(x,y,z,w,h,d,rotation=0,tint=0xffffff){
    o.position.set(x,y,z);o.scale.set(w,h,d);
    if(typeof rotation==="number")o.rotation.set(0,rotation,0);else o.quaternion.copy(rotation);
    o.updateMatrix();m.push(o.matrix.clone());c.push(new T.Color(tint));
  }
  function line(a,b,w,d,tint=0xffffff){
    const from=new T.Vector3(...a),dir=new T.Vector3(...b).sub(from),p=from.clone().addScaledVector(dir,.5);
    add(p.x,p.y,p.z,w,dir.length(),d,new T.Quaternion().setFromUnitVectors(UP,dir.normalize()),tint);
  }
  function flush(){
    if(!m.length)return;
    const mesh=new T.InstancedMesh(geometry,material,m.length);
    m.forEach((v,i)=>{mesh.setMatrixAt(i,v);mesh.setColorAt(i,c[i]);});
    mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.name="V5 parking / "+name;mesh.computeBoundingSphere();scene.add(mesh);
  }
  return {add,line,flush};
}
function panelMap(label,sub,tint,extra=""){
  const canvas=document.createElement("canvas");canvas.width=768;canvas.height=288;
  const g=canvas.getContext("2d");g.fillStyle="#28383c";g.fillRect(0,0,768,288);
  g.fillStyle=tint;g.fillRect(0,0,17,288);g.fillRect(17,0,751,12);
  g.strokeStyle="#839397";g.lineWidth=3;g.strokeRect(25,20,723,245);
  g.textBaseline="middle";g.textAlign="left";g.fillStyle="#e1e6df";
  g.font='bold 77px "Noto Sans CJK JP","Yu Gothic",Arial,sans-serif';g.fillText(label,47,105,675);
  g.font="bold 34px Arial,sans-serif";g.fillText(sub,48,184,675);
  if(extra){g.font="21px Arial";g.fillStyle="#b3c9c4";g.fillText(extra,48,238,675);}
  return configureCanvasTexture(new T.CanvasTexture(canvas),1,1);
}
function face(scene,map,x,y,z,yaw,w,h,glow=.12){
  const mat=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:glow,roughness:.72});
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.name="V5 parking / directional and equipment labels";
  m.position.set(x,y,z);m.rotation.y=yaw;m.receiveShadow=true;scene.add(m);
}
function hasCeiling(f,x,z,rx,rz){
  return !rampHolesForFloor(f+1).some(h=>x+rx>h.x0-.22&&x-rx<h.x1+.22&&z+rz>h.z0-.22&&z-rz<h.z1+.22);
}
export function addParkingServiceDetail(scene,sets,samples,columns){
  const rng=randomStream(513159);
  const masonry=batch(scene,new T.BoxGeometry(1,1,1),sets.material(0xa6a7a3),"exterior stair landings and service vestibules",true);
  const steel=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.61,metalness:.37}),"stair stringers, frames and brackets");
  const rail=batch(scene,new T.CylinderGeometry(1,1,1,10),new T.MeshStandardMaterial({roughness:.60,metalness:.40}),"handrails and fixed conduit");
  const dark=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.85}),"door reveals, seals and vent fins");
  const lens=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0xffffff,emissive:0xe8efdf,emissiveIntensity:.40,roughness:.42}),"shielded lamps and emergency panels");
  const hardware=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.67,metalness:.22}),"service housings and floor protection");
  const wayfinding=FLOOR_COLORS.map((_,f)=>panelMap(f===2?"屋上 駐車場":f===0?"１階 駐車場":"２階 駐車場",f===2?"R / ROOF PARKING":f===0?"1F / SOUTH PARKING":"2F / NORTH PARKING",["#72a2b3","#b59a6b","#83a68a"][f],"出口 EXIT  •  階段 STAIRS"));
  const staircase=panelMap("階段","STAIRCASE  /  B","#679586","非常口  EMERGENCY EXIT");
  const service=panelMap("管理室","PARKING OFFICE","#b5a26b","24H  •  INFORMATION");
  const charge=panelMap("精算機","PAYMENT  /  出口","#679586","駐車券 TICKET  •  CASH / CARD");
  const fire=panelMap("消火栓","FIRE HOSE","#b7675a","非常時専用 / EMERGENCY");
  const mech=panelMap("機械室","ELECTRICAL ROOM","#b7a16b","AUTHORIZED PERSONNEL ONLY");
  // Two real switchback stair structures visible beyond the existing
  // garage wall. Individual treads, support strings, vertical balusters
  // and floor landings form continuous stair flights; no playable entry.
  function stair(x,side){
    const z=side*50.1,n=-side,yaw=side===1?Math.PI:0;
    for(const dx of [-5.0,5.0])for(const dz of [-2.4,2.4]){
      masonry.add(x+dx,8.0,z+dz,.36,16.0,.38);
    }
    for(let f=0;f<FLOOR_COUNT;f++){
      const y=f*FLOOR_H;
      // Landing and adjoining utility vestibule at garage-facing edge.
      masonry.add(x,y-.15,z+n*1.84,10.8,.30,2.4);
      masonry.add(x-4.45,y-.13,z,2.3,.26,6.1);
      masonry.add(x+4.45,y+2.86,z,2.3,.28,6.1);
      masonry.add(x-5.0,y+1.50,z+side*2.52,.40,3.0,1.0);
      masonry.add(x+5.0,y+1.50,z+side*2.52,.40,3.0,1.0);
      hardware.add(x-2.85,y+1.25,z+n*1.97,1.15,2.5,.19,0,FLOOR_COLORS[f]);
      dark.add(x-2.85,y+1.22,z+n*2.08,1.02,2.38,.05,0,0x54605c);
      hardware.add(x-2.55,y+1.02,z+n*2.13,.14,.08,.08,0,0xa4a8a2);
      face(scene,wayfinding[f],x+1.6,y+2.35,z+n*2.08,yaw,2.9,1.08,.22);
      face(scene,staircase,x-2.85,y+2.62,z+n*2.14,yaw,1.25,.48,.12);
      steel.add(x-2.85,y+3.06,z+n*1.92,1.9,.12,.48,0,0x536b6e);
      lens.add(x-2.85,y+2.982,z+n*1.98,1.3,.045,.18);
      for(const h of [.48,1.06])rail.line([x-5.16,y+h,z+side*2.67],[x-3.38,y+h,z+side*2.67],.044,.044,0x8b9b99);
      if(f===2)continue;
      for(let leg=0;leg<2;leg++){
        const startX=leg===0?x-3.55:x+3.55,endX=leg===0?x+3.55:x-3.55;
        const startY=y+leg*3,zz=z+side*(leg===0?1.12:-.40);
        for(let i=0;i<16;i++){
          const t=(i+.5)/16,cy=startY+(i+1)*3/16-.075,xx=startX+(endX-startX)*t;
          masonry.add(xx,cy,zz,.462,.15,1.45);
          dark.add(xx+(leg===0?-.204:.204),cy+.081,zz,.045,.012,1.44,0,0x6d7067);
          if(i%2===0)for(const d of [-1,1])rail.line([xx,cy+.075,zz+d*.77],[xx,cy+1.08,zz+d*.77],.028,.028,0x82918d);
        }
        for(const d of [-1,1]){
          steel.line([startX,startY-.15,zz+d*.68],[endX,startY+2.85,zz+d*.68],.12,.18,0x5e6f71);
          rail.line([startX,startY+1.06,zz+d*.77],[endX,startY+4.06,zz+d*.77],.051,.051,0x9aaba7);
          rail.line([startX,startY+.51,zz+d*.77],[endX,startY+3.51,zz+d*.77],.031,.031,0x7f908c);
        }
      }
      // Mid-landing horizontal rails.
      for(const h of [.52,1.06])rail.line([x+5.15,y+3+h,z-2.63],[x+5.15,y+3+h,z+2.63],.039,.039,0x9ba9a5);
      for(const dd of [-2.63,0,2.63])rail.line([x+5.15,y+3,z+dd],[x+5.15,y+4.06,z+dd],.033,.033,0x8b9a97);
    }
    masonry.add(x,15.2,z,11.0,.30,6.4);
    steel.add(x,15.42,z,11.2,.13,6.6,0,0x6f8584);
    for(const dx of [-4.6,4.6])rail.line([x+dx,.0,z+side*2.6],[x+dx,15.3,z+side*2.6],.085,.085,0x647778);
  }
  stair(-78,-1);stair(8,1);

  // Visible service office annex at west wall: glazed counter with a
  // sheltered ticket machine, notice board, fire cabinet and EV posts.
  // Every surface is placed outside x=-90/ z=46. Original collision intact.
  for(const [side,x] of [[-1,27],[1,55]]){
    const z=side*49.45,n=-side,yaw=side===1?Math.PI:0;
    // Ground floor only. 4.8m deep, 11m wide; rear wall and side jambs.
    masonry.add(x,-.18,z,11.2,.36,5.1);
    masonry.add(x,1.55,z+side*2.34,11.2,3.1,.28);
    masonry.add(x-5.48,1.55,z,.26,3.1,4.75);
    masonry.add(x+5.48,1.55,z,.26,3.1,4.75);
    masonry.add(x,3.13,z,11.5,.26,5.30);
    const front=z+n*2.35;
    hardware.add(x,1.03,front,10.9,.83,.15,0,0x707b7a);
    dark.add(x-1.10,1.93,front,5.6,1.28,.14,0,0x243b42);
    // Glazing mullions, dimly lit office interior, roller shutter seams.
    for(let i=0;i<5;i++){
      const xx=x-3.35+i*1.14;
      steel.add(xx,1.94,front+n*.09,.055,1.28,.045,0,0x87938b);
      hardware.add(xx+.16,2.16,front+n*.04,.75,.66,.012,0,i===1?0x718382:0x53696c);
    }
    steel.add(x-1.1,2.61,front+n*.08,5.68,.065,.09,0,0x98a39e);
    lens.add(x-1.1,2.84,front+n*.13,2.1,.045,.21);
    face(scene,service,x-1.15,3.53,front+n*.15,yaw,4.2,1.15,.22);
    hardware.add(x+3.45,1.04,front,.72,2.08,.62,0,0x9fa6a1);
    dark.add(x+3.45,1.55,front+n*.32,.52,.52,.032,0,0x233d40);
    lens.add(x+3.45,1.50,front+n*.34,.41,.19,.015);
    face(scene,charge,x+3.45,2.43,front+n*.34,yaw,1.6,.6,.18);
    hardware.add(x+4.63,.93,front,.59,1.86,.34,0,0x993c36);
    face(scene,fire,x+4.63,1.47,front+n*.179,yaw,.50,.23,.06);
    for(let s=0;s<2;s++){
      steel.add(x+2.76+s*1.37,.54,front+n*.57,.13,1.08,.13,0,0xb7ac62);
      dark.add(x+2.76+s*1.37,.87,front+n*.57,.139,.11,.139,0,0x3c4744);
    }
    const l=new T.SpotLight(0xffd5a5,22,10,Math.PI*.31,.78,2);
    l.name="V5 parking / shielded service office pools";l.position.set(x-1.15,2.80,front+n*.08);
    l.target.position.set(x-1.15,.25,front+n*1.6);l.userData.nearOnly=true;scene.add(l,l.target);
  }

  // Distinct floor identifiers on the outside of parapets, large enough
  // to read across a real 15.6m lane. Nothing occupies a drivable space.
  for(let f=0;f<FLOOR_COUNT;f++){
    const y=f*FLOOR_H;
    for(const side of [-1,1])for(const x of [-60,-14,34,71]){
      const z=side*(GARAGE_D*.5+.52),yaw=side===1?Math.PI:0,n=-side;
      hardware.add(x,y+1.72,z,5.15,1.32,.21,0,0x465854);
      face(scene,wayfinding[f],x,y+1.72,z+n*.11,yaw,5.0,1.23,.14);
      hardware.add(x,y+1.031,z,5.38,.085,.20,0,FLOOR_COLORS[f]);
      // Downpipes attached outside the parapet and structural columns.
      if(f<2){
        rail.line([x-3.04,y+1.1,z+side*.05],[x-3.04,y+FLOOR_H-.36,z+side*.05],.074,.074,0x687d7a);
        for(const dh of [1.32,3.22,5.06])steel.add(x-3.04,y+dh,z+side*.05,.22,.07,.19,0,0x9baba2);
      }
    }
  }
  // Individually identifiable ceiling equipment, joints, suspended red
  // sprinkler feeds and junction boxes. A minimum hanging height of 4.30m
  // and ramp-hole clearance keep all objects outside the swept car volume.
  for(let f=0;f<2;f++){
    const y=f*FLOOR_H,ceiling=y+FLOOR_H-.32;
    for(const z of [-32,-8,14,32])for(let x=-78;x<80;x+=12){
      if(!hasCeiling(f,x,z,2.2,1.25))continue;
      const color=0xa9a89a;
      const yy=ceiling-.95;
      hardware.add(x,yy+.27,z,.38,.38,.33,0,0x8a9791);
      dark.add(x,yy+.24,z+.174,.26,.18,.018,0,0x4c5853);
      rail.line([x-.20,yy+.25,z],[x-1.5,yy+.25,z],.042,.042,color);
      rail.line([x-1.5,yy+.25,z],[x-1.5,ceiling-.04,z],.042,.042,color);
      rail.line([x+.20,yy+.25,z],[x+1.54,yy+.25,z],.042,.042,color);
      rail.line([x+1.54,yy+.25,z],[x+1.54,ceiling-.04,z],.042,.042,color);
      for(const dx of [-.90,.90])steel.add(x+dx,yy+.25,z,.075,.09,.13,0,0x65736c);
      // Individual red sprinkler head and its brass deflector.
      rail.line([x+.82,yy+.40,z+.57],[x+.82,yy+.03,z+.57],.026,.026,0x9b4541);
      rail.add(x+.82,yy+.017,z+.57,.065,.028,.065,0,0xc0a270);
      // Slim emergency luminaire at every third circuit; softly luminous,
      // not an oversized white bloom object.
      if(Math.round((x+78)/12)%3===f){
        hardware.add(x,ceiling-.22,z-.72,.52,.14,.26,0,0x6b7976);
        lens.add(x,ceiling-.307,z-.72,.37,.025,.17);
      }
    }
  }
  // Rooftop electrical service rooms sit on separate wall-side terraces.
  // Small vented machinery shed, intake fins, isolators and capped stacks.
  for(const [x,side] of [[25,-1],[-64,1]]){
    const y=(FLOOR_COUNT-1)*FLOOR_H,z=side*49.0,n=-side,yaw=side===1?Math.PI:0;
    masonry.add(x,y-.14,z,8.1,.28,5.3);
    masonry.add(x,y+1.48,z,7.8,2.95,4.98);
    steel.add(x,y+3.01,z,8.03,.22,5.20,0,0x627775);
    const front=z+n*2.50;
    dark.add(x-2.05,y+1.18,front,1.18,2.36,.06,0,0x495956);
    hardware.add(x-1.72,y+1.02,front+n*.05,.13,.08,.07,0,0xa7aaa0);
    face(scene,mech,x-1.75,y+2.49,front+n*.041,yaw,2.8,.71,.12);
    dark.add(x+1.64,y+1.42,front,3.6,1.3,.055,0,0x344442);
    for(let i=0;i<14;i++)steel.add(x+1.64,y+.85+i*.085,front+n*.046,3.50,.031,.07,0,0x7c8984);
    for(const dx of [-2.9,1.8]){
      rail.add(x+dx,y+3.53,z,.13,.85,.13,0,0x82928c);
      rail.add(x+dx,y+3.97,z,.21,.08,.21,0,0x687d79);
    }
  }
  // Paint-only accessible spaces and pedestrian strips. Bays use the same
  // row centres and dimensions as addParkingBays; only valid existing bays
  // receive the accessible symbol. Thin alpha artwork, no new collider.
  const accessible=document.createElement("canvas");accessible.width=256;accessible.height=256;
  const g=accessible.getContext("2d");
  g.fillStyle="#557a8e";g.fillRect(4,4,248,248);g.strokeStyle="#bdcbd0";g.lineWidth=20;
  g.beginPath();g.arc(131,144,61,Math.PI*.20,Math.PI*1.65);g.stroke();
  g.fillStyle="#bdcbd0";g.beginPath();g.arc(118,48,20,0,Math.PI*2);g.fill();
  g.lineJoin="round";g.lineCap="round";g.beginPath();g.moveTo(117,77);g.lineTo(129,133);g.lineTo(186,133);g.lineTo(211,188);g.stroke();
  g.beginPath();g.moveTo(127,99);g.lineTo(172,99);g.stroke();
  const walker=document.createElement("canvas");walker.width=256;walker.height=512;
  const wc=walker.getContext("2d");wc.fillStyle="#c1c3ac";wc.strokeStyle="#c1c3ac";wc.lineWidth=24;wc.lineCap="round";
  wc.beginPath();wc.arc(127,94,26,0,Math.PI*2);wc.fill();
  wc.beginPath();wc.moveTo(127,134);wc.lineTo(127,239);wc.moveTo(127,163);wc.lineTo(68,225);wc.moveTo(127,163);wc.lineTo(177,223);wc.moveTo(127,239);wc.lineTo(69,326);wc.moveTo(127,239);wc.lineTo(177,326);wc.stroke();
  wc.beginPath();wc.moveTo(127,382);wc.lineTo(61,449);wc.lineTo(127,423);wc.lineTo(192,449);wc.closePath();wc.fill();
  const runoff=document.createElement("canvas");runoff.width=512;runoff.height=256;
  const rc=runoff.getContext("2d");
  for(let i=0;i<38;i++){
    const x=35+rng()*442,y=22+rng()*208,r=12+rng()*47;
    const fade=rc.createRadialGradient(x,y,0,x,y,r);fade.addColorStop(0,"rgba(35,42,37,.16)");fade.addColorStop(1,"rgba(35,42,37,0)");
    rc.fillStyle=fade;rc.fillRect(x-r,y-r,r*2,r*2);
  }
  const decal=(c,name,opacity)=>batch(scene,new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({map:configureCanvasTexture(new T.CanvasTexture(c),1,1),roughness:.88,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),name);
  const wheelchair=decal(accessible,"blue accessible parking bay symbols",.82);
  const pedestrian=decal(walker,"pedestrian-only footpath stencils",.72);
  const water=decal(runoff,"localized roof drain water marks",.68);
  const flat=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2);
  const paint=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.86}),"pedestrian pathway and emergency hatch paint");
  function safeFloor(f,x,z,rx,rz){
    return !rampHolesForFloor(f).some(h=>x+rx>h.x0-.15&&x-rx<h.x1+.15&&z+rz>h.z0-.15&&z-rz<h.z1+.15);
  }
  for(let f=0;f<FLOOR_COUNT;f++){
    const y=f*FLOOR_H;
    // The thin painted walking margin at end walls is interrupted at holes.
    for(const side of [-1,1]){
      const x=side*88.9;
      for(let z=-42;z<42;z+=3.8){
        if(!safeFloor(f,x,z,.75,1.8))continue;
        paint.add(x-side*.62,y+.017,z,.07,.004,3.55,0,0xaab4a0);
        if(Math.round((z+42)/3.8)%3===0)pedestrian.add(x,y+.028,z,.49,1.0,1,flat);
      }
    }
    for(const side of [-1,1]){
      const facing=-side,zz=side*44.5,cz=zz+facing*2.35;
      let chosen=0;
      for(let x=-84;x<=84;x+=2.8){
        if(chosen>=3||Math.abs(x)>62||!safeFloor(f,x,cz,1.4,2.5))continue;
        if(columns.some(c=>Math.abs(c.x-x)<1.36+c.half&&Math.abs(c.z-cz)<2.46+c.half))continue;
        if(samples.some(s=>Math.abs(s.point.y-y)<1.6&&Math.hypot(Math.max(0,Math.abs(s.point.x-x)-1.25),Math.max(0,Math.abs(s.point.z-cz)-2.35))<ROAD_HALF+.62))continue;
        if(chosen>0&&Math.round((x+84)/2.8)%6!==0)continue;
        wheelchair.add(x,y+.024,cz+.38*facing,1.12,1.12,1,flat);
        for(const d of [-1,1])paint.add(x+d*1.16,y+.016,cz,.095,.005,3.7,0,0x6a8c9b);
        chosen++;
      }
      if(f===2)for(let x=-80;x<81;x+=7.8){
        const z=side*43.2;
        if(!safeFloor(f,x,z,1.9,.65))continue;
        water.add(x,y+.025,z,2.9,1.1,1,flat);
      }
    }
  }
  for(const b of [wheelchair,pedestrian,water,paint])b.flush();
  for(const b of [masonry,steel,rail,dark,lens,hardware])b.flush();
}
