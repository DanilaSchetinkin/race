import {canvasAtlas,atlasUV} from "./textureAtlas.js";
import {cullStaticInstances} from "./staticVisibility.js";
import * as T from "three";
import { randomStream } from "./random.js";
import { tougeCloudTexture } from "./lightAtmosphere.js";
import { registerUrbanMotion } from "./urbanMotion.js";

const UP=new T.Vector3(0,1,0);
function makeBatch(scene,geo,mat,name,cast=false){
  const pos=[],tints=[],obj=new T.Object3D();
  function add(x,y,z,w,h,d,yaw=0,tint=0xffffff){
    obj.position.set(x,y,z);obj.scale.set(w,h,d);
    if(typeof yaw==="number")obj.rotation.set(0,yaw,0);
    else obj.quaternion.copy(yaw);
    obj.updateMatrix();pos.push(obj.matrix.clone());tints.push(new T.Color(tint));
  }
  function link(a,b,r,tint=0xffffff){
    const d=b.clone().sub(a),c=a.clone().lerp(b,.5);
    add(c.x,c.y,c.z,r,d.length(),r,new T.Quaternion().setFromUnitVectors(UP,d.normalize()),tint);
  }
  function flush(animated=false){
    if(!pos.length){geo.dispose();mat.dispose();return;}
    const mesh=new T.InstancedMesh(geo,mat,pos.length);
    pos.forEach((v,i)=>{mesh.setMatrixAt(i,v);mesh.setColorAt(i,tints[i]);});
    mesh.computeBoundingSphere();mesh.receiveShadow=cast;mesh.castShadow=cast;mesh.name=name;scene.add(mesh);
    if(!animated)cullStaticInstances(scene,mesh);
    return mesh;
  }
  return {add,link,flush};
}

