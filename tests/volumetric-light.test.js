import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {coneInterval,registerVolumetricLamp,volumeBudget,VolumetricLightPass} from '../src/volumetricLight.js';
const v=(x,y,z)=>new T.Vector3(x,y,z),apex=v(0,6,0),axis=v(0,-1,0);
test('finite expanding cone has exact side intersection and opaque scene clipping',()=>{
 const hit=coneInterval(v(-10,2,0),v(1,0,0),apex,axis,6,.5);
 assert.ok(Math.abs(hit[0]-8)<1e-8&&Math.abs(hit[1]-12)<1e-8);
 assert.equal(coneInterval(v(-10,2,0),v(1,0,0),apex,axis,6,.5,7.99),null);
 assert.deepEqual(coneInterval(v(-10,2,0),v(1,0,0),apex,axis,6,.5,9),[8,9]);
});
test('parallel axis, inside cone, floor, and backward rays remain finite',()=>{
 assert.deepEqual(coneInterval(v(0,10,0),v(0,-1,0),apex,axis,6,.5),[4,10]);
 assert.deepEqual(coneInterval(v(0,3,0),v(0,-1,0),apex,axis,6,.5),[0,3]);
 assert.equal(coneInterval(v(7,10,0),v(0,-1,0),apex,axis,6,.5),null);
 assert.equal(coneInterval(v(0,-1,0),v(0,-1,0),apex,axis,6,.5),null);
 assert.equal(coneInterval(v(0,8,0),v(1,0,0),apex,axis,6,.5),null);
});
test('registered light preserves world position and target elevation by value',()=>{
 const scene=new T.Scene(),origin=v(1,8,3),aim=v(1,2,3);
 const lamp=registerVolumetricLamp(scene,origin,aim,0xffdbac,{spread:.66,power:.18});
 assert.equal(lamp.length,6);assert.deepEqual(lamp.axis.toArray(),[0,-1,0]);
 origin.y=50;assert.equal(lamp.origin.y,8);assert.equal(scene.userData.volumetricLamps.length,1);
});
test('bounded mobile scattering target rotates; low limits lights and tracing',()=>{
 const landscape=volumeBudget('low',873,393,true),portrait=volumeBudget('low',393,873,true);
 assert.equal(landscape.width,256);assert.equal(portrait.height,256);
 assert.equal(landscape.height,portrait.width);assert.equal(landscape.lamps,6);assert.equal(landscape.shadowSamples,0);
 const high=volumeBudget('high',3840,2160,false);assert.equal(high.width,800);assert.equal(high.lamps,14);assert.equal(high.shadowSamples,3);
});
test('pass selects camera-visible bounded fixtures and rebuilds resolution',()=>{
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(62,16/9,.1,2000);cam.position.set(0,2,10);cam.lookAt(0,2,0);cam.updateMatrixWorld(true);
 for(let i=0;i<20;i++)registerVolumetricLamp(scene,v(0,7,-i*3),v(0,0,-i*3),0xffffff);
 registerVolumetricLamp(scene,v(0,7,90),v(0,0,90),0xffffff);
 const pass=new VolumetricLightPass(scene,cam,false,true);pass.setSize(873,393);pass.setContext('wangan',0,.94,'low');
 assert.equal(pass.select().length,6);assert.ok(pass.selected.every(item=>item.light.origin.z<=0));
 assert.equal(pass.needsSwap,false);assert.equal(pass.stats().width,256);
 assert.equal(pass.volume.texture.type,T.UnsignedByteType);pass.setSize(393,873);assert.equal(pass.stats().height,256);pass.dispose();
});
