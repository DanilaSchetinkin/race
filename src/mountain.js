import * as THREE from "three";
import { randomStream } from "./random.js";

export { plantTrees } from "./landscape.js";

export function dressRoad(road) {
  // Tileable relief with fine aggregate and larger bands of standing water.
  const n=512, pixels=new Uint8Array(n*n*4), rand=randomStream(744);
  for(let i=0;i<n*n;i++){
    const x=i%n*2*Math.PI/n,y=Math.floor(i/n)*2*Math.PI/n;
    const v=Math.sin(6*x+Math.cos(3*y+Math.sin(9*x))*2)+Math.cos(3*y+7*x+Math.cos(13*x+y)*3)+Math.sin(31*x+5*y+Math.sin(9*y)*2);
    pixels[4*i]=Math.round(128+rand()*74-37);
    pixels[4*i+1]=Math.round(128+rand()*60-30);
    pixels[4*i+2]=255;
    pixels[4*i+3]=Math.round(125+v*17+rand()*30);
  }
  const map=new THREE.DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
  map.anisotropy=4;map.needsUpdate=true;
  const m=road.material;
  m.normalMap=map;
  m.normalScale.set(.36,.34);
  const lamps=Array.from({length:4},()=>new THREE.Vector3());
  const wet={value:0};
  m.onBeforeCompile=shader=>{
    shader.uniforms.street={value:lamps};
    shader.uniforms.water=wet;
    shader.fragmentShader="uniform vec3 street[4]; uniform float water;\n"+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`
        float pool=texture2D(normalMap, vNormalMapUv*vec2(1.,.21)).a;
        float lane=abs(vNormalMapUv.x-.5);
        float track=1.-smoothstep(.012,.05,abs(abs(lane-.23)-.073));
        float detail=texture2D(normalMap,vNormalMapUv*vec2(4.,1.4)).r;
        float roughnessFactor=mix(.72,.16+.15*pool-.046*track+.055*detail,water);
        diffuseColor.rgb*=.78+.39*detail;
        diffuseColor.rgb*=mix(1.,.53+pool*.46,water);
        diffuseColor.rgb*=1.-.2*track;
        float line=1.-smoothstep(.003,.005,abs(lane-.455));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.48,.52),line);
      `)
      .replace("#include <opaque_fragment>",`
        if(water>.0){
          outgoingLight*=.62;
          vec3 ray=reflect(-normalize(vViewPosition),normal);
          for(int i=0;i<4;i++){
            vec3 delta=(viewMatrix*vec4(street[i],1.)).xyz+vViewPosition;
            vec3 error=normalize(delta)-ray;
            float lobe=dot(error.xz,error.xz)*110.+error.y*error.y*2.;
            outgoingLight+=vec3(1.,.48,.21)*(.78+pool)*exp(-lobe)/(1.+.004*dot(delta,delta));
          }
        }
        #include <opaque_fragment>
      `);
  };
  const sites=[];
  road.onBeforeRender=(_,scene,cam)=>{
    if(!sites.length) scene.traverse(o=>{if(o.name==="street-lamp") sites.push(o.position)});
    sites.sort((a,b)=>a.distanceToSquared(cam.position)-b.distanceToSquared(cam.position));
    lamps.forEach((v,i)=>v.copy(sites[i]||sites[0]));
    wet.value=m.userData.wet?1:0;
  };
}

export function addCurveBoards(scene,samples,half) {
  const panel=document.createElement("canvas");
  panel.width=128;panel.height=256;
  const g=panel.getContext("2d");
  g.fillStyle="#c31832";g.fillRect(0,0,128,256);
  g.strokeStyle="#fff6e8";g.lineWidth=28;
  for(const y of [65,190]){
    g.beginPath();g.moveTo(92,y-49);g.lineTo(39,y);g.lineTo(92,y+49);g.stroke();
  }
  const map=new THREE.CanvasTexture(panel);
  map.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.55,side:THREE.DoubleSide});
  const geo=new THREE.PlaneGeometry(.76,1.52);
  const boards=new THREE.InstancedMesh(geo,mat,samples.length);
  const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(.07,.72,.07),new THREE.MeshStandardMaterial({color:0x878e98}),samples.length);
  const obj=new THREE.Object3D();
  let count=0;
  for(let i=0;i<samples.length;i+=4){
    const sample=samples[i];
    const bend=sample.normal.dot(samples[(i+7)%samples.length].tangent);
    if(Math.abs(bend)<.21) continue;
    const side=-Math.sign(bend);
    obj.position.copy(sample.point).addScaledVector(sample.normal,side*(half+.98));
    obj.position.y+=1.46;
    obj.rotation.y=Math.atan2(sample.tangent.x,sample.tangent.z)+(side>0?Math.PI:0)+side*.36;
    obj.updateMatrix();
    boards.setMatrixAt(count,obj.matrix);
    obj.position.y-=1.11;
    obj.updateMatrix();
    posts.setMatrixAt(count++,obj.matrix);
  }
  boards.count=count;
  posts.count=count;
  scene.add(boards,posts);
}
