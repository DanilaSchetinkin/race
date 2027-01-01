import {queueCityBoxes} from "./wanganBatches.js";
import {skipUnlitPixels} from "./localLighting.js";
import {cullStaticInstances} from "./staticVisibility.js";
import {injectPlanarRoad,syncPlanarRoad} from './planarRoad.js';
import {makeWearUniform, roadWearGLSL, asphaltWearGLSL} from './pbrWearV62.js';
import * as T from "three";
import { randomStream } from "./random.js";
import { roadFinish } from "./trackDetail.js";
import { makeConcreteMaps } from "./materials.js";
import { plantTrees } from "./landscape.js";

const TAU=Math.PI*2;
const up=new T.Vector3(0,1,0);
const vec=(x,y,z)=>new T.Vector3(x,y,z);

export function wanganBatch(scene,name,material,geometry,spots,shadow=false) {
  if(!spots.length)return null;
  const mesh=new T.InstancedMesh(geometry,material,spots.length);
  const pivot=new T.Object3D();
  const color=new T.Color();
  spots.forEach((s,i)=>{
    pivot.position.set(s.x,s.y,s.z);
    pivot.scale.set(s.w??1,s.h??1,s.d??1);
    if(s.quat) pivot.quaternion.copy(s.quat);
    else pivot.rotation.set(s.rx??0,s.yaw??0,s.rz??0,"YXZ");
    pivot.updateMatrix();mesh.setMatrixAt(i,pivot.matrix);
    if(s.color!==undefined)mesh.setColorAt(i,color.set(s.color));
  });
  mesh.name=name;mesh.receiveShadow=shadow;mesh.castShadow=false;
  if(material.isMeshStandardMaterial&&material.onBeforeCompile===T.Material.prototype.onBeforeCompile)material.onBeforeCompile=skipUnlitPixels;
  if(!/moving|working|aviation/i.test(name)){
    const small=spots.length>=850 && /Wangan district|Wangan port · container|Wangan city/i.test(name)
      && /mullion|grille|frame|locking gear|trim/i.test(name);
    mesh.matrixAutoUpdate=false;
    if(queueCityBoxes(scene,mesh,small?72:0))return mesh;
    scene.add(mesh);
    cullStaticInstances(scene,mesh,{cell:small?32:spots.length>350?8:20,lowDistance:small?72:0,tight:true});
  }else scene.add(mesh);
  return mesh;
}

const standard=(color,roughness=.85,metalness=0,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,...more});
const box=new T.BoxGeometry();
const point=(p,x,y,z)=>p.point.clone().addScaledVector(p.normal,x).addScaledVector(p.tangent,z).add(vec(0,y,0));
const yaw=s=>Math.atan2(s.tangent.x,s.tangent.z);
const item=(p,w,h,d,yaw=0,color)=>({x:p.x,y:p.y,z:p.z,w,h,d,yaw,color});
function beam(a,b,w,d,color) {
  const v=b.clone().sub(a);
  return {...item(a.clone().lerp(b,.5),w,v.length(),d,0,color),quat:new T.Quaternion().setFromUnitVectors(up,v.normalize())};
}
const roadClear=(samples,i,x,z,clear,level=null)=>{
  const n=samples.length;
  for(let j=0;j<n;j++){
    const d=Math.min(Math.abs(i-j),n-Math.abs(i-j));
    if(d<9)continue;
    const p=samples[j].point;
    if(level!==null&&Math.abs(p.y-level)>3.7)continue;
    if((p.x-x)**2+(p.z-z)**2<clear*clear)return false;
  }
  return true;
};

// A fence is accepted only if its entire span stays beyond the actual
// sampled carriageway. This includes the closing seam, hairpin chords and
// unrelated lanes nearby: skipping neighbours or testing just the beginning
// of a rail can leave crossing bars floating across the drivable junction.
function barrierClear(samples,a,b,clear) {
  const count=Math.max(1,Math.ceil(a.distanceTo(b)/.28)),n=samples.length;
  for(let k=0;k<=count;k++){
    const t=k/count,x=T.MathUtils.lerp(a.x,b.x,t),y=T.MathUtils.lerp(a.y,b.y,t),z=T.MathUtils.lerp(a.z,b.z,t);
    for(let i=0;i<n;i++){
      const p=samples[i].point,q=samples[(i+1)%n].point;
      const dx=q.x-p.x,dz=q.z-p.z,ls=dx*dx+dz*dz;
      const f=ls>1e-8?T.MathUtils.clamp(((x-p.x)*dx+(z-p.z)*dz)/ls,0,1):0;
      const roadY=T.MathUtils.lerp(p.y,q.y,f);
      if(y-roadY>3.45||y-roadY<-3.45)continue; // genuinely grade-separated
      const x0=x-p.x-dx*f,z0=z-p.z-dz*f;
      if(x0*x0+z0*z0<clear*clear)return false;
    }
  }
  return true;
}

export function wanganBend(samples,i) {
  const n=samples.length,a=samples[(i-2+n)%n].tangent,b=samples[(i+2)%n].tangent;
  return Math.abs(a.z*b.x-a.x*b.z);
}

