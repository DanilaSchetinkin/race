import * as THREE from "three";
import { applyWeatherLook } from "./renderSettings.js";

// A world-space particle field with fixed, seeded velocities. Streaks are
// the short exposure of a moving drop relative to the viewer, not speed-
// dependent lines fixed to the screen. The same draw calls cover all drops.
export function createRain(scene) {
  const count=1400,extent=21,height=15;
  const points=new Float32Array(count*6),rainColors=new Float32Array(points.length);
  const velocities=new Float32Array(count*3),sizes=new Float32Array(count);
  let seed=381;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let j=0;j<count;j++){
    const i=j*6,v=j*3;
    points[i]=(rand()-.5)*extent*2;points[i+1]=rand()*height-4;points[i+2]=(rand()-.5)*extent*2;
    // Larger drops fall faster; smaller ones catch less light.
    sizes[j]=.53+rand()*.65;
    velocities[v]=1.25+(rand()-.5)*1.5;velocities[v+1]=-17-8*sizes[j];velocities[v+2]=.35+(rand()-.5)*.8;
  }
  const geo=new THREE.BufferGeometry(),attr=new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage);
  const rainColorAttr=new THREE.BufferAttribute(rainColors,3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("position",attr);geo.setAttribute("color",rainColorAttr);
  const drops=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0xffffff,vertexColors:true,opacity:.36,transparent:true,depthWrite:false}));
  drops.name="World rain streaks";drops.userData.keep=true;drops.frustumCulled=false;drops.visible=false;scene.add(drops);

  const ringCount=58,segments=12;
  const rings=Array.from({length:ringCount},()=>({x:0,y:0,z:0,gx:0,gz:0,age:1,life:.45}));
  const ringPositions=new Float32Array(ringCount*segments*6),ringColors=new Float32Array(ringPositions.length);
  const ringGeo=new THREE.BufferGeometry();
  const positionAttr=new THREE.BufferAttribute(ringPositions,3).setUsage(THREE.DynamicDrawUsage);
  const colorAttr=new THREE.BufferAttribute(ringColors,3).setUsage(THREE.DynamicDrawUsage);
  ringGeo.setAttribute("position",positionAttr);ringGeo.setAttribute("color",colorAttr);
  const impacts=new THREE.LineSegments(ringGeo,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.25,blending:THREE.AdditiveBlending,depthWrite:false}));
  impacts.name="Rain impacts on road";impacts.userData.keep=true;impacts.visible=false;impacts.frustumCulled=false;scene.add(impacts);
  let road,enabled=false,rainWorld=null,lamps=[],lightRefresh=0,previousCamera=null;
  const nearLamps=[];
  const lightPosition=new THREE.Vector3(),direction=new THREE.Vector3(),viewerVelocity=new THREE.Vector3(),forward=new THREE.Vector3();
  function visibleLight(light){for(let node=light;node;node=node.parent)if(!node.visible)return false;return !!light.parent;}
  function sampleLights(world,camera,dt){
    lightRefresh-=dt;
    if(rainWorld!==world||lightRefresh<=0){
      lightRefresh=.65;rainWorld=world;lamps=[];
      scene.traverse(n=>{if(n.isSpotLight||n.isPointLight)lamps.push(n);});
    }
    nearLamps.length=0;
    for(const light of lamps){
      if(!visibleLight(light))continue;
      light.getWorldPosition(lightPosition);
      const distance=lightPosition.distanceToSquared(camera.position);
      if(distance>38*38||light.intensity<1)continue;
      let beam=null;
      if(light.isSpotLight){light.target.getWorldPosition(direction);beam=direction.sub(lightPosition).normalize().clone();}
      nearLamps.push({p:lightPosition.clone(),color:light.color,beam,cone:light.isSpotLight?Math.cos(light.angle):-1,
        inner:light.isSpotLight?Math.cos(light.angle*(1-light.penumbra)):1,
        range:light.distance||80, strength:Math.min(1.65,light.intensity*.008),d:distance});
    }
    nearLamps.sort((a,b)=>a.d-b.d);nearLamps.length=Math.min(6,nearLamps.length);
  }
  function irradiance(px,py,pz,out){
    let r=.064,g=.100,b=.153;
    for(const L of nearLamps){
      const dx=px-L.p.x,dy=py-L.p.y,dz=pz-L.p.z,d2=dx*dx+dy*dy+dz*dz;
      if(d2>=L.range*L.range||d2>900)continue;
      let cone=1;
      if(L.beam){const d=Math.sqrt(Math.max(.001,d2));
        const cosine=(dx*L.beam.x+dy*L.beam.y+dz*L.beam.z)/d;
        cone=THREE.MathUtils.smoothstep(cosine,L.cone,Math.max(L.cone+.001,L.inner));
      }
      const fall=1-THREE.MathUtils.smoothstep(d2/(L.range*L.range),.42,1);
      const k=L.strength*cone*fall/(1+d2*.075);
      r+=L.color.r*k;g+=L.color.g*k;b+=L.color.b*k;
    }
    out[0]=r;out[1]=g;out[2]=b;
  }
  const lit=[0,0,0];
  return function update(wet,camera,dt,speed=0,particles=true,world=null) {
    // Weather/look and road wetness still update on the lowest graphics tier.
    applyWeatherLook(scene,world,wet,dt);
    if(wet!==enabled||(wet&&!road?.parent)){
      road=scene.getObjectByName("touge-asphalt");if(road)road.material.userData.wet=wet;
    }
    enabled=wet;drops.visible=Boolean(wet&&particles);impacts.visible=Boolean(wet&&particles&&world?.kind==="touge");
    if(!wet||!particles){previousCamera=null;viewerVelocity.set(0,0,0);return;}
    const {x,y,z}=camera.position;
    const step=Math.min(.09,Math.max(0,dt));
    if(previousCamera&&dt>.001){
      direction.copy(camera.position).sub(previousCamera);
      // A restart/free-camera teleport must not stretch every drop into a
      // sheet of lines. Motion exposure is limited, smoothly damped.
      if(direction.length()>15)viewerVelocity.set(0,0,0);
      else viewerVelocity.lerp(direction.multiplyScalar(1/dt).clampLength(0,65),1-Math.exp(-dt*8));
    }else if(!previousCamera)previousCamera=new THREE.Vector3();
    previousCamera.copy(camera.position);camera.getWorldDirection(forward);
    sampleLights(world,camera,step);
    const exposure=.014+Math.min(.004,Math.abs(speed)*.00008);
    drops.material.opacity=.35;
    for(let j=0;j<count;j++){
      const i=j*6,v=j*3;
      points[i]=x+THREE.MathUtils.euclideanModulo(points[i]+velocities[v]*step-x+extent,extent*2)-extent;
      points[i+1]=y+THREE.MathUtils.euclideanModulo(points[i+1]+velocities[v+1]*step-y+4,height)-4;
      points[i+2]=z+THREE.MathUtils.euclideanModulo(points[i+2]+velocities[v+2]*step-z+extent,extent*2)-extent;
      points[i+3]=points[i]-(velocities[v]-viewerVelocity.x)*exposure;
      points[i+4]=points[i+1]-(velocities[v+1]-viewerVelocity.y)*exposure;
      points[i+5]=points[i+2]-(velocities[v+2]-viewerVelocity.z)*exposure;
      const dx=points[i]-x,dy=points[i+1]-y,dz=points[i+2]-z,dist2=dx*dx+dy*dy+dz*dz;
      // Fading at periodic-field boundaries removes popping streaks as the
      // camera advances, and suppresses drops intersecting the cockpit.
      const border=(1-THREE.MathUtils.smoothstep(Math.abs(dx),extent-4,extent))*(1-THREE.MathUtils.smoothstep(Math.abs(dz),extent-4,extent));
      const vertical=THREE.MathUtils.smoothstep(dy,-4,-1.7)*(1-THREE.MathUtils.smoothstep(dy,height-7,height-4));
      const near=THREE.MathUtils.smoothstep(dist2,.60,5.2),far=1-THREE.MathUtils.smoothstep(dist2,245,700);
      const visibility=border*vertical*near*far*sizes[j];
      irradiance(points[i],points[i+1],points[i+2],lit);
      for(let c=0;c<3;c++){rainColors[i+c]=lit[c]*visibility;rainColors[i+3+c]=lit[c]*visibility*.18;}
    }
    attr.needsUpdate=rainColorAttr.needsUpdate=true;
    if(!impacts.visible)return;
    for(let j=0;j<rings.length;j++){
      const ring=rings[j];ring.age+=step;
      if(ring.age>ring.life){
        // Sample along and either side of the viewed direction; off-road hits
        // are invisible and their next attempt is delayed, not retried per frame.
        const along=1+rand()*19, across=(rand()-.5)*17;
        const px=x+forward.x*along-forward.z*across,pz=z+forward.z*along+forward.x*across;
        const hit=world.nearest(px,pz,y-1.6);
        ring.x=px;ring.z=pz;ring.y=hit.sample.point.y+.026;
        const a=world.samples[hit.index].point,b=world.samples[(hit.index+1)%world.samples.length].point;
        const length=Math.hypot(b.x-a.x,b.z-a.z)||1,grade=(b.y-a.y)/length;
        ring.gx=(b.x-a.x)/length*grade;ring.gz=(b.z-a.z)/length*grade;
        ring.age=0;ring.life=.29+rand()*.28;ring.radius=.09+rand()*.12;
        ring.valid=hit.dist<world.roadHalf-.55&&Math.abs(ring.y-(y-1.6))<5;
      }
      const t=Math.min(1,ring.age/ring.life),r=.012+t*(ring.radius||.15);
      const dist=(ring.x-x)**2+(ring.z-z)**2;
      const fade=ring.valid?(1-t)**1.4*Math.min(1,t*9)*(1-THREE.MathUtils.smoothstep(dist,150,360)):.0;
      irradiance(ring.x,ring.y,ring.z,lit);
      for(let k=0;k<segments;k++)for(let e=0;e<2;e++){
        const a=(k+e)*Math.PI*2/segments,idx=(j*segments*2+k*2+e)*3;
        ringPositions[idx]=ring.x+Math.cos(a)*r;ringPositions[idx+1]=ring.y+Math.cos(a)*r*ring.gx+Math.sin(a)*r*ring.gz;ringPositions[idx+2]=ring.z+Math.sin(a)*r;
        ringColors[idx]=(.23+lit[0]*.37)*fade;ringColors[idx+1]=(.30+lit[1]*.37)*fade;ringColors[idx+2]=(.42+lit[2]*.37)*fade;
      }
    }
    positionAttr.needsUpdate=colorAttr.needsUpdate=true;
  };
}
