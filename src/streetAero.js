import {BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, DoubleSide, Group} from "three";

// [sill edge, sill base, nose, nose base, tail, tail base, arch width] in vehicle metres.
const dimensions={
  aoyama:[.862,.135,2.24,.104,-2.24,.25,.89],
  rx7:[.882,.186,2.20,.207,-2.20,.295,.923],
  kaze:[.778,.19,2.08,.19,-2.08,.24,.799]
};

// Bake every trim surface into one buffer per finish, not a draw per fin.
function sweep(positions,count,section) {
  let prev=section(0);
  const cap=points=>{
    for(let i=1;i<points.length-1;i++)positions.push(...points[0],...points[i],...points[i+1]);
  };
  cap(prev);
  for(let i=1;i<=count;i++){
    const next=section(i/count);
    for(let j=0;j<next.length;j++){
      const k=(j+1)%next.length;
      positions.push(...prev[j],...next[j],...next[k], ...prev[j],...next[k],...prev[k]);
    }
    prev=next;
  }
  cap(prev);
}
function build(id,wheels,type,carbon,paint) {
  const [side,base,nose,front,tail,rear,arch]=dimensions[id];
  const wide=type==="wide", track=type==="track"||wide;
  const edge=side+(wide?.066:track?.045:.024);
  const dark=[],color=[];
  const frontZ=wheels[0].position.z, backZ=wheels[2].position.z;
  for(const s of [-1,1]){
    const x=edge*s;
    // Rising sill endplates and a painted return along the door.
    sweep(dark,18,t=>{
      const z=backZ+.36+t*(frontZ-backZ-.72);
      const h=base-.053+.042*Math.pow(2*t-1,6);
      return [[x*.79,h,z],[x,h,z],[x,h+.027,z],[x*.79,h+.036,z]];
    });
    sweep(color,18,t=>{
      const z=backZ+.38+t*(frontZ-backZ-.76);
      const h=base+.05+(track?.094:.03)*Math.pow(1-t,6);
      return [[x*.81,base-.024,z],[x*.987,base-.024,z],[x*.95,h,z],[x*.78,h,z]];
    });
    if(wide) for(const wheel of [wheels[0],wheels[2]]){
      const {y,z}=wheel.position;
      const r=y+.042, rise=wheel===wheels[2]?.097:.079;
      const shoulder=id==="aoyama"?.025:.043;
      sweep(color,64,t=>{
        const a=-.28+t*(Math.PI+.56);
        const point=(w,radius)=>[s*w,y+radius*Math.sin(a),z+radius*Math.cos(a)];
        const f=.23+.77*Math.pow(Math.sin(Math.PI*t),.55);
        return [point(arch-.133,r),point(arch+shoulder*f,r),point(arch+shoulder*f+.003,r+.013),
          point(arch+(shoulder-.011)*f,r+.032),point(arch-.025,r+rise*f),point(arch-.123,r+rise*f+.026)];
      });
    }
    if(track)for(let k=0;k<2;k++){
      sweep(dark,7,t=>{
        const z=nose-.42+.23*t;
        const w=s*(arch-.01-.105*t*t);
        const h=front+.068+k*.074+.066*(1-t)*(1-t);
        return [[w*.69,h,z],[w,h,z],[w,h+.012,z],[w*.69,h+.013,z]];
      });
    }
  }
  sweep(dark,40,t=>{
    const a=2*t-1,x=a*(arch+(wide?.028:.005));
    const z=nose+(track?.074:.036)-.109*a*a-.278*a**6;
    const h=Math.max(.067,front-.038)+.018*a**4;
    return [[x,h,z-.265],[x,h,z],[x,h+.026,z+.01],[x,h+.054,z-.26]];
  });
  if(track){
    sweep(dark,20,t=>{
      const a=2*t-1,x=.78*a,z=tail-.027+.145*a*a;
      return [[x,rear-.056,z],[x,rear+.047,z+.05],[x,rear+.063,z+.23],[x,rear-.078,z+.23]];
    });
    for(const x of [-.54,-.27,0,.27,.54]){
      sweep(dark,1,t=>{
        const u=x+t*.016;
        return [[u,rear-.009,tail+.034],[u,rear-.104,tail-.038],[u,rear-.099,tail+.24],[u,rear+.025,tail+.21]];
      });
    }
  }
  const kit=new Group();
  kit.name="garage-aero-"+type;
  for(const [data,material] of [[dark,carbon],[color,paint]]){
    const geometry=new BufferGeometry();
    geometry.setAttribute("position",new Float32BufferAttribute(data,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const part=new Mesh(geometry,material);
    part.matrixAutoUpdate=false;
    part.receiveShadow=true;
    kit.add(part);
  }
  return kit;
}
export function bindStreetAero(root,id,mesh,baseColor){
  if(!Object.hasOwn(dimensions,id)||mesh?.wheels?.length!==4||!baseColor)return null;
  const cache=new Map();
  let current=null;
  const carbon=new MeshStandardMaterial({color:0x191c25,roughness:.38,metalness:.4,side:DoubleSide});
  const paint=new MeshStandardMaterial({roughness:.28,metalness:.32,side:DoubleSide});
  const holder=new Group();
  holder.name="Garage bodywork";
  // A local garage model can first be bound either before or after syncVehicleMesh.
  (mesh.chassis||root).add(holder);
  holder.matrixAutoUpdate=false;
  const previous=mesh.setInterior;
  if(previous)mesh.setInterior=function(active){
    previous.call(mesh,active);
    holder.visible=!active;
  };
  return style=>{
    const type=style.aero;
    paint.color.copy(baseColor);
    if(type&&!cache.has(type)){
      const kit=build(id,mesh.wheels,type,carbon,paint);
      kit.matrixAutoUpdate=false;
      cache.set(type,kit);
      holder.add(kit);
    }
    const next=cache.get(type)||null;
    if(next===current)return;
    if(current)current.visible=false;
    if(next)next.visible=true;
    current=next;
  };
}