export function finishWanganRoad(road,roadHalf) {
  roadFinish(road,false);
  road.name="wangan-asphalt";
  const m=road.material;
  m.color.setHex(0xcfd4d8);
  const wet={value:.86},scanned={value:0};
  const uv=road.geometry.attributes.uv,lapLength=uv.getY(uv.count-1)*3.5;
  m.normalScale.set(.66,.66);
  const wear62=makeWearUniform(m,"road-wear.png");
  m.customProgramCacheKey=()=>"wangan-road-planar-v63";
  if(typeof window!=="undefined"){
    const loader=new T.TextureLoader().setPath(import.meta.env.BASE_URL+"pass/");
    Promise.allSettled(["diff","nor_gl","rough"].map(type=>loader.loadAsync("asphalt_01_"+type+"_1k.jpg"))).then(results=>{
      if(!road.parent||results.some(r=>r.status==="rejected")){
        results.forEach(r=>r.value?.dispose());return;
      }
      ["map","normalMap","roughnessMap"].forEach((key,i)=>{
        const tex=results[i].value;
        if(i===2)tex.format=T.RGFormat;
        tex.colorSpace=i===0?T.SRGBColorSpace:T.NoColorSpace;
        tex.wrapS=tex.wrapT=T.RepeatWrapping;
        tex.anisotropy=i===2?4:8;tex.repeat.set(roadHalf*2/3.5,1);
        m[key]?.dispose();m[key]=tex;
      });
      m.normalScale.setScalar(.77);scanned.value=1;m.needsUpdate=true;
    });
  }
  const lampPositions=Array.from({length:9},()=>new T.Vector3(0,-100,0));
  const lampColors=Array.from({length:9},()=>new T.Color(0));
  const sites=[];
  m.onBeforeCompile=shader=>{
    skipUnlitPixels(shader);
    shader.uniforms.street={value:lampPositions};shader.uniforms.streetTint={value:lampColors};shader.uniforms.wet=wet;shader.uniforms.scanned=scanned;shader.uniforms.v62RoadWear=wear62;shader.uniforms.wanganLength63={value:lapLength};
    shader.vertexShader="attribute float curveTightness;varying vec2 vRoad; varying float vCurve;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n vRoad=uv; vCurve=curveTightness;");
    shader.fragmentShader=`
      varying vec2 vRoad;
      varying float vCurve;
      uniform float wet,scanned,wanganLength63;
      uniform vec3 street[9];
      uniform vec3 streetTint[9];
      float linePaint(float x,float w,float aa){return 1.-smoothstep(w-aa,w+aa,abs(x));}
    `+roadWearGLSL+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`
        float x=(vRoad.x-.5)*${roadHalf*2}.;
        float z=vRoad.y*3.5;
        float grain=texture2D(roughnessMap,vRoughnessMapUv).g;
        float dampPatch=texture2D(roughnessMap,vRoad*vec2(2.1,.14)).g;
        float aa=max(.008,fwidth(x)*.68);
        float aaZ=max(.012,fwidth(z)*.6);
        float wheelWear=0.;
        for(int i=0;i<4;i++){float c=-5.85+float(i)*3.9;wheelWear=max(wheelWear,1.-smoothstep(.17,.55,abs(abs(x-c)-.83)));}
        float tint=mix(1.,.54,scanned);
        float micro=texture2D(roughnessMap,vRoad*vec2(13.5,1.3)).g;
        float repaired=texture2D(roughnessMap,vRoad*vec2(.72,.075)).g;
        diffuseColor.rgb*=tint*(.67+.40*grain-.22*wheelWear)*(.78+.36*repaired);
        float curve=smoothstep(.15,.26,vCurve);
        float oxide=curve*(1.-smoothstep(6.7,7.2,abs(x)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.052,.033)*(.62+.52*grain),oxide*.90);
        // Irregular basins, wheel ruts and gutters gather a shallow water
        // film. Large puddles retain a calm core, not a road-wide mirror.
        float basin63=puddleNoise63(vec2(x*.47,z*.195)+vec2(4.5,2.1));
        float fine63=puddleNoise63(vec2(x*1.35,z*.46)+vec2(8.7,1.3));
        float gutter63=1.-smoothstep(.20,1.05,7.8-abs(x));
        float poolSignal63=basin63*.68+fine63*.22+wheelWear*.12+gutter63*.12;
        // The low intersection at the start has a broad, shallow depression.
        // This is tied to arc metres, not to the moving car. Wrap the start
        // seam so the same puddle extends continuously behind the start line.
        float seamMetres63=min(z,max(0.,wanganLength63-z));
        float lowSpot63=1.-smoothstep(.72,1.07,length(vec2((x+.48+.23*sin(seamMetres63*.6))/2.95,(seamMetres63-1.1)/7.6)));
        lowSpot63*=.91+.09*fine63;
        float deep63=max(smoothstep(.49,.77,poolSignal63),lowSpot63);
        float waterMask63=wet*max(.15+.85*smoothstep(.27,.62,poolSignal63),lowSpot63);
        diffuseColor.rgb*=mix(1.,.74-.18*deep63+.12*dampPatch,waterMask63);
        float edge=linePaint(abs(x)-7.62,.075,aa);
        float mid=linePaint(x-.10,.05,aa)+linePaint(x+.10,.05,aa);
        float broken=linePaint(abs(x)-3.9,.065,aa) * linePaint(mod(z+5.,10.)-5.,2.15,aaZ);
        float white=max(edge,max(mid,broken));
        // Markings belong to textured asphalt, with tiny aggregate loss,
        // tyre darkening, edge breaks and repaired stretches.
        float chip=clamp(.65+.45*micro-.17*wheelWear,0.,1.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.68,.62),white*chip*(.63+.24*grain));
        float patchJoint=linePaint(mod(z+16.,32.)-16.,.014,aaZ)*.27;
        diffuseColor.rgb*=1.-patchJoint;
        float roughnessFactor=mix(.56+.29*grain-.06*wheelWear,mix(.42+.22*dampPatch,.12+.065*grain,deep63),waterMask63);
        ${asphaltWearGLSL("vec2(x,z)+vec2(2.9,7.1)","wet",".86")}
      `)
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        normal=roadWearNormal62(-vViewPosition,normal,-wear62.r);
      `)
      .replace("#include <opaque_fragment>",`
        outgoingLight+=vec3(.012,.014,.013)*white;
        if(wet>.01){
          vec3 ray=reflect(-normalize(vViewPosition),normal);
          for(int i=0;i<9;i++){
            vec3 delta=street[i]+vViewPosition;
            vec3 err=normalize(delta)-ray;
            float smoothWater=.12+.48*dampPatch;
            float streak=exp(-dot(err.xz,err.xz)*131.-err.y*err.y*5.2);
            // Colour comes from actual fixture and sign positions, so moving
            // camera rays slide naturally across broad damp aggregate patches.
            outgoingLight+=streetTint[i]*streak*smoothWater*waterMask63*.47*(1.-.52*roadPlanarStrength)/(1.+.0065*dot(delta,delta));
          }
        }
        outgoingLight=planarRoadLight63(outgoingLight,vec2(x,z),waterMask63,deep63,white,grain,1.-clamp(dot(nonPerturbedNormal,normalize(vViewPosition)),0.,1.));
        #include <opaque_fragment>
      `);
    injectPlanarRoad(shader);
  };
  road.onBeforeRender=(_,scene,camera)=>{
    if(!sites.length)scene.traverse(o=>{
      if(o.name==="wangan-street-lamp"||o.name==="wangan-reflection-source")sites.push({position:o.position,color:o.userData.reflectColor||o.color?.clone().multiplyScalar(.82)||new T.Color(0xffffff)});
    });
    sites.sort((a,b)=>a.position.distanceToSquared(camera.position)-b.position.distanceToSquared(camera.position));
    lampPositions.forEach((v,i)=>{if(sites[i]){v.copy(sites[i].position).applyMatrix4(camera.matrixWorldInverse);lampColors[i].copy(sites[i].color);}else lampColors[i].setHex(0);});
    wet.value=scene.userData.wanganWetness??.86;syncPlanarRoad(scene,camera);
  };
}

function ribbon(scene,name,samples,start,end,offsetY,material,predicate=()=>true) {
  const v=[],uv=[],idx=[];
  for(let i=0;i<=samples.length;i++){
    const s=samples[i%samples.length];
    for(const x of [start,end]){
      const p=point(s,x,offsetY,0);v.push(...p.toArray());uv.push(x/2.5,i*1.3);
    }
    const a=2*i;
    if(i&&predicate(samples[(i-1)%samples.length],(i-1)%samples.length)&&predicate(s,i%samples.length)){
      idx.push(a-2,a,a-1,a-1,a,a+1);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(v,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setIndex(idx);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,material);mesh.name=name;mesh.receiveShadow=true;scene.add(mesh);
}

function addRoadMarkings(scene,samples,half) {
  const marks=[];
  const arrows=[],indexArray=[];
  // Low urban segments: crosswalks, stop lines and approach arrows. The raised
  // expressway retains lane divisions but never has an at-grade crosswalk.
  for(const i of [9,20,293,302]){
    const s=samples[i];
    if(s.point.y>1.3||wanganBend(samples,i)>.10)continue;
    const heading=yaw(s);
    for(let x=-7.65;x<7.7;x+=1.02){
      marks.push(item(point(s,x,.085,0),.55,.014,3.8,heading,0xe5e4d8));
    }
    for(const side of [-1,1])marks.push(item(point(s,side*3.85,.085,side*3.5),7.4,.015,.24,heading,0xe5e4d8));
  }
  // Japanese solid lane arrows, aligned to the direction of their traffic.
  const shape=[[-.16,-2.5],[.16,-2.5],[.16,.65],[.63,.65],[0,2.1],[-.63,.65],[-.16,.65]];
  const pts=shape.map(p=>new T.Vector2(p[0],p[1]));
  const triangles=T.ShapeUtils.triangulateShape(pts,[]);
  for(let i=6;i<samples.length;i+=18){
    const s=samples[i];
    if(wanganBend(samples,i)>.12)continue;
    for(const x of [-5.85,-1.95,1.95,5.85]){
      const dir=x<0?1:-1;
      const base=arrows.length/3, origin=point(s,x,.082,0);
      pts.forEach(p=>{const v=origin.clone().addScaledVector(s.normal,p.x*dir).addScaledVector(s.tangent,p.y*dir);
        arrows.push(...v.toArray());});
      for(const tri of triangles) indexArray.push(base+tri[0],base+tri[2],base+tri[1]);
    }
  }
  wanganBatch(scene,"Wangan · pedestrian crossings",standard(0xffffff,.82,.0,{emissive:0x151711,emissiveIntensity:.13}),box,marks,true);
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(arrows,3));g.setIndex(indexArray);g.computeVertexNormals();
  const m=new T.Mesh(g,standard(0xc8cbc0,.75,0,{side:T.DoubleSide}));m.name="Wangan · lane direction arrows";m.receiveShadow=true;scene.add(m);
}


function addStreetLimitStencils(scene,samples,half) {
  const c=document.createElement("canvas");c.width=256;c.height=512;
  const g=c.getContext("2d");g.fillStyle="#e1af55";g.font="bold 200px Arial";
  g.textAlign="center";g.textBaseline="middle";
  // Stretched Japanese-style painted speed numeral, weathered with small gaps.
  g.save();g.translate(128,275);g.scale(.86,1.52);g.fillText("50",0,0,247);g.restore();
  const rand=randomStream(431);
  g.globalCompositeOperation="destination-out";
  for(let i=0;i<460;i++){g.fillStyle="rgba(0,0,0,"+(rand()*.45)+")";g.fillRect(rand()*256,rand()*512,1+rand()*2.2,1+rand()*5);}
  g.globalCompositeOperation="source-over";
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  const mat=standard(0xffffff,.80,0,{map,transparent:true,opacity:.83,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  for(const [i,side] of [[3,-1],[17,1],[288,-1],[298,1]]){
    const s=samples[i];
    if(s.point.y>1.3||wanganBend(samples,i)>.09)continue;
    const m=new T.Mesh(new T.PlaneGeometry(1.38,2.75),mat);
    m.position.copy(point(s,side*5.85,.071,0));
    m.rotation.set(-Math.PI/2,0,yaw(s)+(side<0?Math.PI:0),"XYZ");
    m.name="Wangan · weathered urban speed paint";m.receiveShadow=true;m.renderOrder=1;scene.add(m);
  }
}

function addStreetServiceDetails(scene,samples,half){
  const rand=randomStream(9927),grates=[],slats=[],curb=[],cover=[],coverRings=[],accessPavers=[],utility=[],metal=[],signs=[],posts=[],lanterns=[],bikeFrames=[],bikeWheels=[];
  const cylinder=new T.CylinderGeometry(.5,.5,1,12), ring=new T.TorusGeometry(.5,.055,5,16);
  // All props lie behind barriers. Explicit segment-aware clearance is used
  // even when a closing or grade-separated road section runs very close.
  for(let i=5;i<samples.length;i+=3){
    const s=samples[i],next=samples[(i+1)%samples.length];
    if(s.point.y>1.5)continue;
    for(const side of [-1,1]){
      const root=point(s,side*(half+2.55),-.03,0);
      if(!barrierClear(samples,root,root,half+1.6))continue;
      // transverse joints and rectangular utility hatches on the sidewalk
      const angle=yaw(s);
      accessPavers.push(item(root,1.36,.018,.045,angle,0x535e5d));
      const edgeA=point(s,side*(half+1.60),-.01,0),edgeB=point(next,side*(half+1.60),-.01,0);
      if(barrierClear(samples,edgeA,edgeB,half+.78)){
        const d=edgeB.clone().sub(edgeA);const q=new T.Quaternion().setFromEuler(new T.Euler(-Math.atan2(d.y,Math.hypot(d.x,d.z)),Math.atan2(d.x,d.z),0,"YXZ"));
        curb.push({...item(edgeA.clone().lerp(edgeB,.5),.17,.23,d.length()+.04,0,0x969b94),quat:q});
      }
      if(i%9===5){
        const p=point(s,side*(half+2.93),.015,.4);
        cover.push(item(p,.63,.026,.63,angle,0x555d5d));
        for(let j=0;j<4;j++)coverRings.push(item(p.clone().add(vec(0,.018,0)),.48-j*.10,.48-j*.10,.48-j*.10,0,0x303b3c));
        const g=point(s,side*(half+1.85),.002,-.37);
        grates.push(item(g,.38,.04,.62,angle,0x485253));
        for(let k=0;k<6;k++)slats.push(item(g.clone().addScaledVector(s.tangent,(k-2.5)*.084).add(vec(0,.022,0)),.34,.015,.022,angle,0x8c9490));
      }
      const p=point(s,side*(half+4.78),0,1.5);
      if(i%18===5&&barrierClear(samples,p,p,half+3.1)){
        utility.push(item(p.clone().add(vec(0,.69,0)),.61,1.38,.43,angle,0x828a82));
        metal.push(item(p.clone().add(vec(0,1.38,0)),.68,.12,.49,angle,0x969990));
        for(let j=0;j<5;j++)metal.push(item(p.clone().addScaledVector(s.normal,-side*.22).add(vec(0,.82-j*.095,0)),.025,.028,.36,angle,0x555f5d));
      }
      if(i%15===5&&barrierClear(samples,p,p,half+3.4)){
        // Japanese blue-white pedestrian / neighbourhood sign, slim shaft.
        posts.push(item(p.clone().add(vec(0,1.22,0)),.08,2.44,.08,angle,0x777e7a));
        signs.push(item(p.clone().add(vec(0,2.12,0)),.49,.62,.045,angle,0x305b83));
      }
      if(i%21===5&&barrierClear(samples,p,p,half+3.8)){
        // Two bicycles at a service sidewalk, away from playing lanes.
        for(let b=0;b<2;b++){
          const base=p.clone().addScaledVector(s.tangent,(b-.5)*.9),wheelY=.31;
          const frameYaw=angle+.13*(rand()-.5);
          const along=vec(Math.sin(frameYaw),0,Math.cos(frameYaw));
          const hubs=[base.clone().addScaledVector(along,-.40).add(vec(0,wheelY,0)),base.clone().addScaledVector(along,.40).add(vec(0,wheelY,0))];
          const q=new T.Quaternion().setFromEuler(new T.Euler(0,frameYaw+Math.PI*.5,0));
          for(const h of hubs)bikeWheels.push({...item(h,.61,.61,.61,0,0x303638),quat:q});
          const stem=base.clone().add(vec(0,.73,0));
          bikeFrames.push(beam(hubs[0],stem,.033,.033,0x6a7470),beam(stem,hubs[1],.033,.033,0x6a7470),beam(hubs[0],hubs[1],.028,.028,0x6a7470));
          bikeFrames.push(beam(hubs[1],base.clone().addScaledVector(along,.36).add(vec(0,.94,0)),.035,.035,0x8c9795));
        }
      }
    }
  }
  wanganBatch(scene,"Wangan · tactile slab joints",standard(0xffffff,.91),box,accessPavers,true);
  wanganBatch(scene,"Wangan · chamfered granite kerb",standard(0xffffff,.89),box,curb,true);
  wanganBatch(scene,"Wangan · utility access covers",standard(0xffffff,.8,.25),cylinder,cover);
  const horizontal=new T.TorusGeometry(.5,.015,4,16).rotateX(-Math.PI*.5);
  wanganBatch(scene,"Wangan · manhole casting concentric ridges",standard(0xffffff,.65,.3),horizontal,coverRings);
  wanganBatch(scene,"Wangan · sidewalk drain channels",standard(0xffffff,.77,.3),box,grates);
  wanganBatch(scene,"Wangan · sidewalk drain metal slats",standard(0xffffff,.61,.3),box,slats);
  wanganBatch(scene,"Wangan · local service boxes",standard(0xffffff,.75,.22),box,utility);
  wanganBatch(scene,"Wangan · utility metal ribs",standard(0xffffff,.63,.30),box,metal);
  wanganBatch(scene,"Wangan · local sign poles",standard(0xffffff,.63,.33),cylinder,posts);
  const signCanvas=document.createElement("canvas");signCanvas.width=192;signCanvas.height=256;
  const g=signCanvas.getContext("2d");g.fillStyle="#23557c";g.fillRect(0,0,192,256);g.strokeStyle="#c6dce4";g.lineWidth=5;g.strokeRect(5,5,182,246);
  g.fillStyle="#e1ebdf";g.font="bold 35px sans-serif";g.fillText("歩行者",28,50);g.font="23px sans-serif";g.fillText("横断注意",39,164);g.font="19px sans-serif";g.fillText("PEDESTRIAN",28,211);
  g.strokeStyle="#e1ebdf";g.lineWidth=7;g.beginPath();g.arc(92,75,10,0,Math.PI*2);g.stroke();g.beginPath();g.moveTo(92,87);g.lineTo(91,113);g.lineTo(71,134);g.moveTo(91,113);g.lineTo(113,134);g.moveTo(91,94);g.lineTo(75,109);g.moveTo(91,94);g.lineTo(116,109);g.stroke();
  const map=new T.CanvasTexture(signCanvas);map.colorSpace=T.SRGBColorSpace;
  wanganBatch(scene,"Wangan · pedestrian notice signs",standard(0xffffff,.68,0,{map}),box,signs);
  wanganBatch(scene,"Wangan · parked bicycle wheel rims",standard(0xffffff,.7,.13),ring,bikeWheels);
  wanganBatch(scene,"Wangan · parked bicycle frames",standard(0xffffff,.68,.24),new T.CylinderGeometry(.5,.5,1,6),bikeFrames);
}

function addUrbanStreetDetails(scene,samples,half) {
  const poles=[],arms=[],housings=[],green=[],offLens=[],signalShade=[],tactile=[],cabinet=[],bollards=[],railStud=[];
  const cylinder=new T.CylinderGeometry(.5,.5,1,8);
  const lens=new T.SphereGeometry(.5,11,7);
  for(const i of [9,20,293,302]){
    const s=samples[i];
    if(s.point.y>1.3||wanganBend(samples,i)>.1)continue;
    for(const side of [-1,1]){
      const root=point(s,side*(half+2.25),0,side*3.4);
      if(!barrierClear(samples,root,root.clone().add(vec(0,4.9,0)),half+.75))continue;
      const top=root.clone().add(vec(0,5.25,0));
      poles.push(beam(root,top,.18,.18,0x899a9a));
      const end=top.clone().addScaledVector(s.normal,-side*3.5);
      arms.push(beam(top,end,.115,.115,0x92a19d));
      const heading=yaw(s)+(side<0?Math.PI:0),front=side<0?-1:1;
      housings.push(item(end.clone().add(vec(0,-.17,0)),1.12,.38,.28,heading,0x4b5757));
      for(let j=0;j<3;j++){
        const color=j===0?0x285846:j===1?0x55482b:0x552c2a;
        const p=end.clone().addScaledVector(s.normal,(j-1)*.34*front).addScaledVector(s.tangent,front*.16).add(vec(0,-.17,0));
        offLens.push(item(p,.28,.28,.09,heading,color));
        signalShade.push(item(p.clone().add(vec(0,.15,0)),.31,.10,.26,heading,0x414f4f));
        if(j===0){
          green.push(item(p.clone().addScaledVector(s.tangent,front*.055),.20,.20,.09,heading,0x83ffb7));
          const source=new T.Object3D();source.name="wangan-reflection-source";source.position.copy(p);
          source.userData.reflectColor=new T.Color(0x49e997).multiplyScalar(.23);scene.add(source);
        }
      }
      const c=root.clone().addScaledVector(s.normal,side*.65).addScaledVector(s.tangent,side*1.1);
      cabinet.push(item(c.clone().add(vec(0,.55,0)),.49,1.10,.38,heading,0xaab2aa));
      for(let j=-1;j<=1;j++){
        const p=point(s,side*(half+1.93),.004,j*.36);
        if(barrierClear(samples,p,p,half+.65))tactile.push(item(p,.32,.022,.34,heading,0xc3a662));
      }
      for(let j=-2;j<=2;j++){
        const p=root.clone().addScaledVector(s.tangent,j*1.2);
        if(barrierClear(samples,p,p,half+.48))bollards.push(item(p.clone().add(vec(0,.34,0)),.095,.68,.095,heading,0x9ea5a0));
      }
    }
  }
  for(let i=8;i<samples.length;i+=7){
    const s=samples[i];
    if(wanganBend(samples,i)>.14)for(const side of [-1,1]){
      const p=point(s,side*(half-.61),.065,0);railStud.push(item(p,.10,.035,.23,yaw(s),0xc9bb8d));
    }
  }
  wanganBatch(scene,"Wangan · crossing signal poles",standard(0xffffff,.53,.4),cylinder,poles);
  wanganBatch(scene,"Wangan · crossing signal cantilevers",standard(0xffffff,.56,.4),cylinder,arms);
  wanganBatch(scene,"Wangan · horizontal signal housings",standard(0xffffff,.72,.24),box,housings);
  wanganBatch(scene,"Wangan · unused signal lenses",standard(0xffffff,.22,.05),lens,offLens);
  wanganBatch(scene,"Wangan · crossing green signal optics",new T.MeshBasicMaterial({color:new T.Color(.61,1.5,.80)}),lens,green);
  wanganBatch(scene,"Wangan · anti-glare signal shades",standard(0xffffff,.69,.22),box,signalShade);
  wanganBatch(scene,"Wangan · junction tactile paving",standard(0xffffff,.95),box,tactile,true);
  wanganBatch(scene,"Wangan · crossing bollards",standard(0xffffff,.71,.26),cylinder,bollards);
  wanganBatch(scene,"Wangan · signal control cabinets",standard(0xffffff,.72,.15),box,cabinet);
  wanganBatch(scene,"Wangan · corner lane reflectors",standard(0xffffff,.46,.12,{emissive:0x786433,emissiveIntensity:.35}),box,railStud);
}

function addCherryBoulevard(scene,samples,half) {
  const rand=randomStream(9182),spots=[],pits=[],hedges=[],curbs=[];
  // Only low at-grade urban segments have street trees, with tree pits at
  // actual road grade. Reuse the game's genuine spatial cherry blossom mesh.
  for(let i=4;i<samples.length;i+=3){
    const s=samples[i];
    if(!((i<25)||(i>=282&&i<307)||(i>=340&&i<396)))continue;
    if(s.point.y>1.75||Math.abs(i-11)<3)continue;
    for(const side of [-1,1]){
      const root=point(s,side*(half+4.0+rand()*.32),.02,(rand()-.5)*.8);
      if(!roadClear(samples,i,root.x,root.z,half+4.2,s.point.y))continue;
      const scale=.62+rand()*.24;
      spots.push({x:root.x,y:root.y,z:root.z,groundY:root.y,kind:"cherry",scale,distance:25+(i%3)*2});
      pits.push(item(root.clone().add(vec(0,-.04,0)),2.0,.17,2.0,yaw(s),0x6a6b55));
      curbs.push(item(root.clone().add(vec(0,-.11,0)),2.15,.12,2.15,yaw(s),0xaeb0a4));
      if(i%2!==0){
        const h0=point(s,side*(half+5.25),.40,2.3);
        if(roadClear(samples,i,h0.x,h0.z,half+1.5,s.point.y))hedges.push(item(h0,1.3,.75,2.5,yaw(s),0x637448));
      }
    }
  }
  plantTrees(scene,spots);
  wanganBatch(scene,"Wangan · green tree beds",standard(0xb2ad96,.92),box,pits,true);
  wanganBatch(scene,"Wangan · granite tree bed edging",standard(0xb2b6b9,.90),box,curbs,true);
  wanganBatch(scene,"Wangan · clipped roadside greenery",standard(0x91a36b,.98),new T.IcosahedronGeometry(.66,1),hedges,true);
}

function gantrySigns(scene,samples,half) {
  const beams=[],brackets=[],backings=[],values=[
    [31,"湾岸線","Bayshore Route","B",0],
    [81,"芝浦・羽田","Shibaura / Haneda","B",0],
    [155,"都心環状線","Central Circular","C1",1],
    [203,"有明・お台場","Ariake / Odaiba","B",0],
    [255,"東京港","Tokyo Port","B",0],
    [353,"品川方面","Shinagawa","1",0]
  ];
  for(const [i,title,en,badge,arrow] of values){
    const s=samples[i],span=half+1.8;
    for(const side of [-1,1]){
      const p=point(s,side*span,0,0),q=p.clone().add(vec(0,7.9,0));
      beams.push(beam(p,q,.32,.32,0x828a89));
    }
    beams.push(beam(point(s,-span,7.8,0),point(s,span,7.8,0),.38,.38,0x929f9d));
    const canvas=document.createElement("canvas");canvas.width=768;canvas.height=320;const g=canvas.getContext("2d");
    g.fillStyle="#076049";g.fillRect(0,0,768,320);g.strokeStyle="#e1eadc";g.lineWidth=9;g.strokeRect(12,12,744,296);
    g.fillStyle="#eaf4e6";g.font="bold 80px sans-serif";g.fillText(title,52,111);
    g.font="bold 48px Arial";g.fillText(en,52,181);
    g.strokeStyle="#eaf4e6";g.lineWidth=7;g.strokeRect(54,213,91,80);
    g.font="bold 58px Arial";g.fillText(badge,70,275);// Render guidance as a real road-sign arrow; independent of installed fonts.
    g.strokeStyle="#eaf4e6";g.lineWidth=17;g.lineJoin="miter";g.beginPath();g.moveTo(644,275);
    if(arrow===1){g.lineTo(644,219);g.lineTo(700,163);g.moveTo(654,163);g.lineTo(700,163);g.lineTo(700,209);}
    else {g.lineTo(644,160);g.moveTo(603,202);g.lineTo(644,160);g.lineTo(685,202);}
    g.stroke();
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
    const signW=6.9,signH=2.86,centerY=6.32;
    const sign=new T.Mesh(new T.PlaneGeometry(signW,signH),new T.MeshStandardMaterial({map,emissiveMap:map,emissive:0x749d7e,emissiveIntensity:.20,roughness:.67}));
    // The rear is an opaque aluminium panel; the former DoubleSide material
    // showed reverse lettering to traffic approaching from the other way.
    sign.position.copy(point(s,-1.7,centerY,-.28));sign.rotation.y=yaw(s)+Math.PI;
    sign.name="Wangan route sign · readable front face";scene.add(sign);
    backings.push(item(point(s,-1.7,centerY,-.195),signW+.035,signH+.035,.12,yaw(s),0x6d7b79));
    for(const dy of [-.78,.78])brackets.push(item(point(s,-1.7,centerY+dy,-.105),signW-.18,.10,.10,yaw(s),0x9ca9a4));
    for(const off of [-2.4,2.4]){
      brackets.push(item(point(s,-1.7+off,centerY+.03,-.103),.10,signH+.13,.105,yaw(s),0xa2aba3));
      beams.push(beam(point(s,-1.7+off,centerY+signH*.48,-.10),point(s,-1.7+off,7.83,0),.10,.10,0x939f99));
    }
  }
  wanganBatch(scene,"Wangan · Japanese expressway sign gantries",standard(0xffffff,.55,.35),new T.CylinderGeometry(.65,.65,1,8),beams,true);
  wanganBatch(scene,"Wangan · opaque aluminium route sign backs",standard(0xffffff,.70,.34),box,backings);
  wanganBatch(scene,"Wangan · route sign rear mounting rails",standard(0xffffff,.57,.45),box,brackets);
}

function addUtilityInfrastructure(scene,samples,half){
  const poles=[],hardware=[],wires=[],insulators=[],screens=[],frames=[],signPosts=[],signs=[],joint=[];
  for(const group of [[4,10,16,22],[288,294,300,306]]){
    const chain=[];
    for(const i of group){
      const s=samples[i],side=i<25?1:-1,base=point(s,side*(half+3.15),-.11,0),top=base.clone().add(vec(0,7.8,0));
      if(!barrierClear(samples,base,top,half+1.1))continue;
      poles.push(item(base.clone().lerp(top,.5),.30,7.8,.30,0,0x939895));
      const arm=top.clone().add(vec(0,-.52,0));
      hardware.push(beam(arm.clone().addScaledVector(s.normal,-.78),arm.clone().addScaledVector(s.normal,.78),.075,.075,0x707b7e));
      hardware.push(item(top.clone().add(vec(0,-1.7,0)).addScaledVector(s.normal,.32),.58,.85,.58,0,0x777e7a));
      const nodes=[];
      for(let n=0;n<3;n++){
        const p=arm.clone().addScaledVector(s.normal,(n-1)*.64).add(vec(0,.15,0));
        insulators.push(item(p.clone().add(vec(0,-.09,0)),.115,.18,.115,0,0xb0a99b));nodes.push(p);
      }
      chain.push({i,nodes});
    }
    for(let i=1;i<chain.length;i++){
      const before=chain[i-1],after=chain[i]; if(after.i-before.i>7)continue;
      for(let n=0;n<3;n++){
        const a=before.nodes[n],b=after.nodes[n],fn=t=>a.clone().lerp(b,t).add(vec(0,-Math.sin(Math.PI*t)*.55,0));
        for(let k=0;k<8;k++){const p=fn(k/8),q=fn((k+1)/8);
          if(barrierClear(samples,p,q,half+.30))wires.push(beam(p,q,.021,.021,0x474e51));
        }
      }
    }
  }
  // Japanese urban elevated roads alternate transparent noise-control panels
  // with open views. Structural outer edge follows each actual roadway chord.
  for(let i=141;i<169;i++){
    if(i%8===7||i%8===0)continue;
    const s=samples[i],next=samples[i+1],a=point(s,half+1.34,.73,0),b=point(next,half+1.34,.73,0);
    if(!barrierClear(samples,a,b,half+.57)||!barrierClear(samples,a.clone().add(vec(0,1.9,0)),b.clone().add(vec(0,1.9,0)),half+.57))continue;
    const delta=b.clone().sub(a),center=a.clone().lerp(b,.5),theta=Math.atan2(delta.x,delta.z),len=a.distanceTo(b);
    screens.push(item(center.clone().add(vec(0,1.40,0)),.10,1.52,len-.08,theta,0x51656c));
    frames.push(item(a.clone().add(vec(0,1.37,0)),.18,2.0,.13,theta,0x899498),item(b.clone().add(vec(0,1.37,0)),.18,2.0,.13,theta,0x899498));
    for(const h of [.57,1.01,2.18])frames.push(beam(a.clone().add(vec(0,h,0)),b.clone().add(vec(0,h,0)),.075,.075,0x8c9798));
    frames.push(beam(a.clone().add(vec(0,.02,0)),a.clone().addScaledVector(s.normal,.35).add(vec(0,.7,0)),.09,.09,0x747e81));
  }
  for(const i of [45,80,105,145,178,205,234]){
    const s=samples[i];if(s.point.y<2.1)continue;
    const a=point(s,-half+.10,.049,0),b=point(s,half-.1,.049,0);
    joint.push(item(a.clone().lerp(b,.5),half*2-.25,.009,.12,yaw(s),0x384043));
    for(let side of [-1,1])joint.push(item(a.clone().lerp(b,.5).addScaledVector(s.tangent,side*.084),half*2-.25,.008,.035,yaw(s),0x6a7072));
  }
  wanganBatch(scene,'Wangan V5 · concrete telecom utility poles',standard(0xffffff,.91),new T.CylinderGeometry(.37,.5,1,10),poles);
  wanganBatch(scene,'Wangan V5 · utility crossarms and transformer',standard(0xffffff,.69,.30),box,hardware);
  wanganBatch(scene,'Wangan V5 · utility ceramic insulators',standard(0xffffff,.57),new T.CylinderGeometry(.5,.5,1,8),insulators);
  wanganBatch(scene,'Wangan V5 · sagged utility lines',standard(0xffffff,.82,.13),new T.CylinderGeometry(.5,.5,1,5),wires);
  wanganBatch(scene,'Wangan V5 · elevated smoked acoustic panels',standard(0xffffff,.34,.30),box,screens);
  wanganBatch(scene,'Wangan V5 · acoustic barrier galvanized frames',standard(0xffffff,.68,.39),box,frames);
  wanganBatch(scene,'Wangan V5 · bridge expansion seals',standard(0xffffff,.85,.25),box,joint);
}

export function addWanganRoadsideArchitecture(scene,samples,half){
  const concreteMaps=makeConcreteMaps("#999993","#565950");
  const concrete=standard(0x9b9e97,.91,0,{map:concreteMaps.map,side:T.DoubleSide});
  const deck=standard(0x4f565e,.88,0,{side:T.DoubleSide});
  const sidewalk=standard(0x979e99,.96,0,{map:concreteMaps.map,side:T.DoubleSide});
  const roadside=s=>s.point.y<1.6;
  for(const side of [-1,1]){
    ribbon(scene,"Wangan · bridge fascia",samples,half*side,(half+1.45)*side,-.55,deck);
    ribbon(scene,"Wangan · sidewalk",samples,side*(half+1.5),side*(half+5.5),-.11,sidewalk,(s,i)=>{
      const p=point(s,side*(half+3.9),0,0);
      return roadside(s)&&roadClear(samples,i,p.x,p.z,half+1.8,s.point.y);
    });
  }
  const decks=[],columns=[],heads=[],rails=[],fences=[],fencePosts=[],bollards=[],drains=[];
  const deckBeam=new T.BoxGeometry(),meshFenceMat=standard(0xbfc7c4,.64,.30);
  for(let i=0;i<samples.length;i++){
    const s=samples[i],next=samples[(i+1)%samples.length];
    const middle=s.point.clone().lerp(next.point,.5);const y=s.point.y;
    const len=s.point.distanceTo(next.point)+.11;
    const pitch=Math.atan2(next.point.y-y,Math.hypot(next.point.x-s.point.x,next.point.z-s.point.z));
    if(y>0.3){
      // A load-bearing deck profile, not a floating thin black ribbon.
      const quat=new T.Quaternion().setFromEuler(new T.Euler(-pitch,yaw(s),0,"YXZ"));
      decks.push({...item(middle.clone().add(vec(0,-.62,0)),2*half+2.55,1.16,len,0,0x8c9498),quat});
      decks.push({...item(middle.clone().add(vec(0,-1.28,0)),2*half-2.0,.55,len,0,0x626e76),quat});
    }
    if(i%7===1&&y>2.2){
      const colY=-1.98;
      if(roadClear(samples,i,s.point.x,s.point.z,half+2.5,null)){
        columns.push(item(vec(s.point.x,(y-1.6+colY)/2,s.point.z),2.6,y-1.6-colY,2.45,yaw(s),0x858d87));
        columns.push(item(vec(s.point.x,colY+.27,s.point.z),3.7,.54,3.6,yaw(s),0x757b73));
        heads.push(item(point(s,0,-1.5,0),half*1.35,.8,2.4,yaw(s),0x949c97));
      }
    }
    for(const side of [-1,1]){
      if(y>1.6){
        const a=point(s,side*(half+.70),.30,0),b=point(next,side*(half+.70),.30,0);
        if(barrierClear(samples,a,b,half+.36)){
          const mid=a.clone().lerp(b,.5),d=b.clone().sub(a);
          // Match the actual offset segment orientation, not the centreline yaw.
          const q=new T.Quaternion().setFromEuler(new T.Euler(-Math.atan2(d.y,Math.hypot(d.x,d.z)),Math.atan2(d.x,d.z),0,"YXZ"));
          rails.push({...item(mid,.46,.64,a.distanceTo(b),0,0xd1d2c9),quat:q});
        }
      }
      if(i%2===0){
        const a=point(s,side*(half+1.02),.68,0),b=point(samples[(i+2)%samples.length],side*(half+1.02),.68,0);
        if(barrierClear(samples,a,b,half+.22)){
          fences.push(beam(a,b,.055,.055,0xe3e9e7));
          fences.push(beam(a.clone().add(vec(0,.39,0)),b.clone().add(vec(0,.39,0)),.047,.047,0xe3e9e7));
          fencePosts.push(item(a.clone().add(vec(0,-.13,0)),.09,1.12,.09,yaw(s),0xcfd8d9));
          if(i%6===0&&s.point.y<1.25){
            const d=point(s,side*(half-0.18),.049,0);
            drains.push(item(d,.40,.018,.48,yaw(s),0x1b2022));
            for(let k=0;k<5;k++)bollards.push(item(d.clone().addScaledVector(s.tangent,(k-2)*.082).add(vec(0,.014,0)),.36,.018,.022,yaw(s),0x707b7e));
          }
        }
      }
    }
  }
  wanganBatch(scene,"Wangan · elevated reinforced deck",standard(0xffffff,.89,0,{map:concreteMaps.map}),deckBeam,decks,true);
  wanganBatch(scene,"Wangan · viaduct columns",concrete,box,columns,true);
  wanganBatch(scene,"Wangan · pier cap",standard(0xffffff,.89),box,heads,true);
  wanganBatch(scene,"Wangan · concrete parapet",standard(0xffffff,.68),box,rails,true);
  wanganBatch(scene,"Wangan · white pedestrian fence",meshFenceMat,new T.CylinderGeometry(.5,.5,1,6),fences);
  wanganBatch(scene,"Wangan · fence posts",meshFenceMat,box,fencePosts);
  wanganBatch(scene,"Wangan · storm drains",standard(0xffffff,.86,.20),box,drains,true);
  wanganBatch(scene,"Wangan · storm grates",standard(0xffffff,.62,.40),box,bollards);
  addRoadMarkings(scene,samples,half);addStreetLimitStencils(scene,samples,half);gantrySigns(scene,samples,half);
  addUrbanStreetDetails(scene,samples,half);addStreetServiceDetails(scene,samples,half);
  addCherryBoulevard(scene,samples,half);
  addUtilityInfrastructure(scene,samples,half);
}
