import * as T from "three";
import { isMobileRenderDevice } from "./mobileRender.js";

// Fit the existing pane, including its curved silhouette; no new rectangle,
// no camera/control offsets. The moon GLB contains both real glass meshes in
// one refractor primitive; split only those triangles by their signed x.
export function planarSideMirrorUV(geometry) {
  geometry.computeBoundingBox();
  const box=geometry.boundingBox, p=geometry.getAttribute("position");
  const uv=new Float32Array(p.count*2),width=Math.max(1e-6,box.max.x-box.min.x),height=Math.max(1e-6,box.max.y-box.min.y);
  for(let i=0;i<p.count;i++){
    // The local +X of a rear-facing camera is seen on the driver's left.
    uv[i*2]=(p.getX(i)-box.min.x)/width;
    uv[i*2+1]=(p.getY(i)-box.min.y)/height;
  }
  geometry.setAttribute("uv",new T.BufferAttribute(uv,2));
  return geometry;
}
export function splitMoonMirrorGeometry(geometry,side) {
  const pos=geometry.getAttribute("position"),idx=geometry.getIndex(),p=[],n=[];
  const norm=geometry.getAttribute("normal");
  const count=idx?idx.count:pos.count;
  for(let i=0;i<count;i+=3){
    const tri=[i,i+1,i+2].map(j=>idx?idx.getX(j):j);
    if(!tri.every(j=>side*pos.getX(j)>.87&&pos.getY(j)>.97&&pos.getY(j)<1.11&&pos.getZ(j)>.47&&pos.getZ(j)<.61))continue;
    for(const j of tri){p.push(pos.getX(j),pos.getY(j),pos.getZ(j));if(norm)n.push(norm.getX(j),norm.getY(j),norm.getZ(j));}
  }
  if(!p.length)return null;
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  if(n.length)g.setAttribute("normal",new T.Float32BufferAttribute(n,3));else g.computeVertexNormals();
  g.computeBoundingSphere();return planarSideMirrorUV(g);
}
export function sideMirrorViewDirection(side) {
  return new T.Vector3(side*.31,-.045,-1).normalize();
}
const qualityProfiles={high:{w:384,h:176,interval:86},medium:{w:256,h:120,interval:150}};
const mobileProfiles={high:{w:240,h:110,interval:240},medium:{w:160,h:74,interval:420}};
const center=new T.Vector3(),p=new T.Vector3(),point=new T.Vector3(),direction=new T.Vector3(),q=new T.Quaternion();
function projectedBounds(node,camera,rect) {
  camera.updateMatrixWorld(true);node.updateWorldMatrix(true,false);
  const a=node.geometry.boundingBox||(()=>{node.geometry.computeBoundingBox();return node.geometry.boundingBox;})();
  let x0=1,y0=1,x1=0,y1=0,found=false;
  for(let i=0;i<8;i++){
    point.set(i&1?a.max.x:a.min.x,i&2?a.max.y:a.min.y,i&4?a.max.z:a.min.z).applyMatrix4(node.matrixWorld).project(camera);
    if(point.z>1||point.z<-1)continue;
    x0=Math.min(x0,(point.x+1)*.5);x1=Math.max(x1,(point.x+1)*.5);y0=Math.min(y0,(point.y+1)*.5);y1=Math.max(y1,(point.y+1)*.5);found=true;
  }
  if(!found||x1<0||y1<0||x0>1||y0>1)return rect.set(0,0,0,0);
  return rect.set(Math.max(0,x0-.002),Math.max(0,y0-.002),Math.min(1,x1+.002),Math.min(1,y1+.002));
}
/**
 * At most one extra low-resolution scene render per interval, only for a
 * pane actually visible within the main camera. Low quality retains probe
 * reflections. The central live mirror is not modified.
 */
