import { applyTougePbr } from "./tougeTextures.js";
import * as T from "three";
import {randomStream} from "./random.js";
import {botanicalCluster} from "./vegetationAtlas.js";
import {addWoodlandDepth,addForestTransitions,deadwoodEndMap,natureExcluded} from "./natureScenery.js";

const tau = Math.PI*2;
const up = new T.Vector3(0,1,0);

// Each batch shares one mesh. Parts can still vary in size, colour and orientation.
function parts(scene, geo, material, name, cell=0, floorFade=0) {
  const transforms=[], colors=[], obj=new T.Object3D();
  function add(center, size, rotation, tint=0xffffff) {
    obj.position.copy(center);
    obj.scale.fromArray(size);
    if(typeof rotation==="number") obj.rotation.set(0,rotation,0);
    else if(rotation.isEuler) obj.rotation.copy(rotation);
    else obj.quaternion.setFromUnitVectors(up,rotation);
    obj.updateMatrix();
    transforms.push(obj.matrix.clone());
    colors.push(new T.Color(tint));
  }
  function link(a,b,r,color) {
    const d=b.clone().sub(a);
    add(a.clone().lerp(b,.5),[r,d.length(),r],d.normalize(),color);
  }
  function build() {
    if(!transforms.length) return;
    const groups=new Map();
    transforms.forEach((m,i)=>{
      const p=m.elements, key=cell?`${Math.floor(p[12]/cell)},${Math.floor(p[14]/cell)}`:"all";
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);
    });
    let first=null;
    for(const [key,ids] of groups){
      const mesh=new T.InstancedMesh(geo,material,ids.length);
      mesh.name=first?`${name} · ${key}`:name;
      ids.forEach((i,j)=>{mesh.setMatrixAt(j,transforms[i]);mesh.setColorAt(j,colors[i])});
      if(cell){mesh.computeBoundingSphere();if(geo.userData.botanicalSway)mesh.boundingSphere.radius+=.21;mesh.receiveShadow=true;}
      // Secondary crown sheets already fade to zero after 74m in the
      // shader. Skip submitting their indices when even the nearest edge
      // of this cell lies beyond that range; primary sheets never change.
      if(geo.userData.primaryIndexCount){
        mesh.onBeforeRender=(_,world,camera)=>{
          const sphere=mesh.boundingSphere;
          const distant=sphere&&camera.position.distanceTo(sphere.center)-sphere.radius>=74*(world.userData.mobileDecorationScale??1);
          geo.setDrawRange(0,distant?geo.userData.primaryIndexCount:Infinity);
        };
        // Geometry is shared by sectors; reset before another pass or cell.
        mesh.onAfterRender=()=>geo.setDrawRange(0,Infinity);
      }
      if(floorFade)registerFloorCell(scene,mesh,floorFade);
      scene.add(mesh);if(!first)first=mesh;
    }
    return first;
  }
  return {add,link,build};
}

