import {registerBuildings} from "./districtOcclusion.js";
import {nightSignTextures,nightSignMaterial} from './nightSigns.js';
import {lampHalo} from './nightBloom.js';
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { randomStream } from "./random.js";
import { wanganBatch } from "./wanganVisual.js";
import { addWanganLandmarks, wanganLandmarkReservation } from "./wanganLandmarks.js";
import { railwayReservation } from "./wanganRailway.js";
import { registerUrbanMotion } from "./urbanMotion.js";

const box=new T.BoxGeometry();
const plane=new T.PlaneGeometry();
const material=(color,roughness=.88,metalness=0,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,...more});
const item=(x,y,z,w,h,d,yaw=0,color)=>({x,y,z,w,h,d,yaw,color});
const V=(x,y,z)=>new T.Vector3(x,y,z),up=V(0,1,0);
function beam(a,b,w,d,color) {
  const v=b.clone().sub(a);const m=a.clone().lerp(b,.5);
  return {...item(m.x,m.y,m.z,w,v.length(),d,0,color),quat:new T.Quaternion().setFromUnitVectors(up,v.normalize())};
}
const GRADE=-2.02;

function concreteFacade(seed,basic="#888c90",style=1) {
  const rand=randomStream(seed),c=document.createElement("canvas");
  c.width=768;c.height=1024;const g=c.getContext("2d");g.fillStyle=basic;g.fillRect(0,0,c.width,c.height);
  // A layered, hand-weathered building envelope: large tone variation,
  // small aggregate speckles, panel joints and vertical runoff streaks.
  for(let i=0;i<760;i++){
    const x=rand()*768,y=rand()*1024,w=5+rand()*55,h=7+rand()*46;
    g.fillStyle=rand()<.52?"#272c3210":"#ece8df11";g.fillRect(x,y,w,h);
  }
  for(let i=0;i<22000;i++){
    g.fillStyle=rand()<.52?"#33322e15":"#c7c6bb21";g.fillRect(rand()*768,rand()*1024,.6+rand()*2.2,1+rand()*3);
  }
  const pitchX=style===0?94:style===2?43:192,pitchY=style===0?84:style===2?23:128;
  for(let j=0;j<1024;j+=pitchY){
    const shift=style===2&&Math.floor(j/pitchY)%2?pitchX*.5:0;
    for(let i=-pitchX;i<768;i+=pitchX){
      const x=i+shift;
      g.fillStyle=rand()<.5?"#222f3413":"#f2eee012";g.fillRect(x+1,j+1,pitchX-2,pitchY-2);
      g.fillStyle=style===0?"#191e2a56":"#41444042";g.fillRect(x,j,style===0?2.2:1.9,pitchY);g.fillRect(x,j,pitchX,style===0?2.2:1.9);
      g.fillStyle="#ede5d535";g.fillRect(x+2,j+2,pitchX-2,1);g.fillRect(x+2,j+2,.9,pitchY-2);
    }
  }
  for(let i=0;i<115;i++){
    const x=rand()*768,y=Math.floor(rand()*1024/pitchY)*pitchY,w=1+rand()*7,h=12+rand()*115;
    const streak=g.createLinearGradient(x,y,x,y+h);streak.addColorStop(0,"#343c4037");streak.addColorStop(1,"#303a3e00");
    g.fillStyle=streak;g.fillRect(x,y,w,h);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;return map;
}

function midFacade(seed, style) {
  const rand=randomStream(seed),c=document.createElement("canvas");
  c.width=512;c.height=1024;const g=c.getContext("2d");
  const ec=document.createElement("canvas");ec.width=512;ec.height=1024;const eg=ec.getContext("2d");eg.fillStyle="#000000";eg.fillRect(0,0,512,1024);
  const shell=style===0?[46,60,67]:style===1?[91,86,75]:[65,71,73];
  const rgb=(v,k=1)=>"rgb("+v.map(n=>Math.max(0,Math.min(255,Math.round(n*k)))).join(",")+")";
  g.fillStyle=rgb(shell);g.fillRect(0,0,512,1024);
  const rows=style===0?19:14,cols=style===1?10:12;
  const w=512/cols,h=1024/rows;
  for(let j=0;j<rows;j++){
    // Late-night occupancy follows suites and floors rather than a uniform
    // random checkerboard. Closed floors remain dark but retain glass detail.
    const empty=rand()<.20,occupied=empty?.035:.14+rand()*.22;
    for(let i=0;i<cols;i++){
      const x=i*w,y=j*h,pad=style===0?5:7,ww=w-pad*2,hh=h-18;
      g.fillStyle=rgb(shell,.76+rand()*.26);g.fillRect(x,y,w+.5,h+.5);
      g.fillStyle=rgb(shell,.52);g.fillRect(x+pad-2,y+5,ww+4,hh+6);
      g.fillStyle=rgb(shell,1.15);g.fillRect(x+pad-2,y+hh+10,ww+4,2);
      const lit=rand()<occupied;
      const palette=[[203,175,124],[160,180,185],[200,194,163],[144,169,179]];
      const shade=lit?palette[Math.floor(rand()*palette.length)]:style===0?[30,44,55]:[35,45,48];
      const grad=g.createLinearGradient(x,y+8,x,y+h-5);
      grad.addColorStop(0,rgb(shade,lit?.84+rand()*.17:.95));
      grad.addColorStop(.24,rgb(shade,lit?.74+rand()*.13:.80));
      grad.addColorStop(1,rgb(shade,lit?.38+rand()*.16:.62));
      g.fillStyle=grad;g.fillRect(x+pad,y+8,ww,hh);
      if(lit){
        const emission=eg.createLinearGradient(x,y+8,x,y+h-5);
        emission.addColorStop(0,rgb(shade,.89));emission.addColorStop(.24,rgb(shade,.70));emission.addColorStop(1,rgb(shade,.27));
        eg.fillStyle=emission;eg.fillRect(x+pad,y+8,ww,hh);
      }
      // Curtains, mullions and ceiling strips; partial silhouettes are
      // visible as real occupied rooms when the camera approaches a block.
      const curtainWidth=ww*(.15+rand()*.20);
      g.fillStyle=rgb(shade,lit?.46:.53);g.fillRect(x+pad+ww*.54,y+8,curtainWidth,hh);
      if(lit){eg.fillStyle=rgb(shade,.30);eg.fillRect(x+pad+ww*.54,y+8,curtainWidth,hh);}
      if(lit&&rand()<.6){
        g.fillStyle="#dadecc";g.fillRect(x+pad+ww*.17,y+10,ww*.45,1.8);eg.fillStyle="#eee9d9";eg.fillRect(x+pad+ww*.17,y+10,ww*.45,1.8);
        g.fillStyle=rgb(shade,.30);g.fillRect(x+pad+ww*.13,y+hh*.82,ww*.53,hh*.23);eg.fillStyle=rgb(shade,.17);eg.fillRect(x+pad+ww*.13,y+hh*.82,ww*.53,hh*.23);
      }
      g.fillStyle=rgb(shell,.46);g.fillRect(x+pad+ww*.49,y+7,2,hh+1);eg.fillStyle="#000000";eg.fillRect(x+pad+ww*.49,y+7,2,hh+1);
      if(style!==0){
        const by=y+h*.72;g.fillStyle=rgb(shell,.57);g.fillRect(x+pad-3,by,ww+6,h*.20);eg.fillStyle="#000000";eg.fillRect(x+pad-3,by,ww+6,h*.20);
        for(let k=1;k<5;k++){g.fillStyle=rgb(shell,.83);g.fillRect(x+pad+ww*k/5,by,1,hh*.25);}
        g.fillStyle=rgb(shell,1.12);g.fillRect(x,y+h-5,w,2);
      }else{
        g.fillStyle=rgb(shell,.45);g.fillRect(x,y,2,h);
        g.fillStyle=rgb(shell,1.18);g.fillRect(x+2,y,1,h);
      }
    }
    g.fillStyle=rgb(shell,.55);g.fillRect(0,(j+1)*h-3,512,2);
  }
  for(let i=0;i<1200;i++){
    g.fillStyle=rand()<.5?"#161a1c13":"#9dabad0a";g.fillRect(rand()*512,rand()*1024,1+rand()*2,1+rand()*9);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=6;
  const em=new T.CanvasTexture(ec);em.colorSpace=T.SRGBColorSpace;em.anisotropy=4;
  return new T.MeshStandardMaterial({map,emissiveMap:em,emissive:0xffffff,emissiveIntensity:1.55,roughness:.80});
}

function nearestRoad(samples,x,z) {
  let best=Infinity,index=0; for(let i=0;i<samples.length;i++){
    const p=samples[i].point,d=(p.x-x)**2+(p.z-z)**2;
    if(d<best){best=d;index=i;}
  }return {distance:Math.sqrt(best),sample:samples[index],index};
}
function buildingClear(samples,x,z,w,d,margin=12) {
  for(const {point:p} of samples){
    const dx=Math.max(0,Math.abs(p.x-x)-w*.5),dz=Math.max(0,Math.abs(p.z-z)-d*.5);
    if(dx*dx+dz*dz<margin*margin)return false;
  }
  return true;
}

function shopGlassMap(style) {
  const rand=randomStream(82+style*19),c=document.createElement("canvas");
  c.width=256;c.height=288;const g=c.getContext("2d");
  const bg=g.createLinearGradient(0,0,0,288);
  bg.addColorStop(0,style===0?"#dce4dc":style===1?"#e1c4a0":"#d4dad6");
  bg.addColorStop(.28,style===0?"#718b8a":style===1?"#8b654e":"#75868c");
  bg.addColorStop(1,"#303a3d");g.fillStyle=bg;g.fillRect(0,0,256,288);
  // A lit ceiling, internal depth lines and recognisable little objects on
  // shelves. Near storefront glazing reads like a room, not a solid rectangle.
  g.fillStyle="#ece7cf";g.fillRect(16,12,222,8);
  g.fillStyle="#f1efdf";g.fillRect(42,35,171,4);
  g.strokeStyle="#73807f";g.lineWidth=2;g.beginPath();g.moveTo(0,0);g.lineTo(56,73);g.lineTo(56,245);g.moveTo(256,0);g.lineTo(202,73);g.lineTo(202,245);g.stroke();
  g.fillStyle=style===1?"#685348":"#526361";g.fillRect(23,83,210,155);
  if(style===1){
    for(let i=0;i<5;i++){g.fillStyle="#bc8d56";g.fillRect(21+i*47,173,35,8);g.fillStyle="#87715e";g.fillRect(35+i*47,181,4,36);
      g.fillStyle="#d6bb95";g.fillRect(21+i*47,101,31,14);}
    g.fillStyle="#ded0ab";g.fillRect(46,70,165,27);g.fillStyle="#4a5146";g.font="bold 13px sans-serif";g.fillText("お食事",96,89);
  }else{
    for(let row=0;row<5;row++){
      const y=95+row*27;
      for(let j=0;j<18;j++){
        g.fillStyle=["#ac9b6b","#c9c4a2","#64948c","#866a62","#c8d3c3"][Math.floor(rand()*5)];
        g.fillRect(32+j*10.4,y+rand()*5,5+rand()*4,7+rand()*10);
      }
      g.fillStyle="#a5a9a0";g.fillRect(26,y+20,204,3);
    }
  }
  g.fillStyle="#a2aaa34f";g.fillRect(0,0,256,288);
  g.strokeStyle="#dce8df54";g.lineWidth=2;g.beginPath();g.moveTo(15,287);g.lineTo(103,0);g.moveTo(171,287);g.lineTo(243,0);g.stroke();
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
function nightGlassTexture(seed,shutter=false){
  const rand=randomStream(seed),c=document.createElement("canvas");c.width=192;c.height=256;const g=c.getContext("2d");
  const shade=g.createLinearGradient(0,0,24,256);shade.addColorStop(0,shutter?"#777a78":"#273a47");shade.addColorStop(.38,shutter?"#515857":"#19232f");shade.addColorStop(1,shutter?"#565a59":"#0b1520");
  g.fillStyle=shade;g.fillRect(0,0,192,256);
  if(shutter){for(let y=8;y<248;y+=10){g.fillStyle="#333839";g.fillRect(0,y,192,2);g.fillStyle="#969d982c";g.fillRect(0,y+2,192,1);}}
  else{
    // Transparent-looking curtains and subtle street reflections rather than
    // opaque black panes. A real inset frame is added in geometry.
    for(let i=0;i<13;i++){const x=8+i*14;g.fillStyle=i%3?"#73818618":"#b3b0a32a";g.fillRect(x,10,8,232);}
    g.fillStyle="#c1d9e311";g.beginPath();g.moveTo(0,106);g.lineTo(122,18);g.lineTo(192,18);g.lineTo(0,168);g.fill();
    g.fillStyle="#080c132b";g.fillRect(0,199,192,56);
  }
  g.fillStyle="#111921";g.fillRect(0,0,192,4);g.fillRect(0,251,192,5);g.fillRect(0,0,4,256);g.fillRect(188,0,4,256);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
function districtSigns(scene,shops,samples) {
  const styles=[
    ["コンビニ","24H MARKET","#16484a","#f2f4d0",0x9fe5ca],
    ["ラーメン","麺処","#672d2d","#f0dfc7",0xffa45b],
    ["コインＰ","TIME PARKING","#1f3a5f","#e0e8ef",0x8dbfe9],
    ["自動販売機","DRINKS","#48616f","#f0f7ff",0xdce9ee],
    ["珈琲","COFFEE","#3a4536","#f8e6bb",0xffd18c],
    ["東京港","TOKYO PORT","#2d5547","#dfeddf",0x99d1cb]
  ];
  const lanterns=[],trim=[],tubes=[],verticals=[];
  const candidates=[];
  const horizontalSigns=[],verticalSigns=[];
  for(const [idx,s] of shops.entries()){
    const style=idx%styles.length;
    if(idx>31)break;
    const [ja,en,bg,ink,color]=styles[style],nx=Math.sin(s.yaw),nz=Math.cos(s.yaw),tx=Math.cos(s.yaw),tz=-Math.sin(s.yaw);
    const neon=idx%3!==2,accent='#'+new T.Color(color).getHexString();
    const signMat=horizontalSigns[style]??=nightSignMaterial(nightSignTextures({title:ja,sub:en,bg,ink,accent,width:512,height:180,align:'left',neon}),{strength:neon?2.45:1.05});
    const sign=new T.Mesh(new T.PlaneGeometry(Math.min(s.w*.72,6.8),1.1),signMat);
    sign.name="Wangan district · distinct sign and neon border";
    sign.position.set(s.x,s.y+.32,s.z);sign.rotation.y=s.yaw;scene.add(sign);
    trim.push(item(s.x+nx*.036,s.y+.88,s.z+nz*.036,Math.min(s.w*.72,6.8)+.09,.12,.19,s.yaw,0x444c4a));
    // A continuous fluorescent lintel above glass. Projecting lamps cast spill
    // onto the pavement and appear in the wet road as colour rather than pure white.
    for(let j=-1;j<=1;j++){
      const x=s.x+nx*.68+tx*j*1.65,z=s.z+nz*.68+tz*j*1.65;
      tubes.push(item(x,s.y-1.10,z,1.52,.07,.17,s.yaw,color));
    }
    const source=new T.Object3D();source.name="wangan-reflection-source";
    source.position.set(s.x+nx*.95,s.y-.98,s.z+nz*.95);
    source.userData.reflectColor=new T.Color(color).multiplyScalar(.62);
    scene.add(source);
    if(idx%3!==2){
      const vx=s.x+tx*(Math.min(s.w*.38,5.1))+nx*.42,vz=s.z+tz*(Math.min(s.w*.38,5.1))+nz*.42;
      const verticalMat=verticalSigns[style]??=nightSignMaterial(nightSignTextures({title:ja,bg,ink,accent,width:96,height:384,vertical:true,neon:true}),{strength:2.55,double:true});
      const vertical=new T.Mesh(new T.PlaneGeometry(.72,2.88),verticalMat);
      vertical.name="Wangan district · vertical neon sign";
      vertical.position.set(vx,s.y+1.6,vz);vertical.rotation.y=s.yaw+Math.PI*.5;scene.add(vertical);
      trim.push(item(vx,s.y+1.6,vz,.17,3.0,.07,s.yaw,0x40494b));
    }
    if(idx%6===1)for(const d of [-1,1]){
      const x=s.x+nx*.68+tx*d*2.35,z=s.z+nz*.68+tz*d*2.35;
      lanterns.push(item(x,s.y-1.56,z,.36,.60,.36,0,0xffb771));
    }
    const nearest=nearestRoad(samples,s.x,s.z);
    const rank=nearest.distance+Math.hypot(s.x,s.z+50)*.25;
    if(nearest.sample.point.y<2&&nearest.distance<35)candidates.push({rank,source,color,nx,nz});
  }
  wanganBatch(scene,"Wangan district · sign casings",material(0xffffff,.62,.20),box,trim);
  wanganBatch(scene,"Wangan district · fluorescent lintels",new T.MeshBasicMaterial({color:new T.Color(2.35,2.25,2.10)}),box,tubes);
  wanganBatch(scene,"Wangan district · warm ramen lanterns",new T.MeshBasicMaterial({color:new T.Color(2.7,1.65,.78)}),new T.CapsuleGeometry(.5,.4,3,9),lanterns);
  // Only nearest meaningful shop spill lights use a real light. Other stores
  // contribute luminous material and reflection markers, without a hundred lights.
  candidates.sort((a,b)=>a.rank-b.rank);
  const selected=[];
  for(const c of candidates){
    if(selected.length>=4)break;
    if(selected.some(p=>p.source.position.distanceTo(c.source.position)<13))continue;
    // Real shop lintels are shielded, casting downwards across pavement;
    // a bare point source here lit the shop glass and sign from behind.
    const light=new T.SpotLight(c.color,49,17,Math.PI*.38,.76,2);
    light.position.copy(c.source.position);light.position.y-=.20;
    light.target.position.copy(light.position).add(V(c.nx*2.6,-2.5,c.nz*2.6));
    light.name="Wangan shielded storefront spill";
    light.userData.nearOnly=true;scene.add(light,light.target);selected.push(c);
  }
}

function addTokyoDistrict(scene,samples){
  const rand=randomStream(91814);
  const lots=[],nearBlocks=[[],[],[]],midBlocks=[[],[],[]],roofs=[],ledges=[],balconyRails=[],glass=[],lit=[],doors=[],shopPanes=[[],[],[]],floorColumns=[],awnings=[],ac=[],shops=[],sidewalks=[],curtains=[],details=[],parkCars=[],carGlass=[],carHead=[],carTail=[];
  const frames=[],sills=[],shopGlass=[],shopDoors=[],shopPartitions=[],shopCounters=[],shopFixtures=[],shopShelves=[],shopStock=[],shopCeil=[],shutters=[],ventGrilles=[],roofRails=[],parkTires=[],parkHubcaps=[],carTrim=[],streetPavers=[];
  const palette=[ [0x9eafb8,0x7d919e,0x9cabb2], [0xe3dece,0xcac1b2,0xd1ccbd], [0xa6a7a5,0xc0ad9b,0xb7bbb7] ];
  function fits(x,z,w,d){
    return !wanganLandmarkReservation(x,z,w,d)&&!railwayReservation(samples,x,z,w,d)&&buildingClear(samples,x,z,w,d)&&!lots.some(b=>Math.abs(b.x-x)<(b.w+w)*.5+3&&Math.abs(b.z-z)<(b.d+d)*.5+3);
  }
  function block(x,z,w,d,floors,style,near=true){
    if(!fits(x,z,w,d))return false;
    lots.push({x,z,w,d});
    const step=style===0?3.15:style===1?3.02:3.34,h=floors*step;
    const closest=nearestRoad(samples,x,z).sample.point;
    const base=near&&closest.y<1.6?Math.max(GRADE,closest.y-.18):GRADE;
    const top=base+h;
    const col=palette[style][Math.floor(rand()*palette[style].length)];
    // Dark ground-floor setbacks and service lanes break up uniform walls.
    sidewalkSplat(x,z,w,d,base);
    if(!near){
      midBlocks[style].push(item(x,base+h*.5,z,w,h,d,0,0xc0c5c6));
    }else{
      let frontage=0;
      if(Math.abs(x-closest.x)>Math.abs(z-closest.z))frontage=x>closest.x?3:1;
      else frontage=z>closest.z?2:0;
      if(style!==0){
        // Upper floor rests over an actually recessed street-level retail bay.
        const yaw=frontage*Math.PI*.5,nx=Math.sin(yaw),nz=Math.cos(yaw),inset=.80;
        nearBlocks[style].push(item(x,base+step+(h-step)*.5,z,w,h-step,d,0,col));
        nearBlocks[style].push(item(x-nx*inset*.5,base+step*.5,z-nz*inset*.5,w-Math.abs(nx)*inset,step,d-Math.abs(nz)*inset,0,col));
      }else nearBlocks[style].push(item(x,base+h*.5,z,w,h,d,0,col));
      for(let face=0;face<4;face++){
        const yaw=face*Math.PI*.5,nx=Math.sin(yaw),nz=Math.cos(yaw),tx=Math.cos(yaw),tz=-Math.sin(yaw);
        const length=face%2?d:w,offset=face%2?w*.5:d*.5;
        let n=Math.max(2,Math.floor(length/(style===0?2.45:3.0))),span=length/n;
        const isFront=face===frontage;
        if(style===0 || (style===2&&isFront)){
          for(let k=0;k<=n;k++){
            const along=k*span-length*.5;
            const px=x+nx*(offset+.055)+tx*along,pz=z+nz*(offset+.055)+tz*along;
            floorColumns.push(item(px,base+h*.50,pz,style===0?.12:.22,h,.15,yaw,style===0?0x9eafba:0xa7a197));
          }
        }
        for(let floor=0;floor<floors;floor++){
          const level=base+(floor+.55)*step;
          if(floor>0&&style!==0&&isFront){
            // Distinct apartment balconies are concrete slabs with a metal edge.
            for(let colm=0;colm<n;colm++){
              if(colm%3===2&&style===2)continue;
              const a=(colm+.5)*span-length*.5;
              const px=x+nx*(offset+.52)+tx*a,pz=z+nz*(offset+.52)+tz*a;
              ledges.push(item(px,level-.86,pz,span*.91,.15,1.08,yaw,0xa0a5a1));
              balconyRails.push(item(px+nx*.46,level-.47,pz+nz*.46,span*.88,.06,.055,yaw,0x919a9b));
              for(const s of [-1,1])balconyRails.push(item(px+tx*s*span*.42+nx*.46,level-.67,pz+tz*s*span*.42+nz*.46,.05,.40,.05,yaw,0x929999));
            }
          }
          if(floor>0&&(style===0||floor%2===0)){
            ledges.push(item(x+nx*(offset+.035),level+step*.45,z+nz*(offset+.035),length+.05,.10,.12,yaw,0x6a747a));
          }
          for(let colm=0;colm<n;colm++){
            const a=(colm+.5)*span-length*.5;
            const px=x+nx*(offset+.014)+tx*a,pz=z+nz*(offset+.014)+tz*a;
            const shop=isFront&&floor===0&&style!==0,winW=shop?span*.82:span*(style===0?.81:.61),winH=shop?step*.77:step*(style===0?.77:.46);
            if(!shop)glass.push(item(px,level,pz,winW+.13,winH+.12,1,yaw,0x2d3539));
            const illum=rand()<(shop?.85:(style===0?.33:.20));
            const tint=illum?[0xe4c89e,0xb6cbd8,0x98afb8,0xefd9bb,0xbdb6a3][Math.floor(rand()*5)]:[0xa6b8bf,0x899fa9,0x9ca5a5][Math.floor(rand()*3)];
            const storeStyle=Math.floor((x*x+z*z)%3);
            // Put a full depth of shelving and furniture *behind* the glass.
            // Backing murals extend the view behind the physical room assets.
            if(shop){
              if(illum){
                shopPanes[storeStyle].push(item(px-nx*.68,level,pz-nz*.68,winW,winH,1,yaw,0xffffff));
                shopGlass.push(item(px+nx*.08,level,pz+nz*.08,winW,winH,1,yaw,0xffffff));
                shopCeil.push(item(px-nx*.31,level+winH*.5-.07,pz-nz*.31,winW*.85,.055,.10,yaw,0xf3ddad));
                shopPartitions.push(item(px-nx*.31+tx*winW*.48,level,pz-nz*.31+tz*winW*.48,.055,winH,.67,yaw,0x535b59));
                shopFixtures.push(item(px-nx*.35,level-winH*.5+.42,pz-nz*.35,winW*.65,.78,.34,yaw,storeStyle===1?0x84694b:0x7d8b87));
                if(storeStyle===1){
                  shopCounters.push(item(px-nx*.29,level-winH*.5+.84,pz-nz*.29,winW*.76,.075,.49,yaw,0xa28b66));
                  for(let j=0;j<2;j++)shopStock.push(item(px-nx*.26+tx*(j-.5)*winW*.42,level-winH*.5+.96,pz-nz*.26+tz*(j-.5)*winW*.42,.16,.17,.16,yaw,0xddd2b0));
                }else{
                  for(let j=0;j<3;j++){
                    const y=level-winH*.5+.72+j*.38;
                    shopShelves.push(item(px-nx*.43,y,pz-nz*.43,winW*.82,.045,.30,yaw,0x9ca49a));
                    for(let k=0;k<6;k++){
                      const offset=(k-2.5)*winW*.12;
                      shopStock.push(item(px-nx*.39+tx*offset,y+.13,pz-nz*.39+tz*offset,winW*.06,.18+rand()*.10,.11,yaw,[0xb8a47f,0x50736b,0x7e564a,0xcacbc1][(j+k+colm)%4]));
                    }
                  }
                }
              }else shutters.push(item(px+nx*.045,level,pz+nz*.045,winW,winH,1,yaw,0xffffff));
            }else{
              const target=illum?lit:doors;
              target.push(item(px+nx*.025,level,pz+nz*.025,winW,winH,1,yaw,tint));
            }
            if(isFront&&(floor<=4||style===0)&&(!shop||illum)){
              const q=.065+(style===1?.035:0),dep=shop?.14:.090,nn=shop?.12:.07;
              for(const side of [-1,1]){
                frames.push(item(px+nx*nn+tx*side*(winW*.5+q*.5),level,pz+nz*nn+tz*side*(winW*.5+q*.5),q,winH+.10,dep,yaw,0x68706e));
                frames.push(item(px+nx*nn,level+side*(winH*.5+q*.5),pz+nz*nn,winW+.12,q,dep,yaw,0x727d7b));
              }
              if(shop){
                shopDoors.push(item(px+nx*.16,level-.14,pz+nz*.16,.04,.48,.06,yaw,0xb8b8b2));
                shopDoors.push(item(px+nx*.16+tx*.17,level-.14,pz+nz*.16+tz*.17,.04,.48,.06,yaw,0xb8b8b2));
              }else sills.push(item(px+nx*.12,level-winH*.5-.065,pz+nz*.12,winW+.18,.09,.26,yaw,0x747b79));
            }
            // Partial blinds and dark curtain strips in occupied rooms.
            if(illum&&!shop&&rand()<.52){
              const stripW=winW*(.18+rand()*.36),sgn=rand()<.5?1:-1;
              const sx=px+tx*sgn*(winW-stripW)*.5+nx*.046;
              const sz=pz+tz*sgn*(winW-stripW)*.5+nz*.046;
              curtains.push(item(sx,level,sz,stripW,winH*.98,1,yaw,shop?0xa9a89a:0x777d7d));
            }
            balconyRails.push(item(px+nx*.038,level,pz+nz*.038,.036,winH,.038,yaw,0x7d8786));
            if(style!==0&&!shop&&rand()<.34){
              const ax=px+nx*.13+tx*winW*.35,az=pz+nz*.13+tz*winW*.35;
              ac.push(item(ax,level-.64,az,.49,.35,.30,yaw,0x929b99));
              for(let g=0;g<4;g++)ventGrilles.push(item(ax+nx*.16,level-.76+g*.064,az+nz*.16,.38,.018,.02,yaw,0x42494a));
            }
          }
        }
        if(isFront&&style!==0&&rand()<.76){
          shops.push({x:x+nx*(offset+.12),z:z+nz*(offset+.12),y:base+step-.1,w:length,yaw});
          awnings.push(item(x+nx*(offset+.66),base+step-1.10,z+nz*(offset+.66),length*.84,.19,1.2,yaw,style===1?0x694841:0x355d59));
        }
      }
    }
    roofs.push(item(x,top+.15,z,w+.14,.3,d+.12,0,0x5e676a));
    for(const side of [-1,1]){
      roofs.push(item(x+side*(w*.5-.08),top+.65,z,.16,1.16,d,0,0x727c7a));
      roofs.push(item(x,top+.65,z+side*(d*.5-.08),w,1.16,.16,0,0x727c7a));
    }
    if(near){
      const y=top+1.25;
      roofRails.push(item(x-w*.27,y,z-d*.2,.07,2.0,.07,0,0x7e8482));
      roofRails.push(item(x-w*.27,y+.78,z-d*.2,1.55,.055,.06,0,0x8e9694));
      roofRails.push(item(x-w*.27,y+.55,z-d*.2,1.25,.04,.06,0,0x8e9694));
    }
    roofs.push(item(x+w*.20,top+1.15,z+d*.08,w*.34,1.72,d*.24,0,0x777e81));
    if(rand()<.51){
      ac.push(item(x-w*.21,top+.58,z-d*.23,2.1,.88,1.9,0,0x8d9798));
      ac.push(item(x-w*.25,top+1.50,z-d*.27,.15,1.10,.15,0,0x8d9798));
    }
    return true;
  }
  function sidewalkSplat(x,z,w,d,base){
    const ht=base-GRADE+.12;
    sidewalks.push(item(x,GRADE+ht*.5,z,w+2.6,ht,d+2.6,0,0x818682));
  }
  // The actual start is a north-facing city avenue, with medium-rise blocks
  // immediately beyond the sidewalks. Interchange towers recede to the north.
  for(let z=-145;z<=45;z+=23){
    for(const x of [-23.0,20.5,-47,-76]){
      const n=nearestRoad(samples,x,z);
      const near=n.distance<95;
      block(x+(rand()-.5)*2,z+(rand()-.5)*2,12+rand()*3,16+rand()*4,3+Math.floor(rand()*5),Math.floor(rand()*3),near);
    }
  }
  for(let z=-165;z<=150;z+=31){
    for(let x=-124;x<=222;x+=33){
      const n=nearestRoad(samples,x,z);
      if(n.distance<24||x>198&&z<-45)continue;
      const w=15+rand()*9,d=16+rand()*11;
      const near=n.distance<56;
      block(x+(rand()-.5)*4,z+(rand()-.5)*4,w,d,near?4+Math.floor(rand()*7):8+Math.floor(rand()*16),Math.floor(rand()*3),near);
    }
  }
  for(let z=-240;z<=240;z+=43){
    for(const x of [-198,-151,260]){
      if(x===260&&z<-20)continue;
      block(x+(rand()-.5)*8,z+(rand()-.5)*8,19+rand()*14,20+rand()*11,11+Math.floor(rand()*22),Math.floor(rand()*3),false);
    }
  }
  const sidewalkMat=material(0xffffff,.96,0,{map:concreteFacade(28,"#a4a49a")});
  wanganBatch(scene,"Wangan district · pedestrian pavements",sidewalkMat,box,sidewalks,true);
  const shellColors=["#b6c4ca","#e1ddd2","#c9c8c0"];
  const shellRough=[.44,.88,.77];
  for(let i=0;i<3;i++){
    const map=concreteFacade(93+i*9,shellColors[i],i);
    const shell=wanganBatch(scene,["Wangan district · office spandrels","Wangan district · cream apartment concrete","Wangan district · ceramic panel cladding"][i],
      material(0xffffff,shellRough[i],i===0?.12:0,{map,bumpMap:map,bumpScale:i===0?.04:.075}),box,nearBlocks[i],true);
    registerBuildings(scene,shell,nearBlocks[i]);
  }
  wanganBatch(scene,"Wangan district · facade vertical fins",material(0xffffff,.56,.27),box,floorColumns);
  for(let i=0;i<3;i++){const map=shopGlassMap(i);wanganBatch(scene,"Wangan district · lit shop interiors "+i,new T.MeshBasicMaterial({map,color:new T.Color(1.25,1.20,1.12)}),plane,shopPanes[i]);}
  for(let i=0;i<3;i++){
    const shell=wanganBatch(scene,"Wangan district · distant buildings "+i,midFacade(19+i*33,i),box,midBlocks[i]);
    registerBuildings(scene,shell,midBlocks[i]);
  }
  wanganBatch(scene,"Wangan district · recessed windows",material(0xffffff,.79,.07),plane,glass);
  const darkWindowMap=nightGlassTexture(480);
  wanganBatch(scene,"Wangan district · dark room glass",material(0xffffff,.34,.12,{map:darkWindowMap,emissiveMap:darkWindowMap,emissive:0x7293a3,emissiveIntensity:.055,envMapIntensity:.50}),plane,doors);
  // Per-instance window colours provide warm and cool variations without lights.
  const roomCanvas=document.createElement("canvas");roomCanvas.width=64;roomCanvas.height=96;
  const room=roomCanvas.getContext("2d");room.fillStyle="#a19c90";room.fillRect(0,0,64,96);
  room.fillStyle="#bcb8ad";room.fillRect(0,0,64,15);
  room.fillStyle="#f8f3e7";room.fillRect(9,8,45,3);
  for(let i=0;i<16;i++){room.fillStyle=i%3===0?"#9b9b93":"#c3c0b5";room.fillRect(i*4,15,2,81);}
  room.fillStyle="#8b8e88";room.fillRect(0,83,64,13);
  const roomTex=new T.CanvasTexture(roomCanvas);roomTex.colorSpace=T.SRGBColorSpace;
  wanganBatch(scene,"Wangan district · occupied rooms",new T.MeshBasicMaterial({map:roomTex,color:new T.Color(2.10,1.96,1.72)}),plane,lit);
  wanganBatch(scene,"Wangan district · inset window frames",material(0xffffff,.76,.13),box,frames);
  wanganBatch(scene,"Wangan district · concrete window sills",material(0xffffff,.88),box,sills);
  wanganBatch(scene,"Wangan district · shop doors and handles",material(0xffffff,.45,.4),box,shopDoors);
  wanganBatch(scene,"Wangan district · storefront partitions",material(0xffffff,.67,.15),box,shopPartitions);
  wanganBatch(scene,"Wangan district · display and counter bodies",material(0xffffff,.72),box,shopFixtures);
  wanganBatch(scene,"Wangan district · restaurant counters",material(0xffffff,.51),box,shopCounters);
  wanganBatch(scene,"Wangan district · shop shelves",material(0xffffff,.74),box,shopShelves);
  wanganBatch(scene,"Wangan district · merchandise",material(0xffffff,.68,0,{emissive:0x554936,emissiveIntensity:.15}),box,shopStock);
  wanganBatch(scene,"Wangan district · internal light bars",new T.MeshBasicMaterial({color:new T.Color(2.1,2.0,1.76)}),box,shopCeil);
  wanganBatch(scene,"Wangan district · closed roller shutters",material(0xffffff,.76,.17,{map:nightGlassTexture(481,true),bumpMap:nightGlassTexture(482,true),bumpScale:.035}),plane,shutters);
  const storeGlazing=new T.MeshPhysicalMaterial({color:0x829fa8,roughness:.27,metalness:.05,transparent:true,opacity:.14,depthWrite:false,clearcoat:.21,envMapIntensity:.35});
  const shopSurface=wanganBatch(scene,"Wangan district · transparent storefront glazing",storeGlazing,plane,shopGlass);
  if(shopSurface)shopSurface.renderOrder=2;
  wanganBatch(scene,"Wangan district · air conditioner grilles",material(0xffffff,.82,.16),box,ventGrilles);
  wanganBatch(scene,"Wangan district · rooftop receiving aerials",material(0xffffff,.65,.25),box,roofRails);
  wanganBatch(scene,"Wangan district · curtains and blinds",material(0xffffff,.90),plane,curtains);
  wanganBatch(scene,"Wangan district · floor slabs",material(0xffffff,.83),box,ledges);
  wanganBatch(scene,"Wangan district · balcony mullions",material(0xffffff,.64,.31),box,balconyRails);
  wanganBatch(scene,"Wangan district · roof penthouses",material(0xffffff,.90),box,roofs);
  wanganBatch(scene,"Wangan district · service and air-con equipment",material(0xffffff,.75,.22),box,ac);
  wanganBatch(scene,"Wangan district · shop canopies",material(0xffffff,.85),box,awnings);
  districtSigns(scene,shops,samples);
  // Sidewalk vending machines, planters and parked delivery vehicles remain
  // outside every playable road, even where low/high sections cross.
  for(let i=0;i<shops.length;i++){
    const s=shops[i],nx=Math.sin(s.yaw),nz=Math.cos(s.yaw),tx=Math.cos(s.yaw),tz=-Math.sin(s.yaw);
    const x=s.x+nx*.8+tx*(Math.min(s.w*.36,4.2)),z=s.z+nz*.8+tz*(Math.min(s.w*.36,4.2));
    const base=s.y-2.9;
    if(!wanganLandmarkReservation(x,z,1.1,1.1)&&buildingClear(samples,x,z,1.1,1.1,10.6)){
      details.push(item(x,base+.92,z,.9,1.85,.64,s.yaw,0xe2e1d4));
      details.push(item(x+nx*.33,base+1.15,z+nz*.33,.79,.69,.04,s.yaw,0x7d919e));
      for(let j=0;j<4;j++)details.push(item(x+nx*.36+tx*(j-1.5)*.16,base+1.25,z+nz*.36+tz*(j-1.5)*.16,.11,.13,.025,s.yaw,0xcac0a4));
    }
  }
  for(const s of lots.filter((_,i)=>i%8===3)){
    const x=s.x+s.w*.5+3.5,z=s.z;
    if(wanganLandmarkReservation(x,z,2.1,4.8)||!buildingClear(samples,x,z,2.1,4.8,13.5))continue;
    if(lots.some(b=>Math.abs(b.x-x)<b.w*.5+1.25&&Math.abs(b.z-z)<b.d*.5+2.7))continue;
    const c=[0x747c82,0x8c9795,0xaaa79c,0x3c4653][Math.floor(rand()*4)];
    parkCars.push(item(x,GRADE+.60,z,1.84,.77,4.3,0,c));
    parkCars.push(item(x,GRADE+1.07,z+.21,1.64,.52,2.02,0,c));
    carGlass.push(item(x,GRADE+1.11,z+1.25,1.47,.36,.065,0,0x313d45));
    carGlass.push(item(x,GRADE+1.11,z-.82,1.47,.36,.07,0,0x313d45));
    for(const side of [-1,1])for(const end of [-1,1]){
      parkTires.push({...item(x+side*.88,GRADE+.36,z+end*1.35,.64,.24,.64,0,0x1e2224),rz:Math.PI*.5});
      parkHubcaps.push({...item(x+side*1.00,GRADE+.36,z+end*1.35,.38,.045,.38,0,0x8b9090),rz:Math.PI*.5});
    }
    carTrim.push(item(x,GRADE+.34,z+2.18,1.64,.12,.08,0,0x4b5357),item(x,GRADE+.34,z-2.18,1.64,.12,.08,0,0x4b5357));
    for(const side of [-1,1]){
      carHead.push(item(x+side*.65,GRADE+.62,z+2.15,.42,.18,.045,0,0xd1d7d6));
      carTail.push(item(x+side*.65,GRADE+.62,z-2.15,.45,.17,.045,0,0x813735));
    }
  }
  wanganBatch(scene,"Wangan district · sidewalk vending machines",material(0xffffff,.62),box,details);
  wanganBatch(scene,"Wangan district · background parked cars",material(0xffffff,.48,.15),new RoundedBoxGeometry(1,1,1,3,.12),parkCars);
  wanganBatch(scene,"Wangan district · parked car tires",material(0xffffff,.85),new T.CylinderGeometry(.5,.5,1,12),parkTires);
  wanganBatch(scene,"Wangan district · parked car wheel centers",material(0xffffff,.62,.34),new T.CylinderGeometry(.5,.5,1,12),parkHubcaps);
  wanganBatch(scene,"Wangan district · parked car bumper trim",material(0xffffff,.65),box,carTrim);
  wanganBatch(scene,"Wangan district · parked car glazing",material(0xffffff,.28,.14),box,carGlass);
  wanganBatch(scene,"Wangan district · parked car lamps",material(0xffffff,.36),box,carHead);
  wanganBatch(scene,"Wangan district · parked car tail lamps",material(0xffffff,.51),box,carTail);
}

function addUnderpassLots(scene,samples){
  const rand=randomStream(9125),surface=[],paint=[],greens=[],edges=[],parked=[],glass=[],tires=[],headlamps=[],tails=[];
  function clearGround(x,z,w,d){
    return samples.every(s=>s.point.y>3.4||Math.hypot(
      Math.max(0,Math.abs(s.point.x-x)-w*.5),
      Math.max(0,Math.abs(s.point.z-z)-d*.5))>12.2);
  }
  // The service apron alongside the elevated expressway is intentionally at
  // district grade, physically separated from the playable avenue by sidewalk.
  for(let z=-68;z<=3;z+=7.0){
    const x=22.5;
    if(!clearGround(x,z,11,6.8))continue;
    surface.push(item(x,GRADE+.07,z,11,.16,6.95,0,0x69716e));
    for(const side of [-1,1]){
      paint.push(item(x+side*2.35,GRADE+.17,z+3.35,4.7,.015,.075,0,0xd7d8ca));
      const xx=x+side*4.6;
      paint.push(item(xx,GRADE+.17,z,.075,.015,6.7,0,0xcacdbf));
    }
    const p0=x-3.5;
    if(clearGround(p0,z,2.1,5.9)){
      greens.push(item(p0,GRADE+.21,z,1.6,.38,5.9,0,0x465841));
      edges.push(item(p0,GRADE+.09,z,1.8,.18,6.2,0,0xb0b3a5));
    }
    if(rand()<.43)continue;
    const c=[0xb8bcb7,0x727d84,0x9a8f84,0x303a46][Math.floor(rand()*4)];
    const px=x+1.6,pz=z+(rand()-.5)*.8,a=Math.PI*.5;
    parked.push(item(px,GRADE+.68,pz,1.78,.74,4.25,a,c),
      item(px-.18,GRADE+1.17,pz,1.61,.53,2.12,a,c));
    glass.push(item(px+1.02,GRADE+1.20,pz,1.44,.37,.09,a,0x293d49),
      item(px-1.25,GRADE+1.20,pz,1.48,.36,.065,a,0x263542));
    for(const side of [-1,1]){
      for(const end of [-1,1])tires.push(item(px+end*1.35,GRADE+.45,pz+side*.88,.58,.25,.58,0,0x212629));
      headlamps.push(item(px+2.10,GRADE+.76,pz+side*.60,.04,.18,.41,0,0xc0caca));
      tails.push(item(px-2.10,GRADE+.76,pz+side*.60,.04,.18,.42,0,0x79403c));
    }
  }
  wanganBatch(scene,"Wangan district · segregated parking apron",material(0xffffff,.93),box,surface,true);
  wanganBatch(scene,"Wangan district · service parking stall paint",material(0xffffff,.91),box,paint);
  wanganBatch(scene,"Wangan district · green service strips",material(0xffffff,.98),box,greens);
  wanganBatch(scene,"Wangan district · service curb",material(0xffffff,.93),box,edges);
  wanganBatch(scene,"Wangan district · static service-area cars",material(0xffffff,.39,.18),new RoundedBoxGeometry(1,1,1,3,.12),parked);
  wanganBatch(scene,"Wangan district · service car glazing",material(0xffffff,.24,.14),box,glass);
  wanganBatch(scene,"Wangan district · service car tires",material(0xffffff,.89),new T.CylinderGeometry(.50,.50,1,10),tires.map(s=>({...s,rx:Math.PI*.5})));
  wanganBatch(scene,"Wangan district · service car front lamps",material(0xffffff,.39,.1),box,headlamps);
  wanganBatch(scene,"Wangan district · service car rear lamps",material(0xffffff,.43),box,tails);
}

function containerTexture(seed,base) {
  const r=randomStream(seed),c=document.createElement("canvas");c.width=c.height=256;const g=c.getContext("2d");
  g.fillStyle=base;g.fillRect(0,0,256,256);
  for(let x=0;x<256;x+=14){
    g.fillStyle="#1d262934";g.fillRect(x,0,4,256);
    g.fillStyle="#c1c3ba24";g.fillRect(x+4,0,2,256);
  }
  for(let i=0;i<350;i++){g.fillStyle=r()<.5?"#5c322531":"#e0d1b51b";g.fillRect(r()*256,r()*256,1+r()*4,1+r()*8);}
  g.strokeStyle="#202a2d70";g.lineWidth=7;g.strokeRect(4,4,248,248);
  g.fillStyle="#e0e6dd";g.font="bold 22px Arial";g.fillText("JPN",18,51);g.font="12px Arial";g.fillText("ISO 22G1",17,76);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;return map;
}
function harbourWater(){
  const n=128,data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=i/n*2*Math.PI,v=j/n*2*Math.PI;
    const dx=.10*Math.cos(3*u+7*v)+.048*Math.cos(9*u-6*v)+.025*Math.sin(u+21*v);
    const dy=.15*Math.cos(3*u+7*v)-.071*Math.cos(9*u-6*v)+.048*Math.sin(u+21*v);
    const idx=4*(j*n+i),length=Math.hypot(dx,dy,1);
    data[idx]=Math.round(128+127*dx/length);data[idx+1]=Math.round(128+127*dy/length);
    data[idx+2]=Math.round(128+127/length);data[idx+3]=255;
  }
  const map=new T.DataTexture(data,n,n);map.wrapS=map.wrapT=T.RepeatWrapping;
  map.repeat.set(28,38);map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
function addMooredFreighter(scene){
  // Recognisable hull outline, raised bow and deckhouse, completely outside
  // the playable district. Container rail gantries have a real vessel to serve.
  const x=347,z=-114,y=GRADE;
  const polygon=[[-10.8,-47],[10.8,-47],[12.9,-36],[13.2,29],[9.2,45],[0,59],[-9.2,45],[-13.2,29],[-12.9,-36]];
  const verts=[],indices=[],n=polygon.length;
  for(let level=0;level<2;level++)for(const [px,pz] of polygon)verts.push(x+px*(level?.99:.74),y+(level?4.7:-1.2),z+pz*(level?1:.91));
  for(let i=0;i<n;i++){const j=(i+1)%n;indices.push(i,j,n+i,j,n+j,n+i);}
  for(let i=1;i<n-1;i++)indices.push(n,n+i,n+i+1);
  const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(verts,3));geo.setIndex(indices);geo.computeVertexNormals();
  const hull=new T.Mesh(geo,material(0x243b46,.65,.16,{side:T.DoubleSide}));hull.name="Wangan port · moored freighter hull";scene.add(hull);
  const cabin=[],deck=[],windows=[],stack=[],navigation=[];
  deck.push(item(x,y+4.77,z-5,24,.23,80,0,0x6d7777));
  cabin.push(item(x,y+8.8,z-35,12.5,8,12,0,0xd1d4c9));
  cabin.push(item(x,y+12.85,z-34,14.4,2.1,10,0,0xbdc7c1));
  for(let j=0;j<7;j++)windows.push(item(x-5.8+j*1.9,y+13.0,z-28.92,1.3,1.1,.10,0,0x98bdbf));
  cabin.push(item(x,y+14.8,z-35,7,.6,6,0,0x677675));
  stack.push(item(x,y+14.2,z-42,2.6,4.0,2.9,0,0x606966));
  const colors=[0x944f45,0x526d7b,0x687d75,0x9a8d6a],cargo=[[],[],[],[]];
  const rand=randomStream(992);
  for(let row=0;row<8;row++)for(let lane=0;lane<7;lane++){
    const count=1+Math.floor(rand()*3);
    for(let i=0;i<count;i++)cargo[Math.floor(rand()*4)].push(item(x-8.6+lane*2.85,y+5.9+i*2.48,z-16+row*6.35,2.46,2.48,6.1,0,0xc0c7c1));
  }
  navigation.push(item(x-12,y+5,z+34,.28,.32,.28,0,0xff3d3d),item(x+12,y+5,z+34,.28,.32,.28,0,0x71ffb4));
  wanganBatch(scene,"Wangan port · freighter steel deck",material(0xffffff,.82,.16),box,deck);
  wanganBatch(scene,"Wangan port · freighter bridge and funnel",material(0xffffff,.66,.14),box,cabin);
  wanganBatch(scene,"Wangan port · freighter exhaust trunk",material(0xffffff,.71,.22),box,stack);
  wanganBatch(scene,"Wangan port · lit ship bridge",new T.MeshBasicMaterial({color:new T.Color(1.7,1.75,1.52)}),box,windows);
  wanganBatch(scene,"Wangan port · ship navigation optics",new T.MeshBasicMaterial({color:new T.Color(1.55,1.55,1.55)}),new T.SphereGeometry(.55,8,6),navigation);
  for(let i=0;i<4;i++)wanganBatch(scene,"Wangan port · freighter cargo "+i,material(colors[i],.77,.10),box,cargo[i]);
}
function addCoastalPort(scene,samples){
  const rand=randomStream(314),containers=[[],[],[],[]],cranes=[],struts=[],cables=[],beacons=[],yard=[],railTies=[],tracks=[],warehouses=[],lightStems=[],heads=[],freightCorners=[],freightDoors=[],freightRods=[],bollards=[];
  const fenders=[],dockEdges=[],mooringLines=[],trolleys=[],spreaders=[],hoists=[];
  const palette=["#854d45","#3f6371","#8d8a6c","#5c686c"];
  // Port appears on the east side of the interchange. Water separates its long
  // quays from a second terminal and the distant city rather than floating ships.
  const quay=new T.Mesh(new T.BoxGeometry(130,1.1,285),material(0x5f686a,.94));
  quay.position.set(260,GRADE-.42,-104);quay.receiveShadow=true;scene.add(quay);
  const sea=new T.Mesh(new T.PlaneGeometry(510,760),new T.MeshPhysicalMaterial({color:0x12242c,roughness:.46,metalness:.14,clearcoat:.31,clearcoatRoughness:.35,envMapIntensity:.30,normalMap:harbourWater(),normalScale:new T.Vector2(.27,.34)}));
  sea.rotation.x=-Math.PI/2;sea.position.set(550,GRADE+.018,-110);sea.name="Wangan · Tokyo Bay";scene.add(sea);
  // Deterministic two-scale moving waves. Long ripples drift while
  // short ripples modulate the physical specular highlight, not geometry.
  registerUrbanMotion(scene,sea,t=>{
    sea.material.normalMap.offset.set((t*.007)%1,(t*.0028)%1);
    sea.material.normalScale.set(.27+.04*Math.sin(t*.41),.34+.055*Math.sin(t*.37+1.4));
  });
  // Subtle broken reflected quay lights, not floating vertical billboard
  // graphics. The horizontal shader draws only in the water itself.
  const waveTime={value:0};
  const rippleMaterial=new T.ShaderMaterial({
    uniforms:{uTime:waveTime},
    vertexShader:`varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 vUv;uniform float uTime;
      void main(){
        float x=vUv.x, y=vUv.y;
        float bands=0.;
        for(int i=0;i<6;i++){float k=float(i);
          float center=(k+.5)/6.+.009*sin(x*91.+k*3.);
          float stripeDistance=(y-center)/(.014+.005*sin(x*42.+k));
          float stripe=exp(-stripeDistance*stripeDistance);
          bands+=stripe*(.32+.25*sin(x*38.+uTime*.68+k*2.7));
        }
        float wave=.35+.33*sin(x*174.+y*49.+uTime*.85)+.17*sin(x*277.-y*87.-uTime*.62);
        float fade=pow(1.-smoothstep(.0,.92,x),2.);
        float flicker=max(0.,wave)*bands*fade*.19;
        vec3 col=mix(vec3(.47,.31,.16),vec3(.18,.36,.48),smoothstep(.33,.75,y));
        gl_FragColor=vec4(col,flicker);
      }`,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide});
  const reflection=new T.Mesh(new T.PlaneGeometry(125,254),rippleMaterial);
  reflection.name="Wangan V6 · drifting broken dock-light water reflections";
  reflection.rotation.x=-Math.PI*.5;reflection.position.set(390,GRADE+.026,-104);
  scene.add(reflection);registerUrbanMotion(scene,reflection,t=>{waveTime.value=t;});
  addMooredFreighter(scene);
  for(let z=-225;z<=30;z+=22){
    for(let x=207;x<=293;x+=12){
      if(!buildingClear(samples,x,z,7,13,12))continue;
      const count=1+Math.floor(rand()*3);
      for(let i=0;i<count;i++){
        const y=GRADE+1.23+i*2.50;
        containers[Math.floor(rand()*containers.length)].push(item(x,y,z,2.48,2.50,6.1,Math.PI*.5,0xaab3b0));
        for(const end of [-1,1]){
          for(const side of [-1,1])for(const top of [-1,1])freightCorners.push(item(x+end*3.03,y+top*1.17,z+side*1.15,.15,.17,.16,0,0x89938c));
          freightDoors.push(item(x+end*3.065,y,z,.055,2.1,2.24,0,0x788681));
          for(const dz of [-.80,-.31,.31,.80])freightRods.push(item(x+end*3.105,y,z+dz,.052,2.05,.052,0,0x4e5e5f));
          for(const dz of [-.55,.55])freightRods.push(item(x+end*3.12,y-.32,z+dz,.09,.07,.29,0,0xaeb4a8));
        }
      }
    }
  }
  for(let z=-235;z<33;z+=14){
    bollards.push(item(322,GRADE+.29,z,.45,.58,.45,0,0x354442));
    bollards.push(item(322,GRADE+.61,z,.58,.13,.58,0,0x5d6865));
  }
  // Rubber impact fenders, wet quay edge, and sagging mooring lines.
  for(let z=-238;z<=36;z+=5.5){
    fenders.push({...item(325.07,GRADE-.23,z,1.05,1.05,.53,Math.PI*.5,0x293133)});
    dockEdges.push(item(324.8,GRADE+.17,z,.32,.18,4.92,0,0x808982));
  }
  for(const z of [-143,-91,-67]){
    const a=V(322,GRADE+.66,z),b=V(337,GRADE+3.45,z+3.5);
    for(let i=0;i<9;i++){
      const fn=t=>a.clone().lerp(b,t).add(V(0,-Math.sin(Math.PI*t)*1.15,0));
      mooringLines.push(beam(fn(i/9),fn((i+1)/9),.088,.088,0x77786b));
    }
  }
  for(let i=0;i<6;i++){
    const x=308+i%2*4,z=-216+i*43,h=29+rand()*8;
    for(const side of [-1,1]){
      const a=V(x-6,GRADE,z+side*6.1),b=V(x-6,h*.64,z+side*6.1),c=V(x+8,h*.64,z+side*6.1);
      cranes.push(beam(a,b,.72,.72,0xb57b66),beam(V(x+8,GRADE,z+side*6.1),c,.72,.72,0xb57b66),beam(b,c,.55,.55,0xd18c72));
      struts.push(beam(a,c,.19,.19,0xa77862));
      const apex=V(x+2,h,z+side*4.8);
      struts.push(beam(b,apex,.38,.38,0xc18770),beam(c,apex,.38,.38,0xc18770));
    }
    const a=V(x-15,h*.66,z),b=V(x+49,h*.70,z);
    cranes.push(beam(a,b,.65,.65,0xd58b73));
    for(let t=0;t<10;t++){const q=a.clone().lerp(b,t/10),r=a.clone().lerp(b,(t+1)/10);struts.push(beam(q,r.clone().add(V(0,1.9,0)),.15,.15,0xad7463));}
    struts.push(beam(a.clone().add(V(0,2.2,0)),b.clone().add(V(0,2.2,0)),.23,.23,0xba7b63));
    cables.push(beam(V(x+2,h,z),b,.04,.04,0x9ca6a4),beam(V(x+2,h,z),a,.04,.04,0x9ca6a4));
    const trolley=a.clone().lerp(b,.27+i%3*.17); 
    trolleys.push(item(trolley.x,trolley.y-.63,z,3.8,1.25,2.9,0,0x747c79));
    const hoistY=GRADE+8.8+i%3*3.1;
    for(const k of [-1,1])hoists.push(beam(V(trolley.x+k*1.25,trolley.y-.9,z),V(trolley.x+k*1.25,hoistY,z),.045,.045,0x798684));
    spreaders.push(item(trolley.x,hoistY,z,6.1,.42,2.4,0,0x9b8054));
    beacons.push(item(x+2,h+.2,z,.2,.3,.2,0,0xc83535));
  }
  for(const x of [198,202,206]){
    for(let z=-270;z<=50;z+=2.1){
      if(wanganLandmarkReservation(x,z,4,3)||!buildingClear(samples,x,z,4,3,13))continue;
      railTies.push(item(x,GRADE+.04,z,3.0,.13,.32,0,0x585956));
      for(const s of [-1,1])tracks.push(item(x+s*.72,GRADE+.15,z,.065,.09,2.12,0,0x939c9e));
    }
  }
  for(let i=0;i<3;i++){
    const x=224+i*33,z=-246;
    warehouses.push(item(x,GRADE+5.3,z,25,10.6,23,0,0xa3a5a0));
    warehouses.push(item(x,GRADE+10.7,z,26,.42,24,0,0x5e6a71));
  }
  for(let i=0;i<8;i++){
    const x=231+i%2*53,z=-212+Math.floor(i/2)*74;
    lightStems.push(item(x,GRADE+6,z,.11,12,.11,0,0x88918e));
    heads.push(item(x,GRADE+12,z,.8,.42,1.7,0,i%2===0?0xffddb4:0xc3deee));
    if(i===2||i===6){
      const light=new T.PointLight(i===2?0xffc68a:0xc3deee,165,42,2);
      light.position.set(x,GRADE+11.7,z);light.userData.distant=true;scene.add(light);
    }
  }
  for(let i=0;i<4;i++)wanganBatch(scene,"Wangan port · freight containers "+i,material(0xffffff,.72,.11,{map:containerTexture(59+i,palette[i])}),box,containers[i],true);
  wanganBatch(scene,"Wangan port · ISO container corner castings",material(0xffffff,.72,.24),box,freightCorners);
  wanganBatch(scene,"Wangan port · container door panels",material(0xffffff,.82,.16),box,freightDoors);
  wanganBatch(scene,"Wangan port · container door locking gear",material(0xffffff,.62,.40),box,freightRods);
  wanganBatch(scene,"Wangan port · dock mooring bollards",material(0xffffff,.71,.45),new T.CylinderGeometry(.5,.5,1,9),bollards);
  wanganBatch(scene,"Wangan port · container gantries",material(0xffffff,.69,.30),box,cranes);
  wanganBatch(scene,"Wangan port · lattice trusses",material(0xffffff,.68,.28),box,struts);
  wanganBatch(scene,"Wangan port · crane cables",material(0xffffff,.43,.63),new T.CylinderGeometry(.66,.66,1,6),cables);
  wanganBatch(scene,"Wangan port · rail sleepers",material(0xffffff,.96),box,railTies,true);
  wanganBatch(scene,"Wangan port · rails",material(0xffffff,.51,.61),box,tracks);
  wanganBatch(scene,"Wangan port · logistics depot",material(0xffffff,.84,0,{map:concreteFacade(81)}),box,warehouses);
  wanganBatch(scene,"Wangan port · industrial mast poles",material(0xffffff,.65,.25),new T.CylinderGeometry(.72,.72,1,6),lightStems);
  wanganBatch(scene,"Wangan port · lit terminal floodlights",new T.MeshBasicMaterial({color:new T.Color(2.6,2.1,1.48)}),box,heads);
  wanganBatch(scene,"Wangan V5 · rubber harbour impact fenders",material(0xffffff,.93),new T.TorusGeometry(.36,.14,8,16),fenders);
  wanganBatch(scene,"Wangan V5 · quay edge curb",material(0xffffff,.91),box,dockEdges);
  wanganBatch(scene,"Wangan V5 · sagged ship mooring lines",material(0xffffff,.88),new T.CylinderGeometry(.5,.5,1,7),mooringLines);
  wanganBatch(scene,"Wangan V5 · gantry hoist trolleys",material(0xffffff,.65,.31),box,trolleys);
  const spreaderBatch=wanganBatch(scene,"Wangan V6 · working container spreader bars",material(0xffffff,.75,.30),box,spreaders);
  const hoistBatch=wanganBatch(scene,"Wangan V6 · moving vertical hoist cables",material(0xffffff,.43,.63),new T.CylinderGeometry(.66,.66,1,6),hoists);
  if(spreaderBatch&&hoistBatch){
    // Cranes work asynchronously at safe offshore points. Cables and bars
    // are updated as one rigid lifting system, no floating/disconnected hook.
    const d=new T.Object3D();
    spreaderBatch.instanceMatrix.setUsage(T.DynamicDrawUsage);hoistBatch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    spreaderBatch.frustumCulled=hoistBatch.frustumCulled=false;
    registerUrbanMotion(scene,spreaderBatch,t=>{
      for(let i=0;i<spreaders.length;i++){
        const s=spreaders[i],lift=1.6*(1-Math.cos(t*.30+i*1.91));
        d.position.set(s.x,s.y+lift,s.z);d.rotation.set(0,s.yaw||0,0);d.scale.set(s.w,s.h,s.d);d.updateMatrix();spreaderBatch.setMatrixAt(i,d.matrix);
        for(let k=0;k<2;k++){
          const a=hoists[i*2+k];d.position.set(a.x,a.y+lift*.5,a.z);d.quaternion.copy(a.quat);d.scale.set(a.w,Math.max(.15,a.h-lift),a.d);d.updateMatrix();hoistBatch.setMatrixAt(i*2+k,d.matrix);
        }
      }
      spreaderBatch.instanceMatrix.needsUpdate=hoistBatch.instanceMatrix.needsUpdate=true;
    });
  }
  const obstructionMat=new T.MeshBasicMaterial({color:new T.Color(1.3,.035,.025)});
  const obstruction=wanganBatch(scene,"Wangan port · aviation safety beacons",obstructionMat,new T.SphereGeometry(.55,7,5),beacons);
  if(obstruction){
    const c=new T.Color();
    registerUrbanMotion(scene,obstruction,t=>{
      for(let i=0;i<beacons.length;i++){
        const phase=(t*.64+i*.071)%1;const pulse=Math.exp(-Math.pow((phase-.17)/.09,2));
        obstruction.setColorAt(i,c.setRGB(.22+.78*pulse,.12+.66*pulse,.12+.66*pulse));
      }
      obstruction.instanceColor.needsUpdate=true;
    });
  }
}
export function addWanganCityDistrict(scene,samples) {
  addTokyoDistrict(scene,samples);
  addUnderpassLots(scene,samples);
  addCoastalPort(scene,samples);
  addWanganLandmarks(scene,samples);
}
