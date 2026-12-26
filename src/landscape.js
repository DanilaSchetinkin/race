import * as T from "three";
import {randomStream} from "./random.js";

const tau = Math.PI*2;
const up = new T.Vector3(0,1,0);

// Each batch shares one mesh. Parts can still vary in size, colour and orientation.
function parts(scene, geo, material, name) {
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
    const mesh=new T.InstancedMesh(geo,material,transforms.length);
    mesh.name=name;
    transforms.forEach((m,i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,colors[i])});
    scene.add(mesh);
    return mesh;
  }
  return {add,link,build};
}

// A single bough per texture. Each grows from the bottom middle of its
// sheet, so its root stays attached to the trunk at every pitch and yaw.
function foliage(blossom) {
  const rand=randomStream(blossom ? 161 : 489);
  const c=document.createElement("canvas");
  c.width=c.height=512;
  const g=c.getContext("2d");
  g.lineCap="round";
  function branch(x,y,a,len,depth) {
    const dx=Math.sin(a)*len, dy=-Math.cos(a)*len;
    g.lineWidth=depth===2 ? 10 : depth===1 ? 4 : 2;
    g.strokeStyle="#594f48";
    g.beginPath();g.moveTo(x,y);g.lineTo(x+dx,y+dy);g.stroke();
    if(depth===0) {
      for(let j=0;j<32;j++){
        const s=rand();
        const r=(rand()-.5)*(blossom ? 71 : 45);
        const lum=42+rand()*39+s*17;
        g.fillStyle="hsl(80, 5%, "+lum+"%)";
        g.beginPath();
        g.ellipse(x+s*dx+r,y+s*dy+(rand()-.5)*43,2+rand()*5,blossom ? 7 : 12,a+rand()*2-1,0,tau);
        g.fill();
      }
      return;
    }
    const n=depth===2 ? 19 : 9;
    for(let i=0;i<n;i++) {
      const t=.14+.85*i/n;
      const turn=(i%2 ? 1 : -1)*(.46+rand()*.78);
      const ratio=depth===2 ? .18+.29*(1-t) : .24+rand()*.28;
      branch(x+t*dx,y+t*dy,a+turn,len*ratio*(.77+.35*rand()),depth-1);
    }
  }
  branch(256,512,.035,398,2);
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=2;
  const geo=new T.PlaneGeometry(1,1,4,3);
  const p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const t=p.getY(i)+.5;
    p.setXYZ(i,p.getX(i),t,p.getX(i)**2*.52-.13*Math.sin(t*3));
  }
  geo.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({map,side:T.DoubleSide,alphaTest:.32,
    emissiveMap:map,emissive:blossom ? 0x271720 : 0x0d1b20});
  return [geo,mat];
}

export function plantTrees(scene, spots) {
  const rand=randomStream(316);
  const wood=parts(scene,new T.CylinderGeometry(.28,1,1,7),
    new T.MeshStandardMaterial({roughness:1}),"Trunks and branches");
  const cedar=parts(scene,...foliage(false),"Canopies");
  const cherry=parts(scene,...foliage(true),"Cherry blossoms");
  spots.forEach(({x,y,z,scale},i)=>{
    const pink=i%8===1;
    const base=new T.Vector3(x,y-4,z);
    const h=(pink ? 8+rand()*2 : 12+rand()*8)*scale;
    const top=base.clone().add(new T.Vector3(rand()-.5,h,rand()-.5));
    wood.link(base,top,.26*scale,0x44332e);
    const count=pink ? 14 : 44;
    for(let j=0;j<count;j++){
      const t=j/count;
      const a=i+j*2.399+rand()*.45;
      const root=base.clone().lerp(top,pink ? .55+.41*t : .34+.66*t);
      const radius=scale*(pink ? 3.4-1.6*t : 3.75-3.1*t)*(.75+.42*rand());
      const axis=new T.Vector3(radius*Math.sin(a),pink ? 2+rand() : -.37+rand()*1.84+t*t,radius*Math.cos(a));
      const tip=root.clone().add(axis);
      const tint=new T.Color(pink ? 0xf3b5c3 : 0x386749).multiplyScalar(.42+.64*t+rand()*.45);
      if(pink){
        wood.link(root,tip,.118-.046*t,0x463731);
        for(let k=0;k<4;k++){
          const yaw=a+k*1.57+rand()*.4;
          const dir=new T.Vector3(Math.sin(yaw),.42+rand(),Math.cos(yaw)).normalize();
          cherry.add(root.clone().lerp(tip,.77),[3.1,2.4,2.3],dir,tint);
        }
      } else {
        const size=axis.length()*1.23;
        cedar.add(root,[size*1.35,size,size],new T.Euler(Math.atan2(radius,axis.y),a,rand()*1.9-.95,"YXZ"),tint);
      }
    }
  });
  wood.build();cedar.build();cherry.build();
}

