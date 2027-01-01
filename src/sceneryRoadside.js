import {cullStaticInstances} from "./staticVisibility.js";
import { applyTougePbr, stratifiedRockGeometry } from "./tougeTextures.js";
import * as T from "three";
import { randomStream } from "./random.js";
import { makeRockMaps } from "./materials.js";

const UP = new T.Vector3(0, 1, 0);

// Batches keep the cost of hundreds of tiny road fittings independent of their count.
function batch(scene, geometry, material, name, shadow = false, reflectionDistance=0) {
  const transforms = [], tints = [], obj = new T.Object3D();
  function add(position, size, rotation = 0, tint = 0xffffff) {
    obj.position.copy(position);
    obj.scale.set(...size);
    if (typeof rotation === 'number') obj.rotation.set(0, rotation, 0);
    else if (rotation.isQuaternion) obj.quaternion.copy(rotation);
    else obj.rotation.copy(rotation);
    obj.updateMatrix();
    transforms.push(obj.matrix.clone());
    tints.push(new T.Color(tint));
  }
  function link(a,b,r=1,tint=0xffffff) {
    const d = b.clone().sub(a);
    add(a.clone().lerp(b,.5),[r,d.length(),r],new T.Quaternion().setFromUnitVectors(UP,d.normalize()),tint);
  }
  function build() {
    if (!transforms.length) { geometry.dispose(); return; }
    const mesh = new T.InstancedMesh(geometry,material,transforms.length);
    transforms.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,tints[i]);});
    mesh.name=name; mesh.castShadow=shadow; mesh.receiveShadow=true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
    cullStaticInstances(scene,mesh,{reflectionDistance,separateCasters:shadow,cell:shadow?9:18});
  }
  return { add, link, build };
}

