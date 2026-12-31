import {mergeStaticRoots} from "./staticMergeV7.js";
import {protectResource} from './resourcesV7.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { attachCockpitDriverV3 } from './cockpitDriverV3.js';
import { addCabinStructureV6 } from './cabinStructureV6.js';
import { cabinV5Profile, addCabinConsoleV5, addCabinDoorsV5, addCabinGearV5, addCabinDashV5, addCabinSeatsV5, removeDonorCabinControlsV5 } from './cabinDetailV5.js';

// Model-specific original dashboards, fitted to the existing right-hand-drive
// shell and camera eye. All dimensions below are metres in vehicle space.
const STYLES = {
  s15:      {label:'S15', trim:0x25282c, accent:0x5b6065, ink:'#f1e8ca', screen:'#efae51', rpm:9000, red:7200, layout:'three', radio:'single', wheel:'sport', vent:'slot'},
  rx7:      {label:'ROTARY', trim:0x242323, accent:0x26282a, ink:'#ffb05d', screen:'#e37735', rpm:10000, red:8500, layout:'tach', radio:'single', wheel:'three', vent:'round'},
  aoyama:   {label:'AOYAMA', trim:0x3b342f, accent:0x594034, ink:'#bde4d8', screen:'#a3dbc0', rpm:8000, red:6500, layout:'classic', radio:'double', wheel:'four', vent:'slot'},
  kaze:     {label:'KAZE', trim:0x242b2a, accent:0x4a4b40, ink:'#e1efc9', screen:'#b8d29b', rpm:8000, red:7200, layout:'classic', radio:'single', wheel:'three', vent:'slot'},
  guren:    {label:'GUREN', trim:0x1e202b, accent:0x545962, ink:'#d2e7ff', screen:'#93b9f4', rpm:9000, red:7500, layout:'tach', radio:'sport', wheel:'sport', vent:'round'},
  soryu:    {label:'SORYU', trim:0x242934, accent:0x5c646b, ink:'#f0f7ff', screen:'#8fd6ff', rpm:8500, red:7200, layout:'digital', radio:'double', wheel:'three', vent:'slot'},
  kurogane: {label:'KUROGANE', trim:0x302d28, accent:0x665748, ink:'#f6d79e', screen:'#e5b76d', rpm:8500, red:7200, layout:'three', radio:'double', wheel:'four', vent:'slot'},
};
const geom = new Map();
function boxGeo(w,h,d,r=.005){
  const key=[w,h,d,r].join(':');
  if(!geom.has(key)) geom.set(key,new RoundedBoxGeometry(w,h,d,2,Math.min(r,w*.24,h*.24,d*.24)));
  return protectResource(geom.get(key));
}
function surface(color,roughness=.7,metalness=0){return new T.MeshStandardMaterial({color,roughness,metalness});}
function mesh(group,g,m,x,y,z){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.receiveShadow=true;group.add(o);return o;}
function box(group,m,x,y,z,w,h,d,r=.005,name=''){const o=mesh(group,boxGeo(w,h,d,r),m,x,y,z);o.name=name;return o;}
function tube(group,m,points,r=.0025){const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));return mesh(group,new T.TubeGeometry(curve,Math.max(4,points.length*3),r,4,false),m,0,0,0);}
function canvas(w,h,paint){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');paint(ctx,c);const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return [tex,ctx,c];}
function graphic(group,x,y,z,w,h,texture,emission=.18){const material=new T.MeshStandardMaterial({map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:emission,roughness:.7,metalness:0});const o=mesh(group,new T.PlaneGeometry(w,h),material,x,y,z);o.rotation.y=Math.PI;return o;}
function labelTexture(label,ink,bg='#181b1e'){return canvas(512,96,(ctx)=>{ctx.fillStyle=bg;ctx.fillRect(0,0,512,96);ctx.fillStyle=ink;ctx.font='bold 34px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,49);})[0];}
function dialTexture(style,max,unit,step,red,glow=false){return canvas(512,512,(g)=>{
  const cx=256,cy=256;
  g.fillStyle=glow?'#000000':'#111416';g.fillRect(0,0,512,512);
  const disk=g.createRadialGradient(cx,cy,20,cx,cy,250);disk.addColorStop(0,'#23282a');disk.addColorStop(.75,'#141819');disk.addColorStop(1,'#070909');if(!glow){g.fillStyle=disk;g.beginPath();g.arc(cx,cy,247,0,Math.PI*2);g.fill();}
  g.strokeStyle=glow?'#000000':'#5e6868';g.lineWidth=3;g.beginPath();g.arc(cx,cy,238,0,Math.PI*2);g.stroke();
  g.strokeStyle=glow?'#000000':'#333939';g.lineWidth=2;g.beginPath();g.arc(cx,cy,229,0,Math.PI*2);g.stroke();
  // Fine, concentric dial print and model-era numerals.
  for(let i=0;i<4;i++){g.strokeStyle=glow?'#000000':'rgba(103,114,112,.07)';g.lineWidth=1;g.beginPath();g.arc(cx,cy,83+i*20,0,Math.PI*2);g.stroke();}
  const angle=v=>Math.PI*.75+v/max*Math.PI*1.5;
  if(red){g.strokeStyle='#9f3a32';g.lineWidth=18;g.beginPath();g.arc(cx,cy,213,angle(red),angle(max));g.stroke();}
  for(let i=0;i<=max;i+=step/5){const a=angle(i),major=Math.round(i/step)*step===i,r0=major?174:197;g.strokeStyle=major?style.ink:(glow?'#34403d':'#7d8582');g.lineWidth=major?6:2.7;g.beginPath();g.moveTo(cx+Math.cos(a)*r0,cy+Math.sin(a)*r0);g.lineTo(cx+Math.cos(a)*225,cy+Math.sin(a)*225);g.stroke();if(major){g.font=style.label==='KAZE'?'500 34px monospace':style.label==='ROTARY'?'italic 600 38px sans-serif':'600 35px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillStyle=style.ink;g.fillText(unit==='x1000'?String(i/1000):String(i),cx+Math.cos(a)*142,cy+Math.sin(a)*142);}}
  g.fillStyle=style.ink;g.font='24px sans-serif';g.textAlign='center';g.fillText(unit,256,337);g.font='bold 22px sans-serif';g.fillText(style.label,256,367);
  // A low-contrast stepped ring beneath the tick scale reduces the flat
  // sticker look; warning marks remain restrained and do not claim state.
  if(unit==='km/h'){g.fillStyle='#101414';g.fillRect(197,385,118,25);g.strokeStyle='#525b5b';g.lineWidth=1;g.strokeRect(197,385,118,25);g.fillStyle=style.ink;g.font='19px monospace';g.fillText('km/h',256,403);}
})[0];}
function dial(group,style,materials,x,y,size,kind){const z=.254;
  const housing=mesh(group,new T.CylinderGeometry(size*.53,size*.53,.013,48),materials.black,x,y,z+.006);housing.rotation.x=Math.PI/2;
  mesh(group,new T.TorusGeometry(size*.502,size*.013,8,64),materials.metal,x,y,z-.003).name='V5 gauge bezel';
  mesh(group,new T.TorusGeometry(size*.479,size*.009,6,56),materials.satin,x,y,z-.004).name='V5 inset dial ring';
  const max=kind==='tach'?style.rpm:kind==='speed'?(style.label==='KAZE'?200:240):100;
  const step=kind==='tach'?1000:kind==='speed'?40:20;
  const face=graphic(group,x,y,z-.002,size,size,dialTexture(style,max,kind==='tach'?'x1000':kind==='speed'?'km/h':kind==='boost'?'BOOST %':'LOAD %',step,kind==='tach'?style.red:0),.62);
  face.material.emissiveMap=dialTexture(style,max,kind==='tach'?'x1000':kind==='speed'?'km/h':kind==='boost'?'BOOST %':'LOAD %',step,kind==='tach'?style.red:0,true);face.material.emissiveIntensity=style.label==='ROTARY'?.64:style.label==='KAZE'?.49:.54;
  // Needle rotates on the front plane, independent of the original model needles.
  const pivot=new T.Group();pivot.position.set(x,y,z-.006);pivot.rotation.y=Math.PI;group.add(pivot);
  const needle=box(pivot,materials.needle,0,size*.185,0,size*.018,size*.39,.0025,.0006);
  box(pivot,materials.satin,0,-size*.045,0,size*.028,size*.09,.0035,.0008);
  mesh(pivot,new T.CylinderGeometry(size*.036,size*.036,.004,20),materials.black,0,0,.002).rotation.x=Math.PI/2;
  mesh(pivot,new T.SphereGeometry(size*.047,10,6),materials.metal,0,0,0);
  let previous=-Infinity;
  return value=>{const norm=T.MathUtils.clamp((Number(value)||0)/max,0,1);if(norm===previous)return;previous=norm;pivot.rotation.z=Math.PI*.75-Math.PI*1.5*norm;};
}
function dynamicScreen(group,style,x,y,z,w,h,isCluster){const [tex,g,c]=canvas(512,192,(ctx)=>{});graphic(group,x,y,z,w,h,tex,isCluster?.62:.38);let key='';return state=>{
  const speed=Math.max(0,Math.round(Math.abs(state.speed||0)*3.6)), rpm=Math.round((state.rpm||0)/100), gear=(state.reverse?'R':state.gear||'N'), next=isCluster?`${speed}|${rpm}|${gear}`:'radio';if(key===next)return;key=next;
  g.fillStyle='#101718';g.fillRect(0,0,c.width,c.height);g.fillStyle=style.screen;g.font='bold 23px monospace';g.fillText(isCluster?'DRIVE':style.label==='ROTARY'?'FM1   STEREO':style.label==='KAZE'?'TUNER  CH 03':style.label==='S15'?'CD   AUX  01':'AUDIO   FM 81.3',18,30);
  if(isCluster){g.font='bold 96px monospace';g.fillText(String(speed).padStart(3,' '),24,125);g.font='24px monospace';g.fillText('km/h',214,126);g.font='bold 66px monospace';g.fillText(String(gear),390,126);g.font='22px monospace';g.fillText('GEAR',385,150);}else{g.font='bold 54px monospace';g.fillText(style.label==='ROTARY'?'81.3 FM':style.label==='KAZE'?'76.0 FM':style.label==='S15'?'AUX 01':'22:48',20,105);g.font='24px sans-serif';g.fillText(style.label==='AOYAMA'?'A/C   21°C      AUTO':style.label==='KAZE'?'VOL 12   MONO':'VOL 18    EQ FLAT',18,151);}
  if(isCluster){for(let i=0;i<24;i++){g.fillStyle=i/24<rpm*100/style.rpm?style.screen:'#273234';g.fillRect(17+i*20,169,16,10);}}
  tex.needsUpdate=true;
};}
function vent(group,m,x,y,z,w,h,round){
  if(round){
    mesh(group,new T.TorusGeometry(w*.455,.0045,8,40),m.metal,x,y,z-.007).name='V5 round vent bezel';
    mesh(group,new T.TorusGeometry(w*.398,.003,6,36),m.satin,x,y,z-.0095);
    const inset=mesh(group,new T.CircleGeometry(w*.445,36),m.black,x,y,z-.001);inset.rotation.y=Math.PI;
    for(let i=-2;i<=2;i++){const dy=i*w*.125,len=2*Math.sqrt(Math.max(.0001,(w*.38)**2-dy*dy));const flap=box(group,m.satin,x,y+dy,z-.011,len,.0035,.008,.001);flap.rotation.x=.15;}
    box(group,m.metal,x,y,z-.016,.018,.006,.007,.002).name='V5 round vent adjuster';
  }else{
    box(group,m.satin,x,y,z,w,h,.018,.004,'V5 vent surround');
    box(group,m.black,x,y,z-.010,w*.89,h*.80,.009,.003,'V5 recessed vent throat');
    const div=5;for(let i=0;i<div;i++){const flap=box(group,m.satin,x,y-h*.28+i*h*.14,z-.017,w*.80,.0042,.008,.001);flap.rotation.x=.17;}
    box(group,m.black,x+w*.35,y,z-.018,.008,h*.57,.008,.001);
    box(group,m.metal,x,y,z-.022,.015,.013,.008,.002,'V5 vent adjuster');
  }
}
// Four original fascia contours: the rotary sweep tapers to its centre,
// sedan has a wide flat top, compact has scallops, S15 has a sloped radio pod.
function fascia(group,m,x,y,z,w,h,kind){
  const a=w/2,b=h/2,sh=new T.Shape();
  if(kind==='rx7'){
    sh.moveTo(-a*.89,-b*.86);sh.quadraticCurveTo(-a*1.04,-b*.25,-a*.97,b*.43);sh.quadraticCurveTo(-a*.88,b*.98,-a*.35,b*.98);sh.lineTo(a*.60,b*.85);sh.quadraticCurveTo(a*1.02,b*.78,a*.94,b*.25);sh.lineTo(a*.66,-b*.89);sh.closePath();
  }else if(kind==='aoyama'){
    sh.moveTo(-a,-b*.81);sh.lineTo(-a,b*.63);sh.quadraticCurveTo(-a,b,-a*.85,b);sh.lineTo(a*.87,b);sh.quadraticCurveTo(a,b,a,b*.63);sh.lineTo(a,-b*.81);sh.quadraticCurveTo(a*.1,-b*1.05,-a,-b*.81);sh.closePath();
  }else if(kind==='kaze'){
    sh.moveTo(-a*.78,-b);sh.lineTo(-a,b*.4);sh.quadraticCurveTo(-a*.94,b,-a*.50,b);sh.quadraticCurveTo(0,b*.77,a*.5,b);sh.quadraticCurveTo(a*.94,b,a,b*.4);sh.lineTo(a*.78,-b);sh.closePath();
  }else{
    sh.moveTo(-a*.92,-b);sh.lineTo(-a,b*.53);sh.quadraticCurveTo(-a*.9,b,-a*.6,b);sh.lineTo(a*.77,b*.83);sh.quadraticCurveTo(a,b*.78,a,b*.37);sh.lineTo(a*.83,-b);sh.closePath();
  }
  const geo=new T.ExtrudeGeometry(sh,{depth:.021,bevelEnabled:true,bevelThickness:.004,bevelSize:.004,bevelSegments:2,steps:1,curveSegments:12});
  return mesh(group,geo,m,x,y,z-.012);
}
function button(group,m,x,y,z,w=.034,h=.014){box(group,m.black,x,y,z,w,h,.008,.002);box(group,m.indicator,x,y+.002,z-.005,w*.47,.002,.001,.0004);}

// UVs are deliberately added only to the original untextured cockpit
// materials, never to the vehicle shell or steering geometry.  A tight
// embossed grain breaks up broad dashboard specular areas in headlights.
function cabinGrain(carbon){
  const [texture]=canvas(256,256,(g)=>{
    let r=0x9e3779b9;const rand=()=>{r=(Math.imul(r,1664525)+1013904223)|0;return(r>>>0)/4294967296};
    g.fillStyle='#b9b9b9';g.fillRect(0,0,256,256);
    if(carbon){for(let y=0;y<256;y+=8)for(let x=0;x<256;x+=8){g.fillStyle=((x+y)/8)%2?'#cdcdcd':'#9f9f9f';g.fillRect(x,y,8,8);g.fillStyle='#9f9f9f3b';g.fillRect(x,y,8,1);}}
    else for(let i=0;i<11500;i++){const k=Math.floor(150+rand()*75);g.fillStyle=`rgb(${k},${k},${k})`;g.fillRect(rand()*256,rand()*256,.5+rand()*1.8,.5+rand()*2.2);}
  });
  texture.wrapS=texture.wrapT=T.RepeatWrapping;const bump=texture.clone();bump.colorSpace=T.NoColorSpace;bump.needsUpdate=true;return {texture,bump};
}
function textureCabin(root,style,spec){
  const grain=cabinGrain(false),weave=cabinGrain(true);
  root.traverse(node=>{
    if(!node.isMesh||!node.name.startsWith('Cockpit'))return;
    const source=node.material;if(!source||Array.isArray(source))return;
    const name=source.name||'';const isFabric=name==='Alcantara',isCarbon=name==='Carbon satin';
    if(!isFabric&&!isCarbon&&name!=='Cluster'&&name!=='Harness')return;
    const mat=node.material=source.clone();
    if(name==='Cluster'){mat.color.setHex(0x282e2e);mat.roughness=.82;return;}
    if(name==='Harness'){mat.color.setHex(['aoyama','kurogane'].includes(spec.id)?0x342e2a:['rx7','guren'].includes(spec.id)?0xb53739:0x5d6570);return;}
    mat.color.setHex(isFabric?style.trim:style.accent);mat.roughness=isFabric?.92:.56;mat.metalness=isFabric?0:.18;
    if(!node.geometry.attributes.uv){
      const geometry=node.geometry=node.geometry.clone();const pos=geometry.attributes.position,n=geometry.attributes.normal;const uv=new Float32Array(pos.count*2);
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),nx=Math.abs(n.getX(i)),ny=Math.abs(n.getY(i)),nz=Math.abs(n.getZ(i));
        if(ny>=nx&&ny>=nz){uv[i*2]=x*30;uv[i*2+1]=z*30;}
        else if(nx>=nz){uv[i*2]=z*30;uv[i*2+1]=y*30;}
        else {uv[i*2]=x*30;uv[i*2+1]=y*30;}
      }
      geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    const map=isFabric?grain:weave;mat.map=map.texture;mat.bumpMap=map.bump;mat.bumpScale=isFabric?.010:.006;
  });
}

// The donor cockpit has only two black mirror support stubs in the generic
// GLB. Add actual handed housings around those stubs (native S15 unchanged).
// Their glass samples the existing night environment probe, not the rear
// camera. No extra scene render, camera or gameplay logic is involved.
const sideMirrorProfiles={
  aoyama:{w:.235,h:.124,d:.133,x:.987,y:1.003,z:.481,p:.70,angle:.23},
  rx7:{w:.220,h:.111,d:.148,x:.979,y:1.002,z:.488,p:1.0,angle:.29},
  kaze:{w:.203,h:.119,d:.112,x:.956,y:.994,z:.477,p:.80,angle:.22}
};
export function cockpitSideMirrorProfile(id){return sideMirrorProfiles[id]??null;}
function mirrorLoft(profile,side,rings,steps=40,cap=false){
  const pos=[],idx=[],uv=[];
  const point=(a,scale,z)=>{
    const x=Math.sign(Math.cos(a))*Math.pow(Math.abs(Math.cos(a)),profile.p);
    const y=Math.sign(Math.sin(a))*Math.pow(Math.abs(Math.sin(a)),profile.p);
    return [profile.w*.5*scale*x,profile.h*.5*scale*(y*(1-.12*x*side)+.065*x*side),z];
  };
  for(let k=0;k<rings.length;k++)for(let j=0;j<=steps;j++){
    const [z,scale]=rings[k],a=j/steps*2*Math.PI;
    pos.push(...point(a,scale,z));uv.push(j/steps,k/Math.max(1,rings.length-1));
    if(k<rings.length-1&&j<steps){const n=k*(steps+1)+j,l=n+steps+1;idx.push(n,n+1,l,l,n+1,l+1);}
  }
  if(cap){const base=pos.length/3,ring=(rings.length-1)*(steps+1);pos.push(0,0,rings.at(-1)[0]);uv.push(.5,.5);for(let j=0;j<steps;j++)idx.push(base,ring+j,ring+j+1);}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
function addCockpitSideMirrors(detail,spec){
  const profile=cockpitSideMirrorProfile(spec.id);if(!profile)return;
  const paint=new T.MeshPhysicalMaterial({color:spec.color,roughness:.27,metalness:.43,clearcoat:.76,clearcoatRoughness:.22,envMapIntensity:1});
  const rubber=new T.MeshStandardMaterial({color:0x191c20,roughness:.69,metalness:.1});
  const glass=new T.MeshPhysicalMaterial({color:0x98a9be,roughness:.105,metalness:1,envMapIntensity:1.7,clearcoat:.35,clearcoatRoughness:.08,side:T.DoubleSide});
  for(const side of [-1,1]){
    const assembly=new T.Group();assembly.name=(side<0?'Right':'Left')+' cockpit side mirror';assembly.position.set(side*profile.x,profile.y,profile.z);assembly.rotation.y=side*profile.angle;detail.add(assembly);
    // shell smoothly narrows towards the aero nose. Its open rear lip is
    // trimmed with a proper black gasket and slightly convex optical face.
    const d=profile.d/2;
    mesh(assembly,mirrorLoft(profile,side,[[-d*.78,1],[-d*.30,1.02],[d*.30,.88],[d*.80,.55],[d,.16],[d*1.01,.001]],40,true),paint,0,0,0).name='Side mirror painted cap';
    mesh(assembly,mirrorLoft(profile,side,[[-d*.77,1.02],[-d*1.00,.97],[-d*1.02,.86],[-d*.84,.84]],40),rubber,0,0,0).name='Side mirror rubber lip';
    const paneRings=Array.from({length:13},(_,i)=>{const r=Math.max(.001,1-i/12);return [-d*.96-.0018*(1-r*r),.865*r];});
    const pane=mirrorLoft(profile,side,paneRings,48,true);
    mesh(assembly,pane,glass,0,0,0).name='Side mirror convex environment glass';
    // The existing donor stub is retained as the physical mirror mounting arm.
  }
}
function leatherSteeringMaterial(){
  const grain=cabinGrain(false).bump;grain.repeat.set(10,2);grain.needsUpdate=true;
  return new T.MeshStandardMaterial({color:0x303437,roughness:.79,metalness:0,bumpMap:grain,bumpScale:.00020});
}
// One continuous wrap follows the actual circular tube surface, unlike an
// intersecting red block that previously split into two visible marks.
export function steeringCenterWrapGeometry(){
  const pos=[],uv=[],idx=[],along=6,around=24;
  for(let i=0;i<=along;i++){const a=Math.PI/2+.065*(i/along-.5);
    for(let j=0;j<=around;j++){const b=j/around*Math.PI*2,r=.068+.00875*Math.cos(b);
      pos.push(r*Math.cos(a),r*Math.sin(a),.00875*Math.sin(b));uv.push(i/along,j/around);
      if(i<along&&j<around){const k=i*(around+1)+j,l=k+around+1;idx.push(k,l,k+1,l,l+1,k+1);}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}

/** Augment a cloned cockpit in local metres. Does not alter vehicle bounds,
 * controls, steering pivots, camera eye, or physics. */
export function enhanceCockpit(root,spec,originalUpdate){
  const style=STYLES[spec.id]||STYLES.s15;
  textureCabin(root,style,spec);
  const replacedDonorComponents=removeDonorCabinControlsV5(root);
  const detail=new T.Group();detail.userData.replacedDonorComponents=replacedDonorComponents;detail.name=`CockpitDetail-${spec.id}`;root.add(detail);
  const structural=addCabinStructureV6(root,detail,spec);detail.userData.replacedStructureParts=structural.count;
  const m={trim:surface(style.trim,.83),accent:surface(style.accent,.49,.25),black:surface(0x101214,.78),metal:surface(0x838b91,.42,.55),satin:surface(0x343b40,.55,.18),leather:surface(0x2a2d2e,.86),thread:surface(0xa6a39b,.92),needle:new T.MeshStandardMaterial({color:0xe34f3c,emissive:0xf02c20,emissiveIntensity:.42,roughness:.55}),indicator:new T.MeshStandardMaterial({color:0x6c7d7e,emissive:0x609980,emissiveIntensity:.22,roughness:.6})};
  // The original instrument housing stays as structural background; faceplates
  // and needles are replaced visually in front of it. Standard wheel pivot stays.
  box(detail,m.trim,-.402,.901,.276,.346,.143,.036,.022);
  const updates=[];
  const auxKind=['s15','rx7'].includes(spec.id)?'boost':'load';
  const auxValue=s=>auxKind==='boost'?Math.max(0,s.boost||0)*100:Math.max(0,s.throttle||0)*100;
  if(style.layout==='digital'){
    box(detail,m.black,-.402,.901,.251,.307,.106,.011,.008);
    updates.push(dynamicScreen(detail,style,-.402,.900,.244,.275,.093,true));
  }else if(style.layout==='tach'){
    const tach=dial(detail,style,m,-.405,.904,.115,'tach'),speed=dial(detail,style,m,-.30,.904,.084,'speed'),aux=dial(detail,style,m,-.505,.904,.073,auxKind);updates.push(s=>{tach(s.rpm);speed(Math.abs(s.speed||0)*3.6);aux(auxValue(s));});
  }else{
    const tach=dial(detail,style,m,-.507,.901,.091,'tach'),speed=dial(detail,style,m,-.405,.901,.098,'speed'),aux=dial(detail,style,m,-.307,.901,.071,auxKind);updates.push(s=>{tach(s.rpm);speed(Math.abs(s.speed||0)*3.6);aux(auxValue(s));});
  }
  // Centre stack: double-DIN navigation, old single-DIN radio, or sports console.
  const cx=0,cy=.770,cz=.157;
  fascia(detail,m.accent,cx,cy,cz,.307,.185,spec.id);
  fascia(detail,m.black,cx,cy,cz-.006,.272,.157,spec.id);
  const isRound=style.vent==='round';
  // Cover the three donor vents with one model-specific fascia, then fit
  // the new outlets to its face rather than layering them in mid-air.
  fascia(detail,m.trim,cx,.887,.265,.394,.120,spec.id);
  if(spec.id==='aoyama')box(detail,m.accent,.123,.952,.245,.47,.018,.009,.003);
  if(spec.id==='s15'){box(detail,m.metal,cx,.948,.244,.25,.006,.008,.001);graphic(detail,.19,.936,.233,.059,.014,labelTexture('AUTO',style.ink),.3);}
  if(spec.id==='kaze')box(detail,m.accent,cx,.948,.241,.166,.012,.007,.003);
  vent(detail,m,cx-.084,.887,.241,.124,.080,isRound);vent(detail,m,cx+.084,.887,.241,.124,.080,isRound);
  if(spec.id==='s15'||spec.id==='kaze'){const hv=box(detail,m.black,cx,.887,.231,.027,.039,.010,.003);graphic(detail,cx,.888,.224,.022,.021,labelTexture('▲','#f2856f'),.30);}
  if(spec.id==='rx7'){const band=box(detail,m.metal,-.14,.851,.235,.052,.006,.008,.001);box(detail,m.metal,.14,.851,.235,.052,.006,.008,.001);}
  updates.push(...addCabinConsoleV5(detail,spec,style,dynamicScreen));
  vent(detail,m,-.682,.920,.235,.093,.052,isRound);vent(detail,m,.65,.920,.235,.093,.052,isRound);
  const hazard=box(detail,m.black,.281,.921,.211,.040,.026,.008);graphic(detail,.281,.921,.205,.034,.023,labelTexture('▲','#ed6c53'),.25);
  graphic(detail,.20,.975,.271,.13,.017,labelTexture(style.label,style.ink),.09);
  // A continuous narrow dash stitch line, recessed glove compartment seam.

  addCabinGearV5(detail,spec);
  // Driver footwell: three physical pedals and a fixed dead-pedal plate.
  // They are purely cosmetic, below the dash; no throttle/brake state is read.
  const sports=['rx7','guren','s15','kaze'].includes(spec.id);
  for(const [x,w,h,name] of [[-.49,.052,.095,'clutch'],[-.405,.070,.080,'brake'],[-.315,.050,.103,'throttle']]){
    const assembly=new T.Group();assembly.name='Driver '+name+' pedal visual';assembly.position.set(x,.558,.327);detail.add(assembly);
    const pedal=box(assembly,sports?m.metal:m.black,0,-.065,-.027,w,h,.018,.004);pedal.rotation.x=-.30;
    box(assembly,m.satin,0,0,0,.012,.082,.013,.002).rotation.x=.20;
    for(let i=0;i<5;i++)box(assembly,sports?m.black:m.satin,0,-.096+i*.014,-.037,w*.70,.003,.003,.0007).rotation.x=-.30;
    for(const side of [-1,1]){const stud=mesh(assembly,new T.SphereGeometry(.0025,8,6),m.satin,side*w*.36,-.065,-.040);stud.scale.set(1,1,.45);}
  }
  box(detail,m.black,-.575,.477,.282,.050,.120,.012,.003).rotation.x=-.22;
  addCabinDoorsV5(detail,spec);
  addCabinDashV5(root,detail,spec);
  addCockpitSideMirrors(detail,spec);
  // Replace only the cosmetic wheel geometry on the donor's animated pivot.
  // The axis, center, radius, and original bindCockpit animation stay intact.
  let steeringHub;
  const wheel=root.getObjectByName('Driver_Steering');
  if(wheel){
    for(const child of wheel.children)if(child.isMesh)child.visible=false;
    const hub=steeringHub=new T.Group();hub.name='CockpitSteeringDetail';wheel.add(hub);
    // Native donor dimensions are scaled ~2.55 by the GLB pivot.
    const axis=new T.Vector3(1,.39,0).normalize();
    const vertical=new T.Vector3(0,1,0).addScaledVector(axis,-axis.y).normalize();
    const lateral=vertical.clone().cross(axis).normalize();
    hub.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(lateral,vertical,axis));
    const ringRadius=.068, rimMaterial=leatherSteeringMaterial();
    let rim;
    if(style.wheel==='sport'){
      const points=[];for(let i=0;i<64;i++){const a=i/64*Math.PI*2;const x=ringRadius*Math.cos(a),y=Math.max(-.059,ringRadius*Math.sin(a));points.push(new T.Vector3(x,y,0));}
      rim=mesh(hub,new T.TubeGeometry(new T.CatmullRomCurve3(points,true),96,.0085,16,true),rimMaterial,0,0,0);
    }else rim=mesh(hub,new T.TorusGeometry(ringRadius,.0085,16,96),rimMaterial,0,0,0);
    const spokeAngles=style.wheel==='four'?[8,172,221,319]:[5,175,270];
    for(const deg of spokeAngles){const a=deg/180*Math.PI,len=.043;const spoke=box(hub,style.wheel==='four'?m.trim:m.accent,Math.cos(a)*.033,Math.sin(a)*.033,0,.043,style.wheel==='four'?.014:.014,.006,.003);spoke.rotation.z=a;if(style.wheel==='sport'){
        const insert=box(hub,m.black,Math.cos(a)*.036,Math.sin(a)*.036,.0036,.022,.005,.002,.001);insert.rotation.z=a;
      }}
    const pad=mesh(hub,new T.CylinderGeometry(style.wheel==='four'?.026:.024,style.wheel==='four'?.026:.024,.008,32),m.trim,0,0,.004);pad.rotation.x=Math.PI/2;
    const [badgeTex]=canvas(256,96,g=>{g.fillStyle='#242627';g.fillRect(0,0,256,96);g.font='600 34px sans-serif';g.textAlign='center';g.fillStyle=style.ink;g.fillText(style.label,128,60);});
    const badge=mesh(hub,new T.PlaneGeometry(.037,.013),new T.MeshStandardMaterial({map:badgeTex,roughness:.7,emissive:0x151515,emissiveIntensity:.3}),0,0,.0085);
    if(style.wheel!=='four')for(let i=0;i<6;i++){
      const a=i/6*Math.PI*2;mesh(hub,new T.SphereGeometry(.0025,8,6),m.metal,.0185*Math.cos(a),.0185*Math.sin(a),.009);
    }
    if(style.wheel!=='three')for(const s of [-1,1]){
      box(hub,m.black,s*.042,.003,.006,.018,.018,.004,.002);
      box(hub,m.indicator,s*.042,.006,.009,.009,.003,.001,.0004);
    }
    if(style.wheel!=='four'){const wrap=mesh(hub,steeringCenterWrapGeometry(),new T.MeshStandardMaterial({color:0xb72d25,roughness:.82,side:T.DoubleSide}),0,0,0);wrap.name='Steering center stitched leather wrap';}
    // Visible stitching on the inner leather radius.
    const stitchGeo=new T.BoxGeometry(.003,.001,.001);
    for(let i=0;i<42;i++){const a=i/42*Math.PI*2,x=.061*Math.cos(a),y=.061*Math.sin(a);if(style.wheel==='sport'&&y<-.054)continue;const stitch=mesh(hub,stitchGeo,m.thread,x,y,.005);stitch.rotation.z=a+Math.PI/2;}
  }
  // Keep the animated pivots separate. Their static child geometry is shared across cars.
  const batch=group=>mergeStaticRoots(group,Infinity,{release:false});
  for(const child of detail.children)if(child.isGroup&&child.name.endsWith("pedal visual"))batch(child);
  if(steeringHub)batch(steeringHub);
  batch(detail);
  const driver=attachCockpitDriverV3(root,detail,steeringHub,spec);
  const updater=(state,visualDt)=>{if(root.visible)originalUpdate?.(state);if(root.visible&&detail.visible){for(const fn of updates)fn(state||{});driver.update(state||{},visualDt);}};
  updater({rpm:900,speed:0,gear:1});
  return {update:updater,setVisible:active=>{detail.visible=active;driver.setVisible(active)},detail,get wiperPhase(){return driver.phase;}};
}
