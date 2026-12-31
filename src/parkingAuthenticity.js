import * as T from "three";
import { randomStream } from "./random.js";
import { FLOOR_H,FLOOR_COUNT,GARAGE_W,GARAGE_D,ROAD_HALF,rampHolesForFloor } from "./driftZone.js";
import { configureCanvasTexture } from "./materials.js";
import { registerUrbanMotion } from "./urbanMotion.js";

const UP=new T.Vector3(0,1,0);
function pack(scene,geo,mat,name,cast=false,transparent=false){
  const list=[],pivot=new T.Object3D(),colors=[];
  function put(x,y,z,w,h,d,yaw=0,tint=0xffffff){
    pivot.position.set(x,y,z);pivot.scale.set(w,h,d);
    if(typeof yaw==="number")pivot.rotation.set(0,yaw,0);
    else if(yaw.isEuler)pivot.rotation.copy(yaw);
    else pivot.quaternion.copy(yaw);
    pivot.updateMatrix();list.push(pivot.matrix.clone());colors.push(new T.Color(tint));
  }
  function link(a,b,w,d,tint=0xffffff){
    const dir=b.clone().sub(a),p=a.clone().lerp(b,.5);
    put(p.x,p.y,p.z,w,dir.length(),d,new T.Quaternion().setFromUnitVectors(UP,dir.normalize()),tint);
  }
  function commit(){
    if(!list.length){geo.dispose();mat.dispose();return;}
    const mesh=new T.InstancedMesh(geo,mat,list.length);
    list.forEach((v,i)=>{mesh.setMatrixAt(i,v);mesh.setColorAt(i,colors[i]);});
    mesh.receiveShadow=true;mesh.castShadow=cast;mesh.name=name;mesh.computeBoundingSphere();
    if(transparent)mesh.renderOrder=1;
    scene.add(mesh);return mesh;
  }
  return {put,link,commit};
}
function canvas(w,h,draw){
  const c=document.createElement("canvas");c.width=w;c.height=h;draw(c.getContext("2d"),w,h);
  return configureCanvasTexture(new T.CanvasTexture(c),1,1);
}
function face(scene,map,x,y,z,yaw,w,h,emission=.1){
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:emission,roughness:.65}));
  m.position.set(x,y,z);m.rotation.y=yaw;m.receiveShadow=true;m.name="garage original signage and control panel";scene.add(m);
}
function hole(f,x,z,rx=0,rz=0){
  return rampHolesForFloor(f).some(h=>x+rx>h.x0-.12&&x-rx<h.x1+.12&&z+rz>h.z0-.12&&z-rz<h.z1+.12);
}
function stainMap(style){
  return canvas(256,256,(g,w,h)=>{
    const rand=randomStream(414+style*82);
    for(let i=0;i<78;i++){
      const a=rand()*Math.PI*2,r=Math.sqrt(rand())*95;
      const x=128+Math.cos(a)*r*(style===1?.43:1),y=128+Math.sin(a)*r;
      const size=(style===1?10:17)+rand()*36;
      const grad=g.createRadialGradient(x,y,0,x,y,size);
      grad.addColorStop(0,style===0?"rgba(35,30,24,.22)":style===1?"rgba(22,25,24,.30)":"rgba(63,66,55,.18)");
      grad.addColorStop(.52,style===1?"rgba(23,24,24,.09)":"rgba(39,36,28,.06)");
      grad.addColorStop(1,"rgba(29,28,25,0)");
      g.fillStyle=grad;g.fillRect(x-size,y-size,size*2,size*2);
    }
    for(let i=0;i<350;i++){
      const x=rand()*256,y=rand()*256;
      if(Math.hypot(x-128,y-128)>105)continue;
      g.fillStyle="rgba(25,27,25,"+rand()*.1+")";g.fillRect(x,y,rand()*1.8+1,rand()*3+1);
    }
  });
}
function rubberMap(){
  return canvas(128,512,(g,w,h)=>{
    const rand=randomStream(551);
    for(let k=0;k<32;k++){
      const x=15+rand()*96;
      for(let y=0;y<512;y+=3){
        const edge=Math.sin(Math.PI*y/512);
        g.fillStyle="rgba(31,32,31,"+(rand()*.11+.11)*edge+")";
        g.fillRect(x+Math.sin(y*.025+k)*2,y,1.5+rand()*3,4+rand()*8);
      }
    }
  });
}
function hazardMap(){
  return canvas(256,256,(g,w,h)=>{
    g.fillStyle="#be9a43";g.fillRect(0,0,w,h);
    g.strokeStyle="#30312a";g.lineWidth=44;
    for(let x=-256;x<390;x+=78){g.beginPath();g.moveTo(x,256);g.lineTo(x+256,0);g.stroke();}
    const rand=randomStream(435);
    for(let i=0;i<1600;i++){g.fillStyle=rand()<.52?"#27292135":"#c6c2a429";g.fillRect(rand()*256,rand()*256,rand()*3+1,rand()*2+1);}
  });
}
function vendingMap(){
  return canvas(512,1024,(g,w,h)=>{
    const r=randomStream(781);
    g.fillStyle="#d8dfe0";g.fillRect(0,0,w,h);
    g.fillStyle="#13384d";g.fillRect(0,0,w,91);
    g.fillStyle="#eef5ee";g.font='bold 40px "Noto Sans CJK JP","Yu Gothic",Arial';g.textAlign="center";g.fillText("冷たい飲み物",256,52);
    g.font="bold 19px Arial";g.fillText("FRESH DRINKS • 24H",256,79);
    g.fillStyle="#2b3030";g.fillRect(26,118,460,478);
    g.fillStyle="#dae7e8";g.fillRect(34,126,444,461);
    const bottleColors=["#9c644a","#4a9872","#e4d27c","#92a9c1","#c9b394","#a87754","#d6dcda"];
    for(let row=0;row<3;row++){
      const y=141+row*147;
      g.fillStyle="#34444a";g.fillRect(39,y+98,434,8);
      for(let i=0;i<8;i++){
        const x=48+i*53,col=bottleColors[Math.floor(r()*bottleColors.length)];
        g.fillStyle=col;g.fillRect(x,y+21,34,72);g.fillRect(x+7,y+6,20,18);
        g.fillStyle="#eeefdc";g.fillRect(x+3,y+40,28,24);g.fillStyle="#304755";g.font="bold 12px Arial";g.fillText(["TEA","SODA","水","COFFEE"][i%4],x+17,y+57);
        g.fillStyle="#35525b";g.fillRect(x+4,y+111,27,17);g.fillStyle="#e1e9d8";g.font="12px Arial";g.fillText("¥"+(110+10*(i%4)),x+17,y+123);
      }
    }
    g.fillStyle="#4a5458";g.fillRect(348,625,116,151);
    g.fillStyle="#1e3c36";g.fillRect(362,642,84,38);g.fillStyle="#d9e795";g.font="bold 19px Arial";g.fillText("¥000",404,668);
    g.fillStyle="#151f24";g.fillRect(391,697,54,10);g.fillRect(373,724,13,35);
    g.fillStyle="#333b40";g.fillRect(38,657,246,79);g.fillStyle="#0d1318";g.fillRect(51,668,219,57);
    g.fillStyle="#2b3f4a";g.fillRect(27,851,458,101);
    g.fillStyle="#afc7c7";g.font='bold 27px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("自動販売機",256,902);
    g.fillStyle="#606b6c";g.fillRect(0,1008,512,16);
  });
}
function paymentMap(){
  return canvas(256,512,(g,w,h)=>{
    g.fillStyle="#d1d2c5";g.fillRect(0,0,w,h);g.fillStyle="#245761";g.fillRect(0,0,w,78);
    g.textAlign="center";g.fillStyle="#f2f4e3";g.font='bold 39px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("精算機",128,42);
    g.font="bold 15px Arial";g.fillText("PARKING PAYMENT",128,63);
    g.fillStyle="#252d32";g.fillRect(26,108,204,117);
    g.fillStyle="#40554a";g.fillRect(39,125,179,73);g.fillStyle="#b6dab3";g.font="bold 25px Arial";g.fillText("P  ¥000",128,159);
    g.font="14px Arial";g.fillText("TICKET / CARD",128,182);
    g.fillStyle="#32383b";g.fillRect(32,251,116,14);
    for(let i=0;i<12;i++){g.fillStyle="#5a6260";g.fillRect(157+i%3*19,248+Math.floor(i/3)*21,17,18);}
    g.fillStyle="#2d3334";g.fillRect(35,334,184,62);g.fillStyle="#101816";g.fillRect(45,347,163,36);
    g.fillStyle="#52685f";g.fillRect(32,425,191,55);
    g.fillStyle="#f0eddd";g.font='bold 20px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("駐車券",128,457);
  });
}
function emergencyMap(){
  return canvas(512,192,(g,w,h)=>{
    g.fillStyle="#155640";g.fillRect(0,0,w,h);g.strokeStyle="#d9e6d9";g.lineWidth=6;g.strokeRect(7,7,498,178);
    g.fillStyle="#e9f2d9";g.fillRect(46,27,76,138);g.fillStyle="#165842";g.fillRect(56,39,55,115);
    g.fillStyle="#e9f2d9";g.beginPath();g.arc(147,50,16,0,Math.PI*2);g.fill();
    g.lineWidth=14;g.strokeStyle="#e9f2d9";g.beginPath();g.moveTo(143,71);g.lineTo(129,108);g.lineTo(156,139);g.moveTo(130,105);g.lineTo(108,150);g.moveTo(134,81);g.lineTo(171,96);g.stroke();
    g.textAlign="center";g.font='bold 46px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("非常口",322,79);g.font="bold 30px Arial";g.fillText("EXIT   →",322,126);
  });
}
function facilityMap(){
  return canvas(768,192,(g,w,h)=>{
    g.fillStyle="#24404c";g.fillRect(0,0,w,h);g.fillStyle="#e5eeec";g.fillRect(20,25,136,142);
    g.fillStyle="#24404c";g.font="bold 112px Arial";g.textAlign="center";g.fillText("P",88,136);
    g.fillStyle="#e9eeeb";g.textAlign="left";g.font='bold 69px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("駐車場",180,95);
    g.font="bold 32px Arial";g.fillText("PUBLIC PARKING   24H",180,151);
  });
}
function sealedCrackMap(){
  return canvas(512,256,(g,w,h)=>{
    const rand=randomStream(2081);
    // A real localized sealed joint repair, not a repeating massive crack
    // pattern on the entire floor. Alpha fades near both ends.
    const grad=g.createLinearGradient(0,0,w,0);
    grad.addColorStop(0,"#34353000");grad.addColorStop(.14,"#3435309c");
    grad.addColorStop(.84,"#343530a8");grad.addColorStop(1,"#34353000");
    g.strokeStyle=grad;g.lineWidth=2.7;g.lineJoin="round";
    let x=0,y=128;
    const points=[];
    g.beginPath();g.moveTo(x,y);
    while(x<w){x+=8+rand()*19;y=Math.max(52,Math.min(204,y+(rand()-.5)*18));g.lineTo(x,y);points.push([x,y]);}
    g.stroke();
    g.strokeStyle="#373a3282";g.lineWidth=1.35;
    for(let i=3;i<points.length-2;i+=5){
      const [x,y]=points[i],side=i%2?1:-1;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+14,y+side*15);g.lineTo(x+31,y+side*(28+rand()*20));g.stroke();
    }
  });
}
function slowPanel(){
  return canvas(256,256,(g,w,h)=>{
    g.fillStyle="#c1a14c";g.fillRect(0,0,w,h);g.strokeStyle="#302e24";g.lineWidth=7;g.strokeRect(7,7,w-14,h-14);
    g.fillStyle="#2e302a";g.textAlign="center";g.textBaseline="middle";
    g.font='bold 80px "Noto Sans CJK JP","Yu Gothic",Arial';g.fillText("徐行",128,92);
    g.font="bold 35px Arial";g.fillText("SLOW",128,187);
  });
}
function softMaterial(map,opacity=.74){
  return new T.MeshStandardMaterial({map,transparent:true,opacity,depthWrite:false,roughness:.90,metalness:0,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
}

export function addParkingAuthenticity(scene,samples,columns,sets){
  const rand=randomStream(7309);
  const concrete=pack(scene,new T.BoxGeometry(1,1,1),sets.material(0xa6a7a0),"service landings, curb caps and rooftop plant plinths",true);
  const steel=pack(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.67,metalness:.32}),"service cabinets and duct panels",true);
  const rubber=pack(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.86}),"cabinet gaskets and protection plates");
  const bright=pack(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0xffffff,emissive:0xe9bf7a,emissiveIntensity:.75,roughness:.42}),"warm service canopy fixtures");
  const pipe=pack(scene,new T.CylinderGeometry(1,1,1,10),new T.MeshStandardMaterial({roughness:.61,metalness:.3}),"service piping and rooftop cages");
  const circular=pack(scene,new T.CylinderGeometry(1,1,1,24),new T.MeshStandardMaterial({roughness:.6,metalness:.43}),"HVAC fan housings");
  const paint=pack(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.8}),"paint-only maintenance and pedestrian markings");
  const dirt=[0,1,2].map((s)=>pack(scene,new T.PlaneGeometry(1,1),softMaterial(stainMap(s),s===1?.63:.53),"localized garage stains "+s,false,true));
  const streak=pack(scene,new T.PlaneGeometry(1,1),softMaterial(rubberMap(),.70),"worn rubber on flat corners",false,true);
  const cracks=pack(scene,new T.PlaneGeometry(1,1),softMaterial(sealedCrackMap(),.67),"localized slab crack sealant repairs",false,true);
  const mirrorLens=pack(scene,new T.SphereGeometry(1,24,12,0,Math.PI*2,0,Math.PI/2).rotateX(Math.PI/2),
    new T.MeshPhysicalMaterial({color:0xc2cbcd,metalness:.96,roughness:.13,clearcoat:.37,envMapIntensity:.85}),"parking convex safety mirrors");
  const mirrorRim=pack(scene,new T.TorusGeometry(1,.064,6,38),
    new T.MeshStandardMaterial({color:0xe98e35,roughness:.73,metalness:.13}),"orange safety mirror housings");
  const slow=slowPanel();
  // Identical reflective strips on the pillars share one draw per deck.
  const hazard=hazardMap();
  const strips=Array.from({length:FLOOR_COUNT},()=>pack(scene,new T.PlaneGeometry(1,1),
    new T.MeshStandardMaterial({map:hazard,roughness:.65}),"Pillar hazard strips"));
  const vending=vendingMap(), payment=paymentMap(), exit=emergencyMap(), facility=facilityMap();
  const top=(FLOOR_COUNT-1)*FLOOR_H;
  const fanBlades=[],fanGeometry=new T.BoxGeometry(1,1,1),fanMaterial=new T.MeshStandardMaterial({color:0x788783,metalness:.34,roughness:.57});
  function stain(kind,x,y,z,w,h,turn=0){
    dirt[kind].put(x,y,z,w,h,1,new T.Euler(-Math.PI/2,0,turn));
  }
  function utility(x,y,side,variant){
    const z=side*(GARAGE_D*.5+1.5),yaw=side>0?Math.PI:0,n=-side;
    // Landings and entire machines are physically BEHIND the existing wall.
    // Nearest face lies outside |z| 46.0; driving stops well inside that.
    concrete.put(x,y+.13,z,7.65,.26,3.0);
    concrete.put(x,y+1.55,z+side*1.29,7.65,3.1,.38);
    steel.put(x,y+3.1,z+.13*side,7.95,.22,3.3,0,0x697778);
    for(const dx of [-3.6,3.6])steel.put(x+dx,y+1.62,z+.04*side,.19,3.05,.17,0,0x687578);
    // bright vending machine, realistic beverage face plus ticket/payment terminal.
    const vx=x-1.6,pz=z+side*.22;
    steel.put(vx,y+1.19,pz,1.19,2.38,.83,0,0xaab3b4);
    rubber.put(vx,y+.12,pz,1.22,.21,.87,0,0x303b40);
    face(scene,vending,vx,y+1.21,pz+n*.423,yaw,1.12,2.28,.6);
    steel.put(x+.05,y+.94,pz,.70,1.88,.51,0,0xd4d5c7);
    face(scene,payment,x+.05,y+.96,pz+n*.261,yaw,.63,1.81,.18);
    steel.put(x+1.14,y+1.19,pz,1.05,2.12,.46,0,0x718282);
    for(let dy=.63;dy<1.6;dy+=.11)rubber.put(x+1.14,y+dy,pz+n*.24,.80,.028,.026,0,0x263936);
    steel.put(x+2.18,y+1.0,pz,.46,1.41,.42,0,0xa62e2e);
    rubber.put(x+2.18,y+1.24,pz+n*.22,.25,.38,.025,0,0x541e1e);
    steel.put(x+2.18,y+1.44,pz+n*.23,.08,.08,.06,0,0xe6d7bf);
    face(scene,exit,x+2.2,y+2.45,pz+n*.25,yaw,1.18,.44,.55);
    face(scene,facility,x-.55,y+2.61,z+n*.78,yaw,3.6,.89,.23);
    for(const dx of [-2.30,1.62]){
      bright.put(x+dx,y+2.95,z+n*.76,.82,.055,.21);
      // One localized warm spill (shielded) per service landing; no upward bloom.
      if(dx===-2.30&&variant!==2){
        const l=new T.SpotLight(0xffc28a,24,16,Math.PI*.32,.8,2);
        l.position.set(x+dx,y+2.88,z+n*.66);
        l.target.position.set(x+dx,y+.25,z+n*1.9);l.userData.nearOnly=true;scene.add(l,l.target);
      }
    }
  }
  utility(-29,0,-1,0);utility(43,0,1,2);utility(24,FLOOR_H,1,1);utility(-64,FLOOR_H,-1,2);utility(-30,top,-1,0);utility(41,top,1,2);

  // Japanese convex mirrors and slow placards at ramp-side wall corners.
  // Mounts and lenses remain entirely outside the original perimeter wall
  // (their faces are more than two metres above a parked car).
  function safetyMirror(x,z,f,nx,nz){
    const y=f*FLOOR_H,angle=Math.atan2(nx,nz),pos=new T.Vector3(x,y+2.68,z);
    const rear=pos.clone().addScaledVector(new T.Vector3(nx,0,nz),-.30);
    pipe.link(new T.Vector3(rear.x,y+.12,rear.z),rear,.065,.065,0xe29b50);
    pipe.link(rear,pos,.047,.047,0x69716c);
    mirrorLens.put(x,y+2.68,z,.44,.38,.105,angle);
    mirrorRim.put(x,y+2.68,z,.44,.38,.43,angle);
    face(scene,slow,x,y+1.79,z,angle,.48,.48,.015);
  }
  safetyMirror(GARAGE_W*.5+.43,-21,0,-.89,-.46);
  safetyMirror(-GARAGE_W*.5-.43,21,1,.89,.46);
  safetyMirror(GARAGE_W*.5+.43,10,1,-.97,-.24);
  safetyMirror(GARAGE_W*.5+.43,-26,2,-.89,-.46);
  safetyMirror(-GARAGE_W*.5-.43,-30,2,.89,.46);

  for(let f=0;f<FLOOR_COUNT;f++){
    const y=f*FLOOR_H;
    // Dark narrow runoff below expansion seams and along existing parapets.
    for(const side of [-1,1]){
      const z=side*(GARAGE_D*.5-.55);
      for(let x=-84;x<85;x+=4.4){
        if(!hole(f,x,z,2.03,.22))stain(2,x,y+.030,z,2.1+rand()*1.3,.54+rand()*.42,0);
        // Drip lines and contrasting coping cap are attached to the wall.
        concrete.put(x,y+1.056,side*GARAGE_D*.5,4.37,.06,.47);
        if((x+84)%13<4.4)steel.put(x,y+.92,side*(GARAGE_D*.5-.217),.08,.24,.012,0,0x505751);
      }
    }
    // A few sealed repairs at aged slab edges and parking access points.
    for(let i=0;i<18;i++){
      const side=i%2?1:-1;
      const x=-76+i*8.3+(rand()-.5)*4.5;
      const z=side*(GARAGE_D*.5-3.8-rand()*3.4);
      const width=1.85+rand()*1.7,height=.65+rand()*.65;
      if(hole(f,x,z,width*.6,height*.8))continue;
      if(samples.some(s=>Math.abs(s.point.y-y)<.3&&Math.hypot(s.point.x-x,s.point.z-z)<ROAD_HALF+.9))continue;
      cracks.put(x,y+.026,z,width,height,1,new T.Euler(-Math.PI/2,0,(rand()-.5)*1.25));
    }
    // Wear around pillar protection, all signs stay flush to physical collider.
    columns.forEach(({x,z,half},i)=>{
      if(hole(f,x,z,.95,.95))return;
      stain(0,x,y+.033,z,2.7,2.7,rand()*Math.PI);
      const side=i%2?1:-1;
      strips[f].put(x,y+.72,z+side*(half+.014),half*1.9,.78,1,side>0?0:Math.PI);
      strips[f].put(x+side*(half+.014),y+.72,z,half*1.9,.78,1,side>0?Math.PI/2:-Math.PI/2);
      // Layer of scuffed rubber corner trim, still at the original wall face.
      for(const sign of [-1,1])rubber.put(x+sign*(half-.023),y+.36,z+side*(half+.006),.035,.69,.012,0,0x3c3d36);
    });
    // Irregular empty-bay engine drips, only where a floor actually exists.
    for(let i=0;i<94;i++){
      const x=(rand()-.5)*(GARAGE_W-7),z=(rand()-.5)*(GARAGE_D-7);
      if(hole(f,x,z,1.12,1.12))continue;
      const away=samples.every(s=>Math.abs(s.point.y-y)>.4||Math.hypot(s.point.x-x,s.point.z-z)>ROAD_HALF+1.5);
      if(away&&rand()<.84)stain(i%2,x,y+.023,z,.86+rand()*1.7,1.15+rand()*2.2,rand()*Math.PI*2);
    }
    // Raised slab edges sills and localized duct runs over lower floors,
    // cut back around every physical ramp opening.
    if(f<FLOOR_COUNT-1){
      const ceil=(f+1)*FLOOR_H-.32;
      for(const x of [-42,18,42])for(let z=-36;z<=36;z+=7.5){
        if(hole(f+1,x,z,.86,3.9))continue;
        steel.put(x,ceil-.54,z,1.18,.44,7.48,0,0x858f92);
        for(const t of [-3.58,3.58])steel.put(x,ceil-.53,z+t,1.23,.48,.08,0,0x646e6a);
        for(const side of [-1,1])steel.put(x+side*.65,ceil-.27,z,.045,.58,.045,0,0x777e7a);
        if(Math.floor((z+36)/7.5)%2===0){
          rubber.put(x,ceil-.78,z,1.13,.028,.95,0,0x333e41);
          for(let j=0;j<7;j++)steel.put(x,ceil-.799,z-.39+j*.13,1.06,.025,.048,0,0x7d8b8b);
        }
      }
      // Emergency lights on soffits at service landings and visible exits.
      face(scene,exit,-35,y+4.4,-42,0,1.38,.5,.5);
      face(scene,exit,27,y+4.4,42,Math.PI,1.38,.5,.5);
    }
    // Traffic paint stripes for the walkway behind the parking stalls, entirely flat.
    for(const side of [-1,1]){
      const z=side*(GARAGE_D*.5-1.36);
      for(let x=-84;x<85;x+=5.2){
        if(!hole(f,x,z,2.5,.15))paint.put(x,y+.024,z,4.6,.008,.072,0,0xb7b296);
      }
    }
  }
  // Patchy tire marks on actual flat corner arcs, long enough to read as
  // use by cars rather than generic cloudy concrete. Zero ramp protrusions.
  for(let i=2;i<samples.length-3;i+=4){
    const a=samples[i-2],s=samples[i],b=samples[i+2];
    const y=FLOOR_H*Math.round(s.point.y/FLOOR_H);
    if(Math.abs(s.point.y-y)>.035||Math.abs(a.point.y-y)>.04||Math.abs(b.point.y-y)>.04)continue;
    const turn=a.tangent.x*b.tangent.z-a.tangent.z*b.tangent.x;
    if(Math.abs(turn)<.09||rand()<.33)continue;
    const yaw=Math.atan2(s.tangent.x,s.tangent.z),length=2.3+rand()*3.2;
    const drift=(rand()-.5)*2.5;
    for(const side of [-1,1]){
      const p=s.point.clone().addScaledVector(s.normal,drift+side*.90);
      if(hole(Math.round(y/FLOOR_H),p.x,p.z,.8,length*.55))continue;
      streak.put(p.x,y+.048,p.z,.27+rand()*.08,length,1,new T.Euler(-Math.PI/2,0,yaw+turn*.2));
    }
  }
  // Rooftop plant sits on exterior service terraces, not playable concrete.
  // Refrigeration/machine units have grilles, guards, piping and raised fans.
  for(const [x,side] of [[-45,-1],[51,-1],[-35,1],[73,1]]){
    const z=side*(GARAGE_D*.5+2.15),n=-side;
    concrete.put(x,top+.23,z,10.6,.46,3.7);
    for(const dx of [-3.0,0,3.0]){
      steel.put(x+dx,top+1.39,z,2.72,1.9,1.92,0,0xb9c0bd);
      rubber.put(x+dx,top+1.14,z+n*.98,2.38,1.12,.055,0,0x333e3e);
      for(let j=0;j<13;j++)steel.put(x+dx,top+.69+j*.078,z+n*1.02,2.34,.028,.052,0,0x8c9996);
      circular.put(x+dx,top+2.37,z,.71,.10,.71,0,0x394244);
      circular.put(x+dx,top+2.43,z,.15,.07,.15,0,0x7e8a88);
      for(let k=0;k<7;k++){
        const a=k*Math.PI*2/7;
        fanBlades.push({x:x+dx,y:top+2.43,z,a});
      }
      pipe.link(new T.Vector3(x+dx+1.16,top+.88,z),new T.Vector3(x+dx+1.16,top+.46,z+side*1.28),.08,.08,0x8b9b99);
    }
    for(let k=-5;k<=5;k+=2.0){
      pipe.put(x+k,top+1.1,z+n*1.7,.045,1.8,.045,0,0x7f9192);
      pipe.put(x+k,top+1.1,z+side*1.7,.045,1.8,.045,0,0x7f9192);
    }
    for(const side2 of [-1,1]){
      pipe.link(new T.Vector3(x-5,top+1.9,z+side2*1.7),new T.Vector3(x+5,top+1.9,z+side2*1.7),.045,.045,0x7f9192);
      pipe.link(new T.Vector3(x-5,top+.95,z+side2*1.7),new T.Vector3(x+5,top+.95,z+side2*1.7),.038,.038,0x7f9192);
    }
  }
  // Adjacent city service streets below the open parking edges.
  for(const side of [-1,1]){
    const z=side*66;
    concrete.put(0,-.39,z,240,.12,12.8);
    rubber.put(0,-.318,z,238,.028,8.35,0,0x252c31);
    for(let x=-116;x<=116;x+=7.6)paint.put(x,-.295,z,3.45,.008,.115,0,0xb6b8ad);
    for(const d of [-1,1])concrete.put(0,-.23,z+d*5.1,240,.22,1.81);
    for(let x=-112;x<=112;x+=17.5){
      const sx=x+(side===1?3:0),sz=z+side*5;
      const p=new T.Vector3(sx,-.12,sz),q=new T.Vector3(sx,4.8,sz);
      pipe.link(p,q,.072,.072,0x7c8889);pipe.link(q,new T.Vector3(sx,4.8,sz-side*1.6),.04,.04,0x7c8889);
      steel.put(sx,4.8,sz-side*1.48,.29,.12,.58,0,0x778383);
      bright.put(sx,4.72,sz-side*1.48,.23,.04,.48);
    }
  }
  for(const b of [concrete,steel,rubber,bright,pipe,circular,paint,...dirt,...strips,streak,cracks,mirrorLens,mirrorRim])b.commit();
  if(fanBlades.length){
    const mesh=new T.InstancedMesh(fanGeometry,fanMaterial,fanBlades.length),d=new T.Object3D();
    mesh.name="Parking V6 · working roof ventilation fans";mesh.frustumCulled=false;scene.add(mesh);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    registerUrbanMotion(scene,mesh,t=>{
      fanBlades.forEach((v,i)=>{
        const angle=v.a+t*(4.4+Math.floor(i/7)%3*.48);
        d.position.set(v.x+Math.sin(angle)*.33,v.y,v.z+Math.cos(angle)*.33);
        d.rotation.set(0,angle,0);d.scale.set(.17,.025,.68);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
      });
      mesh.instanceMatrix.needsUpdate=true;
    });
  }
}