function boardTexture(label, sub, style) {
  const c = document.createElement('canvas');
  c.width=512;c.height=256;
  const g=c.getContext('2d');
  const green=style==='green', warning=style==='warning';
  g.fillStyle=green?'#163829':warning?'#e4ad27':'#174d83';
  g.fillRect(0,0,512,256);
  g.strokeStyle=warning?'#392c16':'#ece9da';g.lineWidth=7;
  g.strokeRect(13,13,486,230);
  g.fillStyle=warning?'#211e13':'#f5f4e3';
  g.textAlign='center';g.textBaseline='middle';
  g.font='bold 63px "Noto Sans CJK JP","Noto Sans",sans-serif';
  g.fillText(label,256,89,455);
  g.font='bold 27px "Noto Sans",sans-serif';
  g.fillText(sub,256,181,450);
  // Very slight grime and faded edges, only where the sign isn't lettered.
  const rand=randomStream(781);
  for(let i=0;i<2000;i++){
    g.fillStyle=rand()<.5?'#131a2317':'#ffffff09';
    g.fillRect(rand()*512,rand()*256,2+rand()*5,1+rand()*2);
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
  return tex;
}

function trafficSignTexture(kind) {
  const c=document.createElement("canvas");
  c.width=c.height=256;
  const g=c.getContext("2d");
  g.lineJoin="round";g.lineCap="round";
  if(kind==="40"){
    g.fillStyle="#edeae0";g.beginPath();g.arc(128,128,119,0,Math.PI*2);g.fill();
    g.strokeStyle="#b72929";g.lineWidth=28;g.beginPath();g.arc(128,128,102,0,Math.PI*2);g.stroke();
    g.font='900 110px Arial,sans-serif';g.textAlign="center";g.textBaseline="middle";
    g.fillStyle="#1a416b";g.fillText("40",128,135);
  }else{
    g.fillStyle="#e9b625";g.strokeStyle="#211c13";g.lineWidth=9;
    g.beginPath();g.moveTo(128,8);g.lineTo(248,128);g.lineTo(128,248);g.lineTo(8,128);g.closePath();g.fill();g.stroke();
    g.fillStyle="#241e17";g.strokeStyle="#241e17";
    if(kind==="curve"){
      g.lineWidth=24;g.beginPath();g.moveTo(94,189);g.lineTo(94,134);g.quadraticCurveTo(94,79,158,79);g.stroke();
      g.beginPath();g.moveTo(140,46);g.lineTo(190,79);g.lineTo(140,114);g.closePath();g.fill();
    }else{
      g.beginPath();g.moveTo(66,128);g.lineTo(90,65);g.lineTo(108,105);g.lineTo(125,123);g.lineTo(118,181);g.lineTo(61,181);g.closePath();g.fill();
      for(const [x,y,r] of [[151,97,11],[164,129,15],[186,158,10],[159,177,7]]){
        g.beginPath();for(let i=0;i<5;i++){const a=i/5*Math.PI*2;g.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);}g.closePath();g.fill();
      }
    }
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}

export function addSceneryRoadside(scene, samples, half, terrain) {
  const rand = randomStream(22901);
  const roadAt=(s,side,offset)=>s.point.clone().addScaledVector(s.normal,side*(half+offset));
  const excluded=(p,margin=0)=>terrain.visualExclusions?.some(site=>Math.hypot(p.x-site.x,p.z-site.z)<site.radius+margin);
  const stoneMat=new T.MeshStandardMaterial({roughness:.87,map:makeRockMaps()});
  applyTougePbr(stoneMat,"rock",1.3);
  const stoneTypes=[2.6,7.4,11.3].map((seed,i)=>batch(scene,stratifiedRockGeometry(seed),stoneMat,`Weathered stratified schist ${i}`,true));
  let stoneIndex=0;
  const stone={add(...args){stoneTypes[stoneIndex++%stoneTypes.length].add(...args)},build(){stoneTypes.forEach(b=>b.build());}};
  const pebbles=batch(scene,stratifiedRockGeometry(19.2,8),new T.MeshStandardMaterial({color:0xb1a99a,roughness:.87}),'Loose gravel behind guardrail',false,14);
  const concrete=batch(scene,new T.CylinderGeometry(.68,1,1,10),
    new T.MeshStandardMaterial({color:0xb1b1a1,roughness:.95}),'concrete utility poles',true);
  const steel=batch(scene,new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:0x9a9b91,roughness:.74,metalness:.25}),'utility brackets and hardware',false);
  const cable=batch(scene,new T.CylinderGeometry(1,1,1,5),
    new T.MeshStandardMaterial({color:0x26282a,roughness:.87}),'overhead catenary cables',false);
  const ceramic=batch(scene,new T.CylinderGeometry(1,1,1,10),
    new T.MeshStandardMaterial({color:0x545e53,roughness:.42}),'porcelain insulators',false);
  const metal=batch(scene,new T.CylinderGeometry(1,1,1,10),
    new T.MeshStandardMaterial({color:0xb1b0a7,metalness:.45,roughness:.43}),'rail fasteners',false,14);
  const reflect=batch(scene,new T.BoxGeometry(1,1,1),
    new T.MeshStandardMaterial({color:0xffe6ba,emissive:0xa26b21,emissiveIntensity:.23,roughness:.4}),'roadside delineators',false);

  // Sandstone and exposed rock appear in pockets, not on a fixed cadence.
  for(let i=0;i<samples.length;i++){
    const s=samples[i];
    for(const side of [-1,1]){
      const pocket=Math.sin(i*.071+side*2)+Math.sin(i*.18+1);
      if(pocket<.18||rand()<.52) continue;
      const p=roadAt(s,side,3.8+rand()*8.5);
      if(terrain.nearest(p.x,p.z).dist<half+2.7||excluded(p,1.1))continue;
      p.y=terrain.height(p.x,p.z)-.11;
      const a=.5+Math.pow(rand(),2.3)*2.9;
      stone.add(p,[a*(.8+rand()),a*(.6+rand()*.8),a*(.7+rand()*.6)],
        new T.Euler(rand()*.35,rand()*Math.PI,rand()*.36),new T.Color().setRGB(.80+rand()*.18,.83+rand()*.15,.78+rand()*.15));
      if(terrain.inward(p.x,p.z)>.22 && a>1.3){
        for(let j=0;j<3;j++){const q=p.clone().add(new T.Vector3((rand()-.5)*a*2.6,0,(rand()-.5)*a*2.6));if(terrain.nearest(q.x,q.z).dist<half+2.7||excluded(q,.4))continue; q.y=terrain.height(q.x,q.z)-.04;const k=a*(.20+rand()*.48);stone.add(q,[k*1.3,k*.6,k],new T.Euler(.12,rand()*Math.PI,.17),0xb7b9ac);}
      }
    }
  }

  // Slope wash leaves individual fragments along the outer gravel seam. Use
  // a very low-cost mesh separately, never scatter any obstacle in the lane.
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i];
    for(const side of [-1,1]){
      for(let j=0;j<4;j++){
        const q=roadAt(s,side,1.72+rand()*.65).addScaledVector(s.tangent,(rand()-.5)*2.65);
        const near=terrain.nearest(q.x,q.z);if(near.dist<half+1.55)continue;
        const offset=near.dist-half;
        q.y=offset<2.1?near.y+T.MathUtils.lerp(-.15,-.35,T.MathUtils.smoothstep(offset,1.72,2.1)):terrain.height(q.x,q.z);
        const a=.024+Math.pow(rand(),2)*.12;
        pebbles.add(q,[a*(1+rand()*.8),a*.55,a*(.8+rand()*.6)],new T.Euler(rand()*.7,rand()*Math.PI,rand()*.6),new T.Color([0x9a9585,0x6d716d,0xc0ad98,0x635e51][Math.floor(rand()*4)]));
      }
    }
  }
  // Fallen leaves collect in narrow sheltered strips behind the rail.
  // Four folded blades per instance; positions follow actual shoulder lip
  // height, entirely outside the driveable surface and drainage covers.
  const leafGeo=new T.BufferGeometry();const lp=[],lc=[];
  for(let j=0;j<4;j++){
    const x=(j%2-.5)*.11,z=(Math.floor(j/2)-.5)*.13,a=.35+j*1.72;
    const q=(u,v,h=0)=>[x+Math.cos(a)*u-Math.sin(a)*v,h,z+Math.sin(a)*u+Math.cos(a)*v];
    const base=q(-.045,0),tip=q(.05,0),l=q(.001,.019,.005),r=q(.001,-.017,.006),mid=q(.005,0,.009);
    for(const tri of [[base,l,mid],[l,tip,mid],[base,mid,r],[mid,tip,r]])for(const v of tri){lp.push(...v);lc.push(1,1,1);}
  }
  leafGeo.setAttribute("position",new T.Float32BufferAttribute(lp,3));leafGeo.setAttribute("color",new T.Float32BufferAttribute(lc,3));leafGeo.computeVertexNormals();
  const leafMat=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide,roughness:.88});
  const leaves=batch(scene,leafGeo,leafMat,'Windblown damp leaf drifts',false);
  for(let i=0;i<samples.length;i+=3){
    const s=samples[i];
    for(const side of [-1,1]){
      const pocket=Math.sin(i*.22+side)+.62*Math.cos(i*.083+2.6);
      if(pocket<-.37)continue;
      for(let j=0;j<5;j++){
        const p=roadAt(s,side,1.43+rand()*.63).addScaledVector(s.tangent,(rand()-.5)*3.1),n=terrain.nearest(p.x,p.z);
        if(n.dist<half+1.39||n.dist>half+2.09)continue;
        p.y=n.y+T.MathUtils.lerp(-.065,-.34,T.MathUtils.smoothstep(n.dist-half,1.35,2.1))+.017;
        const k=.48+rand()*.57,tint=[0x675039,0x806240,0x6a6b45,0x918060,0x53472d][Math.floor(rand()*5)];
        leaves.add(p,[k,k,k],rand()*Math.PI*2,tint);
      }
    }
  }
  leaves.build();
  // At lower slope transitions, real culvert outlets carry runoff below
  // the existing protected shoulder. Their chambers and stone aprons sit
  // behind the rail; dark openings do not punch a hole into the drive area.
  const culvertMat=new T.MeshStandardMaterial({color:0xb8b8aa,roughness:.89});applyTougePbr(culvertMat,'concrete',1.25);
  const culvertFrames=batch(scene,new T.BoxGeometry(1,1,1),culvertMat,'Concrete runoff culvert walls',true);
  const culvertMouth=batch(scene,new T.CircleGeometry(1,24),new T.MeshStandardMaterial({color:0x151b18,roughness:1,side:T.DoubleSide}),'Recessed culvert openings',false);
  const culvertRing=batch(scene,new T.TorusGeometry(1,.17,7,24),new T.MeshStandardMaterial({color:0x818b80,roughness:.77,metalness:.18}),'Culvert pipe rings',false);
  const culvertApron=batch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x8c8d75,roughness:.93}),'Eroded culvert spillways',false);
  for(const i of [12,45,102,138,196,242,286]){
    const s=samples[i],left=roadAt(s,-1,2.95),right=roadAt(s,1,2.95);
    const side=terrain.height(left.x,left.z)<terrain.height(right.x,right.z)?-1:1;
    const p=roadAt(s,side,2.95),n=terrain.nearest(p.x,p.z);if(n.dist<half+2.55||excluded(p,.7))continue;
    const floor=terrain.height(p.x,p.z),out=s.normal.clone().multiplyScalar(side),yaw=Math.atan2(out.x,out.z);
    const top=p.clone().setY(floor+.30);culvertFrames.add(top,[1.02,.60,.24],yaw,0xcecbb8);
    const face=top.clone().addScaledVector(out,.128).addScaledVector(UP,-.04),orientation=new T.Euler(0,yaw,0,'YXZ');
    culvertMouth.add(face,[.245,.245,1],orientation);culvertRing.add(face.clone().addScaledVector(out,.018),[.25,.25,.25],orientation,0xb6b8ad);
    const q=p.clone().addScaledVector(out,.48);q.y=terrain.height(q.x,q.z)+.037;
    culvertApron.add(q,[.78,.09,.65],yaw,0xb0a98d);
    for(let j=0;j<7;j++){
      const a=p.clone().addScaledVector(out,.3+rand()*.78).addScaledVector(s.tangent,(rand()-.5)*.8);
      if(terrain.nearest(a.x,a.z).dist<half+2.55)continue;a.y=terrain.height(a.x,a.z)+.02;const k=.12+rand()*.16;
      pebbles.add(a,[k*1.35,k*.5,k],new T.Euler(.1,rand()*Math.PI,.15),0xa7a695);
    }
  }
  culvertFrames.build();culvertMouth.build();culvertRing.build();culvertApron.build();pebbles.build();

  // Small Japanese-style roadside delineator posts at bends and openings,
  // distinct from the rail-mounted reflectors. Low reflective collar below
  // the amber cap; no huge glowing objects.
  const markers=batch(scene,new T.CylinderGeometry(.032,.042,1,10),new T.MeshStandardMaterial({color:0xd9d8c9,roughness:.74}),'White roadside delineator posts',false);
  const markerBands=batch(scene,new T.CylinderGeometry(.036,.036,1,12),new T.MeshStandardMaterial({color:0xc2a160,emissive:0x9d711d,emissiveIntensity:.13,roughness:.4}),'Delineator amber reflective bands',false);
  for(let i=8;i<samples.length;i+=8){
    const s=samples[i];for(const side of [-1,1]){
      if((i/8+side)%3===0)continue;
      const p=roadAt(s,side,1.77),n=terrain.nearest(p.x,p.z);if(n.dist<half+1.60)continue;
      p.y=n.y-.15;const h=.70+rand()*.12;
      markers.add(p.clone().addScaledVector(UP,h*.5),[1,h,1],0,0xe4e1d4);
      markerBands.add(p.clone().addScaledVector(UP,h-.065),[1,.12,1],0,side>0?0xffd285:0xf9f3dc);
    }
  }
  markers.build();markerBands.build();

  // W-beam bolts and reflective marker plates. All sit directly on the
  // road-facing surface; rail geometry and vehicle collider are unchanged.
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i];
    for(const side of [-1,1]){
      const p=roadAt(s,side,.49);p.y+=.58;
      const normal=s.normal.clone().multiplyScalar(-side);
      const q = new T.Quaternion().setFromUnitVectors(UP,normal);
      metal.add(p,[.03,.024,.03],q,0xc0c0b9);
      if(i%8===0){
        const p2=p.clone().addScaledVector(normal,.022);p2.y+=.04;
        reflect.add(p2,[.115,.067,.028],Math.atan2(normal.x,normal.z),side>0?0xffd49a:0xdfede6);
      }
    }
  }

  // Service poles follow the road. Tapered concrete, crossarms, insulators
  // and drooping distinct conductors give the Japanese mountain road silhouette.
  const poles=[];
  for(let i=11;i<samples.length;i+=16+Math.floor(rand()*7)){
    const s=samples[i];
    const side=terrain.inward(s.point.x+s.normal.x*4,s.point.z+s.normal.z*4)>0?-1:1;
    const p=roadAt(s,side,3.9);
    if(terrain.nearest(p.x,p.z).dist<half+2.9||excluded(p,.45))continue;
    p.y=terrain.height(p.x,p.z)-.1;
    const h=7.6+rand()*1.1;
    concrete.add(p.clone().addScaledVector(UP,h/2),[.145,h,.145],0,0xc8c8b9);
    const top=p.clone().addScaledVector(UP,h-.47);
    const yaw=Math.atan2(s.tangent.x,s.tangent.z);
    const crossDir=s.normal.clone().normalize();
    const crossYaw=Math.atan2(crossDir.x,crossDir.z);
    steel.add(top,[.105,.13,1.56],crossYaw,0x727c79);
    steel.add(p.clone().addScaledVector(UP,2.4),[.32,.48,.19],yaw,0x6e7472);
    const points=[];
    for(const off of [-.6,0,.6]){
      const pos=top.clone().addScaledVector(crossDir,off).addScaledVector(UP,.125);
      ceramic.add(pos,[.065,.16,.065],0);
      points.push(pos.clone().addScaledVector(UP,.095));
    }
    // A lower, separately sagging telecom wire.
    points.push(top.clone().addScaledVector(UP,-.83).addScaledVector(crossDir,-.2));
    poles.push({i,points});
  }
  for(let i=1;i<poles.length;i++){
    const a=poles[i-1],b=poles[i];
    if(b.i-a.i>35)continue;
    const spans=a.points.map((av,w)=>{
      const bv=b.points[w], sag=Math.min(2.2,av.distanceTo(bv)*.045);
      return Array.from({length:11},(_,j)=>{
        const f=j/10,p=av.clone().lerp(bv,f);
        p.y-=sag*4*f*(1-f);
        return p;
      });
    });
    // Sharp inside cuts occasionally hide the straight chord between poles.
    // Avoid underground cables or a conductor crossing the playable road low.
    const clear=spans.every(points=>points.every(p=>{
      const n=terrain.nearest(p.x,p.z);
      return p.y>terrain.height(p.x,p.z)+.4 && (n.dist>half || p.y>n.y+4.5);
    }));
    if(!clear)continue;
    spans.forEach((points,w)=>{
      for(let j=1;j<points.length;j++) cable.link(points[j-1],points[j],w===3?.027:.018);
    });
  }

  // Local route names and a speed restriction marker. Not replicas of specific real roads.
  function sign(i,side,label,sub,style) {
    const s=samples[i], p=roadAt(s,side,2.0);
    if(terrain.nearest(p.x,p.z).dist<half+1.6)return;
    const y=s.point.y+1.85;
    steel.add(new T.Vector3(p.x,y-.98,p.z),[.095,2.05,.095],0,0x9b9d96);
    const map=boardTexture(label,sub,style);
    const mat=new T.MeshStandardMaterial({map,emissive:0xd9d3bb,emissiveMap:map,emissiveIntensity:.22,roughness:.74,side:T.FrontSide});
    const board=new T.Mesh(new T.PlaneGeometry(1.7,.85),mat);
    board.position.copy(p).y=y+.12;
    board.rotation.y=Math.atan2(s.tangent.x,s.tangent.z)+Math.PI;
    board.name='prefectural road sign';
    const face=new T.Vector3(Math.sin(board.rotation.y),0,Math.cos(board.rotation.y));
    const back=new T.Mesh(new T.BoxGeometry(1.72,.87,.035),new T.MeshStandardMaterial({color:0x9b9e91,roughness:.68,metalness:.31}));
    back.rotation.copy(board.rotation);back.position.copy(board.position).addScaledVector(face,-.025);back.name="Sign aluminum backing";back.receiveShadow=true;
    steel.add(back.position.clone().addScaledVector(face,-.037),[.25,.085,.075],board.rotation.y,0x858b82);
    scene.add(back,board);
  }
  sign(19,-1,'峠入口','TOUGE · 県道', 'blue');
  sign(51,1,'急カーブ','SHARP CURVES', 'warning');
  sign(145,-1,'展望台','SCENIC OVERLOOK', 'green');
  sign(230,1,'落石注意','FALLING ROCKS', 'warning');
  sign(296,-1,'徐行','DRIVE SLOWLY', 'blue');
  function officialSign(i,side,kind) {
    const s=samples[i],p=roadAt(s,side,1.52);
    if(terrain.nearest(p.x,p.z).dist<half+1.25)return;
    const ground=s.point.y;
    steel.add(new T.Vector3(p.x,ground+.91,p.z),[.068,1.95,.068],0,0xaaa79d);
    const map=trafficSignTexture(kind),mat=new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.23,roughness:.72,side:T.FrontSide,alphaTest:.45});
    const board=new T.Mesh(new T.PlaneGeometry(.82,.82),mat);
    board.position.copy(p).y=ground+2.02;
    board.rotation.y=Math.atan2(s.tangent.x,s.tangent.z)+Math.PI;
    board.name="traffic safety sign";
    const face=new T.Vector3(Math.sin(board.rotation.y),0,Math.cos(board.rotation.y));
    const shape=kind==="40"?new T.CircleGeometry(.384,28):new T.CircleGeometry(.397,4);
    const rear=new T.Mesh(shape,new T.MeshStandardMaterial({color:0xa2a393,roughness:.71,metalness:.24,side:T.DoubleSide}));
    rear.position.copy(board.position).addScaledVector(face,-.014);rear.rotation.copy(board.rotation);rear.name="Traffic sign neutral metal rear";scene.add(rear,board);
    steel.add(rear.position.clone().addScaledVector(face,-.04),[.18,.065,.060],board.rotation.y,0x8c9188);
  }
  officialSign(32,-1,"40");
  officialSign(59,1,"curve");
  officialSign(113,-1,"curve");
  officialSign(209,1,"rockfall");
  officialSign(287,-1,"40");

  // Round convex traffic mirrors are mounted outside the two hairpins.
  const mirrorBack=batch(scene,new T.SphereGeometry(1,16,10),new T.MeshStandardMaterial({color:0xbe6523,roughness:.65}),'convex mirrors orange housings',false);
  const mirrorFront=batch(scene,new T.SphereGeometry(1,18,12),new T.MeshStandardMaterial({color:0xaab8c1,metalness:.93,roughness:.13}),'convex mirror faces',false);
  for(const i of [66,105,227,266]){
    const s=samples[i],side=i%3===0?-1:1;
    const p=roadAt(s,side,1.8);
    if(terrain.nearest(p.x,p.z).dist<half+1.5)continue;
    steel.add(p.clone().addScaledVector(UP,1.35),[.085,2.7,.085],0,0xe68c38);
    const yaw=Math.atan2(s.tangent.x,s.tangent.z)+Math.PI-side*.28;
    const n=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const a=p.clone().addScaledVector(UP,2.55);
    mirrorBack.add(a,[.41,.4,.115],yaw);
    mirrorFront.add(a.clone().addScaledVector(n,.07),[.35,.35,.105],yaw);
  }
  for(const b of [stone,concrete,steel,cable,ceramic,metal,reflect,mirrorBack,mirrorFront])b.build();
  addMountainFacilities(scene,samples,half,terrain);
}

