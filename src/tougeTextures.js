import * as T from 'three';

// Original tileable forest litter and schist materials; texture detail is
// generated and bundled with the project, no runtime remote dependencies.
export function applyTougePbr(material, kind, repeat=1) {
  if(typeof window==='undefined') return;
  const names=kind==='ground'?['forest-ground.jpg','forest-normal.jpg','forest-rough.jpg']:kind==='bark'?['cedar-bark.jpg','cedar-normal.jpg','cedar-rough.jpg']:kind==='concrete'?['shotcrete.jpg','shotcrete-normal.jpg','shotcrete-rough.jpg']:kind==='gravel'?['gravel.jpg','gravel-normal.jpg','gravel-rough.jpg']:['schist.jpg','schist-normal.jpg','schist-rough.jpg'];
  const loader=new T.TextureLoader().setPath(import.meta.env.BASE_URL+'touge-real/');
  material.userData.texturePending=true;
  Promise.allSettled(names.map(name=>loader.loadAsync(name))).then(results=>{
    if(results.some(r=>r.status==='rejected')||material.userData.textureDisposed){
      material.userData.texturePending=false;
      for(const r of results)r.value?.dispose();return;
    }
    const [albedo,normal,rough]=results.map(r=>r.value);
    albedo.colorSpace=T.SRGBColorSpace;normal.colorSpace=T.NoColorSpace;
    if(rough)rough.colorSpace=T.NoColorSpace;
    for(const tex of [albedo,normal,...(rough?[rough]:[])]){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.setScalar(repeat);tex.anisotropy=8;}
    const retired=new Set([material.map,material.normalMap]);
    material.map=albedo;material.normalMap=normal;
    if(rough){retired.add(material.roughnessMap);material.roughnessMap=rough;material.roughness=.95;}
    if(kind==='bark'||kind==='concrete'){retired.add(material.bumpMap);material.bumpMap=null;}
    // Canvas fallback is often shared by map and bumpMap; retire once.
    for(const tex of retired)tex?.dispose();
    material.normalScale.setScalar(kind==='ground'?.68:kind==='bark'?.76:kind==='concrete'?.75:kind==='gravel'?.28:.92);material.userData.texturePending=false;material.needsUpdate=true;
  });
  material.addEventListener('dispose',()=>material.userData.textureDisposed=true);
}

// Layer the forest litter with exposed schist on eroded, steep pockets.
// This is an actual PBR blend (albedo, normals and roughness), not a grey tint.
export function applyTougeTerrainPbr(material){
  applyTougePbr(material,'ground',1.35);
  if(typeof window==='undefined')return;
  const fallback=(rgba,srgb=false)=>{const x=new T.DataTexture(new Uint8Array(rgba),1,1);x.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;x.needsUpdate=true;return x;};
  const albedo={value:fallback([110,105,95,255],true)}, normal={value:fallback([128,128,255,255])}, rough={value:fallback([220,220,220,255])}, ready={value:0};
  const uniforms=[albedo,normal,rough];
  const loader=new T.TextureLoader().setPath(import.meta.env.BASE_URL+'touge-real/');
  Promise.allSettled(['schist.jpg','schist-normal.jpg','schist-rough.jpg'].map(n=>loader.loadAsync(n))).then(results=>{
    if(results.some(r=>r.status==='rejected')||material.userData.textureDisposed){for(const r of results)r.value?.dispose();return;}
    for(let i=0;i<results.length;i++){
      const tex=results[i].value;tex.colorSpace=i===0?T.SRGBColorSpace:T.NoColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;
      uniforms[i].value.dispose();uniforms[i].value=tex;
    }ready.value=1;
  });
  material.addEventListener('dispose',()=>uniforms.forEach(u=>u.value.dispose()));
  material.customProgramCacheKey=()=> 'touge-terrain-blend-v4';
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,{terrainRock:albedo,terrainRockNormal:normal,terrainRockRough:rough,terrainRockReady:ready});
    shader.vertexShader='attribute float rockBlend; varying float vRockBlend; varying vec2 vTerrainUv;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vRockBlend=rockBlend;vTerrainUv=uv;');
    shader.fragmentShader=`uniform sampler2D terrainRock,terrainRockNormal,terrainRockRough;uniform float terrainRockReady;varying float vRockBlend;varying vec2 vTerrainUv;
      float terrainHash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
      float terrainNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(terrainHash(i),terrainHash(i+vec2(1.,0.)),f.x),mix(terrainHash(i+vec2(0.,1.)),terrainHash(i+vec2(1.)),f.x),f.y);}
    `+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 rockUV=vTerrainUv*2.35;
      float flecks=terrainNoise(vTerrainUv*16.4), erosion=terrainNoise(vTerrainUv*2.4);
      float exposed=smoothstep(.35,.68,vRockBlend+flecks*.17+erosion*.15)*terrainRockReady;
      diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(terrainRock,rockUV).rgb,exposed);
    `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>\n roughnessFactor=mix(roughnessFactor,texture2D(terrainRockRough,rockUV).g,exposed);`)
      .replace('#include <normal_fragment_maps>',T.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN=mix(mapN,texture2D(terrainRockNormal,rockUV).xyz*2.-1.,exposed);mapN.xy *= mix(normalScale,vec2(.94),exposed);'));
  };
}

// Weather-rounded boulders with nonuniform layered fractures, smoother than
// a faceted dodecahedron. The indexed shell keeps lighting continuous while
// physical strata interrupt the silhouette and local highlight.
export function stratifiedRockGeometry(seed=1,segments=24){
  const geo=new T.SphereGeometry(1,segments,Math.max(4,Math.round(segments*.67))),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const broad=Math.sin(x*3.4+y*4.8+seed)*Math.cos(z*4.6-x*1.1-seed*.3);
    const fine=Math.sin(x*9.5+z*13.4+seed*.8)*Math.cos(y*10.2-z*6.7);
    const line=y+.27*x-.13*z+.055*broad;
    const strata=.075*Math.tanh(Math.sin(line*22.2+seed*.41)*3.2);
    const chip=.055*Math.tanh(Math.sin(x*10.9-y*8.6+z*7.4+seed)*2.1);
    const radius=.89+.16*broad+.075*fine+strata+chip;
    // Flatten the bedrock's lower lobe; upper strata stay distinct.
    p.setXYZ(i,x*radius+y*.12,(y*radius)*(.82+.07*broad),z*radius+x*.08);
  }
  p.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingSphere();return geo;
}