// The forest is assembled from a small botanical palette of reusable,
// cut-out boughs and genuine tapered timber. Its geometry is not camera-facing:
// headlights disclose canopy depth and silhouettes change as the car passes.
function barkMaps() {
  const rand=randomStream(71), c=document.createElement("canvas");
  c.width=128; c.height=512;
  const g=c.getContext("2d");
  g.fillStyle="#71635a";g.fillRect(0,0,c.width,c.height);
  for(let i=0;i<620;i++) {
    const x=rand()*128,y=rand()*512,w=.4+rand()*3.2;
    g.strokeStyle=rand()<.48 ? "rgba(18,16,15,.29)" : "rgba(189,171,149,.17)";
    g.lineWidth=w;g.beginPath();g.moveTo(x,y);
    g.bezierCurveTo(x+(rand()-.5)*8,y+18,x+(rand()-.5)*5,y+61,x+(rand()-.5)*8,y+100+rand()*190);g.stroke();
  }
  for(let i=0;i<2500;i++) {
    const x=rand()*128,y=rand()*512;
    g.fillStyle=rand()<.5?"#1a1b161a":"#d6c6ab16";g.fillRect(x,y,1,1+rand()*8);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=T.RepeatWrapping;map.anisotropy=4;
  return map;
}

function twigDirection(a,pitch) {
  return new T.Vector3(Math.sin(a)*Math.cos(pitch),Math.sin(pitch),Math.cos(a)*Math.cos(pitch));
}

export function plantTrees(scene, spots) {
  const rand=randomStream(316);
  const bark=barkMaps();
  const woodMat=new T.MeshStandardMaterial({map:bark,bumpMap:bark,bumpScale:.075,roughness:.91});
  applyTougePbr(woodMat,"bark",1);
  const wood=parts(scene,new T.CylinderGeometry(.64,1,1,6,1,true),woodMat,"Trunks and branches",36);
  // Single connected, tapered trunk meshes. No repeated gaps between stacked
  // cylinders: bark UV runs from flared root base to the narrow crown leader.
  const boles=new Map();
  function bole(point,thick,height,seed,color,close){
    const base=point(0),key=`${Math.floor(base.x/36)},${Math.floor(base.z/36)}`;
    if(!boles.has(key))boles.set(key,{positions:[],uv:[],colors:[],index:[],detail:[]});
    const b=boles.get(key), start=b.positions.length/3, ring=close?10:6, ts=close?[0,.025,.08,.19,.36,.55,.72,.84,.94,1]:[0,.045,.19,.42,.68,.86,1];
    for(let j=0;j<ts.length;j++){
      const t=ts[j],center=point(t), radius=thick*(.05+.95*Math.pow(1-t,.80))*(j===0?1.52:j===1?1.19:1);
      for(let k=0;k<=ring;k++){
        const a=k/ring*tau, uneven=1+.09*Math.sin(3*a+seed)+.05*Math.cos(7*a-seed*.53+t*2);
        b.positions.push(center.x+Math.sin(a)*radius*uneven,center.y,center.z+Math.cos(a)*radius*uneven);
        b.uv.push(k/ring*1.1,t*height*.8);
        const shade=color.clone().multiplyScalar(.83+.17*Math.sin(a+seed)*Math.sin(a+seed)+.09*t);
        b.colors.push(shade.r,shade.g,shade.b);
        if(j<ts.length-1&&k<ring){const q=start+j*(ring+1)+k,r=q+ring+1;b.index.push(q,q+1,r,q+1,r+1,r);}
      }
    }
  }
  // Near woody limbs use connected tapering tubes rather than straight
  // repeated cylinders. A gently curved centreline and irregular radial rings
  // preserve a believable branch silhouette even against the night sky.
  function limbTube(points,thick,tipRatio,color,seed){
    const base=points[0],key=`${Math.floor(base.x/36)},${Math.floor(base.z/36)}`;
    if(!boles.has(key))boles.set(key,{positions:[],uv:[],colors:[],index:[],detail:[]});
    const b=boles.get(key),start=b.positions.length/3,ring=thick>.085?6:4;
    const indices=thick>.085?b.index:b.detail;
    const direction=points.at(-1).clone().sub(base).normalize();
    const reference=Math.abs(direction.z)>.84?new T.Vector3(1,0,0):new T.Vector3(0,0,1);
    let distance=0;
    for(let j=0;j<points.length;j++){
      const centre=points[j],t=j/(points.length-1);
      if(j)distance+=centre.distanceTo(points[j-1]);
      let tangent=points[Math.min(points.length-1,j+1)].clone().sub(points[Math.max(0,j-1)]).normalize();
      if(tangent.lengthSq()<.001)tangent=direction.clone();
      let side=tangent.clone().cross(reference).normalize();
      if(side.lengthSq()<.001)side=tangent.clone().cross(up).normalize();
      if(side.lengthSq()<.001)side.set(1,0,0);
      const forward=side.clone().cross(tangent).normalize();
      const radius=thick*(tipRatio+(1-tipRatio)*Math.pow(1-t,.80));
      for(let k=0;k<=ring;k++){
        const a=k*tau/ring,uneven=1+.09*Math.sin(3*a+seed+t*1.7)+.035*Math.cos(5*a-seed);
        const p=centre.clone().addScaledVector(side,Math.sin(a)*radius*uneven).addScaledVector(forward,Math.cos(a)*radius*uneven);
        b.positions.push(p.x,p.y,p.z);b.uv.push(k/ring*1.05,distance*.82);
        const shade=color.clone().multiplyScalar(.84+.13*Math.cos(a+seed)**2+.075*t);
        b.colors.push(shade.r,shade.g,shade.b);
        if(j<points.length-1&&k<ring){const q=start+j*(ring+1)+k,r=q+ring+1;indices.push(q,q+1,r,q+1,r+1,r);}
      }
    }
  }
  function limb(a,b,r,color,close,seed){
    if(!close||r<.036){wood.link(a,b,r,color);return;}
    const direction=b.clone().sub(a),length=direction.length();
    const side=direction.clone().cross(up).normalize();
    const mid=a.clone().lerp(b,.50).addScaledVector(side,Math.sin(seed*.53)*length*.095);
    mid.y-=length*.085;
    const points=[],count=r>.085?5:4;
    for(let j=0;j<count;j++){
      const t=j/(count-1),one=1-t;
      points.push(a.clone().multiplyScalar(one*one).addScaledVector(mid,2*one*t).addScaledVector(b,t*t));
    }
    limbTube(points,r,.23,color,seed);
  }
  function terrainRoot(base,thick,angle,length,color,groundHeight,seed){
    const points=[];
    for(let j=0;j<6;j++){
      const t=j/5,bend=Math.sin(t*Math.PI)*.17*length*Math.sin(seed);
      const x=base.x+Math.sin(angle)*length*t+Math.cos(angle)*bend;
      const z=base.z+Math.cos(angle)*length*t-Math.sin(angle)*bend;
      const soil=groundHeight?.(x,z)??base.y+.16;
      // Buttress starts at the flared trunk and hugs successive sampled soil
      // heights, sinking under the sod at its fine tip.
      const rise=thick*.68*Math.pow(1-t,1.5)-.055*t*t;
      points.push(new T.Vector3(x,soil+rise,z));
    }
    limbTube(points,thick*.43,.08,color,seed);
  }
  const palette=new Set(["cedar","pine","broadleaf","maple","fern","cherry"]);
  const batches=new Map(), tint=(base,b)=>new T.Color(base).multiplyScalar(b);
  function cluster(species,center,extent,shade,close,heading=rand()*tau,pitch=(rand()-.5)*.8){
    const variant=rand()<.5?0:1,key=species+":"+variant+":"+close;
    if(!batches.has(key)){
      const name=species==="cedar"&&variant===0&&close?"Canopies":`Botanical crown · ${species} ${variant} ${close?"near":"far"}`;
      batches.set(key,parts(scene,...botanicalCluster(species,variant,close),name,44));
    }
    const e=new T.Euler(pitch,heading,(rand()-.5)*.45,"YXZ");
    batches.get(key).add(center,extent,e,shade);
  }
  function bushes(base,scale,kind,index){
    const fern=kind==="fern";
    // The atlas fern already contains several real fronds with tiny leaflets.
    // Small crossed clumps are placed at soil level, not on floating tree cards.
    const count=fern?2+Math.floor(rand()*2):3+Math.floor(rand()*3);
    for(let j=0;j<count;j++){
      const a=j*2.399+index+.3*rand(),r=(fern?.16:.30)*scale*rand();
      const p=base.clone().add(new T.Vector3(Math.sin(a)*r,.39*scale+rand()*.16*scale,Math.cos(a)*r));
      const size=(fern?1.06:1.26)*scale*(.78+rand()*.36);
      cluster(fern?"fern":"broadleaf",p,[size,size*(fern?.82:.91),size],tint(0xd0dac0,.68+rand()*.38),true,a,(rand()-.5)*.36);
    }
  }
  spots.forEach(({x,y,z,scale=1,groundY,kind,distance=20,groundHeight},i)=>{
    const base=new T.Vector3(x,Number.isFinite(groundY)?groundY-.16:y-4,z);
    if(kind==="shrub"||kind==="fern"){bushes(base,scale,kind,i);return;}
    const stand=.5+.3*Math.sin(x*.075+z*.028)+.2*Math.cos(z*.092-x*.021);
    const pick=rand();
    const species=kind&&palette.has(kind)?kind:pick<.12?"maple":pick<.31+stand*.19?"broadleaf":pick<.57?"pine":"cedar";
    const cedar=species==="cedar",pine=species==="pine",cherry=species==="cherry";
    // Mature cherry trees grow broad spreading crowns. Wangan explicitly
    // calls cherry with a compact road-safe scale, not a young conifer aspect.
    const age=cherry?.86+rand()*.27:.73+Math.pow(rand(),.72)*.75;
    const h=(cherry?8.2+rand()*2.2:cedar?13+rand()*8:pine?10.3+rand()*5.4:9+rand()*6.0)*scale*age;
    const bendX=(rand()-.5)*(cherry?1.5:1.0)*scale,bendZ=(rand()-.5)*(cherry?1.5:1.0)*scale;
    const thick=(cherry?.43:cedar?.27:pine?.36:.39)*scale*age*(.91+rand()*.33);
    const treeColor=tint(cedar?0xb7a69a:cherry?0xb49d91:0xa8a597,.68+rand()*.40);
    const point=t=>base.clone().add(new T.Vector3(bendX*Math.pow(t,1.3)+.18*Math.sin(t*5+i)*t,h*t,bendZ*t));
    bole(point,thick,h,i*.7,treeColor,distance<24||cherry);
    if(distance<18||cherry){
      const rootCount=4+Math.floor(rand()*3);
      for(let r=0;r<rootCount;r++){
        const a=r*tau/rootCount+rand()*.48,d=thick*(2+rand()*2.5);
        terrainRoot(base,thick,a,d,treeColor.clone().multiplyScalar(.82),groundHeight,i*.7+r*1.8);
      }
    }
    const close=distance<24||cherry,angle=rand()*tau;
    if(cedar){
      // Cryptomeria: continuous taper, staggered tiers of hanging feathery
      // boughs. Each bough has a woody attachment, two offset foliage masses
      // near the road and larger low-LOD crowns in the forest depth.
      const tiers=close?11:8,arms=close?4:3,crown=(3.45+rand()*.80)*scale*age;
      for(let j=0;j<tiers;j++){
        const t=j/tiers;
        const root=point(.24+.72*t),spread=crown*(.15+.93*Math.pow(1-t,1.08));
        for(let k=0;k<arms;k++){
          const a=angle+k*tau/arms+j*1.14+(rand()-.5)*.36;
          const radius=spread*(.79+rand()*.39);
          const tip=root.clone().add(new T.Vector3(Math.sin(a)*radius,(-.13+.45*t+rand()*.38)*scale,Math.cos(a)*radius));
          limb(root,tip,thick*(.20-.14*t),treeColor,close,i*.7+j*3+k);
          const size=(.82+radius*.67)*(.92+rand()*.24);
          const pos=root.clone().lerp(tip,.80).add(new T.Vector3(0,.27*size,0));
          cluster("cedar",pos,[size*1.24,size*.94,size],tint(0xd3dfc7,.68+rand()*.33+t*.17),close,a,-.12+rand()*.4);
          if(close&&j<tiers-2){
            const side=a+(k%2?1:-1)*.52;
            const p=tip.clone().addScaledVector(twigDirection(side,.21),size*.21);
            cluster("cedar",p,[size*.88,size*.77,size*.91],tint(0xc5d4bc,.75+rand()*.30),true,side,.2);
          }
        }
      }
      cluster("cedar",point(.94),[crown*.39,crown*.65,crown*.43],tint(0xc9dcbd,.95),close,angle,.15);
    }else{
      // Spreading deciduous/sakura and umbrella-shaped Japanese pine. The
      // trunks divide low into several curved primary limbs and further
      // forks; irregular overlapping round clusters cover each small fork.
      // No foliage mass is centred on the trunk as a cylindrical sapling.
      const crown=(cherry?4.7:pine?3.9:4.20)*scale*age*(.88+rand()*.24);
      const arms=close?(cherry?9:pine?8:8):6;
      for(let j=0;j<arms;j++){
        const a=angle+j*2.399+(rand()-.5)*.44;
        const t=j/(arms-1),fraction=(cherry?.29:pine?.40:.33)+t*(cherry?.27:.30);
        const root=point(fraction);
        const rad=crown*(.64+.29*Math.sin(t*Math.PI)+rand()*.22);
        const yTip=h*((pine?.69:.58)+t*(pine?.24:.28)+(rand()-.5)*.13);
        const mid=root.clone().add(new T.Vector3(Math.sin(a)*rad*.47,(yTip-h*fraction)*.68,Math.cos(a)*rad*.47));
        const tip=base.clone().add(new T.Vector3(Math.sin(a)*rad,yTip,Math.cos(a)*rad));
        limb(root,mid,thick*(.32-.09*t),treeColor,close,i*.7+j*3);
        limb(mid,tip,thick*(.18-.08*t),treeColor,close,i*.7+j*3+1);
        const children=close?3:2;
        for(let k=0;k<children;k++){
          const az=a+(k-(children-1)*.5)*(.69+rand()*.24);
          const d=crown*(.17+rand()*.13);
          const q=mid.clone().lerp(tip,.62+rand()*.43).add(new T.Vector3(Math.sin(az)*d,(.14+rand()*.34)*d,Math.cos(az)*d));
          q.y=Math.max(q.y,base.y+(cherry?2.8:1.9)*Math.min(scale,1));
          limb(mid,q,thick*(.075-.025*t),treeColor,close,i*.7+j*3+k+2);
          const size=crown*(cherry?.82:pine?.73:.74)*(.74+rand()*.30);
          const shade=tint(cherry?0xffebe6:pine?0xd4e1c7:species==="maple"?0xc8d197:0xd3dfb2,.76+rand()*.37);
          cluster(species,q,[size*1.06,size*(pine?.75:cherry?.92:.94),size],shade,close,az,(rand()-.5)*.52);
          if(close&&k===1){
            const p=q.clone().addScaledVector(twigDirection(az+1.15,.42),size*.45);
            cluster(species,p,[size*.77,size*.68,size*.82],shade.clone().multiplyScalar(.9+rand()*.14),true,az+1.15,.22);
          }
        }
      }
      // Upper interior layers connect the staggered limbs and conceal card
      // intersections without making a featureless opaque sphere.
      for(let j=0;j<(close?5:3);j++){
        const a=angle+j*2.399,r=crown*(.19+rand()*.28),p=point(.75+rand()*.22).add(new T.Vector3(Math.sin(a)*r,0,Math.cos(a)*r));
        const size=crown*(cherry?.84:.78);
        cluster(species,p,[size,size*.85,size],tint(cherry?0xffece9:0xd2ddc2,.85+rand()*.26),close,a,.14);
      }
    }
    if(!cherry&&distance<21&&(i%4!==0||rand()>.5)){
      const a=angle+rand()*tau,r=.65+rand()*1.5;
      bushes(base.clone().add(new T.Vector3(Math.sin(a)*r,0,Math.cos(a)*r)),scale*(.5+rand()*.68),i%3===0?"shrub":"fern",i);
    }
  });
  const trunkBatch=wood.build();
  if(trunkBatch) trunkBatch.receiveShadow=true;
  const boleBark=bark.clone();const boleMat=new T.MeshStandardMaterial({map:boleBark,bumpMap:boleBark,bumpScale:.065,roughness:.91,vertexColors:true});
  applyTougePbr(boleMat,"bark",1);
  boleMat.map.wrapT=T.RepeatWrapping;
  for(const [key,b] of boles){
    const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(b.positions,3));g.setAttribute("uv",new T.Float32BufferAttribute(b.uv,2));g.setAttribute("color",new T.Float32BufferAttribute(b.colors,3));g.setIndex(b.index.concat(b.detail));g.computeVertexNormals();
    const mesh=new T.Mesh(g,boleMat);mesh.name=`Continuous timber · ${key}`;mesh.castShadow=true;mesh.receiveShadow=true;
    // Keep trunks and major branches in the shadow map. Fine limbs are only
    // resolved by the colour pass when the tree cell is close to the camera.
    const core=b.index.length;
    g.computeBoundingSphere();
    mesh.onBeforeShadow=()=>g.setDrawRange(0,core);
    mesh.onBeforeRender=(_,world,camera)=>{
      const sphere=g.boundingSphere;
      g.setDrawRange(0,camera.position.distanceTo(sphere.center)-sphere.radius>52 ? core : Infinity);
    };
    mesh.onAfterShadow=mesh.onAfterRender=()=>g.setDrawRange(0,Infinity);
    scene.add(mesh);
  }
  for(const batch of batches.values()){const mesh=batch.build();if(mesh)mesh.receiveShadow=true;}
}

