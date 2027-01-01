import * as T from "three";

// Only solid, axis-aligned building shells are eligible. Store a slightly
// inset box per section (shop setbacks and upper floors are separate).
const districts=new WeakMap();
export function registerBuildings(scene,mesh,blocks){
  if(!mesh||!blocks.length)return;
  let district=districts.get(scene);
  if(!district)districts.set(scene,district=new Map());
  const boxes=[];
  for(const {x,y,z,w,h,d,yaw,quat} of blocks){
    if(yaw||quat||Math.min(w,h,d)<.2)continue;
    boxes.push(new T.Box3(new T.Vector3(x-w/2,y-h/2,z-d/2),new T.Vector3(x+w/2,y+h/2,z+d/2)).expandByScalar(-.06));
  }
  district.set(mesh,boxes);
  function remove(){district.delete(mesh);mesh.removeEventListener("removed",remove);}
  mesh.addEventListener("removed",remove);
}

// Project the entire candidate box onto a wall from the current eye.
// At positive distances the extrema of each ratio occur at box corners.
// If even one extreme can peek out at an edge, keep the whole batch.
export class DistrictOcclusion {
  constructor(){this.faces=[];this.count=0;this.eye=new T.Vector3();}
  prepare(scene,view,camera,eye){
    this.count=0;
    const district=districts.get(scene);
    if(!district?.size||!camera.isPerspectiveCamera)return;
    this.eye.copy(eye);
    const near=view.planes[5];
    for(const [mesh,boxes] of district){
      if(!mesh.visible||!mesh.layers.test(camera.layers)||!mesh.material.visible)continue;
      for(const box of boxes){
        if(!view.intersectsBox(box)||box.distanceToPoint(eye)>130)continue;
        // The reflection camera clips everything below its road plane.
        // Use only the part of the wall entirely in front of that plane.
        const n=near.normal,a=box.min,b=box.max;
        const margin=(n.x>0?a.x:b.x)*n.x+(n.z>0?a.z:b.z)*n.z+near.constant-.18;
        let bottom=a.y,top=b.y;
        if(n.y>1e-5)bottom=Math.max(bottom,-margin/n.y);
        else if(n.y< -1e-5)top=Math.min(top,-margin/n.y);
        else if(margin+Math.min(a.y*n.y,b.y*n.y)<0)continue;
        if(top<=bottom)continue;
        this.wall(false,a.z-eye.z,b.z-eye.z,a.x-eye.x,b.x-eye.x,bottom-eye.y,top-eye.y);
        this.wall(true,a.x-eye.x,b.x-eye.x,a.z-eye.z,b.z-eye.z,bottom-eye.y,top-eye.y);
      }
    }
  }
  wall(xAxis,min,max,left,right,low,high){
    const sign=min>0?1:-1,distance=sign===1?min:-max;
    if(distance<.2)return;
    const face=this.faces[this.count]??={};
    this.count++;
    face.xAxis=xAxis;face.sign=sign;face.distance=distance;
    face.left=left/distance;face.right=right/distance;
    face.low=low/distance;face.high=high/distance;
  }
  hidden(box){
    const a=box.min,b=box.max,e=this.eye;
    for(let i=0;i<this.count;i++){
      const f=this.faces[i],x=f.xAxis;
      const lo=x?a.x-e.x:a.z-e.z,hi=x?b.x-e.x:b.z-e.z;
      const near=f.sign>0?lo:-hi,far=f.sign>0?hi:-lo;
      if(near<=f.distance+.1)continue;
      if((x?a.z-e.z:a.x-e.x)<=f.left*(f.left>0?far:near))continue;
      if((x?b.z-e.z:b.x-e.x)>=f.right*(f.right>0?near:far))continue;
      if(a.y-e.y<=f.low*(f.low>0?far:near))continue;
      if(b.y-e.y>=f.high*(f.high>0?near:far))continue;
      return true;
    }
    return false;
  }
}
