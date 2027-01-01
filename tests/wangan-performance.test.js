import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {registerBuildings,DistrictOcclusion} from "../src/districtOcclusion.js";
import {beginCityBatches,finishCityBatches} from "../src/wanganBatches.js";
import {wanganBatch} from "../src/wanganVisual.js";
import {gateInstanceBounds} from "../src/staticVisibility.js";

function fixture(){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.1,500);
  const culler=new DistrictOcclusion(),frustum=new T.Frustum();
  const shell=new T.Mesh(new T.BoxGeometry(10,10,5),new T.MeshStandardMaterial());
  shell.position.set(0,0,-12.5);scene.add(shell);
  registerBuildings(scene,shell,[{x:0,y:0,z:-12.5,w:10,h:10,d:5}]);
  function prepare(plane){
    camera.lookAt(shell.position);camera.updateMatrixWorld(true);
    frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    if(plane)frustum.planes[5].copy(plane);
    culler.prepare(scene,frustum,camera,camera.position);
  }
  return {scene,camera,shell,culler,prepare};
}
const box=(x,y,z,size=1)=>new T.Box3().setFromCenterAndSize(new T.Vector3(x,y,z),new T.Vector3(size,size,size));

test("district culling retains corners, nearer objects, clipped walls and removed buildings",()=>{
  const {scene,shell,camera,culler,prepare}=fixture();
  prepare();
  assert.ok(culler.hidden(box(0,0,-30)));
  assert.equal(culler.hidden(box(0,0,-8)),false);
  assert.equal(culler.hidden(box(14.5,0,-30,3)),false);
  assert.equal(culler.hidden(box(0,15,-30,3)),false);
  prepare(new T.Plane(new T.Vector3(0,1,0),-1));
  assert.equal(culler.hidden(box(0,1.5,-30)),false);
  assert.ok(culler.hidden(box(0,8,-30)));
  camera.position.set(0,0,-12);prepare();
  assert.equal(culler.hidden(box(0,0,-30)),false);
  camera.position.set(0,0,0);shell.visible=false;prepare();
  assert.equal(culler.hidden(box(0,0,-30)),false);
  shell.visible=true;scene.remove(shell);prepare();
  assert.equal(culler.hidden(box(0,0,-30)),false);
});

test("every hidden test box has all eight sightlines blocked by the solid building",()=>{
  const {camera,culler,prepare,shell}=fixture();
  const wall=new T.Box3().setFromObject(shell),ray=new T.Ray(),hit=new T.Vector3();
  let checked=0;
  for(let i=0;i<16;i++){
    const angle=i*Math.PI/8;
    camera.position.set(20*Math.sin(angle),i%4,20*Math.cos(angle)-12.5);prepare();
    ray.origin.copy(camera.position);
    for(let j=0;j<90;j++){
      const target=box((j*11%41)-20,j%13-6,(j*17%43)-34,1+j%4);
      if(!culler.hidden(target))continue;
      checked++;
      for(let bits=0;bits<8;bits++){
        const point=new T.Vector3((bits&1?target.max:target.min).x,(bits&2?target.max:target.min).y,(bits&4?target.max:target.min).z);
        ray.direction.subVectors(point,ray.origin).normalize();
        assert.ok(ray.intersectBox(wall,hit));
        assert.ok(hit.distanceTo(ray.origin)<point.distanceTo(ray.origin));
      }
    }
  }
  assert.ok(checked>50);
});

test("city batch keeps colour and finish aligned through camera changes and exclusions",()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.1,300);
  const geo=new T.BoxGeometry(),red=new T.MeshStandardMaterial({color:0xff0000,roughness:.375,metalness:.25});
  const blue=new T.MeshStandardMaterial({color:0x0000ff,roughness:.625,metalness:.75});
  const points=z=>Array.from({length:200},(_,i)=>({x:i/200,y:0,z,color:0xffffff}));
  beginCityBatches(scene);
  wanganBatch(scene,"front",red,geo,points(-20));
  wanganBatch(scene,"rear",blue,geo,points(20));
  const emissive=new T.MeshStandardMaterial({emissive:0xffffff});
  const sign=wanganBatch(scene,"sign",emissive,geo,points(-40));
  finishCityBatches(scene);
  assert.equal(scene.children.length,2);
  assert.equal(sign.material,emissive);
  const batch=scene.getObjectByName("Wangan · static city details");
  const surface=batch.geometry.attributes.surfaceParams;
  assert.equal(batch.count,400);
  const t=new T.Matrix4(),c=new T.Color();
  for(const back of [false,true,false]){
    camera.rotation.y=back?Math.PI:0;camera.updateMatrixWorld(true);scene.updateMatrixWorld(true);
    scene.onBeforeRender({},scene,camera);
    assert.equal(batch.count,200);
    batch.getMatrixAt(0,t);batch.getColorAt(0,c);
    assert.equal(t.elements[14],back?20:-20);
    const m=back?blue:red;
    assert.ok(c.equals(m.color));
    assert.equal(surface.getX(0),m.roughness);assert.equal(surface.getY(0),m.metalness);
    scene.onAfterRender({},scene,camera);
  }
  scene.remove(batch);
  assert.equal(batch.count,400);
  assert.equal(surface.getX(300),blue.roughness);
});

test("moving railway bounds follow their parent, then restore visibility",()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(70,1,.1,100),train=new T.Group();
  scene.add(train);
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),1);
  train.add(mesh);gateInstanceBounds(scene,mesh,[box(0,0,0)]);
  for(const z of [20,-20,20]){
    train.position.z=z;scene.updateMatrixWorld(true);
    scene.onBeforeRender({},scene,camera);assert.equal(mesh.visible,z<0);
    scene.onAfterRender({},scene,camera);assert.ok(mesh.visible);
  }
  scene.remove(train);scene.onBeforeRender({},scene,camera);assert.ok(mesh.visible);
});
