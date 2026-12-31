import { MathUtils, Mesh, MeshBasicMaterial, TorusGeometry } from "three";

export const stanceRanges = {
  diameter:["Диаметр диска",13,20,1,"″"],
  widthDelta:["Ширина шины", -20,30,5," мм"],
  offset:["Смещение наружу", -10,25,5," мм"],
  ride:["Высота кузова", -45,20,5," мм"],
  frontTilt:["Развал спереди", -8,0,.5,"°"],
  rearTilt:["Развал сзади", -8,0,.5,"°"]
};

export function cleanStance(data) {
  const values = {};
  for (const [field,[,min,max,step]] of Object.entries(stanceRanges)) {
    const n=data?.[field];
    values[field] = Number.isFinite(n) ? MathUtils.clamp(Math.round(n/step)*step,min,max) : 0;
  }
  // The leftmost slider detent selects the original factory geometry.
  if (values.diameter < 14) values.diameter=0;
  return values;
}

// Both the imported Road wheels and procedural wheels use tyre-radius units.
// Stretch just the inner sidewall. The tread and hub stay on their original axes.
function wheelFit(rig) {
  const spin=rig.userData.spin;
  let tyre, face;
  spin.traverse(node=>{
    if (node.userData.tyreShell || node.material?.name==="Tyre") tyre=node;
    if (node.userData.spokeProfile) face=node;
  });
  if (!tyre || !face) return null;
  const stock=tyre.geometry, pos=stock.attributes.position;
  let bead=Infinity, halfWidth=0;
  for(let i=0;i<pos.count;i++){
    bead=Math.min(bead,Math.hypot(pos.getY(i),pos.getZ(i)));
    halfWidth=Math.max(halfWidth,Math.abs(pos.getX(i)));
  }
  const radius=rig.position.y, width=2*halfWidth*radius;
  const sizes=[];
  spin.traverse(node=>{
    if (!node.isMesh || node===tyre || node.userData.tyreLabel || node.name.startsWith("Native tire")) return;
    sizes.push([node,node.scale.clone(),node.position.clone()]);
  });
  // Scale the brake assembly with the barrel to keep the caliper inside small rims.
  for(const node of rig.children) if(node!==spin) sizes.push([node,node.scale.clone(),node.position.clone()]);
  let shell, ring, last;
  return style=>{
    const inner=style.diameter ? MathUtils.clamp(style.diameter*.0127/radius,.51,.865) : bead;
    if (inner!==last) {
      last=inner;
      const scale=inner/bead;
      if (inner!==bead) {
        shell ??= stock.clone();
        const p=shell.attributes.position;
        for(let i=0;i<pos.count;i++) {
          const y=pos.getY(i), z=pos.getZ(i), r=Math.hypot(y,z);
          const f=1+(inner-bead)*Math.max(0,(.872-r)/(.872-bead))/r;
          p.setXYZ(i,pos.getX(i),y*f,z*f);
        }
        p.needsUpdate=true;
        shell.computeVertexNormals();
      }
      tyre.geometry=inner===bead ? stock : shell;
      for(const [node,s,p] of sizes) {
        node.scale.set(s.x,s.y*scale,s.z*scale);
        node.position.set(p.x,p.y*scale,p.z*scale);
      }
    }
    rig.scale.x=1+style.widthDelta*.001/width;
    if(style.ring && !ring) {
      const geo=new TorusGeometry(bead-.105,.019,6,56).rotateY(Math.PI/2);
      ring=new Mesh(geo,new MeshBasicMaterial({toneMapped:false}));
      ring.name="Rim light";
      ring.position.x=halfWidth*.61;
      face.add(ring);
    }
    if(ring) {
      ring.visible=!!style.ring;
      if(style.ring) ring.material.color.set(style.ring).multiplyScalar(2.4);
    }
  };
}

export function bindStance(mesh) {
  const fits=mesh.wheels.map(wheelFit);
  const supported=fits.length===4 && fits.every(Boolean);
  return {
    supported,
    apply(style) {
      mesh.appearance=style;
      mesh.lifted=false;
      if(supported) for(const fit of fits) fit(style);
      if(mesh.chassis) {
        mesh.chassis.position.y=style.ride*.001;
        mesh.wheels.forEach((wheel,i)=>positionWheel(wheel,i,style,0));
      }
    }
  };
}

export function positionWheel(wheel,index,style,camber) {
  wheel.userData.baseX ??= wheel.position.x;
  const side=Math.sign(wheel.userData.baseX);
  const tilt=index<2 ? style.frontTilt : style.rearTilt;
  wheel.position.x=wheel.userData.baseX+side*style.offset*.001;
  wheel.rotation.z=tilt ? -side*MathUtils.degToRad(tilt) : (index%2 ? -1 : 1)*camber;
}

export function rideHeight(mesh,dt) {
  const target=mesh.lifted ? .035 : mesh.appearance.ride*.001;
  const current=mesh.chassis.position.y;
  mesh.chassis.position.y=dt>0 ? MathUtils.damp(current,target,6,dt) : target;
}
