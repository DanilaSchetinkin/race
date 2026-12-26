import * as THREE from "three";
import { randomStream } from "./random.js";

export { plantTrees } from "./landscape.js";

function stoneBlocks() {
  const c=document.createElement("canvas");
  c.width=c.height=512;
  const g=c.getContext("2d"), rand=randomStream(492);
  g.fillStyle="#262830";
  g.fillRect(0,0,512,512);
  for(let row=-1;row<=9;row++) {
    for(let col=-1;col<=4;col++) {
      const x=col*128+(row%2)*64, y=row*64;
      g.save();
      g.translate(x,y);
      g.rotate(Math.PI/4);
      const v=Math.floor(77+rand()*35);
      g.fillStyle="#404348";g.fillRect(-43,-43,86,86);
      g.fillStyle="#9f9e96";g.fillRect(-43,-43,83,83);
      g.fillStyle=`rgb(${v},${v+3},${v+4})`;
      g.fillRect(-39,-39,79,79);
      g.restore();
      if(row%4===2 && col%2===0) {
        g.fillStyle="#171c23";
        g.beginPath();g.arc(x,y,6,0,2*Math.PI);g.fill();
        g.fillStyle="#10181142";g.fillRect(x-6,y+4,12,70);
      }
    }
  }
  for(let i=0;i<38000;i++){
    g.fillStyle=rand()<.5?"#11161427":"#faf8df21";
    g.fillRect(rand()*512,rand()*512,1+rand()*2,1+rand()*3);
  }
  for(let i=0;i<300;i++){
    g.fillStyle="#18241511";
    g.fillRect(rand()*512,0,rand()*15,512);
  }
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=4;
  return map;
}

// Keep a clear verge for the chevrons. Taper each cut into the slope
// where the road changes from mountainside to open valley.
export function addRetainingWalls(scene,samples,half,centre) {
  const vertices=[], uvs=[], indices=[], colors=[];
  for(const side of [-1,1]) {
    let distance=0, previous;
    for(let i=0;i<=samples.length;i++){
      const s=samples[i%samples.length];
      const inward=side*((centre.x-s.point.x)*s.normal.x+(centre.z-s.point.z)*s.normal.z);
      const height=THREE.MathUtils.smoothstep(inward,-3,14)*(3.85+.66*Math.cos(s.t*16*Math.PI));
      const foot=s.point.clone().addScaledVector(s.normal,side*(half+2.55));
      if(previous) distance+=foot.distanceTo(previous);
      previous=foot;
      const a=vertices.length/3;
      // Recessed face, concrete cap and bank behind it.
      const profile=[[-1.4,0,.26],[.08,.22,.46],[height,.22+height*.31,.91],
        [height+.14,.21+height*.31,1.22],[height+.14,.65+height*.31,.72],[-1.4,4,.24]];
      for(const [j,[y,offset,light]] of profile.entries()){
        const p=foot.clone().addScaledVector(s.normal,offset*side);
        vertices.push(p.x,p.y+y,p.z);
        uvs.push(distance/4.4,1-(y+1.4)/4.4);
        colors.push(light,light,light);
        if(!i || !j) continue;
        const b=a+j, c=b-profile.length;
        indices.push(c-1,c,b-1,b-1,c,b);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const wall=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    map:stoneBlocks(),side:THREE.DoubleSide,roughness:.92,vertexColors:true
  }));
  wall.receiveShadow=wall.castShadow=true;
  scene.add(wall);
}

// Signed change across ~8 m. Look equally far behind and ahead so the
// high-grip surface ends at the actual exit, including across the lap seam.
export function bendAt(samples, i) {
  const n = samples.length;
  const a = samples[(i - 2 + n) % n].tangent;
  const b = samples[(i + 2) % n].tangent;
  return a.z*b.x - a.x*b.z;
}

