import {makeWearUniform} from './pbrWearV62.js';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Car-local coordinates are baked before the model is driven. Road spray and
// lighting patterns move with the vehicle, never swim through world space.
function localFinishCoordinates(mesh, root, spec) {
  root.updateMatrixWorld(true);
  const geo=mesh.geometry=mesh.geometry.clone(), pos=geo.attributes.position;
  const matrix=new T.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const values=new Float32Array(pos.count*3), v=new T.Vector3();
  for(let i=0;i<pos.count;i++) {
    v.fromBufferAttribute(pos,i).applyMatrix4(matrix);
    values[3*i]=v.x; values[3*i+1]=v.y/Math.max(.5,spec.height); values[3*i+2]=v.z;
  }
  geo.setAttribute('finishCoord',new T.BufferAttribute(values,3));
}

// Calibrated layers by actual finish rather than a single high-metalness
// shader for every model. KAZE is older solid enamel; RX-7's warm metallic
// pigment is less metal-rich than AOYAMA silver-blue. Night's dark paint has
// a broader clearcoat lobe so low-poly donor folds don't become chrome.
export const vehicleSurfaceProfile = Object.freeze({
  kaze:Object.freeze({roughness:.38,metalness:.055,clearcoat:.88,clearcoatRoughness:.16,envMapIntensity:1.04,specularIntensity:.90,ior:1.47}),
  rx7:Object.freeze({roughness:.30,metalness:.26,clearcoat:.97,clearcoatRoughness:.115,envMapIntensity:1.07,specularIntensity:.92,ior:1.47}),
  aoyama:Object.freeze({roughness:.28,metalness:.43,clearcoat:.95,clearcoatRoughness:.125,envMapIntensity:1.10,specularIntensity:.91,ior:1.48}),
  s15:Object.freeze({roughness:.30,metalness:.35,clearcoat:.96,clearcoatRoughness:.125,envMapIntensity:1.08,specularIntensity:.91,ior:1.48}),
  's15-night':Object.freeze({roughness:.38,metalness:.19,clearcoat:.90,clearcoatRoughness:.185,envMapIntensity:.97,specularIntensity:.87,ior:1.47})
});
export function surfaceWeather(scene,uiWet=false) {
  // The actual weather renderer eases weatherBlend rather than popping
  // from dry to polished rain material. A separate scene flag supports the
  // showroom and offline tests without relying on HTML state.
  const blend=scene.userData.weatherBlend;
  const wet=scene.userData.exteriorWet===true || (uiWet&&!!scene.environment&&scene.userData.tougeEnvironment===scene.environment);
  return Number.isFinite(blend) ? T.MathUtils.clamp(blend,0,1) : wet?1:0;
}
export function coatVehiclePanel(mesh,root,spec) {
  const mat=mesh.material;
  if(!mat.isMeshPhysicalMaterial || mat.transparent || mat.userData.v3Coat) return;
  localFinishCoordinates(mesh,root,spec);
  const m=mesh.material=mat.clone();
  Object.assign(m,vehicleSurfaceProfile[spec.id==='s15'&&spec.finish==='night'?'s15-night':spec.id]||vehicleSurfaceProfile.s15);
  if(!mat.normalMap) {m.bumpMap=null;m.bumpScale=0;}
  m.userData.v3Coat=true;
  const wetness={value:0};
  m.onBeforeRender=(_,scene)=>{
    const rain=typeof document!=='undefined'&&document.getElementById('rain')?.value==='wet';
    wetness.value=surfaceWeather(scene,rain);
  };
  const scratch62=makeWearUniform(m,'clearcoat-micro.png');
  m.customProgramCacheKey=()=> 'drift-paint-v62';
  m.onBeforeCompile=shader=>{
    shader.uniforms.exteriorWet=wetness;shader.uniforms.v62Scratch=scratch62;
    shader.uniforms.vehicleExtent={value:new T.Vector2(spec.length*.5,spec.width*.5)};
    shader.vertexShader='attribute vec3 finishCoord; varying vec3 vFinishCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFinishCoord=finishCoord;');
    shader.fragmentShader=`varying vec3 vFinishCoord; uniform float exteriorWet; uniform vec2 vehicleExtent; uniform sampler2D v62Scratch;
      float exteriorHash(vec3 p) { p=fract(p*0.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z); }
      float exteriorNoise(vec3 p){vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(exteriorHash(i),exteriorHash(i+vec3(1,0,0)),f.x),mix(exteriorHash(i+vec3(0,1,0)),exteriorHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(exteriorHash(i+vec3(0,0,1)),exteriorHash(i+vec3(1,0,1)),f.x),mix(exteriorHash(i+vec3(0,1,1)),exteriorHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
      vec3 exteriorBump(vec3 viewPos,vec3 n,float h,float amp){
        vec3 sx=dFdx(viewPos),sy=dFdy(viewPos);
        vec3 r1=cross(sy,n),r2=cross(n,sx);
        float det=dot(sx,r1);
        vec3 grad=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
        return normalize(max(abs(det),1e-8)*n-grad*amp);
      }
      `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        vec3 fc=vFinishCoord;
        float pixels=max(length(dFdx(fc)),length(dFdy(fc)));
        float detail=1.-smoothstep(.20,.75,pixels*111.);
        // Scratch projection is fixed to the car (not world/camera) and
        // changes only between the broad surfaces. The mipmapped scalar
        // affects the clear varnish, not orange pigment or UV decals.
        vec3 axis62=abs(cross(dFdx(fc),dFdy(fc)));
        vec2 scratchUV=axis62.y>max(axis62.x,axis62.z)?fc.xz:(axis62.x>axis62.z?fc.zy:fc.xy);
        float scratchMask62=texture2D(v62Scratch,scratchUV*1.65+vec2(.17,.39)).r;
        float scratch62=scratchMask62*(1.-smoothstep(.0025,.018,pixels));
        float wing62=smoothstep(.64,.83,-fc.z/vehicleExtent.x)*smoothstep(.62,.85,fc.y);

        float medium=1.-smoothstep(.28,.92,pixels*34.);
        float blotch=exteriorNoise(fc*vec3(5.,9.,6.));
        float peel=medium>.001?exteriorNoise(fc*vec3(34.,39.,34.)):.5;
        float flake=detail>.001?exteriorNoise(fc*111.):.5;
        // Road spray rises behind the wheels and collects on the rockers,
        // never as a uniform black gradient over doors and glass.
        float side=smoothstep(.57,.89,abs(fc.x)/vehicleExtent.y);
        float axle=1.-smoothstep(.12,.48,abs(abs(fc.z)/vehicleExtent.x-.59));
        float lower=1.-smoothstep(.105,.39,fc.y);
        float mist=side*axle*lower;
        float wash=lower*(.14+.60*blotch)+mist*.23;
        float speck=detail*smoothstep(.70,.87,flake)*lower*(.42+.58*mist);
        // Millimetre droplets on all exposed panels; long vertical runoff
        // streaks, filtered by screen derivatives for stable distance.
        float bead=0.,runoff=0.;
        if(exteriorWet>.001){
          if(detail>.001){
            vec3 q=fc*vec3(111.,93.,111.);
            float drop=exteriorNoise(q);
            bead=detail*smoothstep(.67,.84,drop)*(1.-wash*.55)*exteriorWet;
          }
          if(medium>.001)runoff=medium*smoothstep(.68,.87,exteriorNoise(fc*vec3(47.,5.5,53.)))*(1.-lower*.53)*exteriorWet;
        }
        // Dust desaturates paint instead of merely dimming it. Rain film
        // darkens the lower residue and keeps realistic broad reflections.
        vec3 dust=vec3(.118,.105,.087);
        diffuseColor.rgb=mix(diffuseColor.rgb,dust,wash*(.10+speck*.22));
        diffuseColor.rgb*=1.-speck*.10;
        diffuseColor.rgb*=1.-exteriorWet*.055*wash;
        roughnessFactor=clamp(roughnessFactor+(blotch-.5)*.021+wash*.16+(flake-.5)*.04*detail-exteriorWet*.034,.20,.74);
      `).replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        normal=exteriorBump(-vViewPosition,normal,(peel-.5)*medium*.55+(flake-.5)*detail*.28, .00028);
      `).replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
          clearcoatNormal=exteriorBump(-vViewPosition,clearcoatNormal,(peel-.5)*medium*.5+bead*.48+runoff*.14-scratch62*.48,.00043);
        #endif
      `).replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoatRoughness=clamp(material.clearcoatRoughness+wash*.10+(peel-.5)*.022*medium-exteriorWet*.032+bead*.025+scratch62*.23-wing62*.025,.075,.46);
          material.clearcoat*=clamp(1.-wash*.22+exteriorWet*.045-scratch62*.065,0.,1.);
        #endif
      `);
  };
}

