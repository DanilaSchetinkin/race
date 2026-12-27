import {protectResource} from './resourcesV7.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Original vehicle-scale profiles, not scans of the manufacturers' cars.
// Every model gets its own shaped dashboard, tunnel, full door shell and
// seat structure. Controls and optical/camera mounts are intentionally fixed.
const PROFILES={
 s15:{upper:0x30353b,lower:0x242a30,accent:0x687179,seat:0x303a43,pad:0x46525b,thread:0x78838b,belt:0x353b3d,finish:'vinyl',seatKind:'cloth',dash:'sport',tunnel:'sport',door:'sport',seatStyle:'sport',seatWidth:.438,baseHeight:.613,backTop:1.074},
 rx7:{upper:0x292a2d,lower:0x202124,accent:0x48484c,seat:0x28272c,pad:0x3e3a41,thread:0x8e5a56,belt:0x823c39,finish:'soft',seatKind:'suede',dash:'wrap',tunnel:'wrap',door:'sweep',seatStyle:'bucket',seatWidth:.408,baseHeight:.601,backTop:1.106},
 aoyama:{upper:0x403b37,lower:0x4c4036,accent:0x78563d,seat:0x6e5f50,pad:0x857663,thread:0xa69a84,belt:0x4d4640,finish:'soft',seatKind:'leather',dash:'sedan',tunnel:'sedan',door:'sedan',seatStyle:'touring',seatWidth:.468,baseHeight:.625,backTop:1.050},
 kaze:{upper:0x353933,lower:0x42463e,accent:0x575b50,seat:0x484a41,pad:0x5b5e51,thread:0x8d9081,belt:0x45473c,finish:'vinyl',seatKind:'retro',dash:'classic',tunnel:'classic',door:'classic',seatStyle:'classic',seatWidth:.430,baseHeight:.612,backTop:1.01}
};
export function cabinStructureProfileV6(id){return PROFILES[id]||PROFILES.s15;}
const maps=new Map(),mats=new Map(),geos=new Map();
function pattern(kind){
 if(maps.has(kind))return maps.get(kind);
 const n=128,a=new Uint8Array(n*n*4),b=new Uint8Array(a.length);
 function rand(x,y){let v=Math.imul(x+120,374761393)+Math.imul(y+71,668265263);v=Math.imul(v^(v>>>13),1274126177);return((v^(v>>>16))>>>0)/4294967295;}
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const r=rand(x,y),u=x/n,v=y/n;let c=.83+.12*r,h=.54+.22*(r-.5);
  if(kind==='wood'){c=.72+.13*Math.sin(v*74+1.6*Math.sin(u*8)+.5*Math.sin(u*29))+.06*r;h=.5+.09*Math.sin(v*74+1.6*Math.sin(u*8));}
  else if(kind==='cloth'||kind==='retro'||kind==='belt'){
   const weave=((Math.floor(x/2)+Math.floor(y/2))%2);c=.72+.14*weave+.04*r;
   if(kind==='retro')c-=.12*(Math.sin(u*6*Math.PI)>.6)+.05*(Math.sin(v*12*Math.PI)>.8);
   h=.44+.17*weave+.05*r;
  }else if(kind==='leather'){const perfor=(x%8-4)**2+(y%8-4)**2<1.6;c=.83+.10*r-(perfor?.22:0);h=.5+.13*(r-.5)-(perfor?.18:0);}
  else if(kind==='satin'){c=.84+.06*Math.sin(y*3)+.04*r;h=.48+.08*Math.sin(y*3)+.035*r;}
  else if(kind==='suede'){c=.76+.13*r;h=.48+.10*r;}
  const i=4*(y*n+x),f=Math.round(T.MathUtils.clamp(c,0,1)*255),d=Math.round(T.MathUtils.clamp(h,0,1)*255);a.set([f,f,f,255],i);b.set([d,d,d,255],i);
 }
 const tex=(p,space)=>{const t=new T.DataTexture(p,n,n,T.RGBAFormat);t.colorSpace=space;t.wrapS=t.wrapT=T.RepeatWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;};
 const out={base:tex(a,T.SRGBColorSpace),height:tex(b,T.NoColorSpace)};protectResource(out.base);protectResource(out.height);maps.set(kind,out);return out;
}
function mat(color,kind='vinyl',rough=.79,metal=0){
 const k=[color,kind,rough,metal].join(':');if(mats.has(k))return mats.get(k);
 const p=pattern(kind);const m=new T.MeshStandardMaterial({color,map:p.base,bumpMap:p.height,bumpScale:kind==='wood'?.00045:kind==='cloth'||kind==='retro'?.0009:.00065,roughness:rough,metalness:metal,side:T.DoubleSide});
 mats.set(k,protectResource(m));return m;
}
function mesh(g,geo,material,name,x=0,y=0,z=0){const o=new T.Mesh(geo,material);o.name=name;o.position.set(x,y,z);o.receiveShadow=true;g.add(o);return o;}
function box(g,m,name,x,y,z,w,h,d,r=.005){
 const k=[w,h,d,r].join(':');if(!geos.has(k))geos.set(k,new RoundedBoxGeometry(w,h,d,3,Math.min(r,w*.24,h*.24,d*.24)));
 return mesh(g,protectResource(geos.get(k)),m,name,x,y,z);
}
function tube(g,m,name,pts,r=.0013){return mesh(g,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),Math.max(10,pts.length*5),r,6,false),m,name);}

