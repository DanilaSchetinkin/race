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

export function plantTrees(scene, spots) {
  const rand=randomStream(316);
  const wood=parts(scene,new T.CylinderGeometry(.56,1,1,6),
    new T.MeshStandardMaterial({roughness:1}),"Trunks and branches");
  // A solid core and a crown of irregular leaf clusters, with no alpha cards.
  const crown=new T.IcosahedronGeometry(1,1);
  const p=crown.attributes.position;
  for(let i=0;i<p.count;i++){
    const v=new T.Vector3().fromBufferAttribute(p,i);
    v.multiplyScalar(.94+.14*Math.sin(v.x*18+v.y*7+v.z*11));
    p.setXYZ(i,v.x,v.y,v.z);
  }
  crown.computeVertexNormals();
  const leaves=parts(scene,crown,new T.MeshStandardMaterial({roughness:1,flatShading:true}),"Canopies");
  const twigs=parts(scene,new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:1}),"Leaf clusters");
  spots.forEach(({x,y,z,scale},i)=>{
    const pink=i%7<2;
    const base=new T.Vector3(x,y-3.1,z);
    const h=(pink?8+rand()*2:11+rand()*6)*scale;
    const top=base.clone().add(new T.Vector3(rand()-.5,h,rand()-.5));
    wood.link(base,top,.26,0x483633);
    const count=pink?13:29;
    for(let j=0;j<count;j++){
      const t=j/count;
      const a=i+j*2.399+rand()*.45;
      const radius=(pink?3.5:2.55)*(1-t*.86)*(.65+.45*rand());
      const root=base.clone().lerp(top,.46+.51*t);
      const tip=root.clone().add(new T.Vector3(radius*Math.sin(a),pink?1.9+rand():-.5+rand()*.5,radius*Math.cos(a)));
      wood.link(root,tip,.085*(1-.65*t),0x43332e);
      const mid=root.clone().lerp(tip,pink?.94:.65);
      const w=pink?1.1+rand()*.65:.5+radius*.44;
      const tint=new T.Color(pink?0xd07996:0x214331).multiplyScalar(.56+.42*t+rand()*.25);
      leaves.add(mid,[w,w*(pink?.58:.46),w*.88],a,tint);
      for(let k=0;k<(pink?15:6);k++){
        const angle=rand()*tau;
        const pos=mid.clone().add(new T.Vector3(Math.cos(angle)*w,(rand()-.45)*w*.78,Math.sin(angle)*w*.85));
        const r=w*(.18+rand()*.24);
        twigs.add(pos,[r,r*(pink?.85:.6),r],angle,tint.clone().multiplyScalar(.6+rand()*1.25));
      }
    }
  });
  wood.build();leaves.build();twigs.build();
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
      const r=(kind==="parking"?125:urban?292:208)+layer*62+rand()*32;
      const h=urban?15+rand()**2*68+layer*7:-3+rand()**3*20;
      const w=urban?12+rand()*13:6+rand()*7;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      const c=new T.Color(0xffffff).multiplyScalar((.39+rand()*.34)*(1-layer*.19));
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
