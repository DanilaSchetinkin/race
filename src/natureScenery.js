import * as T from "three";
import { randomStream } from "./random.js";
import { botanicalCluster } from "./vegetationAtlas.js";

const TAU=Math.PI*2;
const v=(x,y,z)=>new T.Vector3(x,y,z);
const UP=v(0,1,0);
export const natureExcluded=(terrain,x,z,padding=0)=>
  (terrain.visualExclusions||[]).some(e=>Math.hypot(x-e.x,z-e.z)<e.radius+padding);

// Spatially grouped batches allow the back slopes to disappear from the
// view frustum rather than render the whole mountain's forest every frame.
function batch(scene,name,geometry,material,spots,cell=110){
  const groups=new Map(),obj=new T.Object3D();
  for(const s of spots){
    const key=`${Math.floor(s.p.x/cell)},${Math.floor(s.p.z/cell)}`;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(s);
  }
  let first=true;
  for(const [key,items] of groups){
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    items.forEach((s,i)=>{
      obj.position.copy(s.p);obj.scale.set(s.x,s.y,s.z);
      if(s.q)obj.quaternion.copy(s.q);else obj.rotation.set(s.pitch||0,s.a||0,s.roll||0,"YXZ");
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);mesh.setColorAt(i,s.color);
    });
    mesh.computeBoundingSphere();
    if(geometry.userData.botanicalSway)mesh.boundingSphere.radius+=.21;
    mesh.name=first?name:`${name} · ${key}`;first=false;
    mesh.receiveShadow=false;mesh.castShadow=false;scene.add(mesh);
  }
}

/** Cheap woodland behind the individually modelled roadside trees.
 * Actual ground heights are used; pockets of valley are deliberately left open.
 * Four small botanical masses per cedar instead of full branch skeletons;
 * vegetation is descriptive scenery only, never a collider.
 */
export function addWoodlandDepth(scene,terrain,half){
  if(!terrain.bounds||!terrain.height||!terrain.nearest)return;
  const rand=randomStream(55241),candidates=[];
  const {minX,maxX,minZ,maxZ}=terrain.bounds;
  const spacing=8.0;
  for(let z=minZ+5;z<maxZ-5;z+=spacing)for(let x=minX+5;x<maxX-5;x+=spacing){
    const px=x+(rand()-.5)*spacing*.83,pz=z+(rand()-.5)*spacing*.83;
    if(px<minX+2||px>maxX-2||pz<minZ+2||pz>maxZ-2||natureExcluded(terrain,px,pz,4))continue;
    const near=terrain.nearest(px,pz);
    if(near.dist<Math.max(half+31,40)||near.dist>88)continue;
    const inward=near.inward||0;
    const patch=.64+.19*Math.sin(px*.065+pz*.046)+.14*Math.cos(px*.11-pz*.077);
    // Outer valley has several meadows and settlement openings; leave sky
    // and far horizon visible, especially where the slope descends.
    const density=patch*(inward>-.02?1.0:.54);
    if(rand()>density)continue;
    candidates.push({x:px,z:pz,near,rank:rand()});
  }
  candidates.sort((a,b)=>a.rank-b.rank);
  const trunks=[],branches={cedar:[],pine:[],broadleaf:[]};
  const shade=(base,s)=>new T.Color(base).multiplyScalar(s);
  for(const {x,z,near} of candidates.slice(0,380)){
    const ground=terrain.height(x,z),age=.72+Math.pow(rand(),.7)*.53;
    const stand=.49+.24*Math.cos(x*.072-z*.035)+.20*Math.sin(z*.09);
    const pick=rand(),species=pick<stand?"cedar":pick<.80?"pine":"broadleaf";
    const cedar=species==="cedar",pine=species==="pine";
    const h=(cedar?13.5+rand()*6.2:pine?10.3+rand()*5.6:8.7+rand()*5.2)*age;
    const radius=(cedar?3.9:pine?4.6:4.3)*age*(.85+rand()*.32);
    const shaft=ground+h*.38;
    trunks.push({p:v(x,shaft,z),x:.22*age,y:h*.76,z:.22*age,
      color:shade(0x55584b,.75+rand()*.35)});
    const ring=cedar?5:pine?3:4,angle=rand()*TAU;
    for(let j=0;j<ring;j++){
      const t=j/Math.max(1,ring-1);
      const a=angle+j*2.399;
      const y=ground+h*(cedar?.38+t*.54:pine?.64+t*.28:.49+t*.42);
      const r=cedar?radius*(.21+.53*(1-t)):radius*(.30+.24*rand());
      const size=radius*(cedar?1.56-.76*t:pine?1.47:1.55)*(1+rand()*.14);
      const color=shade(cedar?0x9cad94:pine?0xaaba9a:0xb0ba9a,.66+rand()*.35);
      branches[species].push({p:v(x+Math.sin(a)*r,y,z+Math.cos(a)*r),
        x:size,y:size*(cedar?1.12:pine?.68:.88),z:size,a,pitch:(rand()-.5)*.24,color});
      if(j<ring-1&&!cedar){
        branches[species].push({p:v(x-Math.sin(a)*r*.7,y+h*.055,z-Math.cos(a)*r*.7),
          x:size*.86,y:size*.68,z:size*.86,a:a+1.6,pitch:.16,color:color.clone().multiplyScalar(.92)});
      }
    }
  }
  batch(scene,"Mid-distance forest stems",new T.CylinderGeometry(.56,1,1,6),new T.MeshStandardMaterial({roughness:.96}),trunks);
  for(const [species,items] of Object.entries(branches)){
    if(!items.length)continue;
    const [geo,mat]=botanicalCluster(species,0,false);
    batch(scene,`Woodland silhouette · ${species}`,geo,mat,items);
  }
}