// Three small, fictional mountain-road facilities, placed beyond the original
// guardrail and outside the car collision corridor. Their footprints are also
// shared with vegetation placement so no mature trunk intersects a structure.
const mountainSites=[
  {index:26,side:1,offset:3.8,radius:3.3,kind:'shrine',width:2.4,depth:1.75},
  {index:145,side:1,offset:3.8,radius:3.8,kind:'overlook',width:3.25,depth:2.1},
  {index:230,side:1,offset:3.8,radius:3.6,kind:'maintenance',width:2.8,depth:1.95},
];
export function roadsideSiteFootprints(samples,half){
  return mountainSites.map(item=>{const s=samples[item.index];const p=s.point.clone().addScaledVector(s.normal,item.side*(half+item.offset));return {x:p.x,z:p.z,radius:item.radius};});
}
function siteTexture(kind){
  const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d'),rnd=randomStream(6137);
  if(kind==='timber'){
    g.fillStyle='#82715a';g.fillRect(0,0,512,256);
    for(let i=0;i<1900;i++){
      const x=rnd()*512,y=rnd()*256;
      g.strokeStyle=rnd()>.5?'#b4a58c3c':'#473f303e';g.lineWidth=.6+rnd()*1.8;
      g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+10+rnd()*32,y+(rnd()-.5)*8,x+48+rnd()*40,y+(rnd()-.5)*7,x+85+rnd()*90,y+(rnd()-.5)*5);g.stroke();
    }
  }else if(kind==='roof'){
    g.fillStyle='#4d5552';g.fillRect(0,0,512,256);
    for(let i=0;i<7000;i++){
      g.fillStyle=rnd()>.5?'#7e85801e':'#22282223';g.fillRect(rnd()*512,rnd()*256,1+rnd()*2,1+rnd()*3);
    }
    for(let i=0;i<44;i++){
      const x=rnd()*512,y=rnd()*256,w=4+rnd()*18,h=20+rnd()*70;
      const a=g.createLinearGradient(x,y,x,y+h);a.addColorStop(0,'#273b2866');a.addColorStop(1,'#273b2800');g.fillStyle=a;g.fillRect(x,y,w,h);
    }
  }else{
    g.fillStyle='#ded9cc';g.fillRect(0,0,512,256);
    for(let i=0;i<2500;i++){g.fillStyle=rnd()<.6?'#79796b17':'#ffffed1b';g.fillRect(rnd()*512,rnd()*256,1+rnd()*2,1+rnd()*3);}
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;return tex;
}
function facilityBoard(kind){
  const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
  if(kind==='overlook'){
    g.fillStyle='#e7e5d6';g.fillRect(0,0,512,256);g.fillStyle='#16483b';g.fillRect(0,0,512,54);
    g.fillStyle='#f0eee3';g.font='bold 31px "Noto Sans CJK JP", sans-serif';g.textAlign='center';g.fillText('峠 展望台',256,38);
    g.fillStyle='#46504a';g.font='bold 20px Arial';g.fillText('MOUNTAIN OVERLOOK',256,80);
    g.strokeStyle='#657663';g.lineWidth=7;g.beginPath();for(const [x,y] of [[51,194],[120,130],[170,173],[223,104],[282,167],[355,117],[455,181]])g.lineTo(x,y);g.stroke();
    g.fillStyle='#9b4e31';g.beginPath();g.arc(223,104,8,0,Math.PI*2);g.fill();g.fillStyle='#404844';g.font='18px Arial';g.fillText('YOU ARE HERE',275,103);g.fillText('KEEP THE MOUNTAIN CLEAN',256,235);
  }else if(kind==='maintenance'){
    g.fillStyle='#dadcd6';g.fillRect(0,0,512,256);g.fillStyle='#3b695d';g.fillRect(0,0,512,66);g.fillStyle='#e9eee5';g.font='bold 36px "Noto Sans CJK JP", sans-serif';g.textAlign='center';g.fillText('道路管理',256,45);
    g.fillStyle='#353f3c';g.font='bold 30px Arial';g.fillText('ROAD SERVICE',256,120);g.font='22px Arial';g.fillText('MAINTENANCE ACCESS',256,166);g.fillText('KEEP CLEAR',256,213);
  }else{
    g.fillStyle='#9b8261';g.fillRect(0,0,512,256);g.fillStyle='#342c20';g.strokeRect(14,14,484,228);g.font='bold 67px "Noto Sans CJK JP", sans-serif';g.textAlign='center';g.fillText('峠の祠',256,113);g.font='30px Arial';g.fillText('MOUNTAIN SHRINE',256,183);
  }
  const rnd=randomStream(611);for(let i=0;i<1900;i++){g.fillStyle=rnd()<.6?'#5c5b4b12':'#ffffe811';g.fillRect(rnd()*512,rnd()*256,1+rnd()*2,1+rnd()*3);}
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;return map;
}
function addMountainFacilities(scene,samples,half,terrain){
  const timberMat=new T.MeshStandardMaterial({color:0xb6ab91,map:siteTexture('timber'),roughness:.89});
  const darkWood=new T.MeshStandardMaterial({color:0x564d3c,roughness:.91,map:siteTexture('timber')});
  const roofMat=new T.MeshStandardMaterial({color:0x919a93,map:siteTexture('roof'),roughness:.57,metalness:.09});
  const concreteMat=new T.MeshStandardMaterial({color:0xbcb8a9,map:siteTexture('concrete'),roughness:.90});
  applyTougePbr(concreteMat,'concrete',1.2);
  const metalMat=new T.MeshStandardMaterial({color:0x8c9690,roughness:.62,metalness:.37});
  const greenMat=new T.MeshStandardMaterial({color:0x3f584b,roughness:.72,metalness:.29});
  const ivoryMat=new T.MeshStandardMaterial({color:0xc2bfab,roughness:.78,metalness:.08});
  const warmMat=new T.MeshStandardMaterial({color:0xf0dec0,emissive:0xffbb78,emissiveIntensity:1.1,roughness:.7});
  const darkMat=new T.MeshStandardMaterial({color:0x2a2d28,roughness:.92});
  const redMat=new T.MeshStandardMaterial({color:0x8a4434,roughness:.78});
  for(const item of mountainSites){
    const s=samples[item.index],p=s.point.clone().addScaledVector(s.normal,item.side*(half+item.offset));
    // Terrain corners determine a fully supported pad; cap the foundation
    // rather than extending it into the road or visibly floating downslope.
    const corners=[[-1,-1],[-1,1],[1,-1],[1,1]].map(([u,v])=>p.clone().addScaledVector(s.tangent,u*item.width*.5).addScaledVector(s.normal,v*item.depth*.5));
    if(corners.some(q=>terrain.nearest(q.x,q.z).dist<half+2.1))continue;
    const heights=corners.map(q=>terrain.height(q.x,q.z));const top=Math.max(...heights)+.10, bottom=Math.min(...heights)-.16;
    if(top-bottom>1.95)continue;
    const group=new T.Group();group.name=`Mountain roadside ${item.kind}`;group.position.set(p.x,top,p.z);group.rotation.y=Math.atan2(-s.tangent.z,s.tangent.x);scene.add(group);
    const B=(mat,name,shadow=true)=>batch(group,new T.BoxGeometry(1,1,1),mat,`${item.kind} ${name}`,shadow);
    const timber=B(timberMat,'timber frame'),trim=B(darkWood,'wood trims'),roof=B(roofMat,'wet roof tiles'),concrete=B(concreteMat,'foundation and steps'),metal=B(metalMat,'metal fittings',false), green=B(greenMat,'painted hardware'),ivory=B(ivoryMat,'neutral panels'),warm=B(warmMat,'lamp diffusers',false),dark=B(darkMat,'recesses',false),red=B(redMat,'weathered red trim');
    function box(target,x,y,z,w,h,d,rot=0,tint=0xffffff){target.add(new T.Vector3(x,y,z),[w,h,d],rot,tint);}
    box(concrete,0,-(top-bottom)/2,0,item.width,top-bottom,item.depth);
    box(concrete,0,-.045,0,item.width+.17,.09,item.depth+.12);
    // Broad front steps stop within the independent pad and clear the rail.
    for(let i=0;i<2;i++)box(concrete,0,-.10-i*.12,-item.depth*.5-.17-i*.16,item.width*.56,.18,.29,0,0xe5e2d4);
    const roofPitch=.27;
    function gable(w,d,y){
      const slope=Math.atan(roofPitch),length=d*.5/Math.cos(slope);
      for(const side of [-1,1]){
        const z=side*d*.25;
        box(roof,0,y+roofPitch*d*.25,z,w,.09,length,new T.Euler(side*slope,0,0,'YXZ'));
        // Overlapping ceramic rows and raised end trim, visual only.
        for(let j=0;j<7;j++){
          const t=(j+.45)/7,zz=side*t*d*.5,yy=y+roofPitch*(d*.5-Math.abs(zz))+.062;
          box(roof,0,yy,zz,w+.015,.035,.075,new T.Euler(side*slope,0,0,'YXZ'),new T.Color().multiplyScalar(.84+.12*Math.sin(j+item.index)));
        }
        box(trim,0,y-.045,side*d*.5,w+.08,.075,.08);
      }
      box(roof,0,y+roofPitch*d*.5+.075,0,w+.12,.13,.16);
      for(const x of [-w*.5,w*.5])box(trim,x,y+.095,0,.065,.09,d+.08);
    }
    function board(kind,x,y,z,w,h){
      const map=facilityBoard(kind),mat=new T.MeshStandardMaterial({map,roughness:.77,emissiveMap:map,emissive:0x918b77,emissiveIntensity:.065,side:T.DoubleSide});
      const front=new T.Mesh(new T.PlaneGeometry(w,h),mat);front.position.set(x,y,z);front.rotation.y=Math.PI;front.name=`${kind} interpretation panel`;group.add(front);
      box(trim,x,y,z+.035,w+.09,h+.08,.065);
    }
    if(item.kind==='shrine'){
      // Small roadside hokora, not a reconstruction of any actual shrine.
      box(concrete,0,.18,.13,1.42,.34,1.17);box(concrete,0,.38,.13,1.19,.12,1.03);
      box(dark,0,.86,.27,.87,1.00,.80);box(timber,0,.86,.69,.97,1.04,.10);
      for(const x of [-.47,.47]){
        box(trim,x,.86,.13,.10,1.10,1.08);box(timber,x,.92,-.34,.10,1.09,.11);
        for(let j=0;j<6;j++)box(timber,x,.52+j*.132,-.37,.78,.024,.035,0,0x9d8b72);
      }
      box(timber,0,1.43,.14,1.12,.13,1.03);gable(1.63,1.58,1.44);
      board('shrine',0,.85,-.44,.57,.29);
      // Small offertory box and compact stone lanterns at either edge.
      box(trim,0,.22,-.58,.52,.34,.31);for(let j=0;j<7;j++)box(timber,0,.407,-.70+j*.039,.48,.023,.020);
      for(const x of [-.90,.90]){
        box(concrete,x,.09,-.45,.31,.16,.31);box(concrete,x,.36,-.45,.13,.45,.13);box(concrete,x,.61,-.45,.23,.09,.23);
        box(dark,x,.74,-.45,.21,.23,.21);for(const d of [-1,1])box(warm,x+d*.073,.74,-.56,.10,.13,.015);
        box(concrete,x,.88,-.45,.29,.07,.29);box(concrete,x,.93,-.45,.18,.07,.18);
      }
    }else if(item.kind==='overlook'){
      // Timber rest shelter, route board and a bench oriented to the road.
      for(const x of [-1.34,1.34])for(const z of [-.76,.76]){
        box(concrete,x,.07,z,.23,.14,.23);box(timber,x,1.12,z,.13,2.1,.13);box(trim,x,2.09,z,.20,.14,.20);
      }
      for(const z of [-.79,.79])box(timber,0,2.10,z,2.93,.16,.19);gable(3.43,2.38,2.20);
      for(let j=0;j<8;j++)box(timber,0,.68+j*.14,.83,2.57,.087,.055,0,0xd1c7b1);
      for(const x of [-.94,.94])box(metal,x,.25,.29,.10,.49,.42);
      for(let j=0;j<4;j++)box(timber,0,.49,.11+j*.11,2.18,.065,.093);
      box(timber,0,.91,.57,2.18,.14,.065);box(timber,0,1.09,.59,2.18,.13,.065);
      board('overlook',0,1.56,.78,1.39,.70);
      box(metal,-1.02,1.08,.75,.10,1.05,.08);box(metal,1.02,1.08,.75,.10,1.05,.08);
      box(warm,0,2.04,-.29,.49,.075,.16);box(metal,0,2.10,-.29,.54,.04,.20);
      const l=new T.PointLight(0xffc28c,10,7,2);l.position.set(0,1.97,-.25);l.name="Shelter warm lamp";group.add(l);
      // Lidded rubbish/recycling unit beside bench.
      box(green,1.03,.39,-.47,.37,.76,.38);box(metal,1.03,.80,-.47,.40,.05,.41);box(dark,1.03,.67,-.68,.22,.07,.01);
    }else{
      // Prefectural maintenance hut and separate emergency phone pillar.
      box(concrete,.20,.10,.13,2.10,.18,1.33);box(green,.20,1.04,.19,1.98,1.75,1.25);
      for(let j=0;j<12;j++)box(metal,-.73+j*.164,1.03,-.445,.029,1.68,.028,0,0x999e92);
      box(trim,.52,1.02,-.48,.78,1.62,.052);box(green,.52,1.02,-.515,.70,1.55,.055);
      box(metal,.80,.97,-.55,.070,.19,.038);box(dark,-.49,1.33,-.486,.43,.31,.032);
      for(let j=0;j<6;j++)box(metal,-.49,1.21+j*.045,-.51,.40,.018,.024);
      gable(2.42,1.72,1.97);board('maintenance',0,1.74,-.52,1.48,.51);
      // Orange-capped phone pedestal and its monochrome handset panel.
      box(concrete,-1.03,.12,-.56,.33,.23,.35);box(ivory,-1.03,.83,-.56,.27,1.22,.28);box(green,-1.03,1.25,-.73,.30,.32,.11);
      box(warm,-1.03,1.32,-.80,.16,.068,.018);box(dark,-1.03,1.16,-.80,.16,.12,.02);
      box(red,-1.03,1.43,-.56,.32,.055,.32);
      box(metal,.87,.13,-.57,.35,.21,.29);box(metal,.86,.38,-.57,.31,.27,.29);
    }
    for(const b of [timber,trim,roof,concrete,metal,green,ivory,warm,dark,red])b.build();
  }
}