const styles=[
  {name:"apartments",floors:7,columns:5,wall:0,base:[61,63,62],occupancy:.19,windows:.66,balconies:true},
  {name:"small office",floors:10,columns:6,wall:1,base:[37,46,54],occupancy:.17,windows:.86,balconies:false},
  {name:"older commercial",floors:6,columns:4,wall:2,base:[69,65,58],occupancy:.22,windows:.60,balconies:false},
  {name:"residential tower",floors:16,columns:6,wall:0,base:[53,57,59],occupancy:.19,windows:.70,balconies:true},
  {name:"glass tower",floors:22,columns:8,wall:1,base:[27,37,48],occupancy:.20,windows:.88,balconies:false},
  {name:"slender highrise",floors:28,columns:7,wall:1,base:[30,38,47],occupancy:.14,windows:.82,balconies:false},
];
function rgb(a,k=1){
  return "rgb("+a.map(v=>Math.max(0,Math.min(255,Math.round(v*k)))).join(",")+")";
}
function facadeMap(style,seed){
  const rand=randomStream(seed),c=document.createElement("canvas");
  c.width=512;c.height=1024;const g=c.getContext("2d"),w=c.width,h=c.height;
  const F=style.floors,C=style.columns,fh=(h-24)/F,cw=w/C;
  g.fillStyle=rgb(style.base);g.fillRect(0,0,w,h);
  // A subtle full-height gradient, stone panel color variation and drip
  // streaks give the dark surfaces a material rather than flat black fill.
  for(let f=0;f<F;f++){
    const y=12+f*fh;
    for(let j=0;j<C;j++){
      const x=j*cw;
      g.fillStyle=rgb(style.base,.76+rand()*.28);
      g.fillRect(x,y,cw+.5,fh+.5);
      g.fillStyle=rgb(style.base,1.12);g.fillRect(x,y,cw,1.5);
      g.fillStyle=rgb(style.base,.55);g.fillRect(x,y+fh-2,cw,2);
    }
  }
  // Light variation correlates within occupied suites, while most floors
  // and many neighboring rooms remain genuinely dark late at night.
  const cream=[219,201,158],cool=[147,179,187],warm=[211,170,113],off=[171,181,173],white=[206,220,210];
  for(let row=0;row<F;row++){
    const y=12+row*fh, empty=rand()<.22;
    const occupied=empty?.026:style.occupancy*(.5+rand()*1.25);
    for(let j=0;j<C;j++){
      const x=j*cw,gap=cw*(1-style.windows)*.5;
      const wy=y+fh*.17,ww=cw-gap*2,wh=fh*.59;
      g.fillStyle=rgb(style.base,.54);g.fillRect(x+gap-2,wy-2,ww+4,wh+5);
      g.fillStyle=rgb(style.base,1.12);g.fillRect(x+gap-2,wy+wh+2,ww+4,2);
      const nPanes=style.wall===1?2:style.balconies?3:2, paneW=ww/nPanes;
      const on=rand()<occupied;
      const color=rand()<.42?cream:rand()<.36?cool:rand()<.55?off:warm;
      for(let pane=0;pane<nPanes;pane++){
        const px=x+gap+pane*paneW;
        const lit=on&&(pane===0||rand()>.20);
        const interiorColor=lit?color:style.wall===1?[24,36,45]:[27,33,35];
        const shade=lit?.54+rand()*.40:.62+rand()*.30;
        const grad=g.createLinearGradient(px,wy,px,wy+wh);
        grad.addColorStop(0,rgb(interiorColor,shade*(lit?1.12:.9)));
        grad.addColorStop(.24,rgb(interiorColor,shade));
        grad.addColorStop(1,rgb(interiorColor,shade*(lit?.47:.79)));
        g.fillStyle=grad;g.fillRect(px+1,wy,paneW-2,wh);
        if(lit){
          // Fluorescent room ceiling strip, dark desk/plant silhouette and
          // individual patterned blinds (visible as irregularities from far).
          if(rand()<.55){
            g.fillStyle=rgb(white,.72);g.fillRect(px+paneW*.17,wy+wh*.075,paneW*.48,Math.max(1.0,wh*.042));
          }
          if(rand()<.36){
            const cw2=paneW*(.27+rand()*.36);g.fillStyle=rgb(color,.42);
            g.fillRect(px+1,wy,cw2,wh);for(let n=0;n<5;n++){g.fillStyle=rgb(color,.47);g.fillRect(px+2+n*cw2/5,wy,cw2/12,wh);}
          }
          if(rand()<.74){
            g.fillStyle=rgb(color,.31);g.fillRect(px+paneW*.13,wy+wh*.72,paneW*.62,wh*.28);
            if(rand()<.35){g.fillRect(px+paneW*.54,wy+wh*.57,paneW*.16,wh*.3);}
          }
        }else{
          g.fillStyle=rgb(style.base,.50);g.fillRect(px+paneW*.56,wy,paneW*.4,wh*.94);
          g.fillStyle=rgb(style.base,.47);g.fillRect(px+3,wy+wh*.88,paneW-6,wh*.09);
        }
        g.fillStyle=rgb(style.base,.39);g.fillRect(px,wy,2,wh);
      }
      if(style.balconies){
        const by=wy+wh*.70;g.fillStyle=rgb(style.base,.49);g.fillRect(x+gap-4,by,ww+8,wh*.30);
        g.fillStyle=rgb(style.base,1.05);g.fillRect(x+gap-4,by-1,ww+8,2);
        for(let v=1;v<6;v++){g.fillStyle=rgb(style.base,.80);g.fillRect(x+gap+ww*v/6,by,1.4,wh*.30);}
        g.fillStyle=rgb(style.base,.69);g.fillRect(x,wy+wh+2,cw,fh*.14);
        g.fillStyle=rgb(style.base,1.16);g.fillRect(x,wy+wh+2,cw,2);
        if(rand()<.57){
          g.fillStyle=rgb(style.base,1.19);g.fillRect(x+gap-1,by-8,cw*.14,11);g.fillStyle="#262d30";g.fillRect(x+gap+2,by-6,cw*.1,6);
        }
      }else if(style.wall===1){
        g.fillStyle=rgb(style.base,.56);g.fillRect(x,wy,cw*(1-style.windows)*.33,fh*.79);
        g.fillStyle=rgb(style.base,1.14);g.fillRect(x+cw-3,y,2,fh);
      }
    }
  }
  // Different commercial podiums under low office and apartment buildings.
  const bottom=h-12-fh;
  g.fillStyle=rgb(style.base,.6);g.fillRect(0,bottom,w,fh+12);
  for(let j=0;j<C;j++){
    const x=j*cw+cw*.08,y=bottom+fh*.25,ww=cw*.83,hh=fh*.62;
    const on=rand()<.28;
    const grad=g.createLinearGradient(x,y,x,y+hh);
    grad.addColorStop(0,on?"#a79672":"#28333a");
    grad.addColorStop(.4,on?"#6a6654":"#1d292f");
    grad.addColorStop(1,on?"#343f3b":"#172228");
    g.fillStyle=grad;g.fillRect(x,y,ww,hh);
    g.strokeStyle="#20282a";g.lineWidth=2;g.strokeRect(x,y,ww,hh);
    g.beginPath();g.moveTo(x+ww*.5,y);g.lineTo(x+ww*.5,y+hh);g.stroke();
    if(on){g.fillStyle="#c8c0a3";g.fillRect(x,bottom+3,ww,fh*.18);g.fillStyle="#555b51";g.font="bold "+Math.floor(fh*.115)+"px Arial";g.textAlign="center";g.fillText(["CAFE","P","SHOP","24H","OFFICE"][j%5],x+ww*.5,bottom+fh*.145,ww-8);}
  }
  for(let i=0;i<3200;i++){
    const x=rand()*w,y=rand()*h;
    g.fillStyle=rand()<.65?"#09111613":"#9fa9a90b";g.fillRect(x,y,1+rand()*2.2,1+rand()*12);
  }
  return c;
}