// Dark recessed mesh against a satin lip: not black painted bodywork.
export function recessedGrille(material) {
  material.color.setHex(0x101214);
  material.roughness=.79;material.metalness=.12;material.envMapIntensity=.54;
  if(material.isMeshPhysicalMaterial){material.clearcoat=0;material.clearcoatRoughness=.45;}
  return material;
}

// The RX-7 donor has intake backs and splitter in one black material.
// Keep the splitter smooth; a dark expanded-metal screen is confined to
// front-facing recessed surfaces, in car-local metric coordinates.
export function rx7GrilleDetail(mesh,root,spec){
  localFinishCoordinates(mesh,root,spec);
  const m=mesh.material;
  m.customProgramCacheKey=()=> 'rx7-grille-v62';
  m.onBeforeCompile=shader=>{
    shader.uniforms.grilleExtent={value:new T.Vector2(spec.length,spec.height)};
    shader.vertexShader='attribute vec3 finishCoord; varying vec3 vFinishCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFinishCoord=finishCoord;');
    shader.fragmentShader='varying vec3 vFinishCoord; uniform vec2 grilleExtent;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      vec3 grilleN=abs(cross(dFdx(vFinishCoord),dFdy(vFinishCoord)));
      float frontFacing=grilleN.z/max(dot(grilleN,vec3(1.)),.00000001);
      float recess=smoothstep(.34,.41,vFinishCoord.z/grilleExtent.x)*smoothstep(.15,.23,vFinishCoord.y)*(1.-smoothstep(.53,.60,vFinishCoord.y))*smoothstep(.38,.72,frontFacing);
      vec2 meshUV=vec2(vFinishCoord.x,vFinishCoord.y*grilleExtent.y)*74.;
      vec2 weave=vec2(meshUV.x+meshUV.y,meshUV.x-meshUV.y);
      vec2 d=abs(fract(weave+.5)-.5);
      vec2 aa=max(fwidth(weave),vec2(.018));
      vec2 wire=clamp((vec2(.055)+aa*.5-d)/aa,vec2(0.),min(vec2(1.),vec2(.11)/aa));
      float coverage=max(wire.x,wire.y)*recess;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.016,.020,.023),coverage*.82);
      roughnessFactor=mix(roughnessFactor,.53,coverage*.70);
    `);
  };
  return m;
}

// Real windshield reflection is stronger at grazing incidence. Keep smoked
// glass dielectric and transparent head-on; no expensive screen transmission.
// Separate windows from painted trim and lamp covers before using this.
export function exteriorGlazing(mesh,prefer=.38) {
  const old=mesh.material;
  const mat=new T.MeshPhysicalMaterial();
  T.MeshStandardMaterial.prototype.copy.call(mat,old);
  mat.color.setHex(0x344047);mat.metalness=0;mat.roughness=.085;
  mat.clearcoat=.18;mat.clearcoatRoughness=.095;mat.ior=1.52;
  mat.specularIntensity=1;mat.envMapIntensity=1.05;mat.transparent=true;mat.depthWrite=false;
  mat.opacity=prefer;mat.side=T.DoubleSide;mat.alphaTest=0;
  mat.userData.tintable=true;
  mat.name=old.name;
  mat.customProgramCacheKey=()=> 'drift-smoke-glass-v62';
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float grazing = pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),5.);
      float fresnel=.04258+.95742*grazing;
      diffuseColor.a=clamp(diffuseColor.a+(1.-diffuseColor.a)*fresnel*.90,0.,.92);
      #include <opaque_fragment>
    `);
  };
  mesh.material=mat;mesh.castShadow=false;mesh.renderOrder=3;
  return mat;
}

