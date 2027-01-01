import {DistrictOcclusion} from "./districtOcclusion.js";
import * as T from "three";

// Static, opaque, world-space instances only. Keep one draw per material.
// Group nearby instances once, then upload a new prefix only when the set
// of visible cells changes. Every camera (including mirrors) selects its
// own cells before Three uploads the instance buffers.
const registries = new WeakMap();

// For fixed, world-space sectors the bounding sphere can span several
// hairpins. Three tests this hook independently for the eye and the light.
export function tightenStaticBounds(mesh) {
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox.clone().expandByScalar(.002);
  const test = mesh.intersectsFrustum;
  mesh.intersectsFrustum = function(frustum) {
    return test.call(this,frustum) && frustum.intersectsBox(bounds);
  };
}

function registry(scene) {
  if (registries.has(scene)) return registries.get(scene);
  const batches = new Set(),occlusion=new DistrictOcclusion();
  // Three otherwise walks materials and uniforms even for zero instances.
  // Preserve visibility across shadow passes, mirrors and the next camera.
  const hidden=[],after=scene.onAfterRender;
  function restore(){
    for(const mesh of hidden)mesh.visible=true;
    hidden.length=0;
  }
  scene.onAfterRender=function(...args){restore();after.apply(this,args);};
  const projection = new T.Matrix4(), frustum = new T.Frustum();
  const eye = new T.Vector3(), previous = scene.onBeforeRender;
  scene.onBeforeRender = function(renderer, world, camera, target) {
    restore();
    previous.call(this, renderer, world, camera, target);
    if (!batches.size) return;
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    eye.setFromMatrixPosition(camera.matrixWorld);
    // Off-screen casters inside the moon's shadow map must remain present.
    // Unknown or multiple shadow cameras fall back to all casters.
    let shadow = null;
    const map = renderer?.shadowMap;
    if (map?.enabled && (map.autoUpdate || map.needsUpdate)) {
      for (const light of scene.children) {
        if (!light.isLight || !light.castShadow || !light.visible) continue;
        if (shadow || !light.isDirectionalLight) { shadow = true; break; }
        light.shadow.updateMatrices(light);
        shadow = light.shadow.getFrustum();
      }
    }
    occlusion.prepare(scene,frustum,camera,eye);
    for (const batch of batches) {
      const mesh=batch.mesh;
      if(!mesh.visible)continue;
      const keep=batch.select(frustum, eye, world.userData, mesh.castShadow ? shadow : null,occlusion,camera.userData.limitRoadDetails);
      if(keep===false&&!mesh.children.length){mesh.visible=false;hidden.push(mesh);}
    }
  };
  registries.set(scene, batches);
  return batches;
}