// loft cross sections with explicit material bands, planar caps and UVs.
// A section is a closed ring in world-local coordinates. Normals follow the
// formed geometry; double-sided cabin mats keep rear caps robust.
function loft(sections,bands=[],name='',rounded=false){
 // Round upholstery/door cross-sections without overshooting their exact
 // original envelopes. Each cut corner retains its corresponding finish.
 if(rounded){
  const n=sections[0].length;
  sections=sections.map(ring=>ring.flatMap((p,j)=>{
   const q=ring[(j+1)%n];return [[p[0]*.80+q[0]*.20,p[1]*.80+q[1]*.20,p[2]*.80+q[2]*.20],[p[0]*.20+q[0]*.80,p[1]*.20+q[1]*.80,p[2]*.20+q[2]*.80]];
  }));
  bands=Array.from({length:n},(_,j)=>[bands[j]??0,bands[j]??0]).flat();
 }
 const pos=[],uv=[],n=sections[0].length,byMat=new Map();
 const list=m=>{if(!byMat.has(m))byMat.set(m,[]);return byMat.get(m);};
 for(let i=0;i<sections.length;i++)for(let j=0;j<=n;j++){
  pos.push(...sections[i][j%n]);uv.push(i/(sections.length-1)*5,j/n*3);
 }
 // Coalesce all triangle indices by material, not by contour band: at
 // most two draw calls per large formed surface despite many UV bands.
 for(let j=0;j<n;j++){
  const idx=list(bands[j]??0);
  for(let i=0;i<sections.length-1;i++){const a=i*(n+1)+j,b=a+n+1;idx.push(a,b,a+1,b,b+1,a+1);}
 }
 const cap=(i,flip)=>{
  const center=sections[i].reduce((a,p)=>[a[0]+p[0]/n,a[1]+p[1]/n,a[2]+p[2]/n],[0,0,0]),k=pos.length/3,idx=list(0);
  pos.push(...center);uv.push(.5,.5);
  const a=i*(n+1);for(let j=0;j<n;j++)if(flip)idx.push(k,a+j+1,a+j);else idx.push(k,a+j,a+j+1);
 };
 cap(0,true);cap(sections.length-1,false);
 const idx=[],groups=[];for(const [m,items] of [...byMat].sort((a,b)=>a[0]-b[0])){groups.push([idx.length,items.length,m]);idx.push(...items);}
 const geo=new T.BufferGeometry();geo.name=name;geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
 for(const a of groups)geo.addGroup(...a);return geo;
}
function components(root,meshName,select){
 let count=0;root.updateMatrixWorld(true);
 root.traverse(n=>{
  if(!n.isMesh||!n.geometry.index||!meshName.test(n.name))return;
  const source=n.geometry,p=source.attributes.position,idx=source.index,parent=Array.from({length:p.count},(_,i)=>i),same=new Map(),tmp=new T.Vector3();
  const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};const join=(a,b)=>{parent[find(a)]=find(b);};
  for(let i=0;i<p.count;i++){const k=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*10000)).join(':');if(same.has(k))join(i,same.get(k));else same.set(k,i);}
  for(let i=0;i<idx.count;i+=3){join(idx.getX(i),idx.getX(i+1));join(idx.getX(i),idx.getX(i+2));}
  const bounds=new Map();for(let i=0;i<p.count;i++){const k=find(i);if(!bounds.has(k))bounds.set(k,new T.Box3());tmp.fromBufferAttribute(p,i);n.localToWorld(tmp);root.worldToLocal(tmp);bounds.get(k).expandByPoint(tmp);}
  const drop=new Set();for(const [k,b] of bounds)if(select(n.name,b)){drop.add(k);count++;}
  if(!drop.size)return;
  const keep=[];for(let i=0;i<idx.count;i+=3){const a=idx.getX(i);if(!drop.has(find(a)))keep.push(a,idx.getX(i+1),idx.getX(i+2));}
  const clone=source.clone();clone.setIndex(keep);n.geometry=clone;
 });return count;
}
export function removeDonorCabinStructureV6(root){
 return components(root,/^Cockpit[_ ](Alcantara|Carbon[_ ]satin|Harness|Window[_ ]seals|Intake[_ ]shadow)$/i,(name,b)=>{
  const a=b.min,c=b.max,w=c.x-a.x,h=c.y-a.y,d=c.z-a.z,mid=(a.x+c.x)/2;
  const carbon=/Carbon/i.test(name),alc=/Alcantara/i.test(name),seal=/Window/i.test(name),harness=/Harness/i.test(name),shadow=/Intake/i.test(name);
  // Exact donor chassis-space envelopes from both the separate cockpit
  // and native S15: replace the old structural trim only.
  const dash=carbon&&w>1.45&&a.y>.64&&c.y<.95&&a.z>.30&&c.z<.76;
  const dashTop=alc&&w>1.40&&a.y>.88&&c.y<.95&&a.z>.40&&c.z<.78;
  const tunnel=carbon&&w>.24&&w<.28&&a.y>.43&&c.y<.75&&a.z>-.66&&a.z<-.63&&c.z>.47&&c.z<.50;
  const stack=carbon&&w>.28&&w<.31&&a.y>.52&&c.y<.89&&a.z>.17&&c.z<.42;
  const door=carbon&&Math.abs(mid)>.76&&Math.abs(mid)<.80&&w<.10&&a.y>.38&&c.y<.92&&a.z<-1.06&&c.z>.68&&d>1.70;
  const hood=carbon&&mid<-.38&&mid>-.43&&w>.39&&w<.42&&a.y>.81&&c.y<1.015&&a.z>.28&&c.z<.54;
  const seat=alc&&Math.abs(mid)>.20&&Math.abs(mid)<.62&&w<.50&&a.y>.43&&c.y<1.24&&a.z>-.65&&c.z<.06;
  const seatShell=seal&&Math.abs(mid)>.39&&Math.abs(mid)<.43&&w>.44&&w<.48&&a.y>.46&&c.y<1.14&&a.z>-.64&&c.z<-.38;
  const strap=harness&&Math.abs(mid)>.24&&Math.abs(mid)<.58&&w<.09&&a.y>.65&&c.y<1.09&&a.z>-.50&&c.z<-.31;
  const opening=shadow&&Math.abs(mid)>.27&&Math.abs(mid)<.55&&w<.085&&a.y>1.00&&c.y<1.06&&a.z>-.51&&c.z<-.44;
  return dash||dashTop||tunnel||stack||door||hood||seat||seatShell||strap||opening;
 });
}
function dashShape(profile,x){
 const u=x/.77,edge=Math.abs(u),driver=Math.exp(-Math.pow((x+.41)/.26,2)),center=Math.exp(-Math.pow(x/.25,2));
 if(profile.dash==='wrap')return {front:.287-.027*driver-.012*center,mid:.940+.012*driver-.015*edge,back:.939-.025*edge,lower:.664+.022*edge};
 if(profile.dash==='classic')return {front:.296-.004*edge,mid:.932-.008*edge,back:.937-.013*edge,lower:.675-.012*edge};
 if(profile.dash==='sedan')return {front:.292-.008*center,mid:.943-.010*edge,back:.945-.017*edge,lower:.657+.010*edge};
 return {front:.290-.017*driver-.010*center,mid:.944+.006*driver-.016*edge,back:.941-.018*edge,lower:.665+.008*edge};
}
function buildDash(g,p){
 const upper=mat(p.upper,p.finish,.87),lower=mat(p.lower,p.finish,.81),accent=mat(p.accent,p.dash==='sedan'?'wood':p.dash==='sport'?'satin':'vinyl',.56,p.dash==='sport'?.20:0),dark=mat(0x161b1e,'soft',.9);
 const sections=Array.from({length:25},(_,i)=>{
  const x=-.775+i/24*1.55,{front:f,mid:m,back:b,lower:l}=dashShape(p,x),classic=p.dash==='classic';
  return [[x,l,f+.036],[x,l+.040,f+.014],[x,m-.102,f],[x,m-.053,f-.002],[x,m-.021,f+.012],[x,m,f+.075],[x,m+.002,.47],[x,b,.64],[x,b-.014,.749],[x,l+.04,.720],[x,l,.55]];
 });
 const band=[1,1,1,1,0,0,0,0,0,1,1];
 mesh(g,loft(sections,band,'V6 dash moulding'),[upper,lower],'V6 structural dashboard');
 // Full-width belt trim follows each profile's molded front surface.
 const stripSections=Array.from({length:25},(_,i)=>{
  const x=-.74+i/24*1.48,{front:f,mid:m}=dashShape(p,x),y=m-.068,z=f-.008;
  return [[x,y-.006,z],[x,y+.006,z],[x,y+.007,z+.007],[x,y-.007,z+.007]];
 });
 mesh(g,loft(stripSections,[0,0,0,0]),[accent],'V6 molded dashboard belt strip');
 // Individual raised instrument hood: identical optical/gauge anchor points,
 // but angular AE86, round RX-7 and wide sedan arch are distinct.
 const w=p.dash==='classic'?.405:p.dash==='wrap'?.404:p.dash==='sedan'?.425:.412,cx=-.403;
 const hood=Array.from({length:19},(_,i)=>{
  const x=cx-w*.5+w*i/18,u=Math.abs((x-cx)/(w*.5)),arch=p.dash==='classic'?1-Math.pow(u,8):Math.pow(Math.max(0,1-u*u),.6);
  const top=.945+(p.dash==='wrap'?.066:p.dash==='classic'?.055:.061)*arch;
  return [[x,.824,.292],[x,.928,.278],[x,top-.004,.286],[x,top,.346],[x,top-.019,.414],[x,.931,.514],[x,.83,.451]];
 });
 mesh(g,loft(hood,[1,1,0,0,0,0,1]),[upper,dark],'V6 model-specific instrument hood');
 // lower knee panel and glove box contours, behind existing real controls.
 box(g,lower,'V6 driver knee bolster',-.412,.742,.299,.343,.095,.040,.016);
 const glove=box(g,lower,'V6 passenger glove compartment',.447,.785,.279,.404,.125,.040,.014);
 const gap=mat(0x181a1b,'soft',.91);
 tube(g,gap,'V6 glove compartment seam',[[.253,.835,.255],[.248,.765,.255],[.264,.733,.258],[.628,.733,.258],[.645,.762,.255],[.640,.835,.255]],.0015);
}
function buildTunnel(g,p){
 const shell=mat(p.lower,p.finish,.78),top=mat(p.upper,p.tunnel==='classic'?'vinyl':'soft',.84),accent=mat(p.accent,p.tunnel==='sedan'?'wood':p.tunnel==='sport'?'satin':'vinyl',.58,p.tunnel==='sport'?.15:0),black=mat(0x171b1c,'soft',.89);
 const zs=[-.644,-.55,-.39,-.24,-.12,.055,.17,.30,.48];
 const sections=zs.map(z=>{
  const front=(z+.644)/1.124;
  let w=p.tunnel==='sedan'?.136:p.tunnel==='classic'?.108:.122;
  w+=p.tunnel==='wrap'?.025*Math.exp(-Math.pow((z-.3)/.27,2)):.009*front;
  const t=.635+.012*Math.cos(z*4.5)+.028*Math.exp(-Math.pow((z+.23)/.17,2));
  return [[-w,.445,z],[-w,.58,z],[-w*.92,t-.024,z],[-w*.65,t,z],[w*.65,t,z],[w*.92,t-.024,z],[w,.58,z],[w,.445,z]];
 });
 mesh(g,loft(sections,[0,0,0,1,1,0,0,0]),[shell,top],'V6 structural center tunnel');
 const stack=[];
 for(let i=0;i<17;i++){
  const y=.53+i/16*.326,ratio=i/16,w=(p.tunnel==='sedan'?.160:p.tunnel==='classic'?.145:.150)+(.018*ratio);
  const front=.168+.096*Math.pow(ratio,5),back=.400-.027*ratio;
  stack.push([[-w,y,front+.014],[-w*.82,y,front],[w*.82,y,front],[w,y,front+.014],[w,y,back],[-w,y,back]]);
 }
 mesh(g,loft(stack,[0,1,1,0,0,0]),[shell,top],'V6 formed lower console support');
 // trim strip visible around the gear boot, not across the actual moving
 // shaft. Existing gear/handbrake mount coordinates remain untouched.
 box(g,mat(p.accent,p.tunnel==='sedan'?'wood':'vinyl',.77,p.tunnel==='sport'?.06:0),'V6 shift console top plate',.010,.643,.055,.190,.007,.188,.012);
 for(const side of [-1,1])tube(g,accent,'V6 tunnel side trim',[[side*.113,.618,-.54],[side*.115,.636,-.32],[side*.120,.632,-.08],[side*.127,.632,.13]],.0024);
 const tray=box(g,black,'V6 rear utility recess',-.034,.671,-.390,.112,.012,.123,.012);
 if(p.tunnel==='sedan'||p.tunnel==='sport'){
  const ring=mesh(g,new T.TorusGeometry(.026,.003,6,32),accent,'V6 cupholder lip',-.034,.679,-.39);ring.rotation.x=-Math.PI/2;
  const disk=mesh(g,new T.CircleGeometry(.025,32),black,'V6 cupholder recess',-.034,.675,-.39);disk.rotation.x=-Math.PI/2;
 }
}
function buildDoors(g,p){
 const skin=mat(p.lower,p.finish,.84),upper=mat(p.upper,p.finish,.82),accent=mat(p.accent,p.door==='sedan'?'wood':p.door==='sport'?'satin':'vinyl',.65,p.door==='sport'?.18:0),dark=mat(0x1b2022,'soft',.91);
 for(const side of [-1,1]){
  const sections=Array.from({length:21},(_,i)=>{
   const z=-1.071+i/20*1.761,t=i/20,front=Math.pow(Math.max(0,t-.86)/.14,2),rear=Math.pow(Math.max(0,.12-t)/.12,2);
   const top=.909-.018*front-.045*rear,low=.409+.042*front+.04*rear;
   const absX=.751+.012*front+.010*rear+(p.door==='sweep'?.009*Math.sin(t*5):0);
   return [[side*.822,low,z],[side*(absX+.012),low,z],[side*absX,low+.105,z],[side*(absX-.008),top-.18,z],[side*(absX-.003),top-.035,z],[side*(absX+.010),top,z],[side*.826,top,z]];
  });
  mesh(g,loft(sections,[0,0,0,0,1,1,0],'Door formed shell',true),[skin,upper],(side<0?'Driver':'Passenger')+' V6 formed door shell');
  // fitted sill and sculpted lower storage pocket; the V5 release/switch
  // details mount into the new door card unchanged.
  tube(g,accent,'V6 door upper belt trim',[[side*.739,.885,-.92],[side*.742,.899,-.6],[side*.738,.901,-.18],[side*.740,.893,.38],[side*.756,.882,.57]],.0042);
  const pocket=box(g,dark,'V6 lower door map pocket',side*.735,.552,-.29,.032,.105,.50,.014);
  tube(g,accent,'V6 door pocket lip',[[side*.714,.596,-.49],[side*.714,.605,-.39],[side*.714,.605,-.12],[side*.714,.596,-.055]],.003);
 }
}
function belt(g,m,name,pts,w=.043){
 const curve=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),pos=[],uv=[],idx=[],n=20;
 for(let i=0;i<=n;i++){const t=i/n,c=curve.getPoint(t),dir=curve.getTangent(t),a=new T.Vector3(1,0,0).addScaledVector(dir,-dir.x).normalize();if(a.lengthSq()<.1)a.set(0,0,1);
  for(const s of [-1,1]){const v=c.clone().addScaledVector(a,s*w*.5);pos.push(v.x,v.y,v.z);uv.push(s<0?0:1,t*5);}
  if(i<n){const k=i*2;idx.push(k,k+1,k+2,k+1,k+3,k+2);}
 }
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();return mesh(g,geo,m,name);
}
function buildSeats(g,p){
 const sideMat=mat(p.seat,p.seatKind,.86),pad=mat(p.pad,p.seatKind,.85),thread=mat(p.thread,'belt',.9),baseMat=mat(0x24272a,'soft',.84),metal=mat(0x73787b,'satin',.52,.40),strap=mat(p.belt,'belt',.88),slots=mat(0x151719,'soft',.92);
 for(const side of [-1,1]){
  const x=side*.411,w=p.seatWidth*.5,bTop=p.baseHeight,seatSport=p.seatStyle==='sport'||p.seatStyle==='bucket';
  const baseZ=[-.49,-.40,-.26,-.10,.02,.065];
  const base=baseZ.map((z,i)=>{
   const f=i/(baseZ.length-1),ww=w*(f>.85?.86:f<.08?.88:1),top=bTop+.020*Math.sin(f*Math.PI),bolster=seatSport?.048:p.seatStyle==='touring'?.024:.025;
   return [[x-ww,.454,z],[x-ww*.98,top-.048,z],[x-ww*.81,top+bolster,z],[x-ww*.52,top+.001,z],[x,top-.003,z],[x+ww*.52,top+.001,z],[x+ww*.81,top+bolster,z],[x+ww*.98,top-.048,z],[x+ww,.454,z]];
  });
  mesh(g,loft(base,[0,0,0,1,1,0,0,0,0],'Seat cushion',true),[sideMat,pad],(side<0?'Driver':'Passenger')+' V6 shaped seat cushion');
  // Seat rails/end caps stay below the eye and the actual footwell.
  for(const s of [-1,1]){box(g,baseMat,'V6 seat rail',x+s*w*.61,.427,-.20,.033,.031,.45,.004);box(g,metal,'V6 seat rail cap',x+s*w*.61,.425,.017,.024,.021,.043,.003);}
  const ys=[.555,.64,.76,.90,.98,p.backTop],back=[];
  for(let i=0;i<ys.length;i++){
   const y=ys[i],t=i/(ys.length-1),ww=w*(i===0?.88:i===5?.76:1),z=-.354-.095*t,bolster=seatSport?.051:p.seatStyle==='touring'?.024:.019;
   back[i]=[[x-ww,y,z-.076],[x-ww,y,z-.020],[x-ww*.80,y,z+bolster],[x-ww*.54,y,z+.004],[x,y,z],[x+ww*.54,y,z+.004],[x+ww*.80,y,z+bolster],[x+ww,y,z-.020],[x+ww,y,z-.076]];
  }
  mesh(g,loft(back,[0,0,0,1,1,0,0,0,0],'Seat back',true),[sideMat,pad],(side<0?'Driver':'Passenger')+' V6 contoured seat back');
  // Integrated sport bucket or adjustable period headrest.
  if(p.seatStyle==='bucket'){
   box(g,sideMat,'V6 integrated bucket headrest',x,1.10,-.477,.315,.177,.126,.040);
   for(const s of [-1,1])box(g,slots,'V6 shoulder harness pass through',x+s*.065,1.038,-.413,.052,.025,.013,.007);
  }else{
   for(const s of [-1,1]){const pole=mesh(g,new T.CylinderGeometry(.008,.008,.072,12),metal,'V6 headrest post',x+s*.064,p.backTop+.028,-.459);}
   const h=p.seatStyle==='touring'?.142:p.seatStyle==='classic'?.115:.136;
   const head=box(g,sideMat,'V6 padded headrest',x,p.backTop+.056+h*.5,-.478,p.seatStyle==='touring'?.285:.253,h,.132,.029);
  }
  // Seam ribs follow the real formed seat surfaces; no floating overlays.
  const ribs=p.seatStyle==='classic'?5:p.seatStyle==='touring'?4:3;
  for(let j=0;j<ribs;j++){
   const z=-.34+j*.34/Math.max(1,ribs-1),top=bTop+.020*Math.sin((z+.49)/.555*Math.PI);
   tube(g,thread,'V6 upholstery stitched cushion rib',[[x-w*.49,top+.003,z],[x,top+.001,z],[x+w*.49,top+.003,z]],.00085);
   const y=.68+j*.27/Math.max(1,ribs-1),t=(y-.555)/(p.backTop-.555),zz=-.351-.095*t;
   tube(g,thread,'V6 upholstery stitched back rib',[[x-w*.50,y,zz+.006],[x,y,zz+.004],[x+w*.50,y,zz+.006]],.00085);
  }
  if(seatSport){
   for(const s of [-1,1])belt(g,strap,'V6 shoulder harness webbing',[[x+s*.075,1.065,-.425],[x+s*.077,.99,-.421],[x+s*.082,.85,-.394],[x+s*.085,.70,-.361],[x+s*.074,.61,-.32]],.040);
  }else{
   belt(g,strap,'V6 three point belt parked webbing',[[side*.69,1.183,-.68],[side*.67,1.00,-.62],[side*.664,.79,-.56],[side*.66,.60,-.49]],.046);
  }
  box(g,baseMat,'V6 seatbelt buckle',side*.245,.625,-.415,.037,.060,.040,.006);
  box(g,mat(0xa7352d,'vinyl',.73),'V6 seatbelt release button',side*.245,.654,-.415,.023,.009,.022,.002);
 }
}
export function addCabinStructureV6(root,detail,spec){
 const count=removeDonorCabinStructureV6(root),profile=cabinStructureProfileV6(spec.id);
 const group=new T.Group();group.name='V6 cabin structural '+spec.id;group.userData.replacedStructureParts=count;detail.add(group);
 buildDash(group,profile);buildTunnel(group,profile);buildDoors(group,profile);buildSeats(group,profile);
 return {group,count};
}