// Exterior-only cabin silhouette for older imported shells which were never
// authored with a finished real cabin. Based on window bounds, it can only be
// seen through glass. Native S15 already has a modeled cockpit so skip it.
// This group is automatically hidden by installInterior when inside the car.
export function addCabinSilhouette(root,spec,glassParts) {
  if(!glassParts.length || spec.id==='s15')return;
  root.updateMatrixWorld(true);
  const worldToRoot=new T.Matrix4().copy(root.matrixWorld).invert();
  const box=new T.Box3(), p=new T.Vector3();
  for(const window of glassParts){
    const m=worldToRoot.clone().multiply(window.matrixWorld);
    const attr=window.geometry.attributes.position;
    for(let i=0;i<attr.count;i++)box.expandByPoint(p.fromBufferAttribute(attr,i).applyMatrix4(m));
  }
  if(box.isEmpty())return;
  const center=box.getCenter(new T.Vector3()), size=box.getSize(new T.Vector3());
  // Guard against actual window material also covering unrelated panels.
  const width=Math.min(spec.width*.75,size.x*.92), length=Math.min(spec.length*.49,size.z*.95);
  if(width<.8||length<.85)return;
  const base=Math.max(.31, Math.min(spec.height*.64, box.min.y-.035));
  const top=Math.max(base+.22,Math.min(box.max.y-.07,spec.height*.88));
  const z=T.MathUtils.clamp(center.z,-spec.length*.22,spec.length*.15);
  const group=new T.Group();group.name='Exterior cabin silhouettes';
  const mat=new T.MeshStandardMaterial({color:0x21242a,roughness:.89});
  const dark=new T.MeshStandardMaterial({color:0x11151a,roughness:.74});
  const detail=new T.MeshStandardMaterial({color:0x43464d,roughness:.59,metalness:.15});
  function part(geometry,material,x,y,z,rx=0){const mesh=new T.Mesh(geometry,material);mesh.position.set(x,y,z);mesh.rotation.x=rx;mesh.castShadow=false;mesh.receiveShadow=true;group.add(mesh);return mesh;}
  for(const side of [-1,1]){
    const x=side*width*.255, front=z+length*.10;
    part(new RoundedBoxGeometry(width*.34,.16,length*.28,2,.055),mat,x,base-.12,front);
    part(new RoundedBoxGeometry(width*.32,Math.max(.24,top-base),.16,2,.055),mat,x,(base+top)/2,front-length*.10,-.18);
    part(new RoundedBoxGeometry(width*.19,.14,.12,2,.045),mat,x,top-.055,front-length*.135,-.18);
  }
  // Rear parcel shelf and dash: no solid wall across windows. Low silhouettes
  // around the original beltline, plus a right-hand-drive wheel and hub.
  part(new RoundedBoxGeometry(width*.86,.11,length*.23,2,.033),dark,0,base-.05,z+length*.39);
  part(new RoundedBoxGeometry(width*.84,.15,length*.24,2,.036),dark,0,base-.15,z-length*.37);
  const steering=part(new T.TorusGeometry(.144,.019,8,36),dark,width*.25,base+.075,z+length*.235,-.32);
  const hub=part(new T.CylinderGeometry(.052,.052,.025,16),detail,width*.25,base+.075,z+length*.235,Math.PI/2-.32);
  root.add(group);
}

