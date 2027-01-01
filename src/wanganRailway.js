import {queueCityBoxes} from "./wanganBatches.js";
import {cullStaticInstances,gateInstanceBounds} from "./staticVisibility.js";
import {skipUnlitPixels} from "./localLighting.js";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {randomStream} from "./random.js";
import { registerUrbanMotion,railwayMotionAt } from "./urbanMotion.js";

// A compact original Tokyo commuter viaduct. All scenery lies above or
// outside the existing player's route; the road itself is unchanged.
const GRADE=-2.02,up=new T.Vector3(0,1,0);
const box=new T.BoxGeometry();
const steel=new T.MeshStandardMaterial({color:0x657d77,metalness:.44,roughness:.69});
const cream=new T.MeshStandardMaterial({color:0xc2c3ad,roughness:.86});
const dark=new T.MeshStandardMaterial({color:0x344647,metalness:.35,roughness:.59});
const stripe=new T.MeshStandardMaterial({color:0x8cad80,roughness:.42,metalness:.25});
const shellMat=new T.MeshStandardMaterial({color:0xd9d8ca,metalness:.35,roughness:.34});
const trainGlass=new T.MeshStandardMaterial({color:0x24393e,metalness:.15,roughness:.14});
const windows=new T.MeshStandardMaterial({color:0x9caea7,emissive:0x697f77,emissiveIntensity:.53,roughness:.32});
const whiteLamp=new T.MeshBasicMaterial({color:new T.Color(1.50,1.36,1.13)});
const coldLamp=new T.MeshBasicMaterial({color:new T.Color(1.15,1.45,1.62)});
const createBatch=(scene,name,material,geo,spots)=>{
  if(!spots.length)return;
  // Each object is assembled in one local coordinate frame and batched per
  // material, preserving geometry detail without hundreds of draw calls.
  const mesh=new T.InstancedMesh(geo,material,spots.length),d=new T.Object3D();
  for(let i=0;i<spots.length;i++){
    const s=spots[i];d.position.copy(s.p);
    d.scale.set(s.w??1,s.h??1,s.d??1);
    if(s.q)d.quaternion.copy(s.q);else d.rotation.set(0,s.yaw??0,0);
    d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
  }
  mesh.name=name;mesh.receiveShadow=true;
  mesh.matrixAutoUpdate=false;
  if(material.isMeshStandardMaterial&&material.onBeforeCompile===T.Material.prototype.onBeforeCompile)material.onBeforeCompile=skipUnlitPixels;
  if(scene.isScene&&queueCityBoxes(scene,mesh,0))return mesh;
  scene.add(mesh);
  if(scene.isScene)cullStaticInstances(scene,mesh,{cell:18,tight:true});
  else if(scene.parent?.isScene){
    mesh.computeBoundingBox();
    gateInstanceBounds(scene.parent,mesh,[mesh.boundingBox.expandByScalar(.002)]);
  }
  return mesh;
};
function railwaySurface(seed,base,metal=false){
  const rand=randomStream(seed),c=document.createElement("canvas");c.width=256;c.height=512;
  const g=c.getContext("2d");g.fillStyle=base;g.fillRect(0,0,256,512);
  for(let i=0;i<7200;i++){
    const a=rand(),x=rand()*256,y=rand()*512;
    g.fillStyle=a<.45?"#292b2026":"#edebd522";
    g.fillRect(x,y,.5+rand()*2.2,.5+rand()*2.6);
  }
  for(let i=0;i<65;i++){
    g.fillStyle=metal?(rand()<.4?"#90593830":"#223c4030"):"#40443a20";
    g.fillRect(rand()*256,rand()*512,1+rand()*4,8+rand()*102);
  }
  if(!metal){
    g.fillStyle="#4a51472a";g.fillRect(0,255,256,3);
    for(let i=0;i<2;i++)for(let j=0;j<4;j++){
      g.fillStyle="#3b423e42";g.beginPath();g.arc(40+i*175,52+j*128,2,0,Math.PI*2);g.fill();
    }
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
export function railwayReservation(samples,x,z,w,d){
  const s=samples[11],v=new T.Vector3(x-s.point.x,0,z-s.point.z);
  const a=Math.abs(v.dot(s.normal)),b=Math.abs(v.dot(s.tangent));
  // Leave the original reserved rail corridor through neighbouring blocks.
  const ra=(Math.abs(s.normal.x)*w+Math.abs(s.normal.z)*d)*.5;
  const rb=(Math.abs(s.tangent.x)*w+Math.abs(s.tangent.z)*d)*.5;
  return a<83+ra&&b<4.2+rb;
}
export function addWanganRailway(scene,samples,half) {
  const s=samples[11];
  const center=s.point.clone(),t=s.tangent.clone();t.y=0;t.normalize();
  const axis=s.normal.clone(),zFrame=t.clone(),y0=center.y;
  const local=(x,y,z)=>center.clone().addScaledVector(axis,x).addScaledVector(zFrame,z).add(new T.Vector3(0,y,0));
  const yaw=Math.atan2(zFrame.x,zFrame.z);
  const girder=[],concrete=[],trim=[],rail=[],ties=[],body=[],upperStripe=[],glazing=[],window=[],rims=[],lamps=[],coolLamps=[],wheel=[];
  const plates=[],rivets=[],underfloor=[],cables=[],seatbacks=[],handrails=[],doors=[],pantograph=[],windowShades=[],roofRidges=[];
  const contactWires=[],wireHangers=[],masts=[],insulators=[],bellows=[],couplers=[],indicators=[];
  const trainTrim=[],frontLamp=[],rearLamp=[],approach=[],approachBeams=[],approachRail=[],approachTies=[];
  const train=new T.Group();train.name="Wangan V6 · moving electric commuter train";scene.add(train);
  function clearOverhead(a,b,clear=half+.55){
    const steps=Math.max(1,Math.ceil(a.distanceTo(b)/1.0));
    for(let k=0;k<=steps;k++){
      const p=a.clone().lerp(b,k/steps);
      for(let j=0;j<samples.length;j++){
        const v=samples[j].point,w=samples[(j+1)%samples.length].point;
        const dx=w.x-v.x,dz=w.z-v.z;
        const t=T.MathUtils.clamp(((p.x-v.x)*dx+(p.z-v.z)*dz)/Math.max(1e-8,dx*dx+dz*dz),0,1);
        const yy=T.MathUtils.lerp(v.y,w.y,t);
        if(p.y-yy>4.5||p.y-yy<-3.2)continue;
        if(Math.hypot(p.x-v.x-dx*t,p.z-v.z-dz*t)<clear)return false;
      }
    }
    return true;
  }
  const block=(p,w,h,d)=>({p,w,h,d,yaw});
  const link=(a,b,w,d)=>{const v=b.clone().sub(a);return{p:a.clone().lerp(b,.5),w,h:v.length(),d,q:new T.Quaternion().setFromUnitVectors(up,v.normalize())}};
  const deckY=7.65;
  const steelPaint=railwaySurface(512,"#8d9f91",true),concreteSurface=railwaySurface(109,"#c0c0b5");
  const paintedSteel=steel.clone();paintedSteel.map=steelPaint;paintedSteel.bumpMap=steelPaint;paintedSteel.bumpScale=.035;
  const castConcrete=cream.clone();castConcrete.map=concreteSurface;castConcrete.bumpMap=concreteSurface;castConcrete.bumpScale=.075;
  // Heavy bridge slab and full-height Warren trusses; enough clear height
  // to drive beneath them even on the visual shoulder.
  concrete.push(block(local(0,deckY-.43,0),67,.78,6.6));
  // Parallel bottom flanges and transverse ribs form a textured tunnel
  // ceiling; utility conduits are mounted beside, not across the fixtures.
  for(const z of [-2.35,2.35]){
    girder.push(block(local(0,deckY-1.01,z),67,.42,.24));
    girder.push(block(local(0,deckY-1.20,z),67,.095,.64));
    trim.push(block(local(0,deckY-.92,z*.66),66,.105,.10));
  }
  for(let x=-32;x<=32;x+=4.0){
    girder.push(block(local(x,deckY-.94,0),.16,.22,4.7));
    trim.push(block(local(x,deckY-1.03,-1.55),.14,.20,.25),block(local(x,deckY-1.03,1.55),.14,.20,.25));
  }
  for(const z of [-3.34,3.34]){
    girder.push(block(local(0,deckY-.06,z),67,.62,.48));
    girder.push(block(local(0,deckY+2.52,z),67,.37,.38));
    for(let x=-32;x<32;x+=4){
      girder.push(link(local(x,deckY+.08,z),local(x+2,deckY+2.52,z),.16,.19));
      girder.push(link(local(x+2,deckY+2.52,z),local(x+4,deckY+.08,z),.16,.19));
      if(x%8===0)girder.push(link(local(x,deckY+.08,z),local(x,deckY+2.52,z),.18,.18));
      // Splice gussets and rows of real bolts retain the mechanical scale
      // of the bridge instead of a featureless triangular frame.
      for(const [xx,yy] of [[x,deckY+.14],[x+2,deckY+2.43]]){
        const face=z+Math.sign(z)*.12;
        plates.push(block(local(xx,yy,face),.62,.49,.055));
        for(const ox of [-.20,.20])for(const oy of [-.15,.15])
          rivets.push(block(local(xx+ox,yy+oy,face+Math.sign(z)*.045),.065,.065,.075));
      }
    }
  }
  // Service conduit, cable tray and riveted underside steelwork beyond head clearance.
  for(const z of [-2.75,2.75]){
    cables.push(link(local(-32,deckY-1.10,z),local(32,deckY-1.10,z),.13,.13));
    for(let x=-30;x<32;x+=3.1)plates.push(block(local(x,deckY-1.00,z),.095,.27,.25));
  }
  for(const x of [-14.6,14.6,-29.3,29.3]){
    const p=local(x,0,0);
    // Verify full ground-level column footprint against every actual route
    // segment, including the nearby elevated and closing sections.
    const bottom=GRADE+.15,top=y0+deckY-1;
    const safe=samples.every((r,i)=>{
      const q=samples[(i+1)%samples.length].point,a=r.point,d=q.clone().sub(a);
      const u=T.MathUtils.clamp(((p.x-a.x)*d.x+(p.z-a.z)*d.z)/Math.max(1e-6,d.x*d.x+d.z*d.z),0,1);
      const py=a.y+d.y*u;
      return py>top+2||py<bottom-1||Math.hypot(p.x-a.x-d.x*u,p.z-a.z-d.z*u)>half+2.7;
    });
    if(!safe)continue;
    for(const z of [-2.10,2.10]){
      concrete.push(block(local(x,(bottom+top)*.5-y0,z),1.25,top-bottom,1.5));
      concrete.push(block(local(x,top-y0-.65,z),2.1,1.42,2.1));
    }
    concrete.push(block(local(x,top-y0-.1,0),3.1,.65,6.15));
    for(const z of [-2.95,2.95])trim.push(block(local(x,1.35,z),1.3,2.8,.08));
  }
  // Twin rails and repeated sleepers stay above the roadway.
  for(const track of [-1.52,1.52]){
    for(const offset of [-.57,.57])rail.push(block(local(0,deckY+.12,track+offset),67,.10,.08));
    for(let x=-32;x<=32;x+=.64)ties.push(block(local(x,deckY+.025,track),.26,.15,1.8));
  }
  // Electric commuter line: realistic contact wire height follows the train
  // pantograph, and parallel messenger wire is supported by steel portals.
  // Each added span is independently tested against all original road levels.
  for(const x of [-30,-.5,30]){
    const a=local(x,deckY+5.34,-3.78),b=local(x,deckY+5.34,3.78);
    if(!clearOverhead(a,b))continue;
    masts.push(link(a,b,.14,.18));
    for(const z of [-3.78,3.78]){
      const lo=local(x,deckY+.05,z),hi=local(x,deckY+5.34,z);
      if(clearOverhead(lo,hi)){
        masts.push(link(lo,hi,.18,.21));
        masts.push(link(local(x-1.10,deckY+4.62,z),hi,.075,.075));
      }
    }
    for(const track of [-1.52,1.52]){
      const u=local(x,deckY+5.31,track),v=local(x,deckY+5.05,track);
      if(clearOverhead(u,v)){
        insulators.push(block(local(x,deckY+5.18,track),.18,.22,.18));
        wireHangers.push(link(u,v,.035,.035));
      }
    }
  }
  for(const track of [-1.52,1.52]){
    for(let x=-32;x<32;x+=4){
      const a=local(x,deckY+4.70,track),b=local(x+4,deckY+4.70,track);
      const sag=t=>.19*Math.sin(Math.PI*((t+32)%32)/32);
      const c=local(x,deckY+5.20-sag(x),track),d=local(x+4,deckY+5.20-sag(x+4),track);
      if(clearOverhead(a,b))contactWires.push(link(a,b,.029,.029));
      if(clearOverhead(c,d))contactWires.push(link(c,d,.025,.025));
      if(clearOverhead(a,c))wireHangers.push(link(a,c,.021,.021));
    }
  }
  // Continuous approach viaducts extend the existing 67m truss; the train
  // now traverses 88m on uninterrupted rail, never jumping or leaving track.
  for(const side of [-1,1]){
    const x=side*57.65;
    approach.push(block(local(x,deckY-.43,0),48.7,.78,6.6));
    for(const z of [-3.23,3.23]){
      approachBeams.push(block(local(x,deckY-.03,z),48.7,.68,.38));
      approachBeams.push(block(local(x,deckY+.48,z),48.7,.075,.09));
      for(let d=35;d<=80;d+=3.8)approachBeams.push(block(local(side*d,deckY+.24,z),.075,.57,.075));
    }
    for(const track of [-1.52,1.52]){
      for(const off of [-.57,.57])approachRail.push(block(local(x,deckY+.12,track+off),48.7,.10,.08));
      for(let d=33.8;d<81.8;d+=.64)approachTies.push(block(local(side*d,deckY+.025,track),.26,.15,1.8));
    }
    // Actual piers and bearing caps only where full 3D route clearance holds.
    for(const d of [44,60,78]){
      const p=local(side*d,0,0),bottom=GRADE+.15,top=y0+deckY-.82;
      const safe=samples.every((r,i)=>{
        const a=r.point,b=samples[(i+1)%samples.length].point,v=b.clone().sub(a);
        const t=T.MathUtils.clamp(((p.x-a.x)*v.x+(p.z-a.z)*v.z)/Math.max(1e-6,v.x*v.x+v.z*v.z),0,1);
        const y=a.y+v.y*t;
        return y>top+1||y<bottom-1||Math.hypot(p.x-a.x-v.x*t,p.z-a.z-v.z*t)>half+3.8;
      });
      if(safe){
        approach.push(block(local(side*d,(bottom+top)*.5-y0,0),2.1,top-bottom,2.4));
        approach.push(block(local(side*d,deckY-1.10,0),2.6,.65,6.22));
      }
    }
    // Catenary stays clear of the second, elevated road crossing, and is
    // clipped there rather than penetrating the road deck above the train.
    for(const d of [42,60,79]){
      const xx=side*d;
      const a=local(xx,deckY+5.25,-3.69),b=local(xx,deckY+5.25,3.69);
      if(!clearOverhead(a,b))continue;
      masts.push(link(a,b,.12,.18));
      for(const z of [-3.69,3.69]){
        const bottom=local(xx,deckY+.03,z),top=local(xx,deckY+5.25,z);
        if(clearOverhead(bottom,top))masts.push(link(bottom,top,.18,.18));
      }
    }
    for(const track of [-1.52,1.52])for(let d=32;d<80;d+=4){
      const a=local(side*d,deckY+4.70,track),b=local(side*(d+4),deckY+4.70,track);
      const c=local(side*d,deckY+5.15,track),e=local(side*(d+4),deckY+5.15,track);
      if(clearOverhead(a,b))contactWires.push(link(a,b,.027,.027));
      if(clearOverhead(c,e))contactWires.push(link(c,e,.022,.022));
      if(clearOverhead(a,c))wireHangers.push(link(a,c,.021,.021));
    }
  }
  // An original double-ended electric commuter train. Rounded ends,
  // window surrounds, door mullions, bogies and small luminous cabin panes.
  for(let i=0;i<3;i++){
    const x=-20+i*15.25,trainY=deckY+1.79,z=-1.52;
    body.push(block(local(x,trainY,z),14.7,2.65,2.55));
    upperStripe.push(block(local(x,trainY-.43,z),14.72,.38,2.57));
    if(i<2){
      const joint=x+7.625;
      bellows.push(block(local(joint,trainY,z),.58,2.24,2.06));
      for(const dx of [-.20,-.10,.10,.20])rims.push(block(local(joint+dx,trainY,z),.045,2.30,2.12));
      couplers.push(block(local(joint,deckY+.59,z),.83,.24,.49));
    }
    for(const side of [-1,1]){
      const zz=z+side*1.285;
      indicators.push(block(local(x+4.85,trainY+1.10,zz+side*.035),1.01,.22,.035));
      for(let j=0;j<6;j++){
        const wx=x-5.8+j*2.15;
        glazing.push(block(local(wx,trainY+.42,zz),1.76,1.01,.035));
        window.push(block(local(wx,trainY+.42,zz+side*.022),1.52,.83,.025));
        // Visible interior silhouettes viewed through luminous windows.
        // Partial blinds, upright seated backs, handrails and frames vary.
        if((j+i)%3!==0){
          seatbacks.push(block(local(wx-.38,trainY+.14,zz+side*.045),.37,.30,.027));
          seatbacks.push(block(local(wx+.38,trainY+.14,zz+side*.045),.37,.30,.027));
        }
        if((j+i)%4===0)windowShades.push(block(local(wx,trainY+.69,zz+side*.048),1.46,.22,.025));
        handrails.push(block(local(wx,trainY+.75,zz+side*.054),1.40,.035,.033));
        handrails.push(block(local(wx+.42,trainY+.57,zz+side*.055),.035,.34,.033));
        rims.push(block(local(wx,trainY+.42,zz+side*.04),.055,1.06,.045));
      }
      for(const wx of [x-6.55,x,x+6.6]){
        rims.push(block(local(wx,trainY-.17,zz+side*.031),.055,2.17,.045));
        rims.push(block(local(wx+.95,trainY-.17,zz+side*.031),.045,2.17,.045));
        doors.push(block(local(wx+.48,trainY+.42,zz+side*.052),.042,.90,.026));
      }
      for(const wx of [x-4.9,x+4.9]){
        wheel.push(block(local(wx,deckY+.46,z+side*.82),1.9,.56,.45));
        for(const dx of [-.63,.63])underfloor.push(block(local(wx+dx,deckY+.44,z+side*.99),.65,.65,.16));
      }
    }
    // Air-conditioning housings, joint coupler and end cab glazing.
    trainTrim.push(block(local(x-2.8,trainY+1.36,z),2.9,.24,1.7),block(local(x+3.1,trainY+1.36,z),2.5,.24,1.76));
    for(let k=0;k<8;k++)roofRidges.push(block(local(x-3.78+k*.25,trainY+1.50,z),.045,.04,1.42));
    // Pantograph silhouette over the second car, with paired moving bars.
    if(i===1){
      const py=trainY+1.45;
      for(const dz of [-.45,.45]){
        pantograph.push(link(local(x-.65,py,z+dz),local(x+.55,py+.72,z+dz),.07,.08));
        pantograph.push(link(local(x+.55,py+.72,z+dz),local(x-.2,py+1.40,z+dz),.055,.065));
      }
      pantograph.push(block(local(x-.2,py+1.4,z),.09,.075,1.7));
    }
    if(i===2){
      glazing.push(block(local(x+7.37,trainY+.50,z),.05,1.1,1.98));
      for(const side of [-1,1])frontLamp.push(block(local(x+7.42,trainY-.42,z+side*.8),.05,.27,.25));
    }
    if(i===0){
      glazing.push(block(local(x-7.37,trainY+.50,z),.05,1.1,1.98));
      for(const side of [-1,1])rearLamp.push(block(local(x-7.42,trainY-.42,z+side*.8),.05,.27,.25));
    }
  }
  // Small pools from the underside fluorescent fixtures mix cool and warm
  // light. These sources also feed the continuous wet-road highlight shader.
  for(const x of [-10.8,-5.7,0,5.7,10.8]){
    const p=local(x,deckY-.94,.18);
    trim.push(block(p.clone().add(new T.Vector3(0,.1,0)),2.65,.24,.31));
    (x===0||Math.abs(x)>8?coolLamps:lamps).push(block(p,2.55,.085,.23));
    if(Math.abs(x)<8){
      const color=x===0?0xa9d7e8:0xffdfac;
      // Shielded fluorescent units light the roadway, not the bridge soffit.
      const light=new T.SpotLight(color,x===0?54:47,19,Math.PI*.38,.72,2);
      light.position.copy(p).add(new T.Vector3(0,-.09,0));
      light.target.position.copy(p).add(new T.Vector3(0,-7.2,0));
      light.name="wangan-reflection-source";
      light.userData.reflectColor=new T.Color(color).multiplyScalar(.50);
      light.userData.nearOnly=true;scene.add(light,light.target);
    }
  }
  createBatch(scene,"Wangan rail · green lattice truss",paintedSteel,box,girder);
  createBatch(scene,"Wangan rail · reinforced bridge and piers",castConcrete,box,concrete);
  createBatch(scene,"Wangan rail · hardware",dark,box,trim);
  createBatch(scene,"Wangan rail · truss splice gussets",paintedSteel,box,plates);
  createBatch(scene,"Wangan rail · splice rivets",new T.MeshStandardMaterial({color:0x4a5d58,roughness:.68,metalness:.36}),new T.SphereGeometry(.5,6,5),rivets);
  createBatch(scene,"Wangan rail · service conduit",dark,new T.CylinderGeometry(.5,.5,1,7),cables);
  createBatch(scene,"Wangan rail · ties",dark,box,ties);createBatch(scene,"Wangan rail · running rails",steel,box,rail);
  createBatch(train,"Wangan rail · rounded commuter carriages",shellMat,new RoundedBoxGeometry(1,1,1,3,.12),body);
  createBatch(train,"Wangan rail · green carriage band",stripe,box,upperStripe);
  createBatch(train,"Wangan rail · carriage window recesses",trainGlass,box,glazing);
  const interior=document.createElement("canvas");interior.width=256;interior.height=144;
  const ig=interior.getContext("2d");const lightGradient=ig.createLinearGradient(0,0,0,144);
  lightGradient.addColorStop(0,"#c6c7ad");lightGradient.addColorStop(.21,"#a3b4a1");lightGradient.addColorStop(1,"#425653");
  ig.fillStyle=lightGradient;ig.fillRect(0,0,256,144);
  ig.fillStyle="#e0e0c3";ig.fillRect(18,9,220,4);
  ig.fillStyle="#667976";ig.fillRect(25,94,83,27);ig.fillRect(148,94,83,27);
  ig.fillStyle="#314c4d55";ig.fillRect(1,123,254,21);
  ig.fillStyle="#e1e9d72b";ig.beginPath();ig.moveTo(12,140);ig.lineTo(120,0);ig.lineTo(148,0);ig.lineTo(37,140);ig.fill();
  const imap=new T.CanvasTexture(interior);imap.colorSpace=T.SRGBColorSpace;imap.anisotropy=4;
  const litWindow=windows.clone();litWindow.map=imap;litWindow.emissiveMap=imap;litWindow.emissiveIntensity=.54;
  createBatch(train,"Wangan rail · illuminated carriage windows",litWindow,box,window);
  const indicator=document.createElement("canvas");indicator.width=256;indicator.height=64;
  const dg=indicator.getContext("2d");dg.fillStyle="#15211e";dg.fillRect(0,0,256,64);
  dg.fillStyle="#d3bd70";dg.font='bold 30px "Noto Sans CJK JP","Yu Gothic",Arial';dg.fillText("普通",12,41);
  dg.font="bold 21px Arial";dg.fillText("LOCAL",105,42);
  const routeMap=new T.CanvasTexture(indicator);routeMap.colorSpace=T.SRGBColorSpace;
  createBatch(train,"Wangan rail · commuter destination displays",new T.MeshStandardMaterial({map:routeMap,emissiveMap:routeMap,emissive:0xffffff,emissiveIntensity:.52,roughness:.72}),box,indicators);
  createBatch(train,"Wangan rail · inter-car flexible gangways",dark,new RoundedBoxGeometry(1,1,1,2,.08),bellows);
  createBatch(train,"Wangan rail · inter-car underfloor coupling gear",dark,box,couplers);
  createBatch(scene,"Wangan rail · catenary steel portals",paintedSteel,box,masts);
  createBatch(scene,"Wangan rail · overhead contact and messenger wires",dark,new T.CylinderGeometry(.5,.5,1,6),contactWires);
  createBatch(scene,"Wangan rail · wire hangers",steel,new T.CylinderGeometry(.5,.5,1,6),wireHangers);
  createBatch(scene,"Wangan rail · contact-system insulators",cream,new T.CylinderGeometry(.5,.5,1,10),insulators);
  createBatch(train,"Wangan rail · door and mullion details",dark,box,rims);
  createBatch(train,"Wangan rail · bogies",dark,box,wheel);
  createBatch(train,"Wangan rail · carriage wheel faces",dark,new T.CylinderGeometry(.5,.5,1,12).rotateX(Math.PI*.5),underfloor);
  createBatch(train,"Wangan rail · seating silhouettes",new T.MeshStandardMaterial({color:0x6a7165,roughness:.9,emissive:0x44443a,emissiveIntensity:.22}),box,seatbacks);
  createBatch(train,"Wangan rail · window shades",new T.MeshStandardMaterial({color:0x89958b,roughness:.88}),box,windowShades);
  createBatch(train,"Wangan rail · carriage door hardware",dark,box,doors);
  createBatch(train,"Wangan rail · passenger handrails",cream,box,handrails);
  createBatch(train,"Wangan rail · roof HVAC grille ribs",dark,box,roofRidges);
  createBatch(train,"Wangan rail · pantograph",dark,box,pantograph);
  createBatch(scene,"Wangan V6 · continuous approach decks",castConcrete,box,approach);
  createBatch(scene,"Wangan V6 · approach parapets and handrails",paintedSteel,box,approachBeams);
  createBatch(scene,"Wangan V6 · approach running rails",steel,box,approachRail);
  createBatch(scene,"Wangan V6 · approach sleepers",dark,box,approachTies);
  createBatch(train,"Wangan V6 · train roof HVAC cases",dark,box,trainTrim);
  const endFront=new T.MeshBasicMaterial({color:new T.Color(1.45,1.32,1.12)});
  const endRear=new T.MeshBasicMaterial({color:new T.Color(.75,.025,.02)});
  createBatch(train,"Wangan V6 · forward cab lamps",endFront,box,frontLamp);
  createBatch(train,"Wangan V6 · rear cab lamps",endRear,box,rearLamp);
  const warm=new T.Color(1.45,1.32,1.12),red=new T.Color(.75,.025,.02);
  registerUrbanMotion(scene,train,t=>{
    const motion=railwayMotionAt(t);
    train.position.copy(axis).multiplyScalar(motion.offset);
    endFront.color.copy(motion.direction>0?warm:red);endRear.color.copy(motion.direction>0?red:warm);
  });
  createBatch(scene,"Wangan rail · amber fluorescent units",whiteLamp,box,lamps);
  createBatch(scene,"Wangan rail · cool fluorescent units",coldLamp,box,coolLamps);
}
