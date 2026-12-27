import {nightSignTextures,nightSignMaterial} from './nightSigns.js';
import {lampHalo} from './nightBloom.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { wanganBatch } from './wanganVisual.js';
import { randomStream } from './random.js';

// Original, purpose-built urban landmarks replace a few monotonous blocks.
// Every rectangle is reserved from the generic building/parking generator.
const LOTS=[
  {id:'market',x:-28,z:-65,w:22,d:27},
  {id:'station',x:-30,z:-30,w:15,d:22},
  {id:'terminal',x:193,z:-34,w:20,d:28}
];
const GRADE=-2.02,box=new T.BoxGeometry(),round=new RoundedBoxGeometry(1,1,1,2,.10),cyl=new T.CylinderGeometry(.5,.5,1,10);
const V=(x,y,z)=>new T.Vector3(x,y,z),up=V(0,1,0);
const I=(x,y,z,w,h,d,color,yaw=0)=>({x,y,z,w,h,d,color,yaw});
const M=(color=0xffffff,roughness=.76,metalness=0,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,...more});
const B=(a,b,w,d,color)=>{const dir=b.clone().sub(a);const m=a.clone().lerp(b,.5);return {...I(m.x,m.y,m.z,w,dir.length(),d,color),quat:new T.Quaternion().setFromUnitVectors(up,dir.normalize())};};
export function wanganLandmarkReservation(x,z,w,d){return LOTS.some(l=>Math.abs(x-l.x)<(w+l.w)*.5+1.3&&Math.abs(z-l.z)<(d+l.d)*.5+1.3);}
// Check the full rectangle against interpolated route segments, not only
// sample origins. The reserves are deliberately outside ALL road levels.
export function wanganLandmarkClear(samples,lot,margin=10.1){
  for(let i=0;i<samples.length;i++){
    const a=samples[i].point,b=samples[(i+1)%samples.length].point;
    const n=Math.max(1,Math.ceil(a.distanceTo(b)/.75));
    for(let k=0;k<=n;k++){
      const t=k/n,px=T.MathUtils.lerp(a.x,b.x,t),pz=T.MathUtils.lerp(a.z,b.z,t);
      if(Math.hypot(Math.max(0,Math.abs(px-lot.x)-lot.w*.5),Math.max(0,Math.abs(pz-lot.z)-lot.d*.5))<margin)return false;
    }
  }return true;
}
function panels(scene,name,material,spots,geo=box,shadow=false){return wanganBatch(scene,'Wangan V5 · '+name,material,geo,spots,shadow);}
function signTexture(title,sub,bg='#28454b',ink='#e8eee1',accent='#d19a57',w=512,h=192){
  return nightSignTextures({title,sub,bg,ink,accent,width:w,height:h,neon:true}).map;
}
function sign(scene,name,position,width,height,yaw,texture,em=.27){
  const special=/pylon sign|Japanese entrance|market original fascia|original port gate/.test(name);
  const mask=texture.userData.nightEmission;
  const material=mask?nightSignMaterial({map:texture,emission:mask},{strength:special?(name.includes('fascia')?1.50:2.20):Math.min(.62,em+.20)}):
    M(0xffffff,.64,.04,{map:texture,emissiveMap:texture,emissive:0xffffff,emissiveIntensity:em});
  const m=new T.Mesh(new T.PlaneGeometry(width,height),material);
  m.name='Wangan V5 · '+name;m.position.copy(position);m.rotation.y=yaw;scene.add(m);return m;
}
function floorTexture(seed,base='#656969',tile=0){
  const r=randomStream(seed),c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.fillStyle=base;g.fillRect(0,0,256,256);
  for(let i=0;i<5500;i++){g.fillStyle=r()<.5?'#20272b17':'#d5d4cb13';g.fillRect(r()*256,r()*256,.5+r()*2,.5+r()*2);}
  if(tile)for(let y=0;y<256;y+=tile){g.fillStyle='#41494b80';g.fillRect(0,y,256,1.3);for(let x=0;x<256;x+=tile)g.fillRect(x,y,1.3,tile);}
  for(let i=0;i<12;i++){const x=r()*256,y=r()*256,rx=2+r()*13,ry=8+r()*24;const grad=g.createRadialGradient(x,y,1,x,y,Math.max(rx,ry));grad.addColorStop(0,'#1c272f35');grad.addColorStop(1,'#1c272f00');g.fillStyle=grad;g.fillRect(x-rx,y-ry,rx*2,ry*2);}
  const tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;tex.repeat.set(5,5);tex.anisotropy=6;return tex;
}
function flood(scene,name,at,target,color,intensity,distance,reflection=true){
  const lamp=new T.SpotLight(color,intensity,distance,.85,.77,2);lamp.name='Wangan V5 · '+name;lamp.position.copy(at);lamp.target.position.copy(target);lamp.userData.nearOnly=true;scene.add(lamp,lamp.target);
  if(reflection){const source=new T.Object3D();source.name='wangan-reflection-source';source.position.copy(at);source.userData.reflectColor=new T.Color(color).multiplyScalar(.20);scene.add(source);}
}
function vendingFace(seed){
  const r=randomStream(seed),c=document.createElement('canvas');c.width=128;c.height=256;const g=c.getContext('2d');g.fillStyle='#d2d7d2';g.fillRect(0,0,128,256);
  g.fillStyle='#315f71';g.fillRect(7,7,114,26);g.fillStyle='#eff4e8';g.font='bold 17px sans-serif';g.fillText('飲料',18,25);g.font='12px Arial';g.fillText('DRINK',64,25);
  g.fillStyle='#bac9c6';g.fillRect(9,39,110,129);
  for(let j=0;j<4;j++)for(let i=0;i<7;i++){
    const x=14+i*15,y=43+j*31;g.fillStyle=['#a64143','#536d95','#d8b15d','#52846d','#f1e7d0'][Math.floor(r()*5)];g.fillRect(x,y,10,20);g.fillStyle='#d3e2d9';g.fillRect(x+2,y,6,3);g.fillStyle='#526466';g.fillRect(x,y+24,10,2);
  }
  g.fillStyle='#394348';g.fillRect(79,180,28,12);g.fillRect(22,210,84,24);g.fillStyle='#686f72';g.fillRect(25,213,78,17);g.fillStyle='#bdcecb';g.fillRect(84,198,19,4);
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;return tex;
}
function market(scene,lot){
  const base=-.13,x=-32.6,z=-65.5,r=randomStream(88);
  const foundations=[],slabs=[],walls=[],metal=[],roof=[],bright=[],paint=[],counters=[],shelves=[],stock=[],glass=[],frames=[],van=[],rubber=[],vanGlass=[],stopBlocks=[],vending=[],awnings=[];
  foundations.push(I(lot.x,(GRADE+base)*.5,lot.z,lot.w,base-GRADE,lot.d,0x737c7c));
  foundations.push(I(-14.35,(GRADE+base)*.5,z-5.3,5.5,base-GRADE,3.8,0x747c7b));
  slabs.push(I(-14.35,base+.04,z-5.3,5.5,.08,3.8,0xadb4ae));
  slabs.push(I(lot.x,base+.04,lot.z,lot.w-.20,.08,lot.d-.20,0xa4a8a6));
  // Detached small convenience shop. Three separate walls leave the glazed
  // frontage open; shelf stock, cooler doors and the counter have real depth.
  const w=10.4,d=18.2,h=3.55,front=x+w*.5;
  walls.push(I(x-w*.5+.15,base+h*.5,z,.28,h,d,0xd1d0c3));
  for(const side of [-1,1])walls.push(I(x,base+h*.5,z+side*(d*.5-.13),w,h,.26,0xcac9be));
  walls.push(I(x,base+.075,z,w,.15,d,0xb8b9af));
  roof.push(I(x+.65,base+3.69,z,w+1.5,.36,d+.7,0x626e70),I(front+.70,base+3.23,z,1.57,.14,d+.28,0xbac0b9));
  awnings.push(I(front+1.42,base+3.47,z,.20,.56,d+.48,0xb6b9b0));
  paint.push(I(front+1.54,base+3.66,z,.025,.11,d+.40,0x287a5a),I(front+1.54,base+3.34,z,.025,.11,d+.40,0xb77f40));
  for(let j=0;j<=8;j++){
    const zz=z-d*.5+j*d/8;frames.push(I(front+.01,base+1.68,zz,.07,2.77,.075,0x527071));
    if(j<8){const k=zz+d/16;glass.push(I(front+.025,base+1.68,k,d/8-.12,2.54,1,0xe6efe8,Math.PI/2));
      frames.push(I(front+.015,base+.35,k,.075,.05,d/8-.08,0x536663),I(front+.015,base+2.99,k,.075,.05,d/8-.08,0x536663));}
  }
  // Counter, refrigerated drink bank and shelf aisles in warm internal spill.
  counters.push(I(front-2.4,base+.74,z-5.8,1.4,1.44,2.7,0x7d8b82),I(front-2.4,base+1.49,z-5.8,1.50,.075,2.82,0xbcb9a9));
  stock.push(I(front-2.25,base+1.71,z-5.8,.46,.31,.40,0x353c3e));
  for(let j=0;j<4;j++)for(let k=0;k<3;k++)shelves.push(I(x-1.6+j*.94,base+.60+k*.54,z+1.8,.79,.055,7.2,0xaab4ab));
  for(let j=0;j<4;j++)for(let k=0;k<3;k++)for(let i=0;i<18;i++)stock.push(I(x-1.6+j*.94,base+.72+k*.54,z-1.5+i*.38,.24,.14+r()*.15,.22,[0x9d7763,0x8eaa8f,0xceb98a,0x93aeb3,0xd5cfbc][Math.floor(r()*5)]));
  for(let j=0;j<7;j++){
    shelves.push(I(x-w*.5+.62,base+1.10,z-7.5+j*2.35,.96,2.04,2.08,0x677a7c));
    frames.push(I(x-w*.5+1.105,base+1.09,z-7.5+j*2.35,.06,1.96,2.06,0x94a9a7));
  }
  for(let i=0;i<4;i++){bright.push(I(x+.2,base+3.28,z-6.2+i*4.1,5.75,.055,.18,0xf1edcf));}
  for(let j=0;j<5;j++){
    const zz=z-6.4+j*3.1;
    paint.push(I(-21.7,base+.091,zz-1.40,5.1,.015,.07,0xd1d5ca),I(-21.7,base+.091,zz+1.40,5.1,.015,.07,0xd1d5ca));
    stopBlocks.push(I(-24.2,base+.20,zz,.21,.18,1.85,0xb1b5b0));
  }
  // Compact service van, quiet vending machines and bicycle shelter in the lot.
  const vx=-21.8,vz=z+5.9;
  van.push(I(vx,base+.78,vz,1.91,.92,4.35,0xc6cdc8,Math.PI/2),I(vx-.43,base+1.41,vz,1.78,.74,3.35,0xbfd2d0,Math.PI/2));
  vanGlass.push(I(vx+1.36,base+1.38,vz,.05,.54,1.66,0x2d3e47));
  vanGlass.push(I(vx+1.0,base+1.42,vz+.86,.57,.53,.04,0x2f4249),I(vx+1.0,base+1.42,vz-.86,.57,.53,.04,0x2f4249));
  for(const e of [-1,1])for(const side of [-1,1])rubber.push({...I(vx+e*1.35,base+.35,vz+side*.83,.68,.26,.68,0x1d2426),rx:Math.PI/2});
  for(const vz0 of [z+7.0,z+8.1])vending.push(I(front+.9,base+.93,vz0,.68,1.86,.94,0xced8d2));
  panels(scene,'market lot foundation',M(0xffffff,.93),foundations,box,true);
  panels(scene,'market worn forecourt',M(0xffffff,.88,0,{map:floorTexture(91,'#737978')}),slabs,box,true);
  panels(scene,'market concrete shell and tile',M(0xffffff,.86,0,{map:floorTexture(82,'#a9aaa1',32)}),walls,box,true);
  panels(scene,'market flat roof and canopy',M(0xffffff,.75,.19),roof,box,true);panels(scene,'market cream sign fascia',M(0xffffff,.68),awnings);panels(scene,'market lane paint and enamel band',M(0xffffff,.68,0,{emissive:0x303a2c,emissiveIntensity:.10}),paint);
  panels(scene,'market mullions and cooler frames',M(0xffffff,.48,.31),frames);
  panels(scene,'market display shelves',M(0xffffff,.70,.08),shelves);panels(scene,'market actual products',M(0xffffff,.69,0,{emissive:0x857a66,emissiveIntensity:.13}),stock);panels(scene,'market cashier counter',M(0xffffff,.71,.05),counters);
  panels(scene,'market fluorescent ceiling tubes',new T.MeshBasicMaterial({color:new T.Color(2.4,2.3,1.95)}),bright);
  panels(scene,'market neon canopy cores',new T.MeshBasicMaterial({color:new T.Color(3.1,3.1,3.1)}),[I(front+1.548,base+3.68,z,.030,.043,d+.28,0x68ffbe),I(front+1.548,base+3.31,z,.030,.036,d+.24,0xffb05e)]);
  panels(scene,'market actual glass surface',new T.MeshPhysicalMaterial({color:0xbacbcd,roughness:.27,metalness:.015,transparent:true,opacity:.115,depthWrite:false,side:T.DoubleSide}),glass,new T.PlaneGeometry());
  panels(scene,'market parking wheel stops',M(0xffffff,.90),stopBlocks);panels(scene,'market delivery van',M(0xffffff,.31,.16),van,round);panels(scene,'market van windows',M(0xffffff,.23,.15),vanGlass);panels(scene,'market van tyres',M(0xffffff,.88),rubber,cyl);
  panels(scene,'market vending cabinet',M(0xffffff,.60,.09),vending,round);
  for(const vz0 of [z+7.0,z+8.1])sign(scene,'market detailed vending front',V(front+1.251,base+.93,vz0),.91,1.79,Math.PI/2,vendingFace(Math.floor(vz0*-1)),.43);
  const logo=signTexture('湾岸マート','WANGAN MART  •  24H','#d9dcce','#28684e','#d28646',768,160);
  sign(scene,'market original fascia',V(front+1.545,base+3.48,z),10.6,.57,Math.PI/2,logo,.55);
  const mast=V(-17.7,base+3.65,z-10.5);panels(scene,'market pylon support',M(0x899490,.60,.21),[I(mast.x,base+1.83,mast.z,.18,3.66,.18,0xffffff)],cyl);
  panels(scene,'market pylon sign box',M(0x61706c,.66,.08),[I(mast.x,mast.y,mast.z,.20,.98,1.83,0xffffff)]);
  sign(scene,'market pylon sign',V(mast.x+.112,mast.y,mast.z),1.79,.96,Math.PI/2,signTexture('24h','MARKET','#113a37','#f1f8d9','#73fbd1',256,160),.44);
  lampHalo(scene,V(mast.x+.155,mast.y,mast.z),0x6fffcb,1.6,.16);
  flood(scene,'market forecourt lamp',V(front+.62,base+3.16,z-5.0),V(front+5,base,z-5),0xffe6c6,78,17);
  flood(scene,'market display spill',V(front-1.75,base+3.12,z+3.0),V(front-4,base+.35,z+3),0xe2ebdd,115,13);
}
function station(scene,lot){
  const base=-.14,x=-30.7,z=-29.0,steps=[],rails=[],posts=[],posts2=[],roof=[],wall=[],glass=[],bright=[],tile=[],platform=[];
  const top=7.65,n=34,run=11.8,dz=run/n,width=2.64,rise=(top-base)/n;
  // Existing rail viaduct sits at z≈-44, outside the shop lots. Stair tops
  // connect to a real metal landing on its north side without crossing road.
  for(let i=0;i<n;i++){
    const zz=z-i*dz,y=base+(i+1)*rise;
    steps.push(I(x,(base+y)*.5,zz,width,y-base,dz+.018,0xa6a7a0));
    tile.push(I(x,y+.008,zz,width-.06,.017,.07,0xcbb27a));
    if(i%4===0||i===n-1)for(const side of [-1,1])posts.push(I(x+side*1.27,y+.53,zz,.065,1.06,.065,0x8e9c9b));
  }
  for(const side of [-1,1]){
    rails.push(B(V(x+side*1.28,base+1.08,z),V(x+side*1.28,top+1.06,z-run),.075,.075,0xb6c4c0));
    rails.push(B(V(x+side*1.28,base+.53,z),V(x+side*1.28,top+.53,z-run),.055,.055,0x96a6a4));
  }
  platform.push(I(x,top-.14,z-run-1.0,4.25,.28,2.8,0x7a8786));
  platform.push(I(x+3.0,top-.12,z-run-.85,5.9,.26,1.80,0x8d9996));
  for(let i=0;i<8;i++){const px=x-1.95+i*1.08;posts2.push(I(px,top+.54,z-run-2.105,.075,1.08,.075,0x899a98));}
  rails.push(B(V(x-1.95,top+1.03,z-run-2.1),V(x+5.85,top+1.03,z-run-2.1),.072,.072,0xa8b5b2));
  // Under-stair columns and entrance crossing canopy.
  for(let i=0;i<3;i++){const zz=z-3.1-i*3.15,y=base+(3.1+i*3.15)/run*(top-base);posts2.push(I(x-1.1,(base+y)*.5,zz,.27,y-base,.27,0x7a8988),I(x+1.1,(base+y)*.5,zz,.27,y-base,.27,0x7a8988));}
  const bx=-34.9,bz=-28.2;
  wall.push(I(bx-3.0,base+1.5,bz,.19,3.0,5.8,0xc9cebf));for(const side of [-1,1])wall.push(I(bx,base+1.50,bz+side*2.85,6.0,3.0,.18,0xbec5ba));
  roof.push(I(bx+.25,base+3.19,bz,6.6,.30,6.2,0x46635c),I(x+.1,base+2.92,z+1.1,3.64,.20,3.6,0x758785));
  bright.push(I(bx+.1,base+2.94,bz,4.7,.07,.17,0xf1eed3),I(x,base+2.75,z+1.1,2.40,.05,.14,0xe6efd9));
  for(const side of [-1,1])posts2.push(I(x+side*1.63,base+1.38,z+2.4,.15,2.76,.15,0x91a19e));
  glass.push(I(bx+2.98,base+1.45,bz-1.55,1.65,2.53,1,0x9db4b7,Math.PI/2),I(bx+2.98,base+1.45,bz+1.55,1.65,2.53,1,0x9db4b7,Math.PI/2));
  // Photoreal-like tiny tile pattern on actual stair geometry, not painted lines.
  panels(scene,'station forecourt',M(0xffffff,.94,0,{map:floorTexture(21,'#8c9290',32)}),[I(lot.x,(GRADE+base)*.5,lot.z,lot.w,base-GRADE,lot.d,0xffffff)],box,true);
  panels(scene,'station stair flights',M(0xffffff,.88,0,{map:floorTexture(31,'#b3b4ad',40)}),steps,box,true);
  panels(scene,'station tactile step edges',M(0xffffff,.92),tile);panels(scene,'station railings',M(0xffffff,.57,.36),rails,cyl);panels(scene,'station handrail uprights',M(0xffffff,.58,.24),posts,cyl);panels(scene,'station support steel and columns',M(0xffffff,.64,.19),posts2);
  panels(scene,'station elevated platform',M(0xffffff,.88),platform,box,true);panels(scene,'station kiosk walls',M(0xffffff,.86),wall);panels(scene,'station sheltered entrance',M(0xffffff,.70,.10),roof);panels(scene,'station roof lights',new T.MeshBasicMaterial({color:new T.Color(2.0,1.88,1.60)}),bright);
  panels(scene,'station window glazing',new T.MeshPhysicalMaterial({color:0xc2d0cd,roughness:.30,transparent:true,opacity:.24,depthWrite:false,side:T.DoubleSide}),glass,new T.PlaneGeometry());
  sign(scene,'station Japanese entrance',V(bx+3.05,base+2.76,bz),5.45,.49,Math.PI/2,signTexture('湾岸駅','WANGAN STATION','#28544e','#f2eee0','#8baa90',640,140),.32);
  sign(scene,'station timetable',V(x+1.45,base+1.68,z+2.4),.85,1.24,Math.PI/2,signTexture('時刻表','LOCAL TRAINS','#325767','#f1f0df','#b9ac75',192,320),.12);
  flood(scene,'station platform spill',V(x+.4,top+1.58,z-run-.35),V(x,top,z-run),0xd8eadb,35,12,false);
  flood(scene,'station stair light',V(x,base+2.72,z+1.3),V(x+2,base,z+2),0xffe2b1,35,12);
}
function terminal(scene,lot){
  const base=GRADE+.17,gateX=190,z=-34,r=randomStream(764),structure=[],posts=[],mark=[],glass=[],light=[],meshFence=[],truck=[],trailer=[],metal=[],rubber=[],bollards=[],pipes=[],bumps=[];
  const platform=I(lot.x,base-.12,lot.z,lot.w,.24,lot.d,0xb0b4b1);
  // Checkpoint canopy and booth beside the industrial apron. Player road is
  // more than 10m away; barrier arms are decorative and never enter it.
  structure.push(I(gateX,base+4.0,z,9.3,.33,7.0,0x7a8986),I(gateX,base+1.26,z+2.73,2.9,2.52,2.8,0xc4c7ba));
  structure.push(I(gateX,base+2.65,z+2.73,3.1,.24,3.0,0x5e7375));
  for(const side of [-1,1])for(const dz of [-3.1,3.1])posts.push(I(gateX+side*4.22,base+1.91,z+dz,.26,3.82,.26,0xa4b1ad));
  for(let i=0;i<4;i++)light.push(I(gateX-3.0+i*2.0,base+3.81,z,.58,.085,1.42,0xd6e8df));
  glass.push(I(gateX,base+1.75,z+1.31,2.45,.86,1,0xaebec3,Math.PI));glass.push(I(gateX+1.46,base+1.75,z+2.70,2.30,.86,1,0xaebec3,Math.PI/2));
  for(const side of [-1,1]){
    mark.push(I(gateX+side*1.33,base+.015,z-5.8,12,.02,.08,0xbfc6bf));
    const px=gateX-2.2,pz=z+side*1.6;
    bollards.push(I(px,base+.62,pz,.28,1.24,.28,0xe0b14f));
    metal.push(I(px,base+1.17,pz+side*1.18,.12,.10,2.45,0xdcddd0));
    for(let j=0;j<5;j++)mark.push(I(px-.065,base+1.17,pz+side*(.29+j*.48),.035,.10,.20,0xb64c3c));
  }
  // Freight tractor/trailer parked in the terminal, with corrugated body,
  // wheel hubs and under-run rails. Distinct industrial rather than sedan shapes.
  const tx=198.3,tz=z-7.0;
  truck.push(I(tx,base+1.22,tz+4.5,2.55,1.87,2.8,0xa7beb8),I(tx,base+2.1,tz+4.35,2.45,.68,2.6,0xb6c4bc));
  glass.push(I(tx,base+1.74,tz+5.92,2.12,.73,1,0x344c56,0));
  trailer.push(I(tx,base+2.05,tz-1.3,2.55,2.65,9.4,0x657980));
  for(let i=0;i<28;i++)for(const side of [-1,1])metal.push(I(tx+side*1.29,base+2.08,tz-5.78+i*.33,.045,2.48,.055,0x9aa9a5));
  for(const axle of [4.1,2.45,-3.65,-4.88])for(const side of [-1,1]){
    rubber.push({...I(tx+side*1.18,base+.49,tz+axle,.96,.32,.96,0x202527),rz:Math.PI/2});
    metal.push({...I(tx+side*1.37,base+.49,tz+axle,.55,.055,.55,0x818c8e),rz:Math.PI/2});
  }
  for(const side of [-1,1])metal.push(I(tx+side*1.24,base+.72,tz-1.3,.12,.31,8.5,0xa8b2ac));
  // Service yard perimeter security fence. Each mesh panel spans only its
  // reserved yard boundary; no wire crosses a playable lane.
  const x0=lot.x-lot.w*.5+.55,x1=lot.x+lot.w*.5-.55,z0=lot.z-lot.d*.5+.55,z1=lot.z+lot.d*.5-.55;
  for(const [xA,zA,xB,zB] of [[x0,z0,x1,z0],[x1,z0,x1,z1],[x1,z1,x0,z1]]){
    const length=Math.hypot(xB-xA,zB-zA),segments=Math.ceil(length/2.5),vx=(xB-xA)/segments,vz=(zB-zA)/segments;
    for(let i=0;i<=segments;i++)posts.push(I(xA+i*vx,base+.98,zA+i*vz,.075,1.96,.075,0x8e9d99));
    for(let i=0;i<segments;i++){
      const ax=xA+i*vx,az=zA+i*vz,bx=ax+vx,bz=az+vz;
      for(const yy of [.10,1.90])meshFence.push(B(V(ax,base+yy,az),V(bx,base+yy,bz),.035,.035,0x82948f));
      for(let j=1;j<10;j++){const f=j/10;meshFence.push(B(V(ax+vx*f,base+.13,az+vz*f),V(ax+vx*f,base+1.87,az+vz*f),.021,.021,0x778c87));}
      for(let j=1;j<8;j++){const h=base+.12+j*.23;meshFence.push(B(V(ax,h,az),V(bx,h,bz),.019,.019,0x778c87));}
    }
  }
  panels(scene,'terminal concrete weighbridge',M(0xffffff,.95,0,{map:floorTexture(32,'#848a87',40)}),[platform],box,true);
  panels(scene,'terminal checkpoint booth and canopy',M(0xffffff,.80,.08),structure,box,true);panels(scene,'terminal columns and fence posts',M(0xffffff,.62,.22),posts,cyl);panels(scene,'terminal steel mesh perimeter',M(0xffffff,.68,.31),meshFence,cyl);
  panels(scene,'terminal barrier equipment and trailer corrugation',M(0xffffff,.62,.24),metal);panels(scene,'terminal amber bollards',M(0xffffff,.64,.12),bollards,cyl);panels(scene,'terminal marking and barrier bands',M(0xffffff,.77),mark);
  panels(scene,'terminal truck tractor',M(0xffffff,.40,.16),truck,round);panels(scene,'terminal trailer body',M(0xffffff,.74,.19),trailer,round);panels(scene,'terminal truck tyres',M(0xffffff,.88),rubber,cyl);
  panels(scene,'terminal window glazing',M(0xffffff,.24,.08,{side:T.DoubleSide}),glass,new T.PlaneGeometry());panels(scene,'terminal shielded fluorescent lights',new T.MeshBasicMaterial({color:new T.Color(2.1,2.16,1.86)}),light);
  sign(scene,'terminal original port gate',V(gateX-4.72,base+4.05,z),6.6,.58,-Math.PI/2,signTexture('東京港','TOKYO PORT  /  LOGISTICS','#20554e','#ecede1','#b4c29f',768,160),.24);
  sign(scene,'terminal speed instructions',V(gateX-3.0,base+1.31,z-3.1),.84,.98,-Math.PI/2,signTexture('徐行','SLOW  /  20','#d6d5bd','#263334','#bc9346',192,240),.11);
  flood(scene,'terminal canopy work light',V(gateX-2.1,base+3.75,z),V(gateX-4,base,z),0xd9e6d9,75,20);
}
export function addWanganLandmarks(scene,samples){
  for(const lot of LOTS){if(!wanganLandmarkClear(samples,lot))continue;
    if(lot.id==='market')market(scene,lot);else if(lot.id==='station')station(scene,lot);else terminal(scene,lot);
  }
}