// Fine lens relief and subtle stepped reflectors fitted to existing front or
// rear lamp meshes, not decals that would extend beyond the actual body.
export function reliefLens(mesh,root,spec,kind) {
  localFinishCoordinates(mesh,root,spec);
  const mat=mesh.material;
  const m=new T.MeshPhysicalMaterial();
  T.MeshStandardMaterial.prototype.copy.call(m,mat);
  m.name=mat.name;m.color.setHex(kind==='rear'?0x4f1016:0x7d8692);
  m.roughness=.19;m.metalness=.025;m.clearcoat=.48;m.clearcoatRoughness=.105;m.ior=1.50;m.envMapIntensity=1.06;
  m.emissive.setHex(kind==='rear'?0xff0b1c:spec.id==='kaze'?0xffecd0:0xe7f0ff);m.emissiveIntensity=kind==='rear'?1.18:1.76;
  // Keep the original texture but don't paint the clear lens over the whole
  // lamp at a single brightness. Atlas masks also remain in the emissive map.
  const box=new T.Box3().setFromObject(mesh,true), y0=box.min.y, y1=box.max.y;
  const h=Math.max(.02,y1-y0);
  if (kind==="front") m.userData.lowBeamLens=true;
  m.customProgramCacheKey=()=>`drift-optics-v64-${spec.id}-${kind}`;
  m.onBeforeCompile=shader=>{
    shader.uniforms.lensY={value:new T.Vector2(y0/spec.height,h/spec.height)};
    shader.vertexShader='attribute vec3 finishCoord; varying vec3 vLensCoord;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vLensCoord=finishCoord;');
    shader.fragmentShader=`varying vec3 vLensCoord; uniform vec2 lensY;\n`+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      float x=abs(vLensCoord.x),y=clamp((vLensCoord.y-lensY.x)/lensY.y,0.,1.);
      float rim=smoothstep(.04,.16,y)*(1.-smoothstep(.84,.97,y));
      float aaX=clamp(fwidth(x*125.),.015,.45),aaY=clamp(fwidth(y*19.),.015,.45);
      float glassRibs=mix(1.-smoothstep(.24-aaX,.39+aaX,abs(fract(x*125.)-.5)),.60,smoothstep(.20,.44,aaX));
      float fineRibs=mix(1.-smoothstep(.24-aaY,.39+aaY,abs(fract(y*19.)-.5)),.60,smoothstep(.20,.44,aaY));
      // Prismatic cells and darker internal separators, with antialiasing at distance.
      float prism=.66+.25*glassRibs+.09*fineRibs;
      float cell=glassRibs*fineRibs;
      diffuseColor.rgb*=.79+.21*cell;
      ${kind==='rear' ? spec.id==='aoyama' ? `
        float lumY=vLensCoord.y*${spec.height.toFixed(3)};
        float outerRadius=length(vec2((x-.655)/.093,(lumY-.786)/.091));
        float innerRadius=length(vec2((x-.461)/.071,(lumY-.768)/.071));
        float radius=min(outerRadius,innerRadius);
        float lens=1.-smoothstep(.91,1.08,radius);
        float ring=smoothstep(.55,.65,radius)*(1.-smoothstep(.84,1.,radius));
        float core=(1.-smoothstep(.46,.79,radius))*.30;
        totalEmissiveRadiance*=lens*(.09+ring*.82+core)*prism;
        diffuseColor.rgb*=.39+.61*lens;
      ` : spec.id==='rx7' ? `
        float pupil=abs(fract(x*9.4)-.5); float rr=length(vec2(pupil,(y-.5)*.8));
        float signal=1.-smoothstep(.34,.48,rr);float ring=smoothstep(.13,.21,rr)*(1.-smoothstep(.32,.44,rr));
        totalEmissiveRadiance*=rim*(.12+.55*signal+.34*ring)*prism;
      ` : `
        float lamp=1.-smoothstep(.12,.22,abs(y-.5));
        totalEmissiveRadiance*=rim*(.20+lamp*.80)*prism;
      ` : spec.id==='kaze' ? `
        float fluting=.63+.37*glassRibs; float rows=.72+.28*fineRibs;
        totalEmissiveRadiance*=rim*(.27+fluting*.73)*rows;
      ` : `
        float rr=length(vec2(fract(x*6.4)-.5,(y-.49)*.84));
        float projector=1.-smoothstep(.22,.38,rr);
        float ring=smoothstep(.21,.26,rr)*(1.-smoothstep(.38,.47,rr));
        float edge=1.-smoothstep(.026,.066,abs(y-.24));
        totalEmissiveRadiance*=rim*(.045+projector*.95+ring*.36+edge*.18)*prism;
        diffuseColor.rgb*=.56+.44*projector;
      `}
      ${kind==="rear"?"totalEmissiveRadiance*=1.14;":""}
    `);
  };
  mesh.material=m;
  return m;
}

// A few low-poly imports reuse a window material on distant trim. Split the
// referenced triangles so only the greenhouse becomes transparent; do not
// delete parts, move their vertices, or change the model's dimensions.
function splitMeshTriangles(mesh,root,belongs,suffix) {
  root.updateMatrixWorld(true);
  const mat=new T.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const geometry=mesh.geometry, pos=geometry.attributes.position;
  const idx=geometry.index?.array || Array.from({length:pos.count},(_,i)=>i);
  const inside=[],outside=[];const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(let i=0;i<idx.length;i+=3){
    const ids=[idx[i],idx[i+1],idx[i+2]];
    a.fromBufferAttribute(pos,ids[0]).applyMatrix4(mat);b.fromBufferAttribute(pos,ids[1]).applyMatrix4(mat);c.fromBufferAttribute(pos,ids[2]).applyMatrix4(mat);
    (belongs(a,b,c)?inside:outside).push(...ids);
  }
  if(inside.length<3 || outside.length<3)return null;
  function subset(indices) {
    // Remap only used vertices so window bounds don't include trim triangles.
    const lookup=new Map(), order=[];const mapped=[];
    for(const i of indices){if(!lookup.has(i)){lookup.set(i,order.length);order.push(i);}mapped.push(lookup.get(i));}
    const out=new T.BufferGeometry();
    for(const [name,attr] of Object.entries(geometry.attributes)){
      const a=new attr.array.constructor(order.length*attr.itemSize);
      order.forEach((v,i)=>{for(let j=0;j<attr.itemSize;j++)a[i*attr.itemSize+j]=attr.isInterleavedBufferAttribute?attr.data.array[v*attr.data.stride+attr.offset+j]:attr.array[v*attr.itemSize+j];});
      out.setAttribute(name,new T.BufferAttribute(a,attr.itemSize,attr.normalized));
    }
    out.setIndex(mapped);out.computeBoundingBox();out.computeBoundingSphere();return out;
  }
  const detail=mesh.clone();detail.geometry=subset(inside);detail.name=mesh.name+suffix;
  mesh.geometry=subset(outside);
  mesh.parent.add(detail);return detail;
}
export function partitionSmokedGlass(mesh,root,spec) {
  const glass=splitMeshTriangles(mesh,root,(a,b,c)=>Math.min(a.y,b.y,c.y)>spec.height*.59 && Math.max(Math.abs(a.z),Math.abs(b.z),Math.abs(c.z))<spec.length*.39,' greenhouse');
  if(glass)exteriorGlazing(glass,.40);return glass;
}
export function upgradeKazeLensSet(root,spec) {
  const candidates=[];root.traverse(o=>{if(o.isMesh&&/^(Material.005|Material.012)$/.test(o.material?.name||''))candidates.push(o);});
  for(const mesh of candidates){
    const detail=mesh.material.name==='Material.005'? splitMeshTriangles(mesh,root,(a,b,c)=>Math.min(a.z,b.z,c.z)>spec.length*.37,' front popup lens'):mesh;
    if(detail)reliefLens(detail,root,spec,'front');
  }
}


// AOYAMA's original asset uses a body-colored blank backing behind the
// existing front bumper apertures. The geometry was sampled in vehicle-local
// space: x ±.30; y .255–.39; z 2.11–2.14 on the lower aperture. Fit only
// inside that measured recess, leaving the body bumper and badge in place.
export function addAoyamaIntakes(root) {
  const group=new T.Group();group.name='Recessed air intakes';
  const backing=new T.MeshStandardMaterial({color:0x0b0e11,roughness:.93});
  const fins=new T.MeshStandardMaterial({color:0x272d30,roughness:.63,metalness:.65});
  const slats=new T.MeshStandardMaterial({color:0x14191c,roughness:.83,metalness:.20});
  const make=(width,bottom,top,z0,grade,rows,mat)=>{
    const w=width*.5;
    function z(y){return z0+(y-bottom)*grade;}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute([-w,bottom,z(bottom),w,bottom,z(bottom),w,top,z(top),-w,top,z(top)],3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
    const panel=new T.Mesh(g,backing);panel.receiveShadow=true;group.add(panel);
    // Dense radiator fins, then fewer protective horizontal crossbars.
    const bars=new T.InstancedMesh(new T.BoxGeometry(width*.975,.0035,.006),mat,rows);
    const dummy=new T.Object3D();
    for(let i=0;i<rows;i++){const y=bottom+(top-bottom)*(i+.5)/rows;dummy.position.set(0,y,z(y)+.004);dummy.updateMatrix();bars.setMatrixAt(i,dummy.matrix);}
    bars.receiveShadow=true;group.add(bars);
    const grid=new T.InstancedMesh(new T.BoxGeometry(.012,top-bottom,.006),slats,7);
    for(let i=0;i<7;i++){dummy.position.set((i/6-.5)*width*.9,(bottom+top)/2,z((bottom+top)/2)+.009);dummy.rotation.x=-Math.atan(grade);dummy.updateMatrix();grid.setMatrixAt(i,dummy.matrix);}group.add(grid);
  };
  make(.57,.256,.396,2.121,.21,24,fins);
  make(.53,.524,.574,2.146,.10,7,slats);
  root.add(group);
}

// The imported greenhouse meshes expose actual glass boundary edges.
// Trace those boundaries in vehicle-local metres, welding duplicated GLTF
// vertices before counting. Only one-sided silhouette edges become seals;
// no arbitrary rectangles, changed normals, or floating HUD overlays.
export function fitWindowGaskets(root,glassParts,id) {
  if(!['aoyama','rx7','kaze'].includes(id))return 0;
  root.updateMatrixWorld(true);
  const inverse=new T.Matrix4().copy(root.matrixWorld).invert(),paths=[];
  const vertices=[],positions=[],normals=[],indices=[];
  const radius=id==='kaze'?.0062:.0045;
  for(const mesh of glassParts){
    const geometry=mesh.geometry,position=geometry.attributes.position;
    if(position.count>120000)continue;
    const m=inverse.clone().multiply(mesh.matrixWorld),weld=new Map(),vertexIds=[],points=[],edges=new Map();
    for(let i=0;i<position.count;i++){
      const p=new T.Vector3().fromBufferAttribute(position,i).applyMatrix4(m);
      const key=p.toArray().map(x=>Math.round(x/.00035)).join(',');
      if(!weld.has(key)){weld.set(key,points.length);points.push(p);}
      vertexIds.push(weld.get(key));
    }
    const idx=geometry.index?.array||Array.from({length:position.count},(_,i)=>i);
    for(let i=0;i<idx.length;i+=3){
      const ids=[vertexIds[idx[i]],vertexIds[idx[i+1]],vertexIds[idx[i+2]]];
      for(let j=0;j<3;j++){
        let a=ids[j],b=ids[(j+1)%3];if(a===b)continue;if(a>b)[a,b]=[b,a];
        const k=a+'/'+b,entry=edges.get(k);if(entry)entry.count++;else edges.set(k,{a,b,count:1});
      }
    }
    for(const {a,b,count} of edges.values()){
      if(count!==1)continue;
      const p=points[a],q=points[b],len=p.distanceTo(q);
      if(len<.007||len>1.3||Math.min(p.y,q.y)<.64)continue;
      paths.push([p,q]);
    }
  }
  // An import with damaged topology should not get a web of random trim.
  if(paths.length>1200||paths.length<4)return 0;
  for(const [a,b] of paths){
    const tangent=b.clone().sub(a).normalize(),u=new T.Vector3().crossVectors(tangent,new T.Vector3(0,1,0));
    if(u.lengthSq()<.001)u.crossVectors(tangent,new T.Vector3(1,0,0));u.normalize();
    const v=new T.Vector3().crossVectors(tangent,u).normalize(),base=positions.length/3;
    for(const p of [a,b])for(let i=0;i<6;i++){
      const angle=i*Math.PI/3,n=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
      positions.push(...p.clone().addScaledVector(n,radius).toArray());normals.push(...n.toArray());
    }
    for(let i=0;i<6;i++){const j=(i+1)%6;indices.push(base+i,base+j,base+j+6,base+i,base+j+6,base+i+6);}
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));geo.setIndex(indices);geo.computeBoundingSphere();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x171b1d,roughness:.79,metalness:.025,side:T.DoubleSide}));mesh.name='Fitted original glass-edge rubber gaskets';root.add(mesh);return paths.length;
}
