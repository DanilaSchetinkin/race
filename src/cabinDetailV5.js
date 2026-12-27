import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Original, period-inspired cabin detail. Geometry and finish dimensions are
// in chassis metres; no vehicle models, driver eye, or control state is moved.
const PROFILES={
 s15:{trim:0x30363c,insert:0x343b42,edge:0x858d92,finish:'satin',radio:'cd',climate:'digital',door:'sport',gear:'round',ink:'#e9ba76',detail:'#d2d9dc'},
 rx7:{trim:0x28272a,insert:0x353437,edge:0x67696b,finish:'soft',radio:'cd',climate:'rotary',door:'sweep',gear:'rotary',ink:'#f6a15f',detail:'#c8c0b9'},
 aoyama:{trim:0x342c28,insert:0x51453b,edge:0x9b9589,finish:'wood',radio:'double',climate:'auto',door:'sedan',gear:'leather',ink:'#b1e2d5',detail:'#dcd2c2'},
 kaze:{trim:0x333632,insert:0x4d5049,edge:0x5e625a,finish:'vinyl',radio:'cassette',climate:'slider',door:'classic',gear:'classic',ink:'#bce1a6',detail:'#dad7c4'}
};
export function cabinV5Profile(id){return PROFILES[id]||PROFILES.s15;}
const surfaces=new Map(),geos=new Map(),textures=new Map();
function material(color,roughness=.82,metalness=0,kind=null){
 const key=[color,roughness,metalness,kind].join('/');if(surfaces.has(key))return surfaces.get(key);
 const m=new T.MeshStandardMaterial({color,roughness,metalness});
 if(kind){const maps=finishTexture(kind);m.map=maps.map;m.bumpMap=maps.bump;m.bumpScale=kind==='wood'?.00035:.0006;}
 surfaces.set(key,m);return m;
}
function makeTexture(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,c);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;}
function noise(x,y){let v=Math.imul(x+23,374761393)+Math.imul(y+57,668265263);v=Math.imul(v^(v>>>13),1274126177);return((v^(v>>>16))>>>0)/4294967295;}
function finishTexture(kind){
 if(textures.has(kind))return textures.get(kind);
 const n=128,a=new Uint8Array(n*n*4),b=new Uint8Array(a.length);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const r=noise(x,y),u=x/n,v=y/n;let c=.76+.12*r;
  if(kind==='wood')c=.67+.17*Math.sin(v*80+2.4*Math.sin(u*9)+.6*Math.sin(u*39))+r*.08;
  else if(kind==='satin')c=.80+.045*Math.sin(y*2.9)+.055*r;
  else if(kind==='cloth')c=.70+.14*((Math.floor(x/2)+Math.floor(y/2))%2)+.07*r;
  else if(kind==='vinyl')c=.79+.08*Math.sin(x*2.4)*Math.cos(y*2.4)+.09*r;
  else c=.75+.11*r;
  const i=4*(y*n+x),f=Math.round(T.MathUtils.clamp(c,0,1)*255),h=Math.round(112+48*(c-.6));
  a.set([f,f,f,255],i);b.set([h,h,h,255],i);
 }
 function data(p,space){const t=new T.DataTexture(p,n,n,T.RGBAFormat);t.colorSpace=space;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;}
 const out={map:data(a,T.SRGBColorSpace),bump:data(b,T.NoColorSpace)};textures.set(kind,out);return out;
}
function mesh(g,geo,m,x=0,y=0,z=0,name=''){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.name=name;o.receiveShadow=true;g.add(o);return o;}
function box(g,m,x,y,z,w,h,d,r=.003,name=''){const k=[w,h,d,r].join(':');if(!geos.has(k))geos.set(k,new RoundedBoxGeometry(w,h,d,2,Math.min(r,w*.24,h*.24,d*.24)));return mesh(g,geos.get(k),m,x,y,z,name);}
function tube(g,m,pts,r=.0015){return mesh(g,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),Math.max(8,pts.length*5),r,6,false),m);}
function plate(g,x,y,z,w,h,texture,intensity=.16,name=''){const m=new T.MeshStandardMaterial({map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:intensity,roughness:.71,metalness:0});const o=mesh(g,new T.PlaneGeometry(w,h),m,x,y,z,name);o.rotation.y=Math.PI;return o;}
function button(g,m,x,y,z,w,h,label,ink){box(g,m,x,y,z,w,h,.006,.002,label+' key');const t=makeTexture(128,64,(c)=>{c.fillStyle='#24282b';c.fillRect(0,0,128,64);c.fillStyle=ink;c.font='500 33px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(label,64,32);});plate(g,x,y,z-.0034,w*.83,h*.77,t,.12);}
function cylinder(g,m,x,y,z,r,depth,name){const o=mesh(g,new T.CylinderGeometry(r,r,depth,32),m,x,y,z,name);o.rotation.x=Math.PI/2;return o;}
function knob(g,profile,x,y,z,r,kind){
 const rim=material(profile.edge,.45,.45,'satin'),rubber=material(0x1d2123,.88,0,'vinyl');
 cylinder(g,rim,x,y,z,r+.001,.007,kind+' bezel');cylinder(g,rubber,x,y,z-.006,r,.012,kind+' dial');
 const tex=makeTexture(128,128,c=>{c.fillStyle='#26292a';c.fillRect(0,0,128,128);c.fillStyle=profile.detail;c.beginPath();c.arc(64,64,52,0,Math.PI*2);c.strokeStyle='#4e5251';c.lineWidth=2;c.stroke();
  c.save();c.translate(64,64);c.rotate(-.63);c.fillRect(-2,-49,4,19);c.restore();
  c.fillStyle=profile.detail;c.font='600 25px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(kind,64,66);
 });
 const front=mesh(g,new T.CircleGeometry(r*.87,32),new T.MeshStandardMaterial({map:tex,roughness:.79}),x,y,z-.0122,kind+' face');front.rotation.y=Math.PI;
 // coarse fluted edge is visible at oblique angles without exaggerated bumps
 const fluteGeo=new T.BoxGeometry(.0015,.003,.008),flutes=new T.InstancedMesh(fluteGeo,rim,12),o=new T.Object3D();for(let k=0;k<12;k++){const a=k*Math.PI/6;o.position.set(x+Math.cos(a)*r*.98,y+Math.sin(a)*r*.98,z-.005);o.rotation.set(0,0,a);o.updateMatrix();flutes.setMatrixAt(k,o.matrix);}flutes.name=kind+' fluted dial edge';g.add(flutes);
}
function climateAtlas(profile,type){
 return makeTexture(768,192,c=>{
  c.fillStyle='#171b1c';c.fillRect(0,0,768,192);c.strokeStyle='#494e4d';c.lineWidth=3;c.strokeRect(4,4,760,184);
  c.fillStyle=profile.detail;c.font='500 30px sans-serif';c.textAlign='center';c.textBaseline='middle';
  if(type==='slider'){
   c.fillText('FAN',92,38);c.fillText('OFF  1  2  3  4',438,37);c.fillText('TEMP',93,114);c.fillStyle='#6f9fae';c.fillRect(190,111,225,12);c.fillStyle='#bb7863';c.fillRect(416,111,260,12);
   c.fillStyle=profile.detail;c.font='22px sans-serif';c.fillText('COLD',235,154);c.fillText('HOT',627,154);c.fillText('RECIRC     FRESH',432,180);
  } else {
   c.font='500 27px sans-serif';c.fillText('TEMP',128,30);c.fillText('AIR FLOW',384,30);c.fillText('FAN',640,30);
   c.strokeStyle='#729ab4';c.lineWidth=7;c.beginPath();c.arc(128,110,57,Math.PI*.78,Math.PI*1.52);c.stroke();
   c.strokeStyle='#b57362';c.beginPath();c.arc(128,110,57,Math.PI*1.52,Math.PI*2.22);c.stroke();
   c.fillStyle=profile.detail;c.font='22px sans-serif';c.fillText('A/C',128,169);c.fillText('DEF    FACE    FEET',384,169);c.fillText('0   1   2   3   4',640,169);
  }
 });
}
export function addCabinConsoleV5(g,spec,style,dynamicScreen){
 const p=cabinV5Profile(spec.id),dark=material(0x191d1f,.88,0,'soft'),trim=material(p.trim,.66,.05,p.finish),edge=material(p.edge,.47,.35,'satin'),key=material(0x262a2b,.86,0,'vinyl');
 const cx=0,cy=.770,cz=.157;const result=[];
 // The radio fascia uses a thin layered front, placed immediately ahead
 // of the existing sculpted console shell.
 box(g,trim,cx,cy+.013,cz-.017,.268,.096,.008,.006,'V5 radio front');
 if(p.radio==='double'){
  box(g,dark,cx,cy+.029,cz-.025,.255,.067,.006,.003,'V5 double DIN screen frame');
  result.push(dynamicScreen(g,style,cx,cy+.029,cz-.0295,.226,.055,false));
  for(let i=0;i<5;i++)button(g,key,.098-i*.049,cy-.011,cz-.027,.039,.013,['AM','FM','CD','MODE','SET'][i],p.detail);
 }else{
  box(g,dark,cx,cy+.028,cz-.024,.254,.056,.008,.003,'V5 single DIN radio frame');
  result.push(dynamicScreen(g,style,cx+.015,cy+.035,cz-.029,.166,.031,false));
  knob(g,p,-.105,cy+.030,cz-.027,.012,'VOL');
  if(p.radio==='cassette'){
   box(g,dark,.020,cy+.014,cz-.03,.149,.007,.004,.001,'Cassette tape slot');
   box(g,edge,.020,cy+.0185,cz-.031,.149,.0015,.003,.0004,'Cassette opening lip');
   button(g,key,.108,cy+.012,cz-.032,.019,.011,'▲',p.detail);
  }
  for(let i=0;i<6;i++)button(g,key,.106-i*.042,cy-.010,cz-.027,.031,.013,String(i+1),p.detail);
 }
 // Actual physical climate panel differs by period: AE86 style sliders,
 // rotary sports dials, or electronically-labelled climate-control buttons.
 box(g,trim,cx,cy-.061,cz-.020,.265,.074,.010,.005,'V5 climate bezel');
 plate(g,cx,cy-.061,cz-.0256,.248,.062,climateAtlas(p,p.climate),.19,'V5 climate legend');
 if(p.climate==='slider'){
   for(let j=0;j<2;j++){const y=cy-.047-j*.024;box(g,dark,-.047,y,cz-.028,.163,.006,.003,.001,'HVAC slider track');box(g,edge,j===0?-.025:-.063,y,cz-.032,.015,.013,.008,.002,'HVAC slider handle');}
 }else if(p.climate==='auto'||p.climate==='digital'){
  for(let i=0;i<4;i++)button(g,key,.055-i*.037,cy-.057,cz-.030,.031,.017,['AUTO','A/C','MODE','OFF'][i],p.detail);
  knob(g,p,.102,cy-.060,cz-.03,.015,'TEMP');knob(g,p,-.104,cy-.060,cz-.03,.015,'FAN');
 }else{
  [-1,0,1].forEach((i)=>knob(g,p,-i*.082,cy-.063,cz-.029,.018,['TEMP','MODE','FAN'][i+1]));
 }
 // Small utility sockets and lower storage lip, visible under the console.
 box(g,dark,cx,cy-.110,cz-.009,.205,.022,.018,.004,'Storage pocket');
 box(g,edge,cx,cy-.118,cz-.021,.205,.003,.006,.001,'Storage pocket lip');
 return result;
}
function shapeInsert(g,p,kind,w,h,mat,z=0){
 const a=w/2,b=h/2,s=new T.Shape();
 if(kind==='sweep'){s.moveTo(-a,-b*.48);s.quadraticCurveTo(-a,-b*.94,-a*.45,-b);s.quadraticCurveTo(a*.80,-b,a,-b*.35);s.lineTo(a,b*.47);s.quadraticCurveTo(a,b*.90,a*.30,b);s.lineTo(-a*.73,b*.82);s.quadraticCurveTo(-a,b*.56,-a,-b*.48);}
 else if(kind==='classic'){s.moveTo(-a,-b*.85);s.lineTo(a,-b*.85);s.lineTo(a,b*.85);s.lineTo(-a,b*.85);s.closePath();}
 else{s.moveTo(-a,-b*.56);s.quadraticCurveTo(-a,-b,-a*.65,-b);s.lineTo(a*.73,-b);s.quadraticCurveTo(a,-b,a,-b*.55);s.lineTo(a,b*.55);s.quadraticCurveTo(a,b,a*.72,b);s.lineTo(-a*.72,b);s.quadraticCurveTo(-a,b,-a,b*.55);s.closePath();}
 const geo=new T.ExtrudeGeometry(s,{depth:.006,bevelEnabled:true,bevelSegments:2,bevelSize:.003,bevelThickness:.003,curveSegments:12});return mesh(g,geo,mat,0,0,z,'Door padded insert');
}
export function addCabinDoorsV5(g,spec){
 const p=cabinV5Profile(spec.id),mat=material(p.trim,.83,0,'vinyl'),insert=material(p.insert,.87,0,p.door==='classic'?'cloth':'soft'),edge=material(p.edge,.50,.40,p.finish),black=material(0x171b1c,.89,0,'vinyl'),thread=material(0x717777,.91),chrome=material(0x9da1a1,.39,.61,'satin');
 for(const side of [-1,1]){
  const panel=new T.Group();panel.name=(side<0?'Driver':'Passenger')+' V5 door card';panel.position.set(side*.724,.827,-.245);panel.rotation.y=-side*Math.PI/2;g.add(panel);
  const a=shapeInsert(panel,p,p.door,p.door==='sedan'?.57:.53,p.door==='classic'?.10:.112,insert,.001);
  box(panel,mat,0,-.071,.009,.54,.055,.036,.014,'Door padded arm rest');
  box(panel,edge,0,.053,.012,.50,.008,.008,.002,'Door trim belt line');
  // Fine stitch line follows the shaped insert and stays on its surface.
  const path=[[-.244,.031,.012],[-.18,.044,.013],[0,.044,.013],[.18,.044,.013],[.244,.031,.012]];
  tube(panel,thread,path,.0007);
  const front=side*.16;
  box(panel,black,front,.026,.015,.107,.041,.013,.006,'Recessed door pull pocket');
  const handle=box(panel,chrome,front,.027,.025,.071,.013,.016,.005,'Metal interior release handle');handle.rotation.z=side*.05;
  box(panel,black,front-side*.044,.027,.026,.015,.020,.006,.002,'Door lock toggle');
  const swX=front-side*.055;
  box(panel,black,swX,-.067,.033,.110,.041,.015,.006,'Window switch bezel');
  for(let j=0;j<(side<0?3:1);j++)box(panel,edge,swX-.029+j*.027,-.066,.043,.017,.024,.007,.002,'Window rocker');
  // Compact black speaker grille, molded in a separate lower pocket.
  const speaker=mesh(panel,new T.CircleGeometry(.051,32),material(0x151819,.94,0,'cloth'),front,-.16,.018,'Door speaker grille');
  mesh(panel,new T.TorusGeometry(.051,.002,6,32),edge,front,-.16,.018,'Door speaker retaining ring');
 }
}
export function addCabinGearV5(g,spec){
 const p=cabinV5Profile(spec.id),trim=material(p.trim,.8,0,'soft'),rubber=material(0x1d2022,.9,0,'vinyl'),leather=material(0x26292a,.82,0,'soft'),edge=material(p.edge,.42,.45,'satin'),thread=material(0x7d7e78,.92);

 box(g,trim,.015,.65,.055,.155,.009,.145,.006,'Gear boot surround');
 for(const s of [-1,1]){
   box(g,edge,.015+s*.075,.656,.055,.004,.003,.141,.001,'Gear boot surround side lip');
   box(g,edge,.015,.656,.055+s*.070,.151,.003,.004,.001,'Gear boot surround end lip');
 }
 // Pleated leather gaiter, tapered asymmetric hand-folded shape.
 const rows=12,sides=28,positions=[],uv=[],indices=[];
 for(let i=0;i<=rows;i++){const t=i/rows,r=.064*(1-t)+.014*t;
  for(let j=0;j<=sides;j++){const a=j/sides*Math.PI*2,fold=.004*Math.sin(6*a+t*7)*(1-t);positions.push(.015+Math.cos(a)*(r+fold),.655+t*.084+.0017*Math.sin(a*6+t*12)*(1-t),.055+Math.sin(a)*(r*.88+fold));uv.push(j/sides,t);if(i<rows&&j<sides){const k=i*(sides+1)+j,l=k+sides+1;indices.push(k,l,k+1,l,l+1,k+1);}}
 }
 const boot=new T.BufferGeometry();boot.setAttribute('position',new T.Float32BufferAttribute(positions,3));boot.setAttribute('uv',new T.Float32BufferAttribute(uv,2));boot.setIndex(indices);boot.computeVertexNormals();mesh(g,boot,leather,0,0,0,'Pleated gear lever leather gaiter');
 const moving=new T.Group();moving.name='Driver gear lever visual';moving.position.set(.015,.74,.055);g.add(moving);
 mesh(moving,new T.CylinderGeometry(.010,.009,.062,20),edge,0,.027,0,'Gear shift stalk');
 const form=p.gear==='classic'?new T.CylinderGeometry(.022,.025,.040,28):p.gear==='rotary'?new T.CylinderGeometry(.026,.023,.042,3):new T.SphereGeometry(.027,24,16);
 const knob=mesh(moving,form,p.gear==='classic'?rubber:leather,0,.065,0,'Model specific gear knob');if(p.gear==='leather')knob.scale.set(.9,1.08,.90);
 const badge=makeTexture(128,128,c=>{c.fillStyle='#222729';c.fillRect(0,0,128,128);c.strokeStyle='#cfd2cd';c.lineWidth=4;c.beginPath();c.moveTo(32,34);c.lineTo(32,86);c.moveTo(64,34);c.lineTo(64,86);c.moveTo(96,34);c.lineTo(96,86);c.moveTo(32,60);c.lineTo(96,60);c.stroke();c.fillStyle='#e0e0d9';c.font='500 20px sans-serif';c.textAlign='center';['1','3','5','2','4','R'].forEach((v,i)=>c.fillText(v,32+i%3*32,i<3?26:111));});
 const cap=mesh(moving,new T.CircleGeometry(.017,24),new T.MeshStandardMaterial({map:badge,roughness:.55}),0,.093,0,'Shift pattern');cap.rotation.x=-Math.PI/2;
 const brakeGroup=new T.Group();brakeGroup.name='Driver handbrake visual';brakeGroup.position.set(.082,.737,-.33);g.add(brakeGroup);const hand=box(brakeGroup,leather,0,.019,.078,.035,.034,.166,.014,'Leather handbrake');hand.rotation.x=-.22;box(brakeGroup,edge,0,.035,.163,.018,.018,.019,.003,'Handbrake release');box(g,rubber,.082,.711,-.285,.050,.020,.098,.005,'Handbrake floor boot');
 box(g,rubber,.062,.652,-.145,.071,.015,.102,.008,'Utility tray liner');
}
// The donor combines the old gear lever, door pulls and vent louvers in
// shared indexed meshes. Remove ONLY their exact disconnected component
// bounds, avoiding duplicates beneath the new physically modelled controls.
export function removeDonorCabinControlsV5(root){
 root.updateMatrixWorld(true);let removed=0;
 root.traverse(n=>{
  if(!n.isMesh||!n.geometry.index||!/^Cockpit[_ ](Machined[_ ]alloy|Window[_ ]seals|Carbon[_ ]satin|Intake[_ ]shadow)$/i.test(n.name))return;
  const source=n.geometry,p=source.attributes.position,idx=source.index,parents=Array.from({length:p.count},(_,i)=>i),same=new Map(),tmp=new T.Vector3();
  const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
  const union=(a,b)=>{parents[find(a)]=find(b);};
  for(let i=0;i<p.count;i++){
   const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*10000)).join(':');if(same.has(k))union(i,same.get(k));else same.set(k,i);
  }
  for(let i=0;i<idx.count;i+=3){union(idx.getX(i),idx.getX(i+1));union(idx.getX(i),idx.getX(i+2));}
  const bounds=new Map();
  for(let i=0;i<p.count;i++){const key=find(i);if(!bounds.has(key))bounds.set(key,new T.Box3());tmp.fromBufferAttribute(p,i);n.localToWorld(tmp);root.worldToLocal(tmp);bounds.get(key).expandByPoint(tmp);}
  const drop=new Set();
  for(const [key,b] of bounds){
   const {min:a,max:c}=b,w=c.x-a.x,h=c.y-a.y,d=c.z-a.z,mid=(a.x+c.x)/2;
   const shiftStem=/Machined/i.test(n.name)&&a.x>-.014&&c.x<.014&&a.y>.67&&c.y<.82&&a.z>-.080&&c.z<-.020&&h>.12&&h<.15;
   const shiftKnob=/Window/i.test(n.name)&&a.x>-.031&&c.x<.031&&a.y>.78&&c.y<.86&&a.z>-.10&&c.z<-.03&&h>.045;
   const brake=/Window/i.test(n.name)&&a.x>.07&&c.x<.12&&a.y>.66&&c.y<.8&&a.z>-.38&&c.z<-.15&&d>.19;
   const pull=/Machined/i.test(n.name)&&Math.abs(mid)>.70&&Math.abs(mid)<.75&&a.y>.81&&c.y<.85&&a.z>-.16&&c.z<-.03&&d>.10&&d<.13&&w<.026;
   const vent=(Math.abs(mid)<.21||Math.abs(mid)>.58)&&a.y>.82&&c.y<.96&&a.z>.282&&c.z<.309&&w<.13&&d<.024;
   if(shiftStem||shiftKnob||brake||pull||vent){drop.add(key);removed++;}
  }
  if(!drop.size)return;
  const keep=[];for(let i=0;i<idx.count;i+=3){const a=idx.getX(i);if(!drop.has(find(a)))keep.push(a,idx.getX(i+1),idx.getX(i+2));}
  const trimmed=source.clone();trimmed.setIndex(keep);n.geometry=trimmed;
 });
 return removed;
}
const seatStyles={
 s15:{color:0x343d43,thread:0x69757f,kind:'cloth',w:.238,ribs:3},
 rx7:{color:0x373439,thread:0x835951,kind:'soft',w:.215,ribs:3},
 aoyama:{color:0x685748,thread:0x93806c,kind:'vinyl',w:.260,ribs:4},
 kaze:{color:0x505348,thread:0x74786b,kind:'cloth',w:.244,ribs:5}
};
function seatSurface(root,targets,x,z){
 root.updateMatrixWorld(true);const start=root.localToWorld(new T.Vector3(x,.79,z)),dir=new T.Vector3(0,-1,0).transformDirection(root.matrixWorld);const ray=new T.Raycaster(start,dir,0,.33);
 for(const h of ray.intersectObjects(targets,false)){const p=root.worldToLocal(h.point.clone());if(p.y>.47&&p.y<.68)return p.y;}
 return null;
}
export function addCabinSeatsV5(root,g,spec){
 const s=seatStyles[spec.id]||seatStyles.s15,targets=[];
 root.traverse(o=>{if(o.isMesh&&/^Cockpit[_ ]Alcantara$/i.test(o.name))targets.push(o);});
 const pad=material(s.color,.87,0,s.kind),thread=material(s.thread,.91),black=material(0x191d20,.88,0,'soft');
 for(const side of [-1,1]){
  const x=side*.411,z=-.21,length=.31;
  const y=seatSurface(root,targets,x,z),yf=seatSurface(root,targets,x,z+.13),yb=seatSurface(root,targets,x,z-.13);
  if(y!==null&&yf!==null&&yb!==null&&Math.abs(yf-yb)<.08){
   const insert=new T.Group();insert.name='V5 fitted seat cushion';insert.position.set(x,y+.010,z);insert.rotation.x=-Math.atan2(yf-yb,.26);g.add(insert);
   box(insert,pad,0,0,0,s.w,.024,length,.010,'Seat upholstery center pad');
   for(let i=0;i<s.ribs;i++){const dz=-length*.36+i*length*.72/Math.max(1,s.ribs-1);tube(insert,thread,[[-s.w*.43,.011,dz],[-s.w*.22,.013,dz],[0,.014,dz],[s.w*.22,.013,dz],[s.w*.43,.011,dz]],.0008);}
  }
  // Backrest insert placed just forward of the original seat's front face,
  // safely behind the unchanged driver eye (z=-.262).
  const back=box(g,pad,x,.850,-.365,s.w,.283,.022,.012,'V5 stitched seat back insert');back.rotation.x=-.11;
  for(let i=0;i<s.ribs;i++){const yy=.743+i*.212/Math.max(1,s.ribs-1),zz=-.351-(yy-.85)*.11;tube(g,thread,[[x-s.w*.42,yy,zz],[x,yy+.003,zz+.001],[x+s.w*.42,yy,zz]],.00075);}
  // Small shoulder harness strap keepers on the original backrest, not
  // attached to the driver or steering animation.
  for(const a of [-1,1])box(g,black,x+a*.070,.988,-.394,.027,.035,.014,.003,'Seat harness keeper');
 }
}
function surfaceProbe(root,targets,x,z){
 root.updateMatrixWorld(true);const start=root.localToWorld(new T.Vector3(x,1.12,z)),dir=new T.Vector3(0,-1,0).transformDirection(root.matrixWorld);const ray=new T.Raycaster(start,dir,0,.36);
 const hits=ray.intersectObjects(targets,false);
 for(const h of hits){const p=root.worldToLocal(h.point.clone());if(p.y>.91&&p.y<1.035)return p.y;}
 return null;
}
export function addCabinDashV5(root,g,spec){
 const p=cabinV5Profile(spec.id),edge=material(p.edge,.46,.38,p.finish),trim=material(p.trim,.70,.08,p.finish),black=material(0x181b1c,.86,0,'vinyl');
 // Model-specific fascia garnish, glove-box latch and metal/plastic belt.
 // All parts remain below the original window sill.
 box(g,trim,.445,.911,.236,.250,.039,.012,.005,'Passenger dash garnish');
 box(g,edge,.445,.920,.228,.226,.008,.003,.001,'Passenger trim inlay');
 box(g,black,.458,.827,.179,.104,.022,.009,.005,'Glovebox latch recess');
 box(g,edge,.458,.827,.173,.070,.009,.008,.002,'Glovebox latch');
 const logo=makeTexture(512,80,c=>{c.fillStyle='#222829';c.fillRect(0,0,512,80);c.fillStyle=p.detail;c.font='500 29px sans-serif';c.textAlign='center';c.fillText(spec.id==='kaze'?'TWIN CAM  16':spec.id==='rx7'?'ROTARY  TWIN TURBO':spec.id==='aoyama'?'PASSENGER  AIRBAG':'SRS AIRBAG',256,50);});
 plate(g,.445,.901,.228,.184,.014,logo,.08,'Passenger fascia legend');
 // Dash-top demister grills are placed by downward ray probes against
 // the real imported dashboard. Invalid/abrupt surfaces simply get no overlay.
 const targets=[];root.traverse(o=>{if(o.isMesh&&(/^Cockpit[_ ]Carbon[_ ]satin$/i.test(o.name)||o.name==='V6 structural dashboard'))targets.push(o);});
 const grillTex=makeTexture(256,64,c=>{c.fillStyle='#252a2d';c.fillRect(0,0,256,64);c.strokeStyle='#626769';c.lineWidth=2;c.strokeRect(3,3,250,58);for(let i=0;i<19;i++){c.fillStyle='#111416';c.fillRect(12+i*12,8,7,48);c.fillStyle='#484c4d';c.fillRect(12+i*12,8,2,48);}});
 for(const x of [-.50,-.25,.25,.50]){
  const z=.51,y=surfaceProbe(root,targets,x,z),yl=surfaceProbe(root,targets,x-.070,z),yr=surfaceProbe(root,targets,x+.070,z);
  if(y===null||yl===null||yr===null||Math.abs(yl-yr)>.018||Math.abs(y-(yl+yr)/2)>.009)continue;
  const out=mesh(g,new T.PlaneGeometry(.145,.042),new T.MeshStandardMaterial({map:grillTex,roughness:.86,side:T.DoubleSide}),x,y+.003,z,'Fitted dash demister grille');out.rotation.x=-Math.PI/2;out.rotation.z=Math.atan2(yr-yl,.14);
 }
}
