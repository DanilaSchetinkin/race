import {skipUnlitPixels} from "./localLighting.js";
import {cullStaticInstances} from "./staticVisibility.js";
import * as T from "three";
import {randomStream} from "./random.js";

// The atlas contains original botanical cut-outs at realistic leaf/flower
// scale, not a whole-tree billboard. Three to four intersecting bent sheets
// make one small crown cluster, instanced throughout a branching skeleton.
const fallbackCanvases=new Map();
const atlasRequests=new Map();
function fallbackTexture(species,seed){
  const key=species+":"+seed;
  if(fallbackCanvases.has(key))return fallbackCanvases.get(key).clone();
  const rand=randomStream(seed),canvas=document.createElement("canvas");
  canvas.width=canvas.height=512;const g=canvas.getContext("2d");
  g.lineCap="round";
  const cherry=species==="cherry",needle=species==="cedar"||species==="pine",fern=species==="fern";
  const n=cherry?42:needle?31:38;
  for(let i=0;i<n;i++){
    const a=rand()*Math.PI*2,r=Math.sqrt(rand())*(177+21*Math.sin(a*7));
    const x=256+Math.cos(a)*r,y=256+Math.sin(a)*r*.83;
    const spread=cherry?27+rand()*22:needle?36+rand()*26:30+rand()*25;
    g.strokeStyle=needle?"#504d3b":"#76614c";g.lineWidth=1+rand()*2.2;
    g.beginPath();g.moveTo(251,352);g.quadraticCurveTo(256+x*.08,280+y*.05,x,y);g.stroke();
    for(let j=0;j<(cherry?55:needle?105:45);j++){
      const a0=rand()*Math.PI*2,d=Math.sqrt(rand())*spread,px=x+Math.cos(a0)*d,py=y+Math.sin(a0)*d;
      const light=cherry?65+rand()*29:needle?19+rand()*23:28+rand()*24;
      const hue=cherry?326+rand()*32:needle?92+rand()*35:77+rand()*38;
      const sat=cherry?19+rand()*23:32+rand()*18;
      g.fillStyle=`hsl(${hue},${sat}%,${light}%)`;
      if(cherry){
        const radius=2.3+rand()*4.1,a1=rand()*Math.PI*2;
        for(let k=0;k<5;k++){
          const q=a1+k*Math.PI*2/5;
          g.beginPath();g.ellipse(px+Math.cos(q)*radius*.54,py+Math.sin(q)*radius*.54,radius*.61,radius*.39,q,0,Math.PI*2);g.fill();
        }
        g.fillStyle="#b4807b70";g.fillRect(px-.75,py-.75,1.5,1.5);
      }else if(needle){
        const length=3+rand()*13,angle=a0+rand()*.65;
        g.strokeStyle=`hsl(${hue},${sat}%,${light}%)`;g.lineWidth=.85+rand()*1.25;
        g.beginPath();g.moveTo(px,py);g.quadraticCurveTo(px+Math.cos(angle)*length*.6,py+Math.sin(angle)*length*.2,px+Math.cos(angle)*length,py+Math.sin(angle)*length);g.stroke();
      }else{
        const l=(fern?6:5)+rand()*8,w=l*(fern?.22:.56);
        g.beginPath();g.ellipse(px,py,w,l,a0,0,Math.PI*2);g.fill();
        g.strokeStyle="#b7c58a38";g.lineWidth=.5;g.beginPath();g.moveTo(px-Math.sin(a0)*l*.65,py+Math.cos(a0)*l*.65);g.lineTo(px+Math.sin(a0)*l*.65,py-Math.cos(a0)*l*.65);g.stroke();
      }
    }
  }
  const texture=new T.CanvasTexture(canvas);
  fallbackCanvases.set(key,texture);
  return texture.clone();
}
const paths={cherry:["cherry-a.webp","cherry-b.webp"],cedar:["cedar.webp","cedar.webp"],pine:["pine.webp","pine.webp"],broadleaf:["broadleaf.webp","broadleaf.webp"],maple:["broadleaf.webp","broadleaf.webp"],fern:["fern.webp","fern.webp"]};
function textureSettings(tex){
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=4;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  return tex;
}
function clusterGeometry(variant,close){
  const vertices=[],uv=[],indices=[],layers=[];
  const angles=close?[0,Math.PI/3,2*Math.PI/3,Math.PI*.39]:[0,Math.PI/2];
  for(let k=0;k<angles.length;k++){
    const a=angles[k]+variant*.43;
    const tilt=k===3?.67:k%2?.15:-.12;
    const matrix=new T.Matrix4().makeRotationFromEuler(new T.Euler(tilt,a,(k%2?1:-1)*.19,"YXZ"));
    const base=vertices.length/3,variation=.87+.13*Math.cos(k*1.41+variant);
    for(let j=0;j<=2;j++)for(let i=0;i<=2;i++){
      const u=i/2,v=j/2,x=(u-.5)*variation,y=(v-.5)*variation;
      const p=new T.Vector3(x,y,.10*Math.cos(x*Math.PI)+.055*Math.cos(y*Math.PI)).applyMatrix4(matrix);
      vertices.push(p.x,p.y,p.z);uv.push(k%2===0?u:1-u,v);layers.push(k>=2?1:0);
      if(i&&j){const q=base+j*3+i;indices.push(q-4,q-3,q,q-4,q,q-1);}
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setAttribute("botanicalLayer",new T.Float32BufferAttribute(layers,1));
  geo.setIndex(indices);geo.computeVertexNormals();geo.userData.botanicalSway=true;
  // Bound the vertex shader's wind in local space, before non-uniform
  // instance scale and rotation. Max displacement is .042 * (1.28, 0, .58).
  geo.computeBoundingBox();
  geo.boundingBox.expandByVector(new T.Vector3(.054,0,.025));
  geo.computeBoundingSphere();
  geo.boundingSphere.radius+=.06;
  if(close)geo.userData.primaryIndexCount=48; // first two sheets; 24 indices each
  return geo;
}

// Each camera selects compact instance lists, including the reflected view.
// The two primary sheets stay at all distances. The other two already fade
// out in the shader, so omit only cells entirely beyond the end of the fade.
export function addForestBatch(scene,mesh,cell=12){
  const geo=mesh.geometry, split=geo.userData.primaryIndexCount;
  if(geo.userData.botanicalSway)mesh.renderOrder=2;
  if(split){
    const detail=mesh.clone();
    detail.name=mesh.name+" · secondary";
    detail.userData.roadReflectionDetail=true;
    detail.geometry=geo.clone();
    detail.geometry.setDrawRange(split,geo.index.count-split);
    geo.setDrawRange(0,split);
    scene.add(detail);
    cullStaticInstances(scene,detail,{cell,fade:74,tight:true});
  }
  scene.add(mesh);
  cullStaticInstances(scene,mesh,{cell,tight:true});
}
// Keep the woody skeleton stationary while tiny outer leaflets respond to a
// spatially coherent breeze. Preserve the calibrated V4 surface normals:
// extreme grazing angles can otherwise create glaring fringe highlights.
function botanicalLighting(mat,species){
  const clock={value:0},weather={value:.55},distanceScale={value:1};
  const amplitude={value:species==="fern"?.042:species==="cherry"?.028:species==="cedar"?.014:.023};
  mat.customProgramCacheKey=()=>"botanical-crown-single-sample";
  mat.onBeforeRender=(_,scene)=>{
    clock.value=(typeof performance!=="undefined"?performance.now():Date.now())*.001;
    const humid=scene.userData.exteriorWet?(scene.userData.weatherBlend??1):0;
    weather.value=.55+T.MathUtils.clamp(humid,0,1)*.45;
    distanceScale.value=scene.userData.mobileDecorationScale??1;
  };
  mat.onBeforeCompile=shader=>{
    skipUnlitPixels(shader);
    shader.uniforms.botanicalClock=clock;
    shader.uniforms.botanicalWeather=weather;
    shader.uniforms.botanicalAmplitude=amplitude;
    shader.uniforms.botanicalDistanceScale=distanceScale;
    shader.vertexShader=`
      attribute float botanicalLayer;
      uniform float botanicalClock,botanicalWeather,botanicalAmplitude,botanicalDistanceScale;
      varying float vBotanicalCoverage;
    `+shader.vertexShader
      .replace("#include <begin_vertex>",`#include <begin_vertex>
        vec3 crownCentre=vec3(modelMatrix[3]);
        #ifdef USE_INSTANCING
          crownCentre=(modelMatrix*instanceMatrix[3]).xyz;
        #endif
        float eyeDist=length(cameraPosition-crownCentre);
        // Only secondary planes fade; the two principal crossed silhouettes
        // remain intact, eliminating obvious whole-tree LOD pops as we drive.
        vBotanicalCoverage=1.-botanicalLayer*smoothstep(43.*botanicalDistanceScale,74.*botanicalDistanceScale,eyeDist);
        float nearWind=1.-smoothstep(24.,78.,eyeDist);
        float phase=dot(crownCentre.xz,vec2(.17,.133));
        float flutter=sin(botanicalClock*1.35+phase)+.28*sin(botanicalClock*3.2+phase*1.71+position.y*4.);
        float edgeFlex=smoothstep(.04,.50,length(position.xz)+.45*abs(position.y));
        transformed.x+=flutter*botanicalAmplitude*edgeFlex*nearWind*botanicalWeather;
        transformed.z+=cos(botanicalClock*1.07+phase*.91)*botanicalAmplitude*.58*edgeFlex*nearWind*botanicalWeather;
        // Beyond LOD range collapse secondary sheets to a degenerate point;
        // no fragment fill from the extra planes, but no CPU object churn.
        if(vBotanicalCoverage<.01)transformed*=0.;
      `);
    shader.fragmentShader=`
      varying float vBotanicalCoverage;
    `+shader.fragmentShader
      // Both passes use the same untinted sprite and UVs.
      .replace("#include <map_fragment>","vec4 leafTex=texture2D(map,vMapUv); diffuseColor*=leafTex;")
      .replace("#include <emissivemap_fragment>","totalEmissiveRadiance*=leafTex.rgb;")
      .replace("#include <alphatest_fragment>",`
        diffuseColor.a*=vBotanicalCoverage;
        #include <alphatest_fragment>
      `);
  };
}
export function botanicalCluster(species,variant,close=true){
  const fallback=textureSettings(fallbackTexture(species,791+variant*131+species.length*17));
  const mat=new T.MeshStandardMaterial({map:fallback,alphaTest:species==="cherry"?.42:.34,alphaToCoverage:false,side:T.DoubleSide,
    roughness:.83,metalness:0,emissive:species==="cherry"?0x422b31:0x263823,emissiveIntensity:species==="cherry"?.12:.16});
  mat.forceSinglePass=true;
  botanicalLighting(mat,species);
  if(typeof window!=="undefined"){
    let disposed=false;mat.addEventListener("dispose",()=>disposed=true);
    // A single asynchronous load/decode per actual bundled sprite. Material
    // clones share the decoded image source and retain independent disposal;
    // switching maps never invalidates another crown's texture.
    const name=paths[species][variant];
    if(!atlasRequests.has(name)){
      atlasRequests.set(name,new T.TextureLoader().setPath(import.meta.env.BASE_URL+"vegetation/").loadAsync(name)
        .then(textureSettings).catch(error=>{atlasRequests.delete(name);throw error;}));
    }
    atlasRequests.get(name).then(source=>{
      if(disposed)return;
      const tex=source.clone();tex.needsUpdate=true;
      mat.map=tex;fallback.dispose();mat.needsUpdate=true;
    }).catch(()=>{/* Procedural local fallback remains available offline. */});
  }
  return [clusterGeometry(variant,close),mat];
}
