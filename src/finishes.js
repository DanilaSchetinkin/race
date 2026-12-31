import {protectTree,protectResource} from './resourcesV7.js';
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { paintSurface, tireSurface, rotorSurface, sidewallTexture } from "./exteriorDetail.js";

// A separate, smooth dielectric layer over the metallic base. Retain the
// imported UVs, normal maps and base colour where the model supplies them.
export function lacquer(original, glass = false, id = "") {
  return paintSurface(original, glass, id);
}

// Separate the dark bezel, reflector and light guides of imported flat lamp
// covers. Coordinates are baked once in vehicle space, independent of atlas UVs.
export function optic(mesh, rear) {
  const mat = mesh.material;
  const geo = mesh.geometry = mesh.geometry.clone();
  const pos = geo.attributes.position;
  const p = new T.Vector3(), bounds = new T.Box3().setFromObject(mesh,true);
  const height = Math.max(.001,bounds.max.y-bounds.min.y);
  const uv = [];
  for (let i=0; i<pos.count; i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    uv.push(Math.abs(p.x),(p.y-bounds.min.y)/height);
  }
  geo.setAttribute("optic",new T.Float32BufferAttribute(uv,2));
  mat.transparent = false;
  mat.opacity = 1;
  mat.depthWrite = true;
  mat.color.setHex(rear ? 0x660610 : 0x374155);
  mat.roughness = .19;
  mat.metalness = .42;
  mat.emissive.setHex(rear ? 0xff0814 : 0xd9ebff);
  mat.emissiveIntensity = rear ? 1.6 : 3.2;
  mat.defines = { ...mat.defines, LAMP_REAR: rear ? 1 : 0 };
  mat.onBeforeCompile = shader => {
    shader.vertexShader = "attribute vec2 optic; varying vec2 vOptic;\n"+shader.vertexShader
      .replace("#include <begin_vertex>","#include <begin_vertex>\n vOptic=optic;");
    shader.fragmentShader = "varying vec2 vOptic;\n"+shader.fragmentShader
      .replace("#include <emissivemap_fragment>",`
        float x=vOptic.x, y=vOptic.y;
        float row=y-.12*smoothstep(.57,.84,x);
        float lens=1.-smoothstep(.38,.48,abs(y-.5));
        float lines=1.-smoothstep(.055,.105,abs(abs(row-.45)-.16));
        float prism=.86+.14*cos(x*370.);
        #if LAMP_REAR
          totalEmissiveRadiance*=lens*(.055+lines*prism*1.6);
        #else
          float projector=length(vec2((fract(x*6.7)-.5)*1.12,(row-.50)*1.32));
          float edge=1.-smoothstep(.022,.055,abs(row-.14));
          totalEmissiveRadiance*=lens*(.04+prism*(1.-smoothstep(.19,.32,projector)))+edge*.68;
        #endif
      `);
  };
}

// Wheel profiles are expressed in units of tyre radius. Reuse buffers across
// the four corners and across remote copies, with a non-spinning caliper.
const styles = {
  kaze:     [8,  .69,.71,0x939698],
  soryu:    [6,  .75,.76,0xc0ad8e],
  guren:    [5,  .77,.79,0xb9c0cd],
  rx7:      [6,  .76,.85,0xb38b5d],
  kurogane: [10, .78,.81,0xa1abba],
  aoyama:   [7,  .75,.89,0xb1b5b9]
};
const designs = new Map();

