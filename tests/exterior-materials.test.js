import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { vehicleSurfaceProfile, coatVehiclePanel, surfaceWeather, exteriorGlazing, reliefLens } from '../src/exteriorV3.js';
import { tireSurface, rotorSurface } from '../src/exteriorDetail.js';

const trims=['kaze','rx7','aoyama','s15','s15-night'];
test('calibrated paint layers preserve geometry and original material for five body trims',()=>{
  for(const id of trims){
    const profile=vehicleSurfaceProfile[id];
    const root=new T.Group(), original=new T.MeshPhysicalMaterial({color:0x9ca5ab}), mesh=new T.Mesh(new T.BoxGeometry(1.7,.8,4),original);
    root.add(mesh);
    const before=Array.from(mesh.geometry.attributes.position.array);
    const spec={id:id==='s15-night'?'s15':id,finish:id==='s15-night'?'night':'moon',width:1.9,height:1.3,length:4.4};
    coatVehiclePanel(mesh,root,spec);
    for(const [key,value] of Object.entries(profile)){assert.equal(mesh.material[key],value);assert.ok(Number.isFinite(value)&&value>=0&&value<=1.5);}
    assert.notEqual(mesh.material,original);
    assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),before);
    assert.equal(mesh.geometry.attributes.position.count,mesh.geometry.attributes.finishCoord.count);
    assert.ok(Array.from(mesh.geometry.attributes.finishCoord.array).every(Number.isFinite));
  }
  assert.ok(vehicleSurfaceProfile.kaze.metalness<vehicleSurfaceProfile.rx7.metalness);
  assert.ok(vehicleSurfaceProfile['s15-night'].clearcoatRoughness>vehicleSurfaceProfile.s15.clearcoatRoughness);
});
test('weather material follows finite continuous weatherBlend while retaining explicit wet showroom flag',()=>{
  for(const blend of [0,.15,.5,.9,1]){
    assert.equal(surfaceWeather({userData:{weatherBlend:blend,exteriorWet:blend>.5}}),blend);
  }
  assert.equal(surfaceWeather({userData:{exteriorWet:true}}),1);
  assert.equal(surfaceWeather({userData:{exteriorWet:false}}),0);
  assert.equal(surfaceWeather({userData:{weatherBlend:7}}),1);
  assert.equal(surfaceWeather({userData:{weatherBlend:-3}}),0);
});
test('glass, lamps, tires and rotors use dielectric/conductor properties and model-specific tread data',()=>{
  const treadHashes=[];
  for(const id of trims.slice(0,4)){
    const spec={id,width:1.9,height:1.3,length:4.4};
    const root=new T.Group(), lens=new T.Mesh(new T.BoxGeometry(.4,.13,.025),new T.MeshStandardMaterial());root.add(lens);
    const lamp=reliefLens(lens,root,spec,'rear');
    assert.equal(lamp.ior,1.5);assert.ok(lamp.emissiveIntensity>0);
    const glass=new T.Mesh(new T.BoxGeometry(1,.4,.01),new T.MeshStandardMaterial());root.add(glass);
    const g=exteriorGlazing(glass,.38);
    assert.equal(g.ior,1.52);assert.equal(g.metalness,0);assert.equal(g.depthWrite,false);
    const tire=tireSurface(new T.MeshStandardMaterial(),true,id);
    assert.equal(tire.metalness,0);assert.ok(tire.bumpMap.image.data.length>0&&tire.bumpScale<.01);
    treadHashes.push(tire.bumpMap.image.data.reduce((x,y)=>x+y,0));
    const rotor=rotorSurface(new T.MeshStandardMaterial(),id,true);
    assert.ok(rotor.metalness>.9&&rotor.bumpScale<.001);
  }
  assert.equal(new Set(treadHashes).size,4);
});