function upload(attribute, count) {
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

// A small city batch may span the whole circuit. Check its occupied cells
// before submitting the draw, without rewriting the instance buffer.
// A train moves as a rigid group, so transform its local bounds per view.
export function gateInstanceBounds(scene,mesh,boxes){
  const batches=registry(scene),worldBox=new T.Box3();
  const owner=mesh.parent===scene?mesh:mesh.parent;
  const batch={mesh,select(view,eye,options,shadow,occlusion){
    if(shadow===true)return true;
    for(const local of boxes){
      const box=owner===mesh?local:worldBox.copy(local).applyMatrix4(mesh.matrixWorld);
      if(shadow?.intersectsBox(box)||(view.intersectsBox(box)&&!occlusion.hidden(box)))return true;
    }
    return false;
  }};
  batches.add(batch);
  function detach(){batches.delete(batch);owner.removeEventListener("removed",detach);}
  owner.addEventListener("removed",detach);
}

export function cullStaticInstances(scene, mesh, {cell=18, fade=0, lowDistance=0, tight=false, surface=null, minTriangles=4500, reflectionDistance=0, separateCasters=false}={}) {
  const geo = mesh.geometry, total = mesh.count;
  const triangles = (geo.index?.count ?? geo.attributes.position.count) / 3;
  if (!mesh.isInstancedMesh || mesh.parent !== scene || !total || mesh.material.transparent ||
      Array.isArray(mesh.material) || mesh.morphTexture || mesh.instanceMatrix.usage !== T.StaticDrawUsage ||
      Object.values(geo.attributes).some(a => a.isInstancedBufferAttribute&&a!==surface) ||
      (!tight && !fade && !lowDistance && !reflectionDistance && total * triangles < minTriangles)) return;

  if (!geo.boundingBox) geo.computeBoundingBox();
  if (!mesh.boundingSphere) mesh.computeBoundingSphere();
  const groups = new Map(), transform = new T.Matrix4(), box = new T.Box3(), center = new T.Vector3();
  for (let i=0; i<total; i++) {
    mesh.getMatrixAt(i, transform);
    const m = transform.elements;
    const key = Math.floor(m[12]/cell) + "/" + Math.floor(m[14]/cell);
    let group = groups.get(key);
    if (!group) {
      group = {bounds:new T.Box3(), ids:[]};
      groups.set(key, group);
    }
    // Include long pipes, tilted rails and nonuniform scales across cell edges.
    group.bounds.union(box.copy(geo.boundingBox).applyMatrix4(transform));
    if (fade) group.bounds.expandByPoint(center.setFromMatrixPosition(transform));
    group.ids.push(i);
  }
  if(tight&&!fade&&!lowDistance&&!reflectionDistance&&(groups.size===1||total*triangles<minTriangles)){
    const boxes=Array.from(groups.values(),g=>g.bounds.expandByScalar(.002));
    gateInstanceBounds(scene,mesh,boxes);
    return;
  }
  if (groups.size < 2 && !fade && !lowDistance && !reflectionDistance) return;
  const matrix = mesh.instanceMatrix, color = mesh.instanceColor;
  matrix.setUsage(T.DynamicDrawUsage);
  color?.setUsage(T.DynamicDrawUsage);
  surface?.setUsage(T.DynamicDrawUsage);
  const params=surface&&new Float32Array(total*2);
  const matrices = new Float32Array(total * 16);
  const colors = color && new Float32Array(total * 3);
  const cells = [];
  let offset = 0;
  for (const {bounds,ids} of groups.values()) {
    const start = offset;
    for (const i of ids) {
      matrices.set(matrix.array.subarray(i*16,i*16+16), offset*16);
      if (color) colors.set(color.array.subarray(i*3,i*3+3), offset*3);
      if(surface)params.set(surface.array.subarray(i*2,i*2+2),offset*2);
      offset++;
    }
    bounds.expandByScalar(.001);
    cells.push({bounds, visible:1, count:ids.length,
      params:params?.subarray(start*2,offset*2),
      matrices:matrices.subarray(start*16,offset*16), colors:colors?.subarray(start*3,offset*3)});
  }
  const batches = registry(scene);
  // Keep the eye's instances first, followed by off-camera shadow casters.
  // Both passes share the same upload. Only the colour pass uses the prefix.
  let eyeCount=total, allCount=total;
  const before=mesh.onBeforeRender, after=mesh.onAfterRender;
  if(separateCasters){
    mesh.onBeforeRender=function(...args){this.count=eyeCount;before.apply(this,args);};
    mesh.onAfterRender=function(...args){this.count=allCount;after.apply(this,args);};
  }
  function select(view, eye, options, shadow, occlusion, limitRoadDetails) {
    if (!mesh.visible) return;
    let limit = fade ? fade * (options.mobileDecorationScale ?? 1)
      : options.v7Tier === "low" ? lowDistance : 0;
    // Only the reduced-resolution asphalt capture requests this LOD.
    // Keep cells crossing the boundary, and never shorten the main view.
    if(limitRoadDetails && reflectionDistance)limit=Math.min(limit||Infinity,reflectionDistance);
    let changed = false, extra=0;
    for (const c of cells) {
      const casts = shadow === true || (shadow && shadow.intersectsBox(c.bounds));
      const seen = (!separateCasters && casts) || (view.intersectsBox(c.bounds) &&
        (!limit || c.bounds.distanceToPoint(eye) <= limit) && (!tight || !occlusion.hidden(c.bounds)));
      const visible = seen ? 1 : casts ? 2 : 0;
      if(visible===2)extra+=c.count;
      if (c.visible !== visible) { changed = true; c.visible = visible; }
    }
    if(separateCasters)mesh.count=allCount;
    if (!changed) return !tight||mesh.count>0;
    let count = 0;
    for(let pass=1;pass<=(extra?2:1);pass++){
      for (const c of cells) {
        if (c.visible!==pass) continue;
        matrix.array.set(c.matrices, count*16);
        if (color) color.array.set(c.colors, count*3);
        if(surface)surface.array.set(c.params,count*2);
        count += c.count;
      }
    }
    eyeCount=count-extra;
    mesh.count=allCount=count;
    if (!count) return !tight;
    upload(matrix, count);
    if (color) upload(color, count);
    if (surface) upload(surface,count);
  }
  const batch={mesh,select};
  batches.add(batch);
  function detach() {
    batches.delete(batch);
    mesh.removeEventListener("removed", detach);
    if(separateCasters){mesh.onBeforeRender=before;mesh.onAfterRender=after;}
    if (mesh.count === total) return;
    mesh.count = total;
    matrix.array.set(matrices);
    upload(matrix, total);
    if(surface){surface.array.set(params);upload(surface,total);}
    if (color) { color.array.set(colors); upload(color, total); }
  }
  mesh.addEventListener("removed", detach);
}