function distantRidge(scene){
  // Low layered land silhouettes far beyond the buildings. Only the small
  // gaps between the outskirts reveal the dark Kanto horizon.
  const positions=[],indices=[],colors=[],n=180;
  const rand=randomStream(87);
  for(let i=0;i<=n;i++){
    const a=i/n*Math.PI*2;
    const r=780+34*Math.sin(a*7)+17*Math.cos(a*11);
    const h=12+9*Math.sin(a*5+.6)+7*Math.cos(a*12)+rand()*5;
    positions.push(Math.sin(a)*r,-18,Math.cos(a)*r,Math.sin(a)*r,h,Math.cos(a)*r);
    const c=new T.Color(0x263344).multiplyScalar(.70+.14*Math.sin(a*3));
    colors.push(c.r*.62,c.g*.62,c.b*.62,c.r,c.g,c.b);
    if(i<n){const j=i*2;indices.push(j,j+2,j+1,j+1,j+2,j+3);}
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));geo.setIndex(indices);geo.computeVertexNormals();
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,fog:false,side:T.DoubleSide}));
  mesh.name="Mountain range";scene.add(mesh);
}
function communicationsTower(scene,cx,cz){
  // Fictional orange/ivory communications lattice, recognizable in a
  // Japanese city silhouette but not a replica of a real landmark.
  const lattice=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({fog:false}),"Broadcast tower");
  const segments=12;
  const pos=(i,j)=>{
    const t=i/segments,radius=1.5+12.0*Math.pow(1-t,2.4),angle=j*Math.PI/2+.24;
    return new T.Vector3(cx+Math.sin(angle)*radius,2+i*7.9,cz+Math.cos(angle)*radius);
  };
  for(let i=0;i<segments;i++){
    const col=i%4<2?0xa35a40:0xbdb9aa;
    for(let j=0;j<4;j++){
      lattice.link(pos(i,j),pos(i+1,j),.42,col);
      lattice.link(pos(i,j),pos(i,j+1),.18,col);
      lattice.link(pos(i,j),pos(i+1,j+1),.23,col);
      lattice.link(pos(i,j+1),pos(i+1,j),.18,col);
    }
    if(i===7||i===10){
      const size=i===7?13.5:8.3;
      lattice.add(cx,2+i*7.9,cz,size,1.9,size,0,0x73706c);
      lattice.add(cx,2+i*7.9+.9,cz,size+.4,.25,size+.4,0,0xb6ab8e);
      lattice.add(cx,2+i*7.9-.5,cz,size*.90,.44,size*.90,0,0xbba36d);
    }
  }
  lattice.link(new T.Vector3(cx,96,cz),new T.Vector3(cx,119,cz),.53,0xab9b84);
  lattice.link(new T.Vector3(cx,109,cz),new T.Vector3(cx,123,cz),.24,0xd3c0a3);
  lattice.flush();
  const beacon=new T.Mesh(new T.SphereGeometry(.40,8,6),new T.MeshBasicMaterial({color:0xb04b32,fog:false}));beacon.position.set(cx,123.4,cz);scene.add(beacon);
  registerUrbanMotion(scene,beacon,t=>{
    const pulse=Math.exp(-Math.pow(((t*.64)%1-.20)/.11,2));
    beacon.material.color.setRGB(.28+1.01*pulse,.03+.09*pulse,.025+.055*pulse);
  });
}
function atmosphere(scene){
  // Use the exact same overcast sky artwork as the highway and forest.
  // This map is 3D city-specific, not the shared striped-box urban skyline.
  const geo=new T.SphereGeometry(1450,128,64);geo.scale(-1,1,1);
  const sky=new T.Mesh(geo,new T.MeshBasicMaterial({map:tougeCloudTexture(true),fog:false,depthWrite:false,toneMapped:false}));
  sky.rotation.y=Math.PI/2;sky.frustumCulled=false;sky.renderOrder=100; // Let opaque scenery reject covered sky pixels.
  sky.onBeforeRender=(_,__,cam)=>{sky.position.copy(cam.position);sky.updateMatrixWorld();};
  sky.name="parking urban overcast sky";scene.add(sky);
}
function profile(points,depth,bevel=.10){
  const shape=new T.Shape();points.forEach(([x,y],i)=>i?shape.lineTo(x,y):shape.moveTo(x,y));shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:bevel>0,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,steps:1});
  g.translate(0,0,-depth*.5);g.computeVertexNormals();return g;
}
function addStreetVehicles(scene){
  // Low-poly original parked vehicle art is used only beyond the garage's
  // physical barriers. Near visitor-deck cars get wells, roof/door pillars,
  // mirrors, trims, lamps and plates; distant cars share the same batches.
  const body=makeBatch(scene,profile([[-2.08,.41],[-2.02,.76],[-1.40,.89],[-1.04,.98],[1.67,.92],[2.0,.70],[2.07,.42],
    [1.65,.42],[1.58,.565],[1.39,.675],[1.20,.69],[1.02,.56],[.95,.42],[-.94,.42],
    [-1.03,.56],[-1.20,.68],[-1.39,.68],[-1.57,.56],[-1.64,.42]],1.61,.045),
    new T.MeshStandardMaterial({roughness:.43,metalness:.45}),"exterior parked vehicle bodies");
  const cab=makeBatch(scene,profile([[-1.22,.91],[-.65,1.42],[.73,1.40],[1.35,.91]],1.37,.055),new T.MeshStandardMaterial({color:0x354956,roughness:.28,metalness:.68}),"exterior parked vehicle glazing");
  const wheel=makeBatch(scene,new T.CylinderGeometry(.32,.32,.21,14),new T.MeshStandardMaterial({color:0x202426,roughness:.93}),"exterior vehicle tires");
  const hub=makeBatch(scene,new T.CylinderGeometry(.18,.18,.024,12),new T.MeshStandardMaterial({color:0x7d8485,roughness:.55,metalness:.6}),"exterior vehicle rims");
  const lamps=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.38}),"exterior vehicle lamps");
  const trim=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x343b3c,roughness:.72}),"exterior vehicle trim");
  const details=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.47,metalness:.27}),"parked vehicle roof panels and handles");
  const rand=randomStream(852);
  const colors=[0xd1d4d0,0x758087,0x525f65,0xa1a3a0,0x3e4b54,0x8c4a43];
  function car(x,y,z,s,side){
    const col=colors[Math.floor(rand()*colors.length)];
    body.add(x,y,z,s,s,s,0,col);cab.add(x,y,z,s,s,s);
    for(const wx of [-1.25,1.25])for(const wz of [-.89,.89]){
      const rotor=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI*.5);
      wheel.add(x+wx*s,y+.34*s,z+wz*s,s,s,s,rotor);
      hub.add(x+wx*s,y+.34*s,z+(wz+Math.sign(wz)*.11)*s,s,s,s,rotor);
    }
    details.add(x+.035*s,y+1.414*s,z,1.39*s,.085*s,1.39*s,0,col);
    for(const z2 of [-.61,.61]){
      lamps.add(x+2.01*s,y+.70*s,z+z2*s,.10,.14,.31,0,0xc0ccd0);
      lamps.add(x-2.08*s,y+.69*s,z+z2*s,.10,.13,.29,0,0x933b32);
    }
    for(const d of [-1,1]){
      const zside=z+d*.72*s;
      trim.add(x+.03*s,y+1.17*s,zside,.072*s,.49*s,.043*s);
      trim.link(new T.Vector3(x-1.08*s,y+.98*s,zside),new T.Vector3(x-.65*s,y+1.405*s,zside),.065*s,0x535e5f);
      trim.link(new T.Vector3(x+1.20*s,y+.98*s,zside),new T.Vector3(x+.73*s,y+1.405*s,zside),.065*s,0x535e5f);
      trim.add(x,y+.51*s,z+d*.83*s,3.8*s,.11,.08);
      for(const wx of [-.45,.64])details.add(x+wx*s,y+.91*s,z+d*.84*s,.22*s,.032*s,.045*s,0,col);
      details.add(x+.83*s,y+1.05*s,z+d*.92*s,.23*s,.13*s,.21*s,0,col);
    }
    trim.add(x+2.05*s,y+.57*s,z,.06*s,.18*s,.72*s);
    trim.add(x-2.08*s,y+.47*s,z,.08*s,.10*s,1.28*s);
    details.add(x+2.11*s,y+.60*s,z,.025*s,.13*s,.33*s,0,0xd5d9cd);
    details.add(x-2.13*s,y+.67*s,z,.025*s,.13*s,.33*s,0,0xd5d9cd);
  }
  for(const side of [-1,1])for(let i=0;i<17;i++){
    if(rand()<.37)continue;
    car(-107+i*13.0+rand()*2,-.25,side*(70.6+(rand()-.5)*.24),.84+rand()*.13,side);
  }
  // Existing concrete wall remains intact and physically blocks players
  // from these adjacent visitor/service terraces. Cars are not gameplay
  // obstacles and no new collision geometry is introduced.
  const slab=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x848885,roughness:.90}),"adjacent visitor parking decks",true);
  const supports=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0x616d6e,roughness:.68,metalness:.27}),"visitor deck guardrails and support posts");
  const paint=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({color:0xbbc5c0,roughness:.8}),"painted staff parking bays");
  for(const [x,y,side] of [[4,0,-1],[-22,6,1],[4,12,-1]]){
    const z=side*50.1;
    slab.add(x,y-.18,z,33,.36,7.0);
    for(let i=0;i<5;i++){
      const xx=x-13.2+i*6.6;
      paint.add(xx,y+.008,z, .10,.009,5.75);
      if(i<4)car(xx+3.3,y,z,.92+rand()*.15,side);
      supports.add(xx,y+.56,z+side*3.35,.095,1.12,.095);
      if(y>0)slab.add(xx,y*.5-.25,z+side*2.9,.45,y-.12,.45);
    }
    for(const h of [.46,1.02])supports.add(x,y+h,z+side*3.43,33,.075,.09);
    for(const d of [-1,1])for(const h of [.46,1.02])supports.add(x+d*16.52,y+h,z,.09,.075,6.8);
    paint.add(x,y+.008,z-side*2.9,32.6,.01,.095);
  }
  for(const b of [body,cab,wheel,hub,lamps,trim,details,slab,supports,paint])b.flush();
}
// Exterior district lanes only. The garage's existing wall remains between
// the player and moving life. Four modest-density cars reuse compact shared
// geometry; all are decoration, never physical or multiplayer vehicles.
function addParkingTraffic(scene){
  const base=-.28;
  const bodyGeo=profile([[-2.08,.41],[-2.02,.76],[-1.40,.89],[-1.04,.98],[1.67,.92],[2.0,.70],[2.07,.42],
    [1.65,.42],[1.58,.565],[1.39,.675],[1.20,.69],[1.02,.56],[.95,.42],[-.94,.42],
    [-1.03,.56],[-1.20,.68],[-1.39,.68],[-1.57,.56],[-1.64,.42]],1.61,.045);
  const cabGeo=profile([[-1.22,.91],[-.65,1.42],[.73,1.40],[1.35,.91]],1.37,.055);
  const box=new T.BoxGeometry(1,1,1),tireGeo=new T.CylinderGeometry(.32,.32,.21,14).rotateX(Math.PI*.5);
  const tireMat=new T.MeshStandardMaterial({color:0x202426,roughness:.93});
  const glass=new T.MeshStandardMaterial({color:0x354956,roughness:.28,metalness:.68});
  const head=new T.MeshBasicMaterial({color:new T.Color(1.45,1.29,1.04)});
  const tail=new T.MeshBasicMaterial({color:new T.Color(.75,.025,.02)});
  const hubGeo=new T.CylinderGeometry(.18,.18,.024,12).rotateX(Math.PI*.5);
  const hubMat=new T.MeshStandardMaterial({color:0x7d8485,roughness:.55,metalness:.6});
  const colors=[0xaeb9b5,0x596c78,0xb7b8b0,0x384950];
  for(let i=0;i<4;i++){
    const side=i<2?-1:1,dir=i%2===0?1:-1,z=side*66-dir*1.52;
    const root=new T.Group();root.name="Parking V6 · exterior road traffic "+i;scene.add(root);
    const paint=new T.MeshStandardMaterial({color:colors[i],roughness:.39,metalness:.38});
    const add=(geo,mat,x,y,z,sx=1,sy=1,sz=1)=>{
      const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);root.add(m);return m;
    };
    add(bodyGeo,paint,0,0,0);add(cabGeo,glass,0,0,0);
    add(box,paint,.035,1.414,0,1.39,.085,1.39);
    for(const z2 of [-.61,.61]){
      add(box,head,2.01,.70,z2,.10,.14,.31);
      add(box,tail,-2.08,.69,z2,.10,.13,.29);
    }
    const wheels=[];
    for(const x of [-1.25,1.25])for(const side of [-1,1]){
      const tire=add(tireGeo,tireMat,x,.34,side*.89),hub=add(hubGeo,hubMat,x,.34,side*1.005);
      wheels.push(tire,hub);
    }
    const speed=7.6+i*.80;
    const extent=121.5;
    registerUrbanMotion(scene,root,t=>{
      const phase=((t*speed+32+i*67)%(2*extent))-extent;
      root.position.set(dir*phase,base,z);
      root.rotation.y=dir===1?0:Math.PI;
      // Road is visibly terminated at both ends by the outer district. The
      // car is hidden only after its whole body leaves the existing road.
      root.visible=Math.abs(phase)<119.3;
      for(const wheel of wheels)wheel.rotation.z=-t*speed/.32;
    });
  }
}
export function addParkingCity(scene){
  atmosphere(scene);distantRidge(scene);
  const towerX=300,towerZ=-146;
  communicationsTower(scene,towerX,towerZ);
  const rand=randomStream(8927),placed=[{x:towerX,z:towerZ,w:35,d:35}];
  const batches=styles.map((style,i)=>{
    const images=[0,1,2].map(j=>facadeMap(style,431+i*782+j*247));
    // Styles 0, 1 and 2 line the garage perimeter. The others only
    // appear on the outlying streets and skyline.
    const {texture:map,rects}=canvasAtlas(images,{scale:i<3?1:.5,anisotropy:8});
    const geo=new T.BoxGeometry(),uv=[];
    const mat=new T.MeshBasicMaterial({map,fog:false,toneMapped:true});
    mat.customProgramCacheKey=()=>"parking-lit-facade-atlas";
    mat.onBeforeCompile=shader=>{atlasUV(shader);shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`float p64=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=mix(1.,2.65,smoothstep(.075,.32,p64));
      #include <opaque_fragment>`);};
    const batch=makeBatch(scene,geo,mat,"Tokyo district: "+style.name);
    return {
      add(variant,...args){
        rects.get(images[variant]).toArray(uv,uv.length);
        batch.add(...args);
      },
      flush(){
        geo.setAttribute("atlasRect",new T.InstancedBufferAttribute(new Float32Array(uv),4));
        return batch.flush();
      }
    };
  });
  const roofs=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({fog:false}),"city rooftop slabs, stairs and crown setbacks");
  const fins=makeBatch(scene,new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({fog:false}),"city building structural fins and equipment silhouettes");
  const masts=makeBatch(scene,new T.CylinderGeometry(1,1,1,7),new T.MeshBasicMaterial({fog:false}),"city antennas and rooftop mechanical stacks");
  const aviation=makeBatch(scene,new T.SphereGeometry(1,7,5),new T.MeshBasicMaterial({color:0x9d302b,fog:false}),"distant restrained aviation markers");
  function occupied(x,z,w,d,margin=3){
    return placed.some(p=>Math.abs(p.x-x)<(p.w+w)*.5+margin&&Math.abs(p.z-z)<(p.d+d)*.5+margin);
  }
  function place(x,z,w,d,h,kind,yaw=0){
    // True blocks outside the existing garage and service streets; actual
    // road/garage envelope never changes. Keep irregular alleys between rows.
    if(Math.abs(x)<109+w*.5&&Math.abs(z)<73+d*.5)return;
    const extent=w*Math.abs(Math.cos(yaw))+d*Math.abs(Math.sin(yaw));
    const dep=d*Math.abs(Math.cos(yaw))+w*Math.abs(Math.sin(yaw));
    if(occupied(x,z,extent,dep,2.4))return;
    placed.push({x,z,w:extent,d:dep});
    const range=Math.hypot(x,z), layer=range<150?0:range<260?1:2;
    const shift=layer===0?.95:layer===1?.79:.60, shade=(.66+rand()*.23)*shift;
    const color=new T.Color().setRGB(shade*.95,shade,shade*1.10);
    const roofTint=layer===0?0x26323b:layer===1?0x202d38:0x1b2833;
    const variant=Math.floor(rand()*3);
    batches[kind].add(variant,x,h*.5-.8,z,w,h,d,yaw,color);
    roofs.add(x,h-.63,z,w+.38,.34,d+.38,yaw,roofTint);
    // Upper equipment floors on shorter buildings and a stepped crown
    // on some tall office towers. All rooftop geometry follows the tower yaw.
    const cx=x+(rand()-.5)*w*.15,cz=z+(rand()-.5)*d*.1,coreH=(kind>=4?1.8:1.1)+rand()*2.1;
    roofs.add(cx,h-.64+coreH*.5,cz,w*(.36+rand()*.22),coreH,d*.44,yaw,roofTint);
    if(kind>=4&&rand()<.6){
      const ch=3.0+rand()*8;
      roofs.add(x,h-.8+ch*.5,z,w*.58,ch,d*.48,yaw,roofTint);
      for(const side of [-1,1])fins.add(x+side*w*.24,h+ch-.55,z,.31,1.0,d*.38,yaw,roofTint);
    }
    if(layer<2&&kind<=3){
      // Low roof parapets, elevators, tank housings; change outline shape,
      // not just window textures.
      for(const side of [-1,1]){
        roofs.add(x,h-.38,z+side*(d*.5-.15),w,.47,.23,yaw,roofTint);
        roofs.add(x+side*(w*.5-.15),h-.38,z,.23,.47,d,yaw,roofTint);
      }
      fins.add(x-w*.2,h+.14,z+d*.19,w*.19,1.4,d*.24,yaw,0x455158);
    }
    if(kind>=3&&rand()<.6){
      const q=h+coreH*.75, mast=1.6+rand()*4.1;
      masts.link(new T.Vector3(cx,q,cz),new T.Vector3(cx,q+mast,cz),.055,roofTint);
      if(layer<2)for(let k=0;k<2;k++)masts.link(new T.Vector3(cx-.52,q+mast*.55+k*.43,cz),new T.Vector3(cx+.52,q+mast*.55+k*.43,cz),.027,0x52636c);
      if(h>40)aviation.add(cx,q+mast,cz,.27,.25,.27);
    }
  }
  // Nearby Japanese mixed-use blocks: varying scale, irregular frontage,
  // streets visible through the gaps. The garage is not ringed by towers.
  for(const side of [-1,1]){
    for(let x=-143;x<144;x+=19+rand()*12){
      const style=rand()<.45?0:rand()<.58?2:1;
      const h=style===0?19+rand()*9:style===1?25+rand()*13:13+rand()*9;
      place(x,side*(86+rand()*10),14+rand()*9,12+rand()*9,h,style);
    }
    for(let z=-62;z<=62;z+=21+rand()*10){
      const style=rand()<.55?2:0;
      place(side*(119+rand()*9),z,12+rand()*7,14+rand()*7,14+rand()*15,style,Math.PI*.5);
    }
  }
  // Mid-rise city blocks extend in actual avenues; taller offices cluster.
  for(const side of [-1,1]){
    for(const z of [136,184,246])for(let x=-224;x<224;x+=24+rand()*17){
      const cluster=Math.exp(-(((x-55*side)/105)**2)),kind=cluster>.62&&rand()<.4?4:rand()<.33?1:3;
      const h=kind===4?54+rand()*25:kind===3?35+rand()*17:24+rand()*11;
      place(x+(rand()-.5)*12,side*(z+rand()*17),17+rand()*14,14+rand()*15,h,kind,(rand()-.5)*.14);
    }
    for(const x of [165,218,285])for(let z=-170;z<171;z+=24+rand()*17){
      const kind=rand()<.25?4:3;
      place(side*(x+rand()*17),z+(rand()-.5)*11,19+rand()*13,17+rand()*10,kind===4?52+rand()*35:29+rand()*25,kind,(rand()-.5)*.15);
    }
  }
  // A recognizable layered commercial skyline, with only a few tall narrow
  // buildings; low silhouettes between clusters preserve visible sky.
  for(let i=0;i<63;i++){
    const angle=(i+rand()*.6)*Math.PI*2/63;
    const r=325+rand()*119,x=Math.sin(angle)*r,z=Math.cos(angle)*r;
    const cluster=(Math.sin(angle*2.7+.8)+Math.cos(angle*5.1))*.5;
    const kind=cluster>.12&&rand()<.55?5:rand()<.35?4:3;
    const h=kind===5?84+rand()*55:kind===4?59+rand()*26:34+rand()*30;
    place(x,z,kind===5?20+rand()*12:17+rand()*19,17+rand()*16,h,kind,angle*.26);
  }
  // Preserve the established scene names used by the game regression suite.
  let firstDistrict=true;
  for(const b of batches){const m=b.flush();if(firstDistrict&&m){m.name="District 0";firstDistrict=false;}}
  for(const b of [roofs,fins,masts])b.flush();
  const lights=aviation.flush(true);
  if(lights){
    const c=new T.Color();
    registerUrbanMotion(scene,lights,t=>{
      for(let i=0;i<lights.count;i++){
        const phase=(t*.66+i*.097)%1,pulse=Math.exp(-Math.pow((phase-.17)/.09,2));
        lights.setColorAt(i,c.setRGB(.29+.71*pulse,.25+.75*pulse,.25+.75*pulse));
      }
      lights.instanceColor.needsUpdate=true;
    });
  }
  addStreetVehicles(scene);
  addParkingTraffic(scene);
}