// A continuous low forest floor close to the road: small living grass clumps,
// folded fern fronds, broad leaves and detached twigs. Ground cover follows
// the sampled slope and is deliberately absent from the shoulder/drainage.
function floorGeometry(kind, seed) {
  const rand=randomStream(seed), p=[], c=[];
  const emit=(a,b,d,col)=>{for(const q of [a,b,d]){p.push(q.x,q.y,q.z);c.push(col.r,col.g,col.b);}};
  const v=(x,y,z)=>new T.Vector3(x,y,z);
  if(kind==="fern"){
    const count=7;
    for(let i=0;i<count;i++){
      const a=i*tau/count+rand()*.3, length=.62+rand()*.38, h=.25+rand()*.30;
      const root=v(0,.01,0), radial=v(Math.sin(a),0,Math.cos(a));const across=v(Math.cos(a),0,-Math.sin(a));
      const point=t=>root.clone().addScaledVector(radial,length*t).add(v(0,Math.sin(t*Math.PI*.82)*h+.03*t,0));
      for(let j=1;j<=9;j++){
        const t=j/10, r=point(t), spread=Math.sin(t*Math.PI)*.15+.018;
        for(const side of [-1,1]){
          const tip=r.clone().addScaledVector(across,side*spread).addScaledVector(radial,.07);
          const l=r.clone().lerp(tip,.46).addScaledVector(radial,.035), k=r.clone().lerp(tip,.53).addScaledVector(radial,-.018);
          const tint=new T.Color(0x72874b).multiplyScalar(.78+rand()*.34);
          emit(r,l,tip,tint);emit(r,tip,k,tint.clone().multiplyScalar(.79));
        }
      }
    }
  }else if(kind==="litter"){
    for(let j=0;j<9;j++){
      const x=(rand()-.5)*.8,z=(rand()-.5)*.8,a=rand()*tau, length=.045+rand()*.10;
      const root=v(x,.012,z), axis=v(Math.cos(a),0,Math.sin(a)), normal=v(-Math.sin(a),0,Math.cos(a));
      const tip=root.clone().addScaledVector(axis,length), l=root.clone().lerp(tip,.48).addScaledVector(normal,length*.28), r=root.clone().lerp(tip,.48).addScaledVector(normal,-length*.28);
      const mid=root.clone().lerp(tip,.5);mid.y+=.009;
      const tint=new T.Color(rand()<.38?0x66542e:0x54452d).multiplyScalar(.82+rand()*.44);
      emit(root,l,mid,tint);emit(l,tip,mid,tint);emit(root,mid,r,tint.clone().multiplyScalar(.78));emit(r,mid,tip,tint);
    }
  }else{
    for(let j=0;j<15;j++){
      const a=rand()*tau, radius=.10+rand()*.25, root=v(Math.sin(a)*radius,.005,Math.cos(a)*radius);
      const h=.14+rand()*.54, lean=.12+rand()*.22, dir=v(Math.sin(a),0,Math.cos(a)), side=v(Math.cos(a),0,-Math.sin(a)), width=.012+rand()*.025;
      const mid=root.clone().addScaledVector(dir,lean*.30).add(v(0,h*.54,0)), tip=root.clone().addScaledVector(dir,lean).add(v(0,h,0));
      const a0=root.clone().addScaledVector(side,width),b0=root.clone().addScaledVector(side,-width),a1=mid.clone().addScaledVector(side,width*.58),b1=mid.clone().addScaledVector(side,-width*.58);
      const color=new T.Color(0x576b39).multiplyScalar(.74+rand()*.37), lit=color.clone().multiplyScalar(1.13);
      emit(a0,b0,a1,color);emit(a1,b0,b1,color);emit(a1,b1,tip,lit);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(c,3));g.computeVertexNormals();return g;
}
const floorVisibility=new WeakMap();
function registerFloorCell(scene,mesh,limit){
  let state=floorVisibility.get(scene);
  if(!state){
    state={cells:[],stack:[]};floorVisibility.set(scene,state);
    const before=scene.onBeforeRender,after=scene.onAfterRender;
    scene.onBeforeRender=function(renderer,world,camera,target){
      before.call(this,renderer,world,camera,target);
      const hidden=[];
      // The game reuses one Scene when changing maps; release detached cells.
      state.cells=state.cells.filter(({mesh})=>mesh.parent===scene);
      for(const {mesh,limit} of state.cells){
        if(!mesh.visible||!mesh.boundingSphere)continue;
        const b=mesh.boundingSphere;
        if(camera.position.distanceTo(b.center)-b.radius>=limit*(world.userData.mobileDecorationScale??1)){
          mesh.visible=false;hidden.push(mesh);
        }
      }
      state.stack.push(hidden);
    };
    scene.onAfterRender=function(renderer,world,camera){
      for(const mesh of state.stack.pop()||[])mesh.visible=true;
      after.call(this,renderer,world,camera);
    };
  }
  state.cells.push({mesh,limit});
}
// Grass blades and tiny leaf litter gradually vanish at sub-pixel scale.
// An ordered threshold in world space avoids glittering random temporal
// alpha. Nearby geometry and lighting are unchanged.
function floorDistanceFade(mat,limit){
  const scale={value:1};
  const before=mat.onBeforeRender;
  mat.onBeforeRender=function(renderer,scene,...args){
    before.call(this,renderer,scene,...args);
    scale.value=scene.userData.mobileDecorationScale??1;
  };
  mat.customProgramCacheKey=()=>`forest-floor-fade-${limit}-v61`;
  mat.onBeforeCompile=shader=>{
    shader.uniforms.forestDistanceScale=scale;
    shader.vertexShader=`
      uniform float forestDistanceScale;
      varying float forestFade;
      varying vec3 forestWorld;
    `+shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
      vec3 floorCentre=vec3(modelMatrix[3]);
      #ifdef USE_INSTANCING
        floorCentre=(modelMatrix*instanceMatrix[3]).xyz;
        forestWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      #else
        forestWorld=(modelMatrix*vec4(position,1.)).xyz;
      #endif
      forestFade=1.-smoothstep(${limit-22}.*forestDistanceScale,${limit}.*forestDistanceScale,length(cameraPosition-floorCentre));
    `);
    shader.fragmentShader=`
      varying float forestFade;
      varying vec3 forestWorld;
    `+shader.fragmentShader.replace("#include <alphatest_fragment>",`
      if(forestFade<=0.0)discard;
      if(forestFade<0.999){
        float threshold=fract(sin(dot(floor(forestWorld*31.),vec3(12.9898,78.233,37.719)))*43758.5453);
        if(threshold>forestFade)discard;
      }
      #include <alphatest_fragment>
    `);
  };
}
export function addForestFloor(scene,samples,half,terrain){
  const rand=randomStream(91863), mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.89,emissive:0x10160c,emissiveIntensity:.065});
  const fernMat=mat.clone();floorDistanceFade(mat,75);floorDistanceFade(fernMat,92);
  // Individual seed variants differed only in blade orientation; all
  // instances retain independent rotation, nonuniform scale and colour.
  // Sharing their small geometry now permits a single batch per sector.
  const grassBatch=parts(scene,floorGeometry("grass",138),mat,"Slope grass",20,75);
  const grass=[grassBatch,grassBatch,grassBatch];
  const fernBatch=parts(scene,floorGeometry("fern",567),fernMat,"Fern carpet",20,92);
  const ferns=[fernBatch,fernBatch];
  const litter=parts(scene,floorGeometry("litter",894),mat,"Detached wet forest leaves",20,75);
  const logBark=new T.MeshStandardMaterial({map:barkMaps(),roughness:.96});
  const endGrain=new T.MeshStandardMaterial({map:deadwoodEndMap(),color:0xc2b39e,roughness:.92});
  const logs=parts(scene,new T.CylinderGeometry(.84,1,1,10),[logBark,endGrain,endGrain],"Forest deadwood with growth rings",24);
  const stumps=parts(scene,new T.CylinderGeometry(.81,1.14,1,9),[logBark,endGrain,endGrain],"Old forest stumps",24);
  let count=0;
  for(let i=0;i<samples.length;i+=2){
    const s=samples[i];
    for(const side of [-1,1]){
      const density=.6+.35*Math.sin(i*.065+side*2)+.18*Math.cos(i*.18+1.6);
      for(let j=0;j<24;j++){
        const band=j%4, d=half+2.85+band*1.65+rand()*1.7;
        const p=s.point.clone().addScaledVector(s.normal,side*d).addScaledVector(s.tangent,(rand()-.5)*5.5);
        const n=terrain.nearest(p.x,p.z);if(n.dist<half+2.75||n.dist>half+12.0||natureExcluded(terrain,p.x,p.z,.6))continue;
        if(rand()>Math.max(.24,density+.28))continue;
        p.y=terrain.height(p.x,p.z)-.04;
        const scale=(band===0?.85:1.04)*(.45+rand()*.84);
        const color=new T.Color(0xc0c6a9).multiplyScalar(.78+rand()*.35);
        if(j%7===0){ferns[j%2].add(p,[scale,scale,scale],rand()*tau,color);}
        else grass[j%3].add(p,[scale*(.9+rand()*.6),scale,scale],rand()*tau,color);
        if(j%4===0)litter.add(p.clone().setY(p.y+.06),[.8,.85,.8],rand()*tau,color);
        if(++count>6600)break;
      }
      // Small pioneer plants growing from cracks in the retaining-wall cap.
      // Match cap height exactly, rather than floating foliage at random y.
      const inward=side*((terrain.centre.x-s.point.x)*s.normal.x+(terrain.centre.z-s.point.z)*s.normal.z);
      const wallH=T.MathUtils.smoothstep(inward,-3,14)*(3.85+.66*Math.cos(s.t*16*Math.PI));
      if(wallH>1.3 && (Math.sin(i*.17+side)+Math.cos(i*.091))>-.36){
        for(let j=0;j<3;j++){
          const q=s.point.clone().addScaledVector(s.normal,side*(half+2.55+.58+wallH*.31)).addScaledVector(s.tangent,(j-1)*.52);
          if(natureExcluded(terrain,q.x,q.z,.45))continue;
          q.y=s.point.y+wallH+.12;const k=.48+rand()*.63;
          grass[j%3].add(q,[k,k,k],rand()*tau,0xa6b594);
          if(j===0&&i%6===0)ferns[0].add(q,[.60,.55,.60],rand()*tau,0xb7bd9b);
        }
      }
      if(i%18===4&&rand()<.70){
        const a=s.point.clone().addScaledVector(s.normal,side*(half+5.1+rand()*2.5));
        const b=a.clone().addScaledVector(s.tangent,1.3+rand()*2.5).addScaledVector(s.normal,side*(rand()-.5));
        const safe=Array.from({length:7},(_,k)=>a.clone().lerp(b,k/6)).every(p=>terrain.nearest(p.x,p.z).dist>half+3.1&&!natureExcluded(terrain,p.x,p.z,.55));
        if(safe){a.y=terrain.height(a.x,a.z)+.12;b.y=terrain.height(b.x,b.z)+.15;logs.link(a,b,.09+rand()*.11,0x9f907c);}
        if(i%36===4){
          const p=a.clone().addScaledVector(s.normal,side*1.25);
          if(terrain.nearest(p.x,p.z).dist>half+3.2&&!natureExcluded(terrain,p.x,p.z,.65)){
            const h=.27+rand()*.32,r=.17+rand()*.19;
            p.y=terrain.height(p.x,p.z)+h*.44;
            stumps.add(p,[r,h,r],rand()*tau,0xa09279);
          }
        }
      }
    }
  }
  for(const g of [grassBatch,fernBatch,litter,logs,stumps])g.build();
  addForestTransitions(scene,samples,half,terrain);
  addWoodlandDepth(scene,terrain,half);
}

// A far ridge tree-line is a single lightweight silhouette mesh, not hundreds
// of expensive foreground tree assets. Multiple irregular rows follow the
// existing spur profile and keep the open settlements/valley sightlines.
function mountainTreeline(scene,yaw){
  const rand=randomStream(62451),positions=[],colors=[],indices=[];
  const profile=(a,t)=>{
    const openings=[-.78,1.08,2.52].reduce((max,b)=>Math.max(max,Math.pow(Math.max(0,Math.cos(a-yaw-b)),55)),0);
    const wave=38+11*Math.sin(5*a+2)+5*Math.sin(17*a)+2.7*Math.sin(a*43);
    return {opening:openings,r:228+109*t+15*Math.sin(5*a)+8*Math.cos(11*a),y:-37+wave*(1-.82*openings)*Math.sin(Math.PI*t)};
  };
  function crown(x,y,z,a,h,w,cedar,color){
    const base=positions.length/3,tx=Math.cos(a),tz=-Math.sin(a),bias=(rand()-.5)*w*.22;
    const outline=cedar?[[-.5,0],[-.35,.27],[-.43,.30],[-.24,.49],[-.30,.51],[-.12,.73],[.02,1],[.14,.73],[.30,.52],[.23,.48],[.42,.24],[.30,.19],[.48,0]]:
      [[-.53,.06],[-.55,.29],[-.37,.46],[-.46,.60],[-.21,.69],[-.13,.91],[.07,.83],[.24,.96],[.41,.74],[.52,.62],[.41,.45],[.58,.26],[.47,.05]];
    positions.push(x,y+h*.33,z);colors.push(color.r,color.g,color.b);
    for(const [u,v] of outline){
      const offset=u*w+bias*v;
      positions.push(x+tx*offset,y+v*h,z+tz*offset);
      const c=color.clone().multiplyScalar(.91+.15*v+rand()*.07);
      colors.push(c.r,c.g,c.b);
    }
    for(let i=0;i<outline.length;i++)indices.push(base,base+1+i,base+1+(i+1)%outline.length);
  }
  for(const [row,t] of [.35,.51,.66].entries()){
    const n=335-row*18;
    for(let i=0;i<n;i++){
      const a=(i+(rand()-.5)*.81)/n*tau,p=profile(a,t+(rand()-.5)*.035);
      if(p.opening>.38&&rand()<p.opening*.95)continue;
      if(rand()<.18+.13*Math.sin(a*13+row))continue;
      const r=p.r+(rand()-.5)*3.2;
      const h=(3.0+rand()*5.4)*(row===0?.85:1.04),w=h*(.55+rand()*.46);
      const c=new T.Color(row===0?0x142229:row===1?0x17262e:0x1b2b35).multiplyScalar(.87+rand()*.16);
      crown(Math.sin(a)*r,p.y-1.6,Math.cos(a)*r,a,h,w,rand()<.72,c);
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false,toneMapped:false}));
  mesh.name="Layered distant forest ridge silhouettes";scene.add(mesh);
}

function relief(scene,yaw,rand,kind) {
  const mountainPass=kind==="touge";
  // Continuous ridges around the playable area, then a snow-capped volcanic cone.
  const colors=[], positions=[], triangles=[];
  function surface(cols,rows,sample) {
    for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++){
      const index=positions.length/3;
      const [x,y,z,c]=sample(i/cols,j/rows);
      positions.push(x,y,z);
      colors.push(c.r,c.g,c.b);
      if(i && j) triangles.push(index-cols-2,index-1,index,index-cols-2,index,index-cols-1);
    }
  }
  for(let k=0;k<2;k++){
    surface(320,12,(u,t)=>{
      const a=tau*u;
      const radius=460+k*205+185*t+Math.sin(14*a)*14;
      const height=(55+41*k+Math.cos(a*7+k)*15+Math.sin(a*18)*9+Math.cos(51*a)*3+rand()*4)
        *(mountainPass?.86+.26*Math.cos(a*3+1.6)+.13*Math.sin(a*5+k):1);
      const y=-52+height*Math.sin(Math.PI*t)+rand()*3;
      const c=new T.Color(mountainPass?(k?0x212c3f:0x101d29):(k?0x314565:0x1b2b47)).multiplyScalar(.75+.19*Math.sin(63*a)+t*.48);
      return [Math.sin(a)*radius,y,Math.cos(a)*radius,c];
    });
  }
  if(mountainPass){
    // Mid-distance spurs fold into the valley and hide the boundary of the
    // near terrain. Leave true openings toward the scattered settlements.
    surface(320,12,(u,t)=>{
      const a=tau*u;
      const openings=[-.78,1.08,2.52].reduce((max,b)=>Math.max(max,Math.pow(Math.max(0,Math.cos(a-yaw-b)),55)),0);
      const wave=38+11*Math.sin(5*a+2)+5*Math.sin(17*a)+2.7*Math.sin(a*43);
      const height=(wave*(1-.82*openings));
      const radius=228+109*t+15*Math.sin(5*a)+8*Math.cos(11*a);
      const y=-37+height*Math.sin(Math.PI*t)+rand()*1.8;
      const c=new T.Color(0x16252d).multiplyScalar(.69+.19*t+.12*Math.sin(a*24));
      return [Math.sin(a)*radius,y,Math.cos(a)*radius,c];
    });
  }
  const heading=yaw-.475;
  surface(224,34,(u,t)=>{
    const a=tau*u;
    const flutes=Math.sin(a*32)+.48*Math.sin(a*65)+.39*Math.cos(a*105);
    const r=13+242*t;
    const y=(mountainPass?111:159)-223*Math.pow(t,.79)+flutes*(1+7*t)+rand()*2;
    const snow=y>114+flutes*8+rand()*9;
    const c=new T.Color(mountainPass?(snow?0x263346:0x263547):(snow?0x97aac9:0x374866)).multiplyScalar(.83+.16*flutes+.1*Math.sin(a));
    return [Math.sin(heading)*885+Math.sin(a)*r,y,Math.cos(heading)*885+Math.cos(a)*r,c];
  });
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  geo.setIndex(triangles);
  geo.computeVertexNormals();
  const mountain=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false,toneMapped:false}));
  mountain.name="Mountain range";
  scene.add(mountain);
  if(mountainPass)mountainTreeline(scene,yaw);
}

function facade(rand, mountainPass=false) {
  const canvas=document.createElement("canvas");
  canvas.width=256;canvas.height=512;
  const g=canvas.getContext("2d");
  if(mountainPass){
    // Houses and low apartments in the valley, not lit checkerboard towers.
    g.fillStyle="#191b20";g.fillRect(0,0,256,512);
    for(let y=24;y<512;y+=64){
      const occupied=.07+rand()*.16;
      for(let x=14;x<256;x+=48){
        if(rand()>occupied) continue;
        g.fillStyle=["#b98d52","#e5c688","#ad9b7f","#aab4bc"][Math.floor(rand()*4)];
        g.fillRect(x,y,17+rand()*12,13+rand()*7);
        g.fillStyle="#4b4132";g.fillRect(x+9,y,2,16);
      }
    }
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=4;
    return new T.MeshBasicMaterial({map:texture,fog:false,toneMapped:false});
  }
  g.fillStyle="#182438";g.fillRect(0,0,256,512);
  for(let y=0;y<512;y+=16){
    g.fillStyle="#101929";g.fillRect(0,y,256,3);
    const occupancy=rand()*.55;
    for(let x=0;x<256;x+=16){
      g.fillStyle=rand()<occupancy ? ["#ffcf93","#bbcfee","#f3dfb6","#7597c0"][Math.floor(rand()*4)] : "#293853";
      g.fillRect(x+2,y+5,12,8);
      g.fillStyle="#152131";g.fillRect(x+8,y+5,1,8);
    }
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return new T.MeshBasicMaterial({map,fog:false,toneMapped:false});
}

export function skyline(scene,yaw,kind) {
  const rand=randomStream(983);
  const urban=kind!=="touge";
  relief(scene,yaw,rand,kind);
  const roof=parts(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({fog:false}),"Roof plant");
  const lights=parts(scene,new T.SphereGeometry(1,5,4),new T.MeshBasicMaterial({fog:false,color:new T.Color(5,.07,.02)}),"Aviation lamps");
  for(let layer=0;layer<3;layer++){
    const buildings=parts(scene,new T.BoxGeometry(),facade(rand,!urban),"District "+layer);
    const motorway=kind==="wangan";
    const count=motorway?44:urban?65:92;
    for(let i=0;i<count;i++){
      // The pass overlooks three small built-up valley pockets, not a city ring.
      const a=motorway?yaw+[-.95,1.08,2.68][i%3]+(rand()-.5)*.8:urban?(i+rand()*.35)*tau/count:yaw+[-.78,1.08,2.52][i%3]+(rand()-.5)*[.68,.46,.88][i%3];
      const r=(kind==="parking"?125:motorway?460:urban?292:334)+layer*(motorway?95:urban?62:42)+rand()*(motorway?65:urban?32:61);
      const h=motorway?14+rand()**2*83+layer*9:urban?15+rand()**2*68+layer*7:-12+rand()**3*9+layer*1.6;
      const w=urban?12+rand()*13:5+rand()*6;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      const c=new T.Color(urban ? 0xffffff : 0xd4bda9).multiplyScalar((motorway?.26+rand()*.16:urban?.39+rand()*.34:.60+rand()*.22)*(1-layer*.19));
      buildings.add(new T.Vector3(x,(h-22)*.5,z),[w,h+22,w*.8],0,c);
      roof.add(new T.Vector3(x,h+.1,z),[w+.2,.35,w*.8+.2],0,0x17223a);
      roof.add(new T.Vector3(x,h+.92,z),[w*.42,1.8,w*.33],0,0x24314a);
      if(urban&&i%4===0) lights.add(new T.Vector3(x,h+2,z),[.32,.32,.32],0);
    }
    buildings.build();
  }
  const lattice=parts(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({fog:false}),"Broadcast tower");
  const angle=yaw-.14;
  const towerRange=kind==="wangan"?550:urban?260:355;
  const center=new T.Vector3(Math.sin(angle)*towerRange,urban?0:-26,Math.cos(angle)*towerRange);
  const corner=(level,j)=>{
    const radius=1.1+7*(1-level/10)**2;
    return center.clone().add(new T.Vector3(Math.sin(j*Math.PI/2+.5)*radius,level*5.7-5,Math.cos(j*Math.PI/2+.5)*radius));
  };
  for(let l=0;l<10;l++) {
    const tint=l===6||l===8?0xffe6bc:0xff5426;
    for(let j=0;j<4;j++){
      lattice.link(corner(l,j),corner(l+1,j),.44,tint);
      lattice.link(corner(l,j),corner(l+1,j+1),.18,tint);
      lattice.link(corner(l,j),corner(l,j+1),.22,tint);
    }
    if(l===5||l===8) lattice.add(center.clone().setY(center.y+l*5.7-5),[l===5?9:5,1.45,l===5?9:5],0,0xffbc6d);
  }
  lattice.add(center.clone().setY(center.y+57),[.65,11,.65],0,0xffbe86);
  lights.add(center.clone().setY(center.y+63),[.58,.58,.58],0);
  lattice.build();roof.build();lights.build();
}
