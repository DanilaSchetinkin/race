import {skipUnlitPixels} from "./localLighting.js";
import {cullStaticInstances,tightenStaticBounds} from "./staticVisibility.js";
import {injectPlanarRoad,syncPlanarRoad} from './planarRoad.js';
import {makeWearUniform, roadWearGLSL, asphaltWearGLSL} from './pbrWearV62.js';
import { applyTougePbr } from "./tougeTextures.js";
import * as THREE from "three";
import { randomStream } from "./random.js";

export { plantTrees } from "./landscape.js";

// Even the small batches stretch around the pass. Select visible sections
// per camera instead of submitting every grate, reflector and drain.
function cullRoadDetails(scene,...meshes){
  for(const mesh of meshes)cullStaticInstances(scene,mesh,{cell:16,minTriangles:0});
}

function stoneBlocks() {
  const c=document.createElement("canvas");
  c.width=c.height=512;
  const g=c.getContext("2d"), rand=randomStream(492);
  g.fillStyle="#262830";
  g.fillRect(0,0,512,512);
  for(let row=-1;row<=9;row++) {
    for(let col=-1;col<=4;col++) {
      const x=col*128+(row%2)*64, y=row*64;
      g.save();
      g.translate(x,y);
      g.rotate(Math.PI/4);
      const v=Math.floor(79+rand()*31);
      g.fillStyle="#404348";g.fillRect(-43,-43,86,86);
      g.fillStyle="#74756d";g.fillRect(-43,-43,83,83);
      g.fillStyle=`rgb(${v},${v+3},${v+4})`;
      g.fillRect(-39,-39,79,79);
      // Coarse aggregate and irregular spalled corners inside each block.
      for(let j=0;j<90;j++){
        const l=-37+rand()*74,k=-37+rand()*74;
        g.fillStyle=rand()<.52?"#23272129":"#d3d0ba1e";
        g.beginPath();g.ellipse(l,k,.5+rand()*2.2,.7+rand()*2.8,rand()*6.28,0,6.28);g.fill();
      }
      g.restore();
      if(row%4===2 && col%2===0) {
        g.fillStyle="#171c23";
        g.beginPath();g.arc(x,y,6,0,2*Math.PI);g.fill();
        g.fillStyle="#10181142";g.fillRect(x-6,y+4,12,70);
      }
    }
  }
  for(let i=0;i<38000;i++){
    g.fillStyle=rand()<.5?"#11161427":"#faf8df21";
    g.fillRect(rand()*512,rand()*512,1+rand()*2,1+rand()*3);
  }
  // Runoff leaves variable mineral stains, dark algae below weep holes,
  // and subtle green/ochre lichen along the cold damp lower face.
  for(let i=0;i<90;i++){
    const x=rand()*512,y=rand()*512,w=3+rand()*13,h=18+rand()*124;
    const dirt=g.createLinearGradient(x,y,x,y+h);
    dirt.addColorStop(0,rand()<.6?"#232d20a0":"#312c2468");
    dirt.addColorStop(1,"#242e2100");
    g.fillStyle=dirt;g.fillRect(x,y,w,h);
  }
  for(let i=0;i<1700;i++){
    const x=rand()*512,y=rand()*512;
    if(Math.sin(x*.026+Math.cos(y*.037)*2)+Math.cos(y*.027)<.75) continue;
    g.fillStyle=rand()<.5?"#44503550":"#75795335";
    g.beginPath();g.ellipse(x,y,1+rand()*5,1+rand()*3,rand()*6.28,0,6.28);g.fill();
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=4;
  return map;
}

// Hand-cut retaining masonry: bevelled irregular individual granite blocks,
// on the older parts of the pass. Each mesh is a small cullable section with
// real mortar gaps and shadow-casting relief; no flat repeating wall print.
function addMasonryFacing(scene,samples,half,centre){
  const rnd=randomStream(918662), groups=new Map();
  const mat=new THREE.MeshStandardMaterial({color:0xffffff,map:stoneBlocks(),side:THREE.DoubleSide,roughness:.89,vertexColors:true});
  applyTougePbr(mat,"rock",1);
  function height(s,side){const inward=side*((centre.x-s.point.x)*s.normal.x+(centre.z-s.point.z)*s.normal.z);return THREE.MathUtils.smoothstep(inward,-3,14)*(3.85+.66*Math.cos(s.t*16*Math.PI));}
  for(const side of [-1,1]) for(let i=0;i<samples.length;i++){
    const s=samples[i],next=samples[(i+1)%samples.length];
    const repair=THREE.MathUtils.smoothstep(Math.sin(s.t*15*Math.PI+side*2)+Math.cos(s.t*7*Math.PI),.32,1.04);
    if(repair>.68&&Math.cos(i*.25+side*2)>-.1)continue;
    const h0=height(s,side),h1=height(next,side),minH=Math.min(h0,h1);if(minH<.42)continue;
    const k=`${Math.floor(i/14)}:${side}`;if(!groups.has(k))groups.set(k,{pos:[],uv:[],col:[],idx:[]});const b=groups.get(k);
    const len=s.point.distanceTo(next.point), nominal=.79+.11*Math.sin(i*.72), rows=Math.floor(minH/.47*(repair>.77?.72:1));
    function world(u,y,protrusion){const normal=s.normal.clone().lerp(next.normal,u).normalize();const p=s.point.clone().lerp(next.point,u).addScaledVector(normal,side*(half+2.55+.22+Math.max(0,y)*.31-protrusion));p.y+=y;return p;}
    for(let row=0;row<rows;row++){
      const lower=row*.47+.05, upper=Math.min(minH-.045,lower+.41), cw=nominal/len;
      if(upper-lower<.2)continue;
      let left=0;
      while(left<.995){
        const step=cw*(.80+rnd()*.43)*(left===0&&row%2===1?.56:1), right=Math.min(1,left+step);
        if(right-left<.09){left=right;continue;}
        const gap=Math.min(.025, (right-left)*.09), l=left+gap,r=right-gap;
        const w=r-l,h=upper-lower, protrusion=.055+rnd()*.055, uvs0=rnd(),uvs1=rnd();
        const front=[[l+w*.12,lower],[r-w*.14,lower],[r,lower+h*.20],[r-w*.035,upper-h*.17],[r-w*.17,upper],[l+w*.16,upper],[l,upper-h*.23],[l+w*.035,lower+h*.18]];
        const centerU=(l+r)/2,centerY=(lower+upper)/2;
        const tint=new THREE.Color([0xd2d0c3,0xe2dfd0,0xb9c0b1,0xcac1b4,0xb9bdb6][Math.floor(rnd()*5)]).multiplyScalar(.83+.24*rnd());
        const base=b.pos.length/3;
        function vertex(u,y,d,shade){const p=world(u,y,d);b.pos.push(p.x,p.y,p.z);b.uv.push(uvs0+(u-l)*len*.85,uvs1+(y-lower)*.85);b.col.push(tint.r*shade,tint.g*shade,tint.b*shade);}
        // Outer beveled edges are closer to mortar, center plate projects.
        for(const [u,y] of front)vertex(u,y,.015,.64);
        for(const [u,y] of front)vertex(THREE.MathUtils.lerp(u,centerU,.15),THREE.MathUtils.lerp(y,centerY,.15),protrusion*(.88+rnd()*.22),.93+rnd()*.13);
        vertex(centerU,centerY,protrusion*(1.12+rnd()*.16),1);
        for(let j=0;j<8;j++){const q=(j+1)%8;b.idx.push(base+j,base+q,base+8+j,base+q,base+8+q,base+8+j,base+8+j,base+8+q,base+16);}
        left=right;
      }
    }
  }
  for(const [key,b] of groups){
    if(!b.pos.length)continue;
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(b.pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(b.uv,2));g.setAttribute("color",new THREE.Float32BufferAttribute(b.col,3));g.setIndex(b.idx);g.computeVertexNormals();
    const facing=new THREE.Mesh(g,mat);facing.name=`Hand-cut masonry ${key}`;facing.receiveShadow=true;facing.castShadow=true;scene.add(facing);
    tightenStaticBounds(facing);
  }
}

// Two local rockfall-protection stretches on the steep cut. The mesh follows
// the existing retaining-wall crest, with proper cable tension and anchors.
function addRockfallProtection(scene,samples,half,centre){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const ctx=canvas.getContext('2d');
  ctx.strokeStyle='#a1a7a3';ctx.lineWidth=2.2;
  for(let offset=-128;offset<=256;offset+=32){ctx.beginPath();ctx.moveTo(offset,0);ctx.lineTo(offset-128,128);ctx.stroke();ctx.beginPath();ctx.moveTo(offset,0);ctx.lineTo(offset+128,128);ctx.stroke();}
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=8;
  const meshMat=new THREE.MeshStandardMaterial({map,transparent:false,alphaTest:.32,side:THREE.DoubleSide,color:0xb1b5b0,metalness:.40,roughness:.71});
  const steel=new THREE.MeshStandardMaterial({color:0x9ca5a0,metalness:.47,roughness:.63}), tensionMat=new THREE.MeshStandardMaterial({color:0x68706d,metalness:.49,roughness:.64});
  const supports=[],braces=[],runs=[],vertices=[],uv=[],idx=[];
  function crown(sample,side){
    const inward=side*((centre.x-sample.point.x)*sample.normal.x+(centre.z-sample.point.z)*sample.normal.z);
    const h=THREE.MathUtils.smoothstep(inward,-3,14)*(3.85+.66*Math.cos(sample.t*16*Math.PI));
    const foot=sample.point.clone().addScaledVector(sample.normal,side*(half+2.55+.47+h*.31));foot.y+=h+.14;
    return {p:foot,height:h};
  }
  for(const [first,last] of [[68,87],[221,242]])for(const side of [-1,1]){
    let distance=0;
    for(let i=first;i<last;i++){
      const a=samples[i],b=samples[i+1],A=crown(a,side),B=crown(b,side);if(Math.min(A.height,B.height)<2.1)continue;
      const upper=(s,p)=>p.clone().addScaledVector(s.normal,side*.26).add(new THREE.Vector3(0,1.02,0));
      const at=upper(a,A.p),bt=upper(b,B.p),d=A.p.distanceTo(B.p),base=vertices.length/3;
      for(const [v,u,h] of [[A.p,distance,0],[B.p,distance+d,0],[bt,distance+d,1],[at,distance,1]]){vertices.push(v.x,v.y,v.z);uv.push(u/.42,h*2.35);}
      if(side>0)idx.push(base,base+1,base+3,base+1,base+2,base+3);else idx.push(base,base+3,base+1,base+1,base+3,base+2);
      if(i%2===0||i===first){supports.push([A.p,at]);const anchor=A.p.clone().addScaledVector(a.normal,side*.56);anchor.y-=.03;braces.push([anchor,at.clone().lerp(A.p,.24)]);}
      runs.push([at,bt]);runs.push([A.p.clone().lerp(at,.12),B.p.clone().lerp(bt,.12)]);distance+=d;
    }
  }
  if(vertices.length){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();const fence=new THREE.Mesh(g,meshMat);fence.name='Localized rockfall wire-net barrier';fence.receiveShadow=true;scene.add(fence);}
  const dummy=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);
  function rods(parts,r,material,name){if(!parts.length)return;const mesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(r,r,1,7),material,parts.length);parts.forEach(([a,b],i)=>{const d=b.clone().sub(a);dummy.position.copy(a).lerp(b,.5);dummy.quaternion.setFromUnitVectors(up,d.clone().normalize());dummy.scale.set(1,d.length(),1);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);});mesh.name=name;mesh.receiveShadow=true;scene.add(mesh);}
  rods(supports,.039,steel,'Rockfall net galvanized posts');rods(braces,.023,steel,'Rockfall hillside anchor struts');rods(runs,.011,tensionMat,'Rockfall net tension cables');
}