function relief(scene,yaw,rand) {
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
      const height=(55+41*k+Math.cos(a*7+k)*15+Math.sin(a*18)*9+Math.cos(51*a)*3+rand()*4);
      const y=-52+height*Math.sin(Math.PI*t)+rand()*3;
      const c=new T.Color(k?0x314565:0x1b2b47).multiplyScalar(.75+.19*Math.sin(63*a)+t*.48);
      return [Math.sin(a)*radius,y,Math.cos(a)*radius,c];
    });
  }
  const heading=yaw-.475;
  surface(224,34,(u,t)=>{
    const a=tau*u;
    const flutes=Math.sin(a*32)+.48*Math.sin(a*65)+.39*Math.cos(a*105);
    const r=13+242*t;
    const y=159-223*Math.pow(t,.79)+flutes*(1+7*t)+rand()*2;
    const snow=y>114+flutes*8+rand()*9;
    const c=new T.Color(snow?0x97aac9:0x374866).multiplyScalar(.83+.16*flutes+.1*Math.sin(a));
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
}

function facade(rand) {
  const canvas=document.createElement("canvas");
  canvas.width=256;canvas.height=512;
  const g=canvas.getContext("2d");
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
  relief(scene,yaw,rand);
  const roof=parts(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({fog:false}),"Roof plant");
  const lights=parts(scene,new T.SphereGeometry(1,5,4),new T.MeshBasicMaterial({fog:false,color:new T.Color(5,.07,.02)}),"Aviation lamps");
  for(let layer=0;layer<3;layer++){
    const buildings=parts(scene,new T.BoxGeometry(),facade(rand),"District "+layer);
    const count=urban?65:92;
    for(let i=0;i<count;i++){
      const a=(i+rand()*.35)*tau/count;
      const r=(kind==="parking"?125:urban?292:297)+layer*62+rand()*32;
      const h=urban?15+rand()**2*68+layer*7:-3+rand()**3*20;
      const w=urban?12+rand()*13:6+rand()*7;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      const c=new T.Color(urban ? 0xffffff : 0xa2b4d2).multiplyScalar((.39+rand()*.34)*(1-layer*.19));
      buildings.add(new T.Vector3(x,(h-22)*.5,z),[w,h+22,w*.8],0,c);
      roof.add(new T.Vector3(x,h+.1,z),[w+.2,.35,w*.8+.2],0,0x17223a);
      roof.add(new T.Vector3(x,h+.92,z),[w*.42,1.8,w*.33],0,0x24314a);
      if(i%4===0) lights.add(new T.Vector3(x,h+2,z),[.32,.32,.32],0);
    }
    buildings.build();
  }
  const lattice=parts(scene,new T.BoxGeometry(),new T.MeshBasicMaterial({fog:false}),"Broadcast tower");
  const angle=yaw-.14;
  const center=new T.Vector3(Math.sin(angle)*260,0,Math.cos(angle)*260);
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
    if(l===5||l===8) lattice.add(center.clone().setY(l*5.7-5),[l===5?9:5,1.45,l===5?9:5],0,0xffbc6d);
  }
  lattice.add(center.clone().setY(57),[.65,11,.65],0,0xffbe86);
  lights.add(center.clone().setY(63),[.58,.58,.58],0);
  lattice.build();roof.build();lights.build();
}