// Concave forged spoke loft, rather than a single bent extrusion whose large
// individual triangles produce a checkerboard of flat metallic highlights.
// Same radial extent, position and silhouette; rounded section normals are
// continuous along the face and deliberately steeper at each machined edge.
function forgedSpoke(r,w,width,sweep,reduced=false) {
  const vertices=[],indices=[],uv=[],rings=reduced?6:13,sides=reduced?8:12;
  for(let k=0;k<rings;k++){
    const t=k/(rings-1),z=.12+(r-.048-.12)*t;
    const y=sweep*T.MathUtils.smoothstep(t,.12,1);
    const hw=width*(1.07+.15*Math.sin(t*Math.PI)-.34*t);
    const center=w*(.355+.103*t*t)-.022*Math.sin(t*Math.PI);
    const thick=.040+.011*Math.sin(t*Math.PI);
    // Superellipse profile forms a broad flat-ish spoke face with rounded shoulders.
    for(let j=0;j<sides;j++){
      const a=2*Math.PI*j/sides,c=Math.cos(a),q=Math.sin(a);
      vertices.push(center+thick*Math.sign(c)*Math.pow(Math.abs(c),.52),y+hw*Math.sign(q)*Math.pow(Math.abs(q),.48),z);
      uv.push(j/sides,t);
      if(k<rings-1){const next=(j+1)%sides,a0=k*sides+j,b0=k*sides+next,c0=(k+1)*sides+next,d0=(k+1)*sides+j;indices.push(a0,b0,c0,a0,c0,d0);}
    }
  }
  for(let j=1;j<sides-1;j++){indices.push(0,j+1,j);const a=(rings-1)*sides;indices.push(a,a+j,a+j+1);}
  const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

// The spoke mesh is in tyre-radius units. All four corners use one buffer.
const customFaces = new Map();
// Number of arms, half-width, sweep, optional paired spread and dish.
const patterns = {
  five:[5,.083,0], split:[5,.032,0,.066], three:[3,.118,.045],
  six:[6,.065,-.048], seven:[7,.05,.125], blades:[9,.038,-.152],
  twin:[6,.026,.045,.054], mesh:[8,.021,0,.164],
  rally:[12,.032,0], wire:[16,.016,0,.064], dish:[5,.063,0,0,.09]
};
export function wheelFace(profile, design, reduced=false) {
  const stock=reduced&&!design;
  if (!stock&&!Object.hasOwn(patterns,design)) throw new RangeError("Unknown rim design");
  const key = profile + "/" + design + (reduced?"/light":"");
  if (!customFaces.has(key)) {
    const [arms,radius,width] = styles[profile];
    const pieces = [];
    const [count,thickness,sweep,spread,depth]=stock
      ? [arms,arms>=8?.042:.066,profile==="rx7"?-.095:profile==="aoyama"?.045:0]
      : patterns[design];
    for (let i=0; i<count; i++) {
      const angle = i * Math.PI * 2 / count;
      for (const sign of spread ? [-1,1] : [0]) {
        const piece=forgedSpoke(radius,width,thickness,sweep+sign*(spread||0),reduced);
        if (depth) {
          const p=piece.attributes.position;
          for(let j=0;j<p.count;j++) {
            const t=T.MathUtils.smoothstep(p.getZ(j),.13,radius-.07);
            p.setX(j,p.getX(j)-depth*Math.sin(t*Math.PI));
          }
          piece.computeVertexNormals();
        }
        pieces.push(piece.rotateX(angle-sign*(design==="wire"?.056:.106)));
      }
    }
    customFaces.set(key, protectResource(mergeGeometries(pieces)));
  }
  return customFaces.get(key);
}

function buildWheel([count,r,w,tint], id) {
  const wheel = new T.Group();
  const activeV3=["kaze","rx7","aoyama"].includes(id);
  function part(geometry, color, metalness, roughness, fine=false) {
    const m = new T.MeshStandardMaterial({ color,metalness,roughness,side:T.DoubleSide });
    const mesh = new T.Mesh(geometry,m);
    mesh.castShadow = mesh.receiveShadow = true;
    if(fine)mesh.userData.fineWheelPart=true;
    wheel.add(mesh);
    return mesh;
  }
  function lathe(profile,...args) {
    const g=new T.LatheGeometry(profile.map(([y,x])=>new T.Vector2(y,x*w)),52);
    return part(g.rotateZ(-Math.PI/2),...args);
  }
  const rubber=lathe([[r,-.48],[.89,-.51],[.97,-.46],[1,-.38],[1,-.18],[.977,-.17],[.977,-.14],
    [1,-.13],[1,.13],[.977,.14],[.977,.17],[1,.18],[1,.38],[.988,.44],[.954,.489],
    [.894,.511],[.884,.514],[.872,.514],[r,.48]],0x16181d,0,.79);
  tireSurface(rubber.material,true,id);
  rubber.userData.tyreShell=true;
  const sidewall=sidewallTexture(id);
  if(sidewall) {
    const label=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshStandardMaterial({map:sidewall,transparent:true,alphaTest:.1,depthWrite:false,roughness:.88,side:T.DoubleSide}));
    label.userData.tyreLabel=true;
    label.rotation.y=Math.PI/2; label.position.x=w*.517;wheel.add(label);
  }
  lathe([[r,.49],[r+.008,.53],[r-.03,.54],[r-.06,.46],[r-.06,.31]],activeV3&&id==="aoyama"?0x9ca5ae:0xd3d9df,.83,.17);
  if(activeV3){
    // Multi-piece wheel flange and sculpted bead seat (remain within the V2
    // rim dimensions). A narrow brushed ring catches grazing highlights.
    lathe([[r-.032,.538],[r-.049,.537],[r-.058,.508]],0x818b93,.89,.24,true);
    lathe([[r-.047,.502],[r-.087,.465],[r-.092,.35]],id==="rx7"?0x514333:0x333b43,.71,.35,true);
    // A real valve stem and recessed mounting pocket on the rim lip.
    const valve=part(new T.CylinderGeometry(.017,.021,.053,9).rotateZ(Math.PI/2),0x212426,.05,.72,true);
    valve.position.set(w*.468,r-.075,0);
    const cap=part(new T.CylinderGeometry(.013,.013,.025,9).rotateZ(Math.PI/2),0x7d8388,.72,.3,true);
    cap.position.set(w*.49,r-.075,0);
  }
  lathe([[r-.06,.32],[r-.06,-.47],[0,-.47]],0x191b21,.25,.46);
  const rotor=lathe([[0,.05],[r*.77,.05],[r*.77,.11],[r*.63,.11],[r*.62,.108],[0,.108]],0x696b73,.66,.39);
  rotorSurface(rotor.material,id,true);
  // Vented rotor edge and hat hardware. The tire's existing envelope and
  // steering/spin hierarchy are unchanged. KAZE retains a four-lug, plain
  // period-style rotor; other track builds have different disc faces.
  const rotorHat=[],vanes=[],drills=[],slots=[];
  if(activeV3){
    const ventRadius=r*.766;
    for(let i=0;i<30;i++){
      const a=i/30*2*Math.PI;
      vanes.push(new T.BoxGeometry(w*.038,.026,.008).translate(w*.079,ventRadius,0).rotateX(a));
    }
    part(mergeGeometries(vanes),0x2a2d31,.68,.67,true);
    for(let i=0;i<10;i++){
      const a=i/10*2*Math.PI, rr=r*.47;
      rotorHat.push(new T.CylinderGeometry(.016,.016,.018,6).rotateZ(Math.PI/2).translate(w*.143,Math.sin(a)*rr,Math.cos(a)*rr));
    }
    part(mergeGeometries(rotorHat),0x9ca1a1,.78,.34,true);
    if(id==='aoyama'){
      for(let i=0;i<8;i++){
        const a=i/8*2*Math.PI;
        slots.push(new RoundedBoxGeometry(.003,.016,.080,1,.003).rotateX(.3).translate(w*.114,0,r*.69).rotateX(a));
      }
      part(mergeGeometries(slots),0x313236,.66,.54,true);
    }
  }
  for(let i=0;i<(id==="kaze"||id==="aoyama"?0:20);i++)for(let row=0;row<2;row++) {
    const a=2*Math.PI*i/20+row*.085, rr=r*(.69+.06*row);
    drills.push(new T.CircleGeometry(.014,7).rotateY(Math.PI/2).translate(w*.112,rr*Math.sin(a),rr*Math.cos(a)));
  }
  if(drills.length)part(mergeGeometries(drills),0x212327,.15,.68,true);
  // Inner bell and a small forged bolt circle remain dark behind the spokes.
  lathe([[0,.112],[r*.48,.112],[r*.50,.13],[r*.48,.15],[0,.15]],0x383c43,.66,.38);
  const hub=lathe([[0,.452],[.105,.452],[.115,.439],[.167,.439],[.179,.408],[.164,.09]],tint,.72,.26);
  hub.material.userData.rimPaint=true;
  const spokes=[], bolts=[];
  for(let i=0; i<count; i++){
    const shape=new T.Shape();
    const width=count>=8 ? .042 : id==="guren" ? .088 : .066;
    const sweep=id==="soryu" ? .08 : id==="rx7" ? -.095 : id==="aoyama" ? .045 : 0;
    if(activeV3){spokes.push(forgedSpoke(r,w,width,sweep).rotateX(i*Math.PI*2/count));continue;}
    shape.moveTo(.12,-width);
    shape.lineTo(r-.048,-width*.79+sweep);
    shape.lineTo(r-.048,width*1.05+sweep);
    shape.lineTo(.12,width);
    shape.closePath();
    const bar=new T.ExtrudeGeometry(shape,{depth:.052,bevelSegments:2,bevelSize:.011,bevelThickness:.012});
    bar.rotateY(-Math.PI*.5).translate(w*.34,0,0);
    const pos=bar.attributes.position;
    for(let j=0;j<pos.count;j++)pos.setX(j,pos.getX(j)+.081*Math.sin((pos.getZ(j)-.15)*4.1));
    bar.computeVertexNormals();
    spokes.push(bar.rotateX(i*Math.PI*2/count));
  }
  const lugCount=id==="kaze"?4:5;
  for(let i=0;i<lugCount;i++){
    const a=2*Math.PI*i/lugCount;
    bolts.push(new T.CylinderGeometry(.023,.026,.037,6).rotateZ(Math.PI/2)
      .translate(.447*w,.131*Math.sin(a),.131*Math.cos(a)));
  }
  const face=part(mergeGeometries(spokes),tint,activeV3?.79:.68,activeV3?.25:.26);
  face.material.userData.rimPaint=true;
  if(activeV3)face.userData.spokeProfile=id;
  part(mergeGeometries(bolts),0x404552,.68,.23,true);
  if(activeV3){
    const sockets=[];
    for(let i=0;i<lugCount;i++){
      const a=i/lugCount*Math.PI*2;
      sockets.push(new T.RingGeometry(.024,.037,16).rotateY(Math.PI/2).translate(w*.446,.131*Math.sin(a),.131*Math.cos(a)));
    }
    part(mergeGeometries(sockets),0x30363c,.44,.49,true);
    lathe([[0,.454],[.062,.454],[.071,.448],[.078,.436]],id==="rx7"?0x7c674d:0x62676e,.7,.33,true);
  }
  const caliper=part(new RoundedBoxGeometry(w*.19,.39,.2,3,.038),id==="soryu"?0x254d7e:id==="kaze"?0x9b7856:0xa7231b,.38,.33);
  const caliperBolt=new T.Mesh(new T.CylinderGeometry(.026,.026,.014,8).rotateZ(Math.PI/2),new T.MeshStandardMaterial({color:0xb8b8b8,metalness:.7,roughness:.32}));
  for(const yy of [-.11,.11]){const bolt=caliperBolt.clone();bolt.position.set(w*.101,yy,0);caliper.add(bolt);}
  if(activeV3){
    const pad = new T.Mesh(new RoundedBoxGeometry(.014,.27,.11,2,.006),new T.MeshStandardMaterial({color:0x28292b,roughness:.72}));
    pad.position.set(w*.102,0,0);caliper.add(pad);
    const bridge=new T.Mesh(new RoundedBoxGeometry(.018,.021,.163,2,.006),new T.MeshStandardMaterial({color:id==="kaze"?0x847465:0xb83a32,metalness:.45,roughness:.42}));
    for(const y of [-.137,.137]){const rib=bridge.clone();rib.position.set(w*.117,y,0);caliper.add(rib);}
    const tube=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(-w*.1,.13,-.06),new T.Vector3(-w*.15,.18,-.045),new T.Vector3(-w*.16,.18,.04),new T.Vector3(-w*.10,.13,.06)]),12,.008,6,false),new T.MeshStandardMaterial({color:0x858889,metalness:.65,roughness:.39}));
    caliper.add(tube);
  }
  caliper.position.set(.196*w,0,-.44);
  for(const node of caliper.children)node.userData.fineWheelPart=true;
  wheel.remove(caliper);
  return {wheel,caliper};
}

export function fitWheels(rigs,id) {
  if (!designs.has(id)) designs.set(id,buildWheel(styles[id],id));
  const {wheel,caliper}=designs.get(id);
  for(const rig of rigs) {
    const spin=rig.userData.spin;
    for(const node of [...rig.children]) if(node!==spin) rig.remove(node);
    spin.clear();
    protectTree(wheel);protectTree(caliper);const rim=wheel.clone(), brake=caliper.clone();
    const radius=rig.position.y;
    for(const node of [rim,brake])node.scale.set(Math.sign(rig.position.x)*radius,radius,radius);
    brake.position.multiplyScalar(radius);
    brake.position.x*=Math.sign(rig.position.x);
    spin.add(rim);
    rig.add(brake);
  }
}