// Keep a clear verge for the chevrons. Taper each cut into the slope
// where the road changes from mountainside to open valley.
export function addRetainingWalls(scene,samples,half,centre) {
  const vertices=[], uvs=[], indices=[], colors=[], wallMix=[];
  const drains=[], ivyPatches=[];
  for(const side of [-1,1]) {
    let distance=0, previous;
    for(let i=0;i<=samples.length;i++){
      const s=samples[i%samples.length];
      const inward=side*((centre.x-s.point.x)*s.normal.x+(centre.z-s.point.z)*s.normal.z);
      const repairs=THREE.MathUtils.smoothstep(Math.sin(s.t*15*Math.PI+side*2)+Math.cos(s.t*7*Math.PI),.32,1.04);
      const height=THREE.MathUtils.smoothstep(inward,-3,14)*(3.85+.66*Math.cos(s.t*16*Math.PI));
      const foot=s.point.clone().addScaledVector(s.normal,side*(half+2.55));
      if(previous) distance+=foot.distanceTo(previous);
      previous=foot;
      const a=vertices.length/3;
      if(i<samples.length&&height>1.3){
        if(i%5===1){const d=foot.clone().addScaledVector(s.normal,side*(.23+height*.31*.26)); d.y+=height*.26; drains.push({p:d,dir:s.normal.clone().multiplyScalar(-side)});}
        if(i%3===0&&Math.sin(i*.18+side*2)+Math.cos(i*.081)>.20){ivyPatches.push({p:foot.clone().addScaledVector(s.normal,side*(.20+height*.31)),height,side,normal:s.normal.clone(),tangent:s.tangent.clone(),seed:i});}
      }
      // Recessed face, concrete cap and bank behind it.
      const profile=[[-1.4,0,.26],[.08,.22,.46],[height,.22+height*.31,.91],
        [height+.14,.21+height*.31,1.22],[height+.14,.65+height*.31,.72],[-1.4,4,.24]];
      for(const [j,[y,offset,light]] of profile.entries()){
        const p=foot.clone().addScaledVector(s.normal,offset*side);
        vertices.push(p.x,p.y+y,p.z);
        uvs.push(distance/3.3,1-(y+1.4)/3.3);
        const moss=.88+.16*Math.sin(s.t*39+side)+.10*Math.cos(s.t*83);
        colors.push(light*moss,light*(moss+.018),light*(moss-.014));
        wallMix.push(repairs,j>=3?1.:0.,y,height);
        if(!i || !j) continue;
        const b=a+j, c=b-profile.length;
        indices.push(c-1,c,b-1,b-1,c,b);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.setAttribute("wallMix",new THREE.Float32BufferAttribute(wallMix,4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const masonry=stoneBlocks();
  const relief=masonry.clone(); relief.colorSpace=THREE.NoColorSpace; relief.needsUpdate=true;
  const wall=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    map:masonry,bumpMap:relief,bumpScale:.062,side:THREE.DoubleSide,roughness:.88,vertexColors:true
  }));
  // Japanese mountain cuts use several generations of repair: original
  // masonry, isolated shotcrete panels, cap seams and water stains. The
  // weathering is world-space and independent of the block repeat.
  applyTougePbr(wall.material,"concrete",1.7);
  wall.material.customProgramCacheKey=()=>"touge-wall-v4";
  wall.material.onBeforeCompile=(shader)=>{
    shader.vertexShader="attribute vec4 wallMix; varying vec4 vWall; varying vec2 vWallUv;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n vWall=wallMix;vWallUv=uv;");
    shader.fragmentShader=`varying vec4 vWall;varying vec2 vWallUv;
      float wallHash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float wallNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wallHash(i),wallHash(i+vec2(1.,0.)),f.x),mix(wallHash(i+vec2(0.,1.)),wallHash(i+vec2(1.)),f.x),f.y);}
    `+shader.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
      vec2 meter=vWallUv*3.3;
      float broad=wallNoise(meter*vec2(.17,.68)), mineral=wallNoise(meter*vec2(1.3,.19)), pores=wallNoise(meter*37.);
      float cement=max(smoothstep(.35,.8,vWall.x),smoothstep(.2,.8,vWall.y));
      float joints=1.-smoothstep(.006,.026,abs(fract(meter.x/4.7+.5)-.5)*4.7);
      diffuseColor.rgb*=mix(vec3(.82,.84,.77),vec3(1.03,1.02,.96),cement)*(1.-.43*joints*cement);
      float base=1.-smoothstep(.11,.88,max(0.,vWall.z));
      float runoff=pow(max(0.,sin(meter.x*1.35+mineral*.5)),12.)*(1.-smoothstep(.20,.48,vWall.z/max(vWall.w,.1)));
      float algae=smoothstep(.47,.80, broad*.52+mineral*.43+base*.24+runoff*.25);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.64,.40),algae*.83);
      diffuseColor.rgb*=.78+.36*mineral+.17*pores;
    `);
  };
  wall.name="Retaining walls · poured shotcrete with exposed masonry";
  wall.receiveShadow=wall.castShadow=true;
  scene.add(wall);
  addMasonryFacing(scene,samples,half,centre);
  addRockfallProtection(scene,samples,half,centre);
  // Recessed outlets from retaining-wall drainage, with a damp mineral ring.
  if(drains.length){
    const outlet=new THREE.InstancedMesh(new THREE.CylinderGeometry(.065,.065,.09,12),new THREE.MeshStandardMaterial({color:0x353934,roughness:.82,metalness:.18}),drains.length);
    const opening=new THREE.InstancedMesh(new THREE.CircleGeometry(.046,12),new THREE.MeshBasicMaterial({color:0x171b18}),drains.length);
    const dummy=new THREE.Object3D();drains.forEach(({p,dir},i)=>{dummy.position.copy(p);dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir);dummy.updateMatrix();outlet.setMatrixAt(i,dummy.matrix);dummy.position.addScaledVector(dir,.052);dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),dir);dummy.updateMatrix();opening.setMatrixAt(i,dummy.matrix);});
    outlet.name="Rainwater wall weep pipes";opening.name="Recessed drains";scene.add(outlet,opening);
    cullRoadDetails(scene,outlet,opening);
  }
  // Ivy tends to spill over a cap in scattered short patches; leaf geometry
  // is attached against the sloping wall, never across the driving area.
  if(ivyPatches.length){
    const leaves=new THREE.InstancedMesh(new THREE.PlaneGeometry(.22,.19),new THREE.MeshStandardMaterial({color:0x566542,side:THREE.DoubleSide,roughness:.88}),ivyPatches.length*24);
    const dummy=new THREE.Object3D(),rnd=randomStream(5124);let count=0;
    for(const {p,height,side,normal,tangent,seed} of ivyPatches){
      const length=.34+rnd()*Math.min(1.65,height*.7);
      for(let j=0;j<24;j++){
        const down=length*(j/24),along=(rnd()-.5)*(.55+.35*Math.sin(j+seed));
        dummy.position.copy(p).addScaledVector(tangent,along).addScaledVector(normal,-side*(down*.31+.045));dummy.position.y+=height-down;
        dummy.rotation.set((rnd()-.5)*.8,Math.atan2(-side*normal.x,-side*normal.z),(rnd()-.5)*2.1,"YXZ");dummy.scale.setScalar(.60+rnd()*.65);dummy.updateMatrix();leaves.setMatrixAt(count,dummy.matrix);leaves.setColorAt(count++,new THREE.Color(0x779358).multiplyScalar(.56+rnd()*.42));
      }
    }
    leaves.count=count;leaves.name="Localized ivy at wet caps";leaves.receiveShadow=true;scene.add(leaves);
    cullRoadDetails(scene,leaves);
  }
}

// Signed change across ~8 m. Look equally far behind and ahead so the
// high-grip surface ends at the actual exit, including across the lap seam.
export function bendAt(samples, i) {
  const n = samples.length;
  const a = samples[(i - 2 + n) % n].tangent;
  const b = samples[(i + 2) % n].tangent;
  return a.z*b.x - a.x*b.z;
}

// The albedo/normal/roughness set is the scanned asphalt already shipped with
// the project. Paint, repairs, wheel wear and pooling are sampled in metres so
// the details do not stretch with lane width or repeat at the same interval.
export function dressRoad(road, width) {
  const n=256, pixels=new Uint8Array(n*n*4), rand=randomStream(744);
  for(let i=0;i<n*n;i++){
    pixels[4*i]=Math.round(128+(rand()-.5)*36);
    pixels[4*i+1]=Math.round(128+(rand()-.5)*36);
    pixels[4*i+2]=255;
    pixels[4*i+3]=255;
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.setScalar(width/2.5);
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.anisotropy=8;map.needsUpdate=true;
  // Asphalt substrate plus a separate thin dielectric water film. The
  // wet lobe uses water's F0 (IOR ~1.33), not metallic road or clear varnish.
  const source=road.material;
  const m=new THREE.MeshPhysicalMaterial({
    map:source.map,roughnessMap:source.roughnessMap,color:source.color,
    side:source.side,metalness:.015,roughness:.84,clearcoat:1,clearcoatRoughness:.35,
    ior:1.47
  });
  road.material=m;source.dispose();
  m.normalMap=map;
  m.normalScale.set(.27,.27);
  m.metalness=.025; // water and asphalt are dielectrics, not polished metal
  m.roughness=.84;
  m.envMapIntensity=.23; // Local luminaires dominate; no white sky-cloud glare on asphalt.
  const scanned={value:0};
  if(typeof window!=="undefined"){
    const loader=new THREE.TextureLoader().setPath(import.meta.env.BASE_URL+"pass/");
    const files=["diff","nor_gl","rough"].map(kind=>loader.loadAsync("asphalt_01_"+kind+"_1k.jpg"));
    Promise.allSettled(files).then(results=>{
      if(!road.parent || results.some(r=>r.status==="rejected")){
        for(const r of results) r.value?.dispose();
        return;
      }
      for(const [i,name] of ["map","normalMap","roughnessMap"].entries()){
        const tex=results[i].value;
        if(i===2)tex.format=THREE.RGFormat;
        tex.colorSpace=i===0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
        tex.anisotropy=i===2?4:8;
        tex.repeat.setScalar(width/2.8);
        m[name]?.dispose();
        m[name]=tex;
      }
      m.normalScale.setScalar(.73);
      m.needsUpdate=true;
      scanned.value=1;
    });
  }
  const lamps=Array.from({length:6},()=>new THREE.Vector3());
  const lampCount={value:0};
  const wet={value:0};
  const wear62=makeWearUniform(m,"road-wear.png");
  m.customProgramCacheKey=()=>"touge-water-planar-v63";
  m.onBeforeCompile=shader=>{
    skipUnlitPixels(shader);
    shader.uniforms.street={value:lamps};
    shader.uniforms.streetCount=lampCount;
    shader.uniforms.water=wet;
    shader.uniforms.roadWidth={value:width};
    shader.uniforms.scanned=scanned;shader.uniforms.v62RoadWear=wear62;
    shader.vertexShader="attribute vec2 bend; varying vec2 vBend, vRoad;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n vBend=bend;vRoad=uv;");
    shader.fragmentShader=`
      uniform vec3 street[6];
      uniform int streetCount;
      uniform float water, roadWidth, scanned;
      varying vec2 vBend, vRoad;
      // Analytic coverage prevents thin markings sparkling at grazing angles.
      float roadPaint(float x, float halfWidth, float pixel) {
        return clamp((halfWidth + pixel*.5 - abs(x))/pixel, 0., min(1.,2.*halfWidth/pixel));
      }
      float roadHash(vec2 q){
        return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);
      }
      float roadNoise(vec2 p){
        vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(roadHash(i),roadHash(i+vec2(1.,0.)),f.x),mix(roadHash(i+vec2(0.,1.)),roadHash(i+vec2(1.)),f.x),f.y);
      }
    `+roadWearGLSL+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`
        vec2 metres=(vRoad-vec2(.5,0.))*roadWidth;
        float side=abs(metres.x);
        float edge=roadWidth*.5-side;
        vec2 px=max(fwidth(metres),vec2(.002));
        float grit=texture2D(roughnessMap,vRoughnessMapUv).g;
        float grain=texture2D(normalMap,vNormalMapUv).r;
        float coarse=roadNoise(metres*vec2(.34,.10));
        float fine=roadNoise(metres*vec2(2.4,.65));
        float patches=roadNoise(metres*vec2(.71,.16)+16.3);
        float rutD=(abs(side-roadWidth*.25)-.89)*3.1;
        float rut=exp(-rutD*rutD);
        float skidD=(abs(side-roadWidth*.26)-.88)*6.5;
        float skidTrack=exp(-skidD*skidD);
        float centreRidge=1.-smoothstep(.17,.95,side);
        // Asphalt is crowned: the accumulating water follows the gutter and
        // worn wheel ruts. Long shallow puddles form on low irregular patches.
        float waterZones=roadNoise(metres*vec2(1.43,.17)+vec2(2.4,6.1));
        float waterEdge=1.-smoothstep(.08,.75,edge);
        float pooling=smoothstep(.67,.92,waterZones*.49+fine*.24+rut*.22 +waterEdge*.35-centreRidge*.11);
        float basin63=puddleNoise63(metres*vec2(.51,.21)+vec2(3.2,2.7));
        float deep63=max(pooling,smoothstep(.55,.81,basin63*.70+waterZones*.19+rut*.15+waterEdge*.12));
        float waterMask63=water*(.28+.72*smoothstep(.24,.65,basin63*.69+waterZones*.24+rut*.14));
        float roughnessFactor=mix(.57+.25*grit-.07*rut,.43+.23*grit-.055*rut,water);
        roughnessFactor=mix(roughnessFactor,.20+.12*grit,water*deep63);
        float aggregate=clamp((grain-.5)*1.25,-.20,.20);
        diffuseColor.rgb*=mix(vec3(1.7),vec3(.90,.91,.92),scanned)*(.95+.15*coarse+aggregate*.65);
        diffuseColor.rgb*=mix(1.,.70-.095*pooling,water)*(1.-.13*rut);
        // Irregular old resurfacing patches and a faint longitudinal seam.
        float repair=smoothstep(.68,.75,patches)*smoothstep(.13,.25,edge);
        float coarseRavel=roadNoise(metres*vec2(35.,21.));
        diffuseColor.rgb*=1.-repair*.18;
        // Black tar crack-seal, discontinuous transverse resurfacing seams
        // and mid-lane ravelling. Magnitude fades once below pixel footprint.
        float maskRepair=smoothstep(.39,.64,roadNoise(metres*vec2(.13,.095)+vec2(3.2,9.1)));
        float transverse=roadPaint(mod(metres.y+3.1+roadNoise(metres*vec2(.42,.07))*.35,8.35)-4.175,.009,px.y)*maskRepair;
        float crackU=metres.x-(.18+roadNoise(metres*vec2(.19,.62))*.29);
        float tar=roadPaint(crackU,.008,px.x)*smoothstep(.64,.79,patches);
        float repairedPatch=smoothstep(.74,.82,roadNoise(metres*vec2(.65,.20)+vec2(11.4,2.4)))*smoothstep(.33,.51,maskRepair);
        diffuseColor.rgb*=1.-max(transverse,tar)*.39;
        diffuseColor.rgb*=1.-repairedPatch*.11;
        roughnessFactor=mix(roughnessFactor,roughnessFactor*.90,repairedPatch*.6);
        float dirtyEdge=(1.-smoothstep(.25,1.15,edge))*smoothstep(.30,.73,fine);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.069,.057,.039)*(.7+.4*coarseRavel),dirtyEdge*.36);
        float seam=roadPaint(metres.x+(.10+fine*.14),.011,px.x)*smoothstep(.25,.68,coarse);
        diffuseColor.rgb*=1.-seam*.36;
        float turn=smoothstep(.19,.34,abs(vBend.x));
        float warning=smoothstep(.19,.36,abs(vBend.y))*(1.-turn);
        diffuseColor.rgb*=1.-skidTrack*turn*.13*smoothstep(.27,.75,coarse+.10*fine);
        // Discontinuous rubber sweeps on hairpins, separate from the
        // longitudinal traffic wear. Subtle dark rubber, no invented gloss.
        float sweep=sin(metres.y*.078+vBend.x*2.7)*.57+sin(metres.y*.027)*.38;
        float trackA=(side-(roadWidth*.25+sweep-.75))*7.5;
        float trackB=(side-(roadWidth*.25+sweep+.75))*7.5;
        float rubber=(exp(-trackA*trackA)+exp(-trackB*trackB))*turn;
        float broken=smoothstep(.30,.70,roadNoise(metres*vec2(.35,.47)+vec2(3.9,6.7)));
        rubber*=broken*(1.-smoothstep(.16,.68,px.x));
        diffuseColor.rgb*=1.-rubber*.20;
        roughnessFactor=mix(roughnessFactor,roughnessFactor*.85,rubber*.35);
        float rib=roadPaint(mod(metres.y+1.5,3.)-1.5,.30,px.y);
        float antiSkid=turn*.68+warning*rib*.52;
        antiSkid*=smoothstep(.78,.89,edge)*smoothstep(.22,.30,side);
        // Iron-oxide anti-skid stays mostly muted brown, not a neon red lane.
        vec3 oxide=vec3(.082,.036,.023)*(.76+.30*grit)*(1.-.44*water);
        diffuseColor.rgb=mix(diffuseColor.rgb,oxide,antiSkid*.53);
        float gutter=1.-smoothstep(.28,.34,edge);
        float joints=roadPaint(mod(metres.y+.50,1.)-.50,.012,px.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.092,.087,.078)*(.57+.36*coarse)*(1.-.46*water),gutter);
        diffuseColor.rgb*=1.-gutter*joints*.49;
        ${asphaltWearGLSL("metres", "water")}
        float lineChips=(roadNoise(metres*vec2(21.,8.))-0.5)*.021*(1.-smoothstep(.018,.11,px.x));
        float stripe=roadPaint(edge-.63,.069+lineChips,px.x);
        float centreLine=roadPaint(side,.073+lineChips*.65,px.x);
        float dash=roadPaint(mod(metres.y+1.5,3.)-1.5,.59,px.y);
        float bars=roadPaint(edge-1.04,.105,px.x)*dash*max(warning,turn)*.65;
        float white=max(stripe,bars);
        // Mineral aggregate shows through worn thermoplastic road paint.
        float wear=clamp(.63+.22*grit+.15*fine-.17*rut-.14*repair-.20*smoothstep(.54,.84,coarseRavel)-rubber*.15,.22,.95);
        float paintCoverage=max(white,centreLine)*wear;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.68,.70,.65)*(1.-water*.21),white*wear);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.27,.040)*(1.-water*.22),centreLine*wear);
        roughnessFactor=mix(roughnessFactor,mix(.68,.30,water),paintCoverage*.65);
      `)
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        normal=roadWearNormal62(-vViewPosition,normal,-wear62.r);
      `)
      .replace("#include <lights_physical_fragment>",`
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat=water*(.38+.62*pooling)*(1.-paintCoverage*.42);
          material.clearcoatRoughness=mix(.24+.08*grit,.078+.065*grit,pooling)+geometryRoughness;
          material.clearcoatF0=vec3(.0204);
          clearcoatNormal=normalize(mix(normal,nonPerturbedNormal,mix(.69,.94,pooling)));
        #endif
      `)
      .replace("#include <opaque_fragment>",`
        if(water>.0){
          // Analytic specular lobe approximates the visible luminaire, not a
          // full screen-space reflection. A macro normal keeps coherent streaks
          // while aggregate roughness breaks up their edges.
          vec3 ray=reflect(-normalize(vViewPosition),normalize(mix(normal,nonPerturbedNormal,.76)));
          vec3 upward=normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
          float fresnel=.14+.74*pow(1.-clamp(dot(nonPerturbedNormal,normalize(vViewPosition)),0.,1.),4.);
          float breakUp=.30+.70*mix(grit,grain,.45);
          for(int i=0;i<6;i++){
            if(i>=streetCount) break;
            vec3 delta=street[i]+vViewPosition;
            vec3 direction=normalize(delta);
            vec3 error=direction-ray;
            float vertical=dot(error,upward);
            float across=max(dot(error,error)-vertical*vertical,0.);
            float lobe=across*mix(240.,380.,pooling)+vertical*vertical*mix(6.,12.,pooling);
            float fade=smoothstep(8.,18.,length(delta))*(1.-smoothstep(30.,65.,length(delta)))/(1.+.0018*dot(delta,delta));
            outgoingLight+=vec3(1.,.61,.32)*exp(-lobe)*fade*fresnel*breakUp*(.34+.42*pooling)*water*(1.-.45*roadPlanarStrength);
          }
        }
        outgoingLight=planarRoadLight63(outgoingLight,metres,waterMask63,deep63,max(white,centreLine),grit,1.-clamp(dot(nonPerturbedNormal,normalize(vViewPosition)),0.,1.));
        // Real shallow cat-eye geometry supplies the localized reflectors.
        #include <opaque_fragment>
      `);
    injectPlanarRoad(shader);
  };
  let cachedScene=null;
  const sites=[];
  const cameraWorld=new THREE.Vector3();
  road.onBeforeRender=(_,scene,cam)=>{
    if(cachedScene!==scene){cachedScene=scene;sites.length=0;}
    if(!sites.length) scene.traverse(o=>{if(o.name==="street-lamp") sites.push(o.getWorldPosition(new THREE.Vector3()));});
    cam.getWorldPosition(cameraWorld);
    sites.sort((a,b)=>a.distanceToSquared(cameraWorld)-b.distanceToSquared(cameraWorld));
    lampCount.value=Math.min(lamps.length,sites.length);
    // Transform each lamp once per camera instead of once per road pixel.
    for(let i=0;i<lampCount.value;i++) lamps[i].copy(sites[i]).applyMatrix4(cam.matrixWorldInverse);
    wet.value=scene.userData.weatherBlend??(m.userData.wet?1:0);syncPlanarRoad(scene,cam);
  };
}

