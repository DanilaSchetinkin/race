import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
// Only anonymous, leaf, nonanimated root meshes with a standard opaque
// material. Never merge lights, cone groups, named road meshes, callbacks,
// transparent glass, custom shader attributes or vehicle objects.
export function mergeStaticRoots(scene,cell=65,{release=true,minCount=4}={}){
 const groups=new Map();
 for(const o of scene.children){
  if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||o.name||o.children.length||!o.visible||Object.keys(o.userData).length||o.geometry.morphAttributes.position||Array.isArray(o.material)||o.material.transparent||o.material.onBeforeCompile!==T.Material.prototype.onBeforeCompile)continue;
  if(o.onBeforeRender!==T.Object3D.prototype.onBeforeRender||o.onAfterRender!==T.Object3D.prototype.onAfterRender)continue;
  const g=o.geometry;if(!g.attributes.position||g.attributes.position.count>20000)continue;
  const attrs=Object.entries(g.attributes).map(([k,a])=>[k,a.itemSize,a.normalized,a.array.constructor.name].join(':')).sort().join('|');
  const p=o.position,key=[o.material.uuid,+o.castShadow,+o.receiveShadow,+!!g.index,attrs,Math.floor(p.x/cell),Math.floor(p.z/cell),Math.floor(p.y/6)].join('/');
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o);
 }
 let removed=0,created=0;const originals=new Set();
 for(const items of groups.values()){
  if(items.length<minCount)continue;
  const buffers=items.map(o=>{o.updateMatrix();return o.geometry.clone().applyMatrix4(o.matrix);});
  const merged=mergeGeometries(buffers,false);for(const g of buffers)g.dispose();if(!merged)continue;
  merged.computeBoundingSphere();const first=items[0],mesh=new T.Mesh(merged,first.material);mesh.name="V7 static merged sector";mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
  scene.add(mesh);created++;
  for(const o of items){scene.remove(o);originals.add(o.geometry);removed++;}
 }
 if(!release)return {removed,created};
 // Some source geometry is shared by remaining nodes or other sectors.
 const retained=new Set();scene.traverse(o=>{if(o.geometry)retained.add(o.geometry);});
 for(const g of originals)if(!retained.has(g))g.dispose();
 return {removed,created};
}
