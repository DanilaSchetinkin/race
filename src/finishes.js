import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A separate, smooth dielectric layer over the metallic base. Retain the
// imported UVs, normal maps and base colour where the model supplies them.
export function lacquer(original, glass = false) {
  const mat = new T.MeshPhysicalMaterial();
  T.MeshStandardMaterial.prototype.copy.call(mat, original);
  mat.clearcoat = glass ? .78 : 1;
  mat.clearcoatRoughness = glass ? .072 : .115;
  mat.roughness = glass ? .135 : .25;
  mat.metalness = glass ? .32 : .47;
  mat.envMapIntensity = glass ? 1.48 : 1.22;
  if (glass) mat.color.setHex(0x192331);
  return mat;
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

function buildWheel([count,r,w,tint]) {
  const wheel = new T.Group();
  function part(geometry, color, metalness, roughness) {
    const m = new T.MeshStandardMaterial({ color,metalness,roughness,side:T.DoubleSide });
    const mesh = new T.Mesh(geometry,m);
    mesh.castShadow = mesh.receiveShadow = true;
    wheel.add(mesh);
    return mesh;
  }
  function lathe(profile,...args) {
    const g=new T.LatheGeometry(profile.map(([y,x])=>new T.Vector2(y,x*w)),52);
    return part(g.rotateZ(-Math.PI/2),...args);
  }
  lathe([[r,-.48],[.89,-.51],[.97,-.46],[1,-.38],[1,-.18],[.977,-.17],[.977,-.14],
    [1,-.13],[1,.13],[.977,.14],[.977,.17],[1,.18],[1,.38],[.988,.44],[.954,.489],
    [.894,.511],[.884,.514],[.872,.514],[r,.48]],0x16181d,0,.79);
  lathe([[r,.49],[r+.008,.53],[r-.03,.54],[r-.06,.46],[r-.06,.31]],0xd3d9df,.83,.17);
  lathe([[r-.06,.32],[r-.06,-.47],[0,-.47]],0x191b21,.25,.46);
  lathe([[0,.05],[r*.77,.05],[r*.77,.11],[r*.63,.11],[r*.62,.108],[0,.108]],0x696b73,.66,.39);
  lathe([[0,.452],[.105,.452],[.115,.439],[.167,.439],[.179,.408],[.164,.09]],tint,.72,.26);
  const spokes=[], bolts=[];
  for(let i=0; i<count; i++){
    const shape=new T.Shape();
    const width=count>=8 ? .044 : .075;
    shape.moveTo(.12,-width);
    shape.lineTo(r-.048,-width*.79);
    shape.lineTo(r-.048,width*1.05);
    shape.lineTo(.12,width);
    shape.closePath();
    const bar=new T.ExtrudeGeometry(shape,{depth:.052,bevelSegments:2,bevelSize:.011,bevelThickness:.012});
    bar.rotateY(-Math.PI*.5).translate(w*.34,0,0);
    const pos=bar.attributes.position;
    for(let j=0;j<pos.count;j++)pos.setX(j,pos.getX(j)+.081*Math.sin((pos.getZ(j)-.15)*4.1));
    bar.computeVertexNormals();
    spokes.push(bar.rotateX(i*Math.PI*2/count));
  }
  for(let i=0;i<5;i++){
    const a=2*Math.PI*i/5;
    bolts.push(new T.CylinderGeometry(.023,.026,.037,6).rotateZ(Math.PI/2)
      .translate(.447*w,.131*Math.sin(a),.131*Math.cos(a)));
  }
  part(mergeGeometries(spokes),tint,.68,.26);
  part(mergeGeometries(bolts),0x404552,.68,.23);
  const caliper=part(new T.BoxGeometry(w*.148,.38,.195),0xb32019,.31,.32);
  caliper.position.set(.196*w,0,-.44);
  wheel.remove(caliper);
  return {wheel,caliper};
}

export function fitWheels(rigs,id) {
  if (!designs.has(id)) designs.set(id,buildWheel(styles[id]));
  const {wheel,caliper}=designs.get(id);
  for(const rig of rigs) {
    const spin=rig.userData.spin;
    for(const node of [...rig.children]) if(node!==spin) rig.remove(node);
    spin.clear();
    const rim=wheel.clone(), brake=caliper.clone();
    const radius=rig.position.y;
    for(const node of [rim,brake])node.scale.set(Math.sign(rig.position.x)*radius,radius,radius);
    brake.position.multiplyScalar(radius);
    brake.position.x*=Math.sign(rig.position.x);
    spin.add(rim);
    rig.add(brake);
  }
}
