import * as T from 'three';
// Split static instance batches by cell. Each mesh keeps the exact instance
// transforms/materials from V6.6; frustum culling now rejects invisible cells.
export function sectorGroups(matrices,cell=48,min=140){
 if(matrices.length<min)return [matrices.map((_,i)=>i)];
 const groups=new Map();
 matrices.forEach((m,i)=>{const a=m.elements,k=[Math.floor(a[12]/cell),Math.floor(a[14]/cell)].join(':');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);});
 // Very small batches cost more as separate draws. Merge adjacent sparse
 // groups into one conservative batch, never omit a single instance.
 const out=[],small=[];for(const ids of groups.values())(ids.length<12?small:out).push(ids);
 if(small.length)out.push(small.flat());
 return out;
}
export function staticSectors(scene,geo,mat,matrices,tints,name,{receive=false,cast=false,cell=48,min=140,lowDistance=0}={}){
 const out=[];for(const [n,ids] of sectorGroups(matrices,cell,min).entries()){
  const m=new T.InstancedMesh(geo,mat,ids.length);
  ids.forEach((i,j)=>{m.setMatrixAt(j,matrices[i]);if(tints[i])m.setColorAt(j,tints[i]);});
  m.name=n?name+' / сектор '+n:name;m.receiveShadow=receive;m.castShadow=cast;m.computeBoundingSphere();
  // Only low-tier tiny architectural hardware beyond its useful distance.
  // High/Medium and reflected/mirror cameras retain their actual geometry.
  if(lowDistance){
   const count=ids.length;
   m.onBeforeRender=(_,world,camera)=>{m.count=world.userData.v7Tier==='low'&&camera.position.distanceTo(m.boundingSphere.center)-m.boundingSphere.radius>lowDistance?0:count;};
   m.onAfterRender=()=>{m.count=count;};
  }
  scene.add(m);out.push(m);
 }
 return out;
}