// Concrete U-channel covers and steel gratings on the uphill side. The
// miniature joints are instanced and never add collision or alter the road.
export function addRoadDrainage(scene,samples,half) {
  const n=samples.length, obj=new THREE.Object3D();
  const coverMat=new THREE.MeshStandardMaterial({color:0xa09d91,map:stoneBlocks(),roughness:.82});
  applyTougePbr(coverMat,"concrete",1.25);
  const castMat=new THREE.MeshStandardMaterial({color:0x353b3a,metalness:.63,roughness:.52});
  const cover=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),coverMat,n*2);
  const slot=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({color:0x151716,roughness:.89}),n*2);
  const bars=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),castMat,n*12);
  const seamMat=new THREE.MeshStandardMaterial({color:0x2d3025,roughness:.86});
  const seams=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),seamMat,n*3);
  const centre=new THREE.Vector3();
  for(const s of samples)centre.add(s.point);
  centre.divideScalar(n);
  let c=0,g=0,b=0,joints=0;
  for(let i=0;i<n;i++){
    const s=samples[i], next=samples[(i+1)%n];
    const inward=centre.clone().sub(s.point).dot(s.normal);
    const side=Math.sign(inward)||1;
    const p=s.point.clone().lerp(next.point,.5).addScaledVector(s.normal,side*(half+1.00));
    if(Math.abs(inward)<2 || (Math.sin(s.t*29)+Math.cos(s.t*13))<-.9)continue;
    const length=s.point.distanceTo(next.point);
    const yaw=Math.atan2(s.tangent.x,s.tangent.z);
    const pitch=-Math.atan2(next.point.y-s.point.y,Math.hypot(next.point.x-s.point.x,next.point.z-s.point.z));
    obj.rotation.set(pitch,yaw,0,"YXZ");
    obj.position.copy(p).y-=.025;
    obj.scale.set(.36,.085,length*.985);
    obj.updateMatrix();cover.setMatrixAt(c++,obj.matrix);
    // Individual channel cover joints and end seams, dirty recessed line.
    for(const f of [-.32,.0,.32]){
      obj.position.copy(p).addScaledVector(s.tangent,length*f).y+=.018;
      obj.scale.set(.32,.008,.016);obj.updateMatrix();seams.setMatrixAt(joints++,obj.matrix);
    }
    if(i%9!==0)continue;
    obj.position.copy(p).y+=.021;obj.scale.set(.28,.032,.51);
    obj.updateMatrix();slot.setMatrixAt(g++,obj.matrix);
    for(let j=0;j<7;j++){
      obj.position.copy(p).addScaledVector(s.tangent,-.22+j*.073).y+=.047;
      obj.scale.set(.27,.018,.021);obj.updateMatrix();bars.setMatrixAt(b++,obj.matrix);
    }
  }
  cover.count=c;slot.count=g;bars.count=b;seams.count=joints;
  cover.receiveShadow=slot.receiveShadow=bars.receiveShadow=true;
  cover.name="touge-drainage-channel";slot.name="touge-drainage-frame";bars.name="touge-drainage-grating";
  seams.name="Drain cover mortar seams";seams.receiveShadow=true;scene.add(cover,slot,bars,seams);
  for(const detail of [slot,bars,seams])detail.userData.roadReflectionDetail=true;
  cullRoadDetails(scene,cover,slot,bars,seams);
}