export function createSideMirrors(renderer,scene) {
  const mobile=isMobileRenderDevice(),initial=mobile?mobileProfiles.medium:qualityProfiles.high;
  const targets=[-1,1].map(side=>{
    const t=new T.WebGLRenderTarget(initial.w,initial.h,{type:renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true,stencilBuffer:false});
    t.texture.generateMipmaps=false;t.texture.minFilter=T.LinearFilter;t.texture.magFilter=T.LinearFilter;t.texture.name="Live side mirror "+side;
    return {side,target:t,material:new T.MeshBasicMaterial({map:t.texture,color:0xe5edf4,side:T.DoubleSide}),rect:new T.Vector4(),entry:null,updated:-Infinity,valid:false};
  });
  const rear=new T.PerspectiveCamera(29,384/176,.14,220);
  let attached=null,quality=null,previous=-Infinity,native=null,nativeVisible=true;
  const restore=()=>{
    for(const t of targets){
      if(t.entry){
        const {pane,original,owned}=t.entry;
        if(owned){pane.removeFromParent();pane.geometry.dispose();}
        else {pane.geometry.dispose();pane.geometry=original.geometry;pane.material=original.material;}
        t.entry=null;
      }
      t.valid=false;t.updated=-Infinity;t.rect.set(0,0,0,0);
    }
    if(native)native.visible=nativeVisible;
    native=null;attached=null;previous=-Infinity;
  };
  function bind(chassis){
    attached=chassis;chassis.updateWorldMatrix(true,true);
    const generic=[];let moon=null;
    chassis.traverse(node=>{
      if(!node.isMesh)return;
      if(node.name==="Side mirror convex environment glass")generic.push(node);
      if(/^Greenhouse[_ ]Refractor$/i.test(node.name))moon=node;
    });
    if(generic.length===2){
      for(const pane of generic){
        pane.getWorldPosition(center);chassis.worldToLocal(center);
        const t=targets[center.x<0?0:1];
        const original={geometry:pane.geometry,material:pane.material};
        pane.geometry=planarSideMirrorUV(pane.geometry.clone());
        t.entry={pane,original,owned:false};
      }
    }else if(moon){
      const parts=targets.map(t=>splitMoonMirrorGeometry(moon.geometry,t.side));
      // Never hide a native object unless both calibrated glass surfaces exist.
      if(parts.every(Boolean)){
        native=moon;nativeVisible=moon.visible;
        for(let i=0;i<2;i++){
          const pane=new T.Mesh(parts[i],moon.material);
          pane.name="S15 native live mirror insert "+targets[i].side;
          pane.position.copy(moon.position);pane.quaternion.copy(moon.quaternion);pane.scale.copy(moon.scale);
          pane.castShadow=false;pane.receiveShadow=false;moon.parent.add(pane);
          // Keep the original in place until the first live texture exists.
          pane.visible=false;targets[i].entry={pane,source:moon,original:{material:moon.material},owned:true};
        }
      } else for(const g of parts)g?.dispose();
    }
  }
  const update=(chassis,mainCamera,now=0,name="low",permit=()=>true)=>{
    const profile=(mobile?mobileProfiles:qualityProfiles)[name];
    if(!chassis||!profile||!mainCamera){if(attached)restore();return;}
    if(chassis!==attached){if(attached)restore();bind(chassis);}
    if(name!==quality){
      quality=name;for(const t of targets){t.target.setSize(profile.w,profile.h);t.valid=false;t.updated=-Infinity;if(t.entry)t.entry.pane.material=t.entry.original.material;}
      rear.aspect=profile.w/profile.h;rear.updateProjectionMatrix();previous=-Infinity;
    }
    const visible=[];
    for(const t of targets){
      if(!t.entry)continue;
      projectedBounds(t.entry.pane,mainCamera,t.rect);
      if(t.rect.z-t.rect.x>.003&&t.rect.w-t.rect.y>.003)visible.push(t);
    }
    if(!visible.length||now-previous<profile.interval||!permit())return;
    visible.sort((a,b)=>a.updated-b.updated);
    const t=visible[0],entry=t.entry;
    previous=now;
    entry.pane.geometry.computeBoundingBox();entry.pane.geometry.boundingBox.getCenter(center);
    entry.pane.updateWorldMatrix(true,false);
    center.applyMatrix4(entry.pane.matrixWorld);
    chassis.updateWorldMatrix(true,false);
    // Offset from the rear-facing glass, outboard and slightly behind it,
    // keeping the near plane beyond the housing. The ray faces rear/outward.
    p.copy(center);chassis.getWorldQuaternion(q);
    direction.copy(sideMirrorViewDirection(t.side)).applyQuaternion(q);
    p.addScaledVector(direction,.12);
    rear.position.copy(p);rear.up.set(0,1,0).applyQuaternion(q);
    rear.lookAt(point.copy(p).add(direction));rear.updateMatrixWorld(true);
    const oldTarget=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
    const visibility=targets.map(x=>x.entry?.pane.visible);
    try{
      // Prevent a pane from rendering another pane's render target.
      for(const x of targets)if(x.entry)x.entry.pane.visible=false;
      renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(t.target);renderer.render(scene,rear);
      t.valid=true;t.updated=now;
    }finally{
      renderer.setRenderTarget(oldTarget);renderer.shadowMap.autoUpdate=shadows;
      for(let i=0;i<targets.length;i++){const x=targets[i];if(x.entry)x.entry.pane.visible=visibility[i];}
    }
    if(t.valid){
      entry.pane.material=t.material;entry.pane.visible=true;
      if(native){
        native.visible=false;
        for(const x of targets)if(x.entry){
          // Unseen side still has the original appearance until rendered.
          if(!x.valid)x.entry.pane.material=x.entry.original.material;
          x.entry.pane.visible=true;
        }
      }
    }
  };
  update.screenBounds=()=>targets.map(t=>t.valid?t.rect:t.rect.set(0,0,0,0));
  return update;
}
