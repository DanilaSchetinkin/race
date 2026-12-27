import * as T from 'three';
import { isMobileRenderDevice } from './mobileRender.js';

// The four cockpit assets share the actual mirror insert from the donor GLB.
// This measured perimeter is the FRONT surface, not the rectangular bounds
// of the housing. The original front surface is tilted 8 degrees around X;
// keeping its raw xyz coordinates avoids compounding the tilt or a second
// screen-space rectangle, which caused the earlier crooked black wedges.
const BOUNDARY = [
  [-.08553,1.15124,.18810],[-.09702,1.15429,.18767],[-.10543,1.16262,.18650],[-.10851,1.17400,.18489],
  [-.10851,1.18411,.18347],[-.10543,1.19549,.18187],[-.09702,1.20382,.18069],[-.08553,1.20687,.18026],
  [ .08553,1.20687,.18026],[ .09702,1.20382,.18069],[ .10543,1.19549,.18187],[ .10851,1.18411,.18347],
  [ .10851,1.17400,.18489],[ .10543,1.16262,.18650],[ .09702,1.15429,.18767],[ .08553,1.15124,.18810],
];
const CENTER=new T.Vector3(0,1.179055,.18418);
const FACE_UP=new T.Vector3(0,Math.cos(.14),-Math.sin(.14));
const FACE_NORMAL=new T.Vector3(0,-Math.sin(.14),-Math.cos(.14));
const HALF_WIDTH=.10851, HALF_HEIGHT=.027815/Math.cos(.14);
export const MIRROR_ASPECT=HALF_WIDTH/HALF_HEIGHT;
const _v=new T.Vector3();
/** The small inset covers just the physical rear-view mirror glass. */
export function createMirrorAperture(){
  // Inset by <0.25 mm and move toward the eye by 0.65 mm to prevent z-fighting.
  // Do NOT tilt this mesh separately: the GLB-coordinate perimeter already is.
  const positions=[],uvs=[],normals=[],indices=[];
  function vertex(v){
    const p=v.clone().sub(CENTER).multiplyScalar(.998).add(CENTER).addScaledVector(FACE_NORMAL,.00065);
    positions.push(...p.toArray());normals.push(...FACE_NORMAL.toArray());
    const relative=v.clone().sub(CENTER);
    // Rear camera +X is on its right. The driver looks in +Z, so chassis +X
    // is on screen LEFT. Assign +X -> U=1 for the physically mirrored image.
    uvs.push(.5+.5*relative.x/HALF_WIDTH,.5+.5*relative.dot(FACE_UP)/HALF_HEIGHT);
  }
  vertex(CENTER);
  for(const p of BOUNDARY)vertex(_v.fromArray(p));
  for(let i=0;i<BOUNDARY.length;i++)indices.push(0,i+1,(i+1)%BOUNDARY.length+1);
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeBoundingSphere();return geometry;
}

/** A rear road view projected into the actual mirror aperture. The active
 * driver camera and its position, physics, and controls are untouched. */
export function createRearMirror(renderer,scene){
  // A 62-degree horizontal rear panorama fits the 3.86:1 real glass rather
  // than the overly wide 90-degree projection of the old hardcoded plane.
  const rear=new T.PerspectiveCamera(17.5,MIRROR_ASPECT,.12,260);
  const mobile=isMobileRenderDevice();
  const width=mobile?192:768,height=Math.round(width/MIRROR_ASPECT);
  const target=new T.WebGLRenderTarget(width,height,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,depthBuffer:true,stencilBuffer:false});
  target.texture.name='Rear-view mirror road image';target.texture.generateMipmaps=false;
  target.texture.minFilter=T.LinearFilter;target.texture.magFilter=T.LinearFilter;
  const pane=new T.Mesh(createMirrorAperture(),new T.MeshBasicMaterial({map:target.texture,color:0xffffff,side:T.FrontSide}));
  pane.name='Rear-view mirror calibrated insert';pane.visible=false;pane.frustumCulled=false;pane.castShadow=false;pane.receiveShadow=false;
  let previous=-Infinity,previousQuality;
  function update(chassis,now,quality,eye,permit=()=>true){
    pane.visible=false;
    if(!chassis){pane.removeFromParent();previous=-Infinity;return;}
    if(quality!==previousQuality){
      previousQuality=quality;const w=mobile?(quality==='high'?384:quality==='medium'?256:192):(quality==='high'?768:quality==='medium'?512:256);
      target.setSize(w,Math.round(w/MIRROR_ASPECT));previous=-Infinity;
    }
    if(pane.parent!==chassis){chassis.add(pane);previous=-Infinity;}
    const interval=mobile?(quality==='high'?170:quality==='medium'?290:500):(quality==='high'?50:quality==='medium'?90:200);
    if(now-previous>=interval&&permit(!Number.isFinite(previous))){
      previous=now;chassis.updateWorldMatrix(true,false);
      // Behind the rear bumper of all four cars; centered on the car, not
      // the offset driver's eye. Its view points strictly back in chassis -Z.
      rear.position.set(0,1.17,-2.55).applyMatrix4(chassis.matrixWorld);
      chassis.getWorldQuaternion(rear.quaternion);
      rear.rotateX(-.065);rear.updateMatrixWorld(true);
      const old=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
      try{renderer.shadowMap.autoUpdate=false;renderer.setRenderTarget(target);renderer.render(scene,rear);}
      finally{renderer.setRenderTarget(old);renderer.shadowMap.autoUpdate=shadows;}
    }
    pane.visible=Number.isFinite(previous);
  }
  // Lens shaders use bottom-left UV coordinates, like the WebGL target. A
  // precise projected bounding box prevents rain refraction on cabin glass.
  const corner=new T.Vector3(),rect=new T.Vector4();
  update.screenBounds=(camera)=>{
    if(!pane.visible||!camera)return rect.set(0,0,0,0);
    pane.updateWorldMatrix(true,false);camera.updateMatrixWorld(true);
    let x0=1,y0=1,x1=0,y1=0;
    for(let i=1;i<pane.geometry.attributes.position.count;i++){
      corner.fromBufferAttribute(pane.geometry.attributes.position,i).applyMatrix4(pane.matrixWorld).project(camera);
      if(corner.z>1||corner.z<-1)continue;
      const x=.5+.5*corner.x,y=.5+.5*corner.y;
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    }
    if(x1<=x0||y1<=y0)return rect.set(0,0,0,0);
    return rect.set(Math.max(0,x0-.003),Math.max(0,y0-.003),Math.min(1,x1+.003),Math.min(1,y1+.003));
  };
  return update;
}