function patchTexture(kind){
  const rand=randomStream(kind==="moss"?7381:2938),canvas=document.createElement("canvas");
  canvas.width=canvas.height=256;const g=canvas.getContext("2d");
  const moss=kind==="moss";
  // Thousands of small, varied leaf and lichen marks make an irregular
  // cut-out patch; no painted round discs or hard rectangular borders.
  for(let i=0;i<1950;i++){
    const a=rand()*TAU,r=Math.sqrt(rand())*(108+10*Math.sin(a*7)+9*Math.cos(a*4));
    const x=128+Math.cos(a)*r,y=128+Math.sin(a)*r*.94;
    const edge=T.MathUtils.clamp((123-r)/23,.18,1);
    if(rand()>edge)continue;
    if(moss){
      const size=.6+rand()*2.9;
      const hue=80+rand()*31,sat=22+rand()*20,light=17+rand()*28;
      g.fillStyle=`hsl(${hue},${sat}%,${light}%)`;
      g.beginPath();g.ellipse(x,y,size,size*(.7+rand()*.6),a,0,TAU);g.fill();
      if(rand()<.38){g.fillStyle="#a5a46b55";g.fillRect(x,y,.8,.9);}
    }else{
      const length=2+rand()*6,width=length*(.27+rand()*.28),angle=rand()*TAU;
      const hue=18+rand()*32,sat=25+rand()*24,light=17+rand()*24;
      g.save();g.translate(x,y);g.rotate(angle);
      g.fillStyle=`hsl(${hue},${sat}%,${light}%)`;g.beginPath();
      g.moveTo(0,-length);g.quadraticCurveTo(width*1.35,-length*.05,0,length);
      g.quadraticCurveTo(-width*1.35,-length*.15,0,-length);g.fill();
      g.strokeStyle="#c7aa7455";g.lineWidth=.50;g.beginPath();g.moveTo(0,-length);g.lineTo(0,length);g.stroke();g.restore();
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

/** Patch geometry conforms to sampled terrain rather than floating a plane
 * above banks; every patch vertex clears the lane, shoulder and vignette.
 * Batches are merged by material/cell, with opaque alpha-test silhouettes.
 */
export function addForestTransitions(scene,samples,half,terrain){
  const rand=randomStream(51332),groups={moss:new Map(),litter:new Map()},N=4;
  let accepted=0;
  for(let i=1;i<samples.length;i+=3){
    const s=samples[i];
    for(const side of [-1,1])for(let j=0;j<5;j++){
      const distance=half+3.1+rand()*7.8;
      const center=s.point.clone().addScaledVector(s.normal,side*distance).addScaledVector(s.tangent,(rand()-.5)*7.2);
      const near=terrain.nearest(center.x,center.z);
      if(near.dist<half+2.9||near.dist>half+13.8||natureExcluded(terrain,center.x,center.z,1.3))continue;
      const kind=near.inward>.10&&rand()<.55?"moss":"litter";
      const size=.62+rand()*1.45,aspect=.65+rand()*.50,angle=rand()*TAU;
      const positions=[],uv=[],indices=[];
      let safe=true;
      for(let iz=0;iz<=N;iz++)for(let ix=0;ix<=N;ix++){
        const u=ix/N,k=iz/N,dx=(u-.5)*size,dz=(k-.5)*size*aspect;
        const x=center.x+dx*Math.cos(angle)-dz*Math.sin(angle),z=center.z+dx*Math.sin(angle)+dz*Math.cos(angle);
        if(terrain.nearest(x,z).dist<half+2.7||natureExcluded(terrain,x,z,.18))safe=false;
        positions.push(x,terrain.height(x,z)+.026,z);uv.push(u,k);
        if(ix&&iz){const q=iz*(N+1)+ix;indices.push(q-N-2,q-1,q-N-1,q-N-1,q-1,q);}
      }
      if(!safe)continue;
      const key=`${Math.floor(center.x/52)},${Math.floor(center.z/52)}`;
      if(!groups[kind].has(key))groups[kind].set(key,{positions:[],uv:[],indices:[]});
      const g=groups[kind].get(key),base=g.positions.length/3;
      g.positions.push(...positions);g.uv.push(...uv);g.indices.push(...indices.map(n=>n+base));
      if(++accepted>940)break;
    }
  }
  for(const [kind,cells] of Object.entries(groups)){
    const mat=new T.MeshStandardMaterial({map:patchTexture(kind),color:kind==="moss"?0xc0c6a9:0xc2b39f,
      roughness:kind==="moss"?.96:.92,alphaTest:.40,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    for(const [key,g] of cells){
      const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(g.positions,3));geo.setAttribute("uv",new T.Float32BufferAttribute(g.uv,2));geo.setIndex(g.indices);geo.computeVertexNormals();
      const mesh=new T.Mesh(geo,mat);mesh.name=`Forest floor transition · ${kind} · ${key}`;mesh.receiveShadow=true;scene.add(mesh);
    }
  }
}

export function deadwoodEndMap(){
  const rand=randomStream(611),canvas=document.createElement("canvas");canvas.width=canvas.height=256;
  const g=canvas.getContext("2d");g.fillStyle="#4a3e2d";g.fillRect(0,0,256,256);
  const c={x:122,y:133};
  // Dark wet bark at the edge, split growth rings and a few drying cracks.
  for(let r=121;r>0;r-=3.9+rand()*3.7){
    const hue=25+rand()*12,light=r>109?15+rand()*8:27+rand()*17;
    g.strokeStyle=`hsl(${hue},35%,${light}%)`;g.lineWidth=3.0+rand()*3;
    g.beginPath();g.ellipse(c.x,c.y,r*.99,r*.91,-.12,0,TAU);g.stroke();
  }
  for(let i=0;i<18;i++){
    const a=rand()*TAU,r=22+rand()*82;
    g.strokeStyle="#241c13a0";g.lineWidth=.7+rand()*1.4;
    g.beginPath();g.moveTo(c.x+Math.sin(a)*r,c.y+Math.cos(a)*r);
    g.lineTo(c.x+Math.sin(a+.03)*(r+rand()*25),c.y+Math.cos(a+.03)*(r+rand()*25));g.stroke();
  }
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