export function addCurveBoards(scene,samples,half) {
  const panel=document.createElement("canvas");
  panel.width=192;panel.height=256;
  const g=panel.getContext("2d");
  g.fillStyle="#323039";g.fillRect(0,0,192,256);
  g.fillStyle="#f1ecda";g.fillRect(5,5,182,246);
  g.fillStyle="#b52619";
  g.beginPath();
  for(const [x,y] of [[15,128],[93,13],[175,13],[97,128],[175,243],[93,243]]) g.lineTo(x,y);
  g.fill();
  for(const y of [22,234]){
    g.fillStyle="#777574";g.beginPath();g.arc(96,y,4,0,Math.PI*2);g.fill();
  }
  // Fine glass-bead paint texture and dirt accumulated along the lower edge.
  const rnd=randomStream(318);
  for(let i=0;i<2200;i++){
    g.fillStyle=rnd()<.55?"#655f4320":"#fff8d422";
    const x=rnd()*192,y=rnd()*256;
    g.fillRect(x,y,1+rnd()*1.4,1+rnd()*2);
  }
  const dirt=g.createLinearGradient(0,219,0,255);dirt.addColorStop(0,"#36302700");dirt.addColorStop(1,"#36302758");
  g.fillStyle=dirt;g.fillRect(0,219,192,37);
  const map=new THREE.CanvasTexture(panel);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.15,side:THREE.FrontSide});
  const geo=new THREE.PlaneGeometry(.93,1.24);
  const boards=new THREE.InstancedMesh(geo,mat,samples.length);
  const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(.07,1.3,.07),new THREE.MeshStandardMaterial({color:0x878e98}),samples.length);
  const backs=new THREE.InstancedMesh(new THREE.BoxGeometry(.95,1.26,.025),new THREE.MeshStandardMaterial({color:0x989d99,metalness:.24,roughness:.74}),samples.length);
  const brackets=new THREE.InstancedMesh(new THREE.BoxGeometry(.29,.06,.09),new THREE.MeshStandardMaterial({color:0x858b85,metalness:.33,roughness:.67}),samples.length);
  const obj=new THREE.Object3D();
  let count=0;
  for(let i=0;i<samples.length;i+=3){
    const sample=samples[i];
    const bend=bendAt(samples,i+1);
    if(Math.abs(bend)<.18) continue;
    const side=Math.sign(bend);
    obj.position.copy(sample.point).addScaledVector(sample.normal,side*(half+1.12));
    obj.position.y+=1.47;
    // Both signs face approaching traffic. Rotate the print in its plane
    // for a right turn instead of showing the back of a left arrow.
    const yaw=Math.atan2(sample.tangent.x,sample.tangent.z)+Math.PI-side*.62;
    obj.rotation.set(0,yaw,side<0 ? Math.PI : 0,"YXZ");
    obj.updateMatrix();
    boards.setMatrixAt(count,obj.matrix);
    const face=new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    obj.position.addScaledVector(face,-.02);obj.updateMatrix();backs.setMatrixAt(count,obj.matrix);
    obj.position.addScaledVector(face,-.055);obj.updateMatrix();brackets.setMatrixAt(count,obj.matrix);
    obj.position.y-=.91;
    obj.rotation.set(0,yaw,0,"YXZ");
    obj.updateMatrix();
    posts.setMatrixAt(count++,obj.matrix);
  }
  boards.count=posts.count=backs.count=brackets.count=count;
  boards.name="Directional curve chevrons";backs.name="Chevron aluminum backs";brackets.name="Chevron mounting crossbars";
  scene.add(boards,posts,backs,brackets);
}