export function dressRoad(road, width) {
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
  m.normalScale.set(.48,.46);
  const scanned={value:0};
  if(typeof window!=="undefined"){
    const loader=new THREE.TextureLoader().setPath(import.meta.env.BASE_URL+"pass/");
    const files=["diff","nor_gl","rough"].map(kind=>loader.loadAsync("asphalt_01_"+kind+"_1k.jpg"));
    // Change all three channels together. Retain the procedural fallback
    // when the pass was left before the textures finished loading.
    Promise.allSettled(files).then(results=>{
      if(!road.parent || results.some(r=>r.status==="rejected")){
        for(const r of results) r.value?.dispose();
        return;
      }
      for(const [i,name] of ["map","normalMap","roughnessMap"].entries()){
        const tex=results[i].value;
        tex.colorSpace=i===0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
        tex.anisotropy=8;
          tex.repeat.setScalar(width/3.6);
        m[name].dispose();
        m[name]=tex;
      }
        m.normalScale.setScalar(.93);
      scanned.value=1;
    });
  }
  const lamps=Array.from({length:4},()=>new THREE.Vector3());
  const wet={value:0};
  m.onBeforeCompile=shader=>{
    shader.uniforms.street={value:lamps};
    shader.uniforms.water=wet;
    shader.uniforms.roadWidth={value:width};
    shader.uniforms.scanned=scanned;
    shader.vertexShader="attribute vec2 bend; varying vec2 vBend, vRoad;\n"+shader.vertexShader
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n vBend=bend;vRoad=uv;");
    shader.fragmentShader=`
      uniform vec3 street[4];
      uniform float water, roadWidth, scanned;
      varying vec2 vBend, vRoad;
      // Integrate narrow painted lines over the pixel footprint.
      float paint(float x, float halfWidth, float pixel) {
        return clamp((halfWidth + pixel*.5 - abs(x))/pixel, 0., min(1.,2.*halfWidth/pixel));
      }
    `+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`
        float pool=texture2D(roughnessMap,vRoad*vec2(1.7,.58)).g;
        float grit=texture2D(roughnessMap,vRoughnessMapUv).g;
        vec2 metres=(vRoad-vec2(.5,0.))*roadWidth;
        float side=abs(metres.x);
        float edge=roadWidth*.5-side;
        vec2 px=max(fwidth(metres),vec2(.002));
        float turn=smoothstep(.15,.32,abs(vBend.x));
        float warning=smoothstep(.15,.32,abs(vBend.y))*(1.-turn);
        float track=1.-smoothstep(.12,.59,abs(abs(side-2.78)-.86));
        float grain=texture2D(normalMap,vNormalMapUv).r;
          float aggregate=clamp((grain-.5)*3.2,-.22,.22);
          float wear=clamp(.42+.59*pool+aggregate-.25*track,.16,.95);
        float roughnessFactor=mix(.27+.36*grit,.12+.17*pool,water)-.082*track+.12*(grain-.5);
          diffuseColor.rgb*=mix(vec3(1.6),vec3(.39,.54,.67),scanned)*(.67+.48*pool+aggregate);
        diffuseColor.rgb*=mix(1.,.48+pool*.46,water);
        diffuseColor.rgb*=1.-.41*track;
        // Iron-oxide anti-skid paving through the bends, three-metre
        // cadence on approach. The through line stays visible in rain.
        float rib=paint(mod(metres.y+1.5,3.)-1.5,.51,px.y);
        float inside=smoothstep(.71,.76,edge)*smoothstep(.15,.19,side);
        float red=max(turn,warning*rib)*inside;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.146,.026,.018)*(.46+.52*grit+aggregate),red*wear*.8);
        float stripe=paint(edge-.59,.099,px.x);
        float centre=paint(side,.095,px.x);
        float dash=paint(mod(metres.y+1.5,3.)-1.5,.78,px.y);
        float bars=paint(edge-1.,.135,px.x)*dash*max(warning,turn);
        float white=max(stripe,bars*.8);
        float gutter=1.-smoothstep(.29,.32,edge);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.14,.15)*(.86+.3*grain),gutter*(1.-.86*paint(mod(metres.y,1.)-.5,.014,px.y)));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.9,.89),white*wear);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.36,.018),centre*wear);
        float studs=paint(side-.19,.049,px.x)*paint(mod(metres.y+2.,4.)-2.,.07,px.y);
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
        outgoingLight+=vec3(1.,.31,.014)*(.21*centre*wear+1.55*studs);
        outgoingLight+=vec3(.072,.086,.093)*white*wear;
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
  panel.width=192;panel.height=256;
  const g=panel.getContext("2d");
  g.fillStyle="#323039";g.fillRect(0,0,192,256);
  g.fillStyle="#f1ecda";g.fillRect(5,5,182,246);
  g.fillStyle="#df1313";
  g.beginPath();
  for(const [x,y] of [[15,128],[93,13],[175,13],[97,128],[175,243],[93,243]]) g.lineTo(x,y);
  g.fill();
  for(const y of [22,234]){
    g.fillStyle="#777574";g.beginPath();g.arc(96,y,4,0,Math.PI*2);g.fill();
  }
  const map=new THREE.CanvasTexture(panel);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const mat=new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.49,side:THREE.DoubleSide});
  const geo=new THREE.PlaneGeometry(.93,1.24);
  const boards=new THREE.InstancedMesh(geo,mat,samples.length);
  const posts=new THREE.InstancedMesh(new THREE.BoxGeometry(.07,.72,.07),new THREE.MeshStandardMaterial({color:0x878e98}),samples.length);
  const obj=new THREE.Object3D();
  let count=0;
  for(let i=0;i<samples.length;i+=3){
    const sample=samples[i];
    const bend=bendAt(samples,i+1);
    if(Math.abs(bend)<.18) continue;
    const side=Math.sign(bend);
    obj.position.copy(sample.point).addScaledVector(sample.normal,side*(half+1.12));
    obj.position.y+=1.47;
    // Both signs face approaching traffic. Rotate the print in its plane
    // for a right turn instead of showing the back of a left arrow.
    const yaw=Math.atan2(sample.tangent.x,sample.tangent.z)+Math.PI-side*.62;
    obj.rotation.set(0,yaw,side<0 ? Math.PI : 0,"YXZ");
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