// Road-painted speed and slow warnings, following the original road strip
// exactly rather than a flat rectangle that cuts through the hillside. The
// pictograms are original vector-like strokes and need no Japanese font.
function roadSymbolTexture(kind){
  const c=document.createElement('canvas');c.width=256;c.height=512;const g=c.getContext('2d');
  g.strokeStyle='#e3ded0';g.fillStyle='#e3ded0';g.lineJoin='round';g.lineCap='square';
  const stroke=(points,w=13)=>{g.lineWidth=w;g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();};
  if(kind==='slow'){
    const glyph=(offset,second)=>{
      g.save();g.translate(19,offset);g.scale(2.1,2.1);
      // 彳 radical; 余/亍 on the right, matching 徐 / 行.
      stroke([[26,7],[20,17],[9,27]],5);stroke([[27,29],[21,40],[9,51]],5);stroke([[18,45],[18,87]],5);
      if(second){stroke([[43,16],[86,16]],5.5);stroke([[37,40],[92,40]],5.5);stroke([[72,40],[72,79],[67,85],[58,85]],5.5);}
      else{
        stroke([[64,5],[52,19],[38,28]],5.0);stroke([[64,5],[77,21],[92,28]],5.0);
        stroke([[49,30],[79,30]],4.8);stroke([[43,49],[89,49]],5.3);stroke([[65,30],[65,79],[59,85],[50,84]],5.0);
        stroke([[50,58],[42,72],[35,80]],4.6);stroke([[79,58],[86,71],[94,80]],4.6);
      }
      g.restore();
    };glyph(30,false);glyph(272,true);
  }else if(kind==='forty'){
    g.font='900 188px Arial, sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('4',128,140);g.fillText('0',128,365);
  }
  // Small chips and scuffs remove paint at the aggregate scale.
  const rnd=randomStream(6833);g.globalCompositeOperation='destination-out';
  for(let i=0;i<1650;i++){
    g.fillStyle=`rgba(0,0,0,${.09+rnd()*.46})`;g.fillRect(rnd()*256,rnd()*512,1+rnd()*3,1+rnd()*5);
  }g.globalCompositeOperation='source-over';
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;return tex;
}
export function addRoadSurfaceMarkings(scene,samples,half){
  const n=samples.length, mats={};
  for(const kind of ['slow','forty']){
    const map=roadSymbolTexture(kind);mats[kind]=new THREE.MeshStandardMaterial({map,alphaTest:.20,roughness:.71,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:THREE.FrontSide});
  }
  // Before the two upper hairpins and on the entrance/descent; left-hand
  // traffic markings for both directions on the existing two-lane road.
  for(const [index,side,kind] of [[37,1,'forty'],[54,1,'slow'],[102,1,'slow'],[205,1,'slow'],[278,1,'forty'],[292,-1,'slow'],[124,-1,'slow'],[60,-1,'forty']]){
    const positions=[],uvs=[],idx=[],rows=3,columns=5;
    for(let row=0;row<rows;row++){
      const sample=samples[(index+side*(row-1)+n)%n];
      for(let j=0;j<columns;j++){
        const u=j/(columns-1),x=side*(half*.48+(0.5-u)*1.75),p=sample.point.clone().addScaledVector(sample.normal,x);
        positions.push(p.x,p.y+.049,p.z);uvs.push(u,row/(rows-1));
        if(row<rows-1&&j<columns-1){const a=row*columns+j,b=a+columns;idx.push(a,b,a+1,b,b+1,a+1);}
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(idx);g.computeVertexNormals();
    const mark=new THREE.Mesh(g,mats[kind]);mark.name=`Worn pavement marking ${kind} ${index}`;mark.receiveShadow=true;
    mark.userData.roadReflectionDetail=true;
    let road=null;mark.onBeforeRender=(_,world)=>{road??=world.getObjectByName('touge-asphalt');mats[kind].roughness=road?.material?.userData?.wet ? .31 : .71;};scene.add(mark);
  }
  const dummy=new THREE.Object3D(),base=new THREE.InstancedMesh(new THREE.BoxGeometry(.115,.018,.105),new THREE.MeshStandardMaterial({color:0x9b9b8e,metalness:.45,roughness:.65}),n*2);
  const lenses=new THREE.InstancedMesh(new THREE.BoxGeometry(.077,.006,.035),new THREE.MeshStandardMaterial({color:0xc2a568,roughness:.29,metalness:.25,emissive:0x917328,emissiveIntensity:.18}),n*2);
  let count=0;
  for(let i=0;i<n;i+=3){
    const s=samples[i],next=samples[(i+1)%n],pitch=-Math.atan2(next.point.y-s.point.y,Math.hypot(next.point.x-s.point.x,next.point.z-s.point.z));
    for(const side of [-1,1]){
      dummy.position.copy(s.point).addScaledVector(s.normal,side*.17).y+=.046;dummy.rotation.set(pitch,Math.atan2(s.tangent.x,s.tangent.z),0,'YXZ');dummy.updateMatrix();base.setMatrixAt(count,dummy.matrix);
      dummy.position.y+=.012;dummy.updateMatrix();lenses.setMatrixAt(count++,dummy.matrix);
    }
  }
  base.count=lenses.count=count;base.name='Low-profile centerline cat-eye housings';lenses.name='Centerline retroreflective cat-eye lenses';base.receiveShadow=true;scene.add(base,lenses);
  cullRoadDetails(scene,base,lenses);
}
