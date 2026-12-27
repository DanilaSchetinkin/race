import {protectResource} from './resourcesV7.js';
import * as T from 'three';

// Procedural non-branded surface references. Every texture is local; no new
// external asset or licensing dependency. Shared material caches keep the
// seven vehicles economical when several are in a lobby.
const maps = new Map();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function noise(x, y) {
  let n = Math.imul(x + 739, 374761393) + Math.imul(y + 353, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function texture(kind) {
  if (maps.has(kind)) return maps.get(kind);
  const size=256, px=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const u=x/size, v=y/size, grit=noise(x,y); let value;
    if(kind.startsWith('rubber')) {
      // Different plausible tread layouts, tightly limited to the running
      // band. Tread blocks have a smooth wear-polished crown; channels and
      // siping are darker, deeper and have rounded edges.
      const id=kind.split('-')[1]||'', side=Math.abs(v-.5);
      const tread=side<.355;
      const channels=id==='kaze'?[.105,.255]:id==='rx7'?[.10,.19,.29]:id==='aoyama'?[.08,.24]:[.11,.22,.30];
      let groove=0;
      for(const q of channels)groove=Math.max(groove,1-T.MathUtils.smoothstep(Math.abs(side-q),.006,.018));
      const skew=id==='kaze'?5.8:id==='rx7'?9.5:id==='aoyama'?4.3:8.2;
      const repeat=id==='kaze'?30:id==='rx7'?23:id==='aoyama'?28:26;
      const phase=u*repeat+side*skew+.07*Math.sin(v*Math.PI*19);
      const edge=Math.abs(Math.sin(Math.PI*phase));
      const sipe=(1-T.MathUtils.smoothstep(edge,.06,.24))*(.45+.55*T.MathUtils.smoothstep(side,.06,.31));
      const contour=.5+.5*Math.sin(Math.PI*2*phase);
      value=tread?207+12*grit+8*contour-115*groove-66*sipe*(1-groove):
        176+12*grit+6*Math.sin(v*Math.PI*120);
    } else if(kind==='carbon') {
      const a=Math.floor(x/8), b=Math.floor(y/8);
      const horizontal=(a+b)%4<2;
      const thread=.6+.4*Math.cos((horizontal?y:x)*Math.PI*.5);
      value=65+thread*55+grit*10;
    } else if(kind==='rotor' || kind==='rotor-lathe') {
      const r=kind==='rotor-lathe'?v:Math.hypot(u-.5,v-.5);
      // Fine circumferential machining and broad polished braking band.
      const scored=.5+.5*Math.sin(r*740), coarse=.5+.5*Math.sin(r*147);
      value=176+28*scored+15*coarse+9*grit;
    } else {
      // A low-amplitude orange-peel / metal flake breakup; no speckled glitter.
      value=127+37*(grit-.5)+13*Math.sin(u*115)*Math.sin(v*131);
    }
    const i=4*(y*size+x); px[i]=px[i+1]=px[i+2]=clamp(Math.round(value),0,255);px[i+3]=255;
  }
  const map=new T.DataTexture(px,size,size,T.RGBAFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter; map.minFilter=T.LinearMipmapLinearFilter; map.generateMipmaps=true;
  map.anisotropy=4; map.needsUpdate=true;
  maps.set(kind,protectResource(map)); return map;
}

export function paintSurface(original, glass=false, id='') {
  const next = new T.MeshPhysicalMaterial();
  T.MeshStandardMaterial.prototype.copy.call(next,original);
  next.clearcoat = glass ? .85 : id ? .83 : 1;
  next.clearcoatRoughness = glass ? .16 : id==='s15' ? .22 : .16;
  next.roughness= glass ? .16 : id==='s15' ? .30 : .31;
  next.metalness = glass ? .02 : id==='kaze' ? .12 : id==='soryu' ? .33 : .36;
  next.envMapIntensity= glass ? .68 : 1.0;
  if(glass) {
    next.ior=1.48;
    // Preserve glass opacity so the cockpit can still toggle the model itself.
    if(!next.transparent) next.color.setHex(0x121b25);
  } else {
    next.ior=1.46;
    // Keep imported normal maps intact; only add very subtle paint grain to
    // models without them. Never use a coarse glitter or mirror-like coat.
    if (!next.bumpMap && !next.normalMap) { next.bumpMap=texture('paint'); next.bumpScale=.0008; }
  }
  return next;
}
export function tireSurface(material, strong=false, id="") {
  material.color.setHex(0x202126); material.metalness=0; material.roughness=.86;
  if(!material.normalMap && !material.bumpMap) {
    material.bumpMap=texture(['s15','aoyama','rx7','kaze'].includes(id)?'rubber-'+id:'rubber'); material.bumpScale=strong?.0055:.0032;
  }
  if(['s15','aoyama','rx7','kaze'].includes(id)) {
    material.color.setHex(0x252624);material.roughness=.79;
    if(material.bumpMap){
      material.customProgramCacheKey=()=> 'drift-rubber-v6';
      material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          #ifdef USE_BUMPMAP
            float treadMap=texture2D(bumpMap,vBumpMapUv).r;
            float treadFace=smoothstep(.16,.29,vBumpMapUv.y)*(1.-smoothstep(.71,.84,vBumpMapUv.y));
            // Worn rubber blocks have a slight satin response; deep cuts are dark and matte.
            diffuseColor.rgb*=mix(.54,1.10,smoothstep(.30,.84,treadMap));
            roughnessFactor=clamp(.64+.27*(1.-treadMap)+.095*(1.-treadFace),.66,.97);
          #endif
        `);
      };
    }
  }
  return material;
}
export function carbonSurface(material) {
  material.color.setHex(0x22262a); material.metalness=.10; material.roughness=.38;
  if(!material.normalMap && !material.bumpMap) {material.bumpMap=texture('carbon');material.bumpScale=.00085;}
  return material;
}
export function rotorSurface(material, id='', lathe=false) {
  material.color.setHex(0x64666a); material.metalness=.7; material.roughness=.4;
  const active=['s15','aoyama','rx7','kaze'].includes(id);
  if(active){
    // Steel is a conductor; neither bright chrome nor rough grey plastic.
    material.color.setHex(0x92908b);material.metalness=.92;material.roughness=.36;
    material.envMapIntensity=.94;
  }
  if(!material.normalMap && !material.bumpMap){material.bumpMap=texture(active&&lathe?'rotor-lathe':'rotor');material.bumpScale=active?.00075:.0015;}
  return material;
}
export function sealSurface(material) {
  // Rubber stays nonmetallic/rough and remains readable next to body paint.
  material.metalness=0; material.roughness=.82;
  if(!material.map) material.color.setHex(0x151619);
  return material;
}

// Quiet molded sidewall lettering following the outer circle on actual
// tire sidewalls. All wording is fictional and decorative.
export function sidewallTexture(id) {
  const key='sidewall-'+id;
  if(maps.has(key)) return maps.get(key);
  if(typeof document==='undefined') return null;
  const c=document.createElement('canvas'); c.width=c.height=512;
  const g=c.getContext('2d');
  g.clearRect(0,0,512,512); g.translate(256,256);
  g.textAlign='center'; g.textBaseline='middle';
  const arc=(text,angle,r,span,size)=>{
    g.font=`600 ${size}px sans-serif`;
    for(let i=0;i<text.length;i++) {
      let a=angle+(i-(text.length-1)/2)*span;
      g.save();g.rotate(a);g.translate(0,-r);
      g.fillStyle='rgba(12,13,15,.8)';g.fillText(text[i],1,1);
      g.fillStyle='rgba(82,84,86,.74)';g.fillText(text[i],0,0);g.restore();
    }
  };
  arc('RADIAL   SPORT',0,230,.072,22);
  arc(({kaze:'195 / 50 R 15',rx7:'245 / 40 ZR 18',aoyama:'245 / 40 ZR 18',s15:'265 / 35 ZR 18'})[id]||'245 / 40 ZR 18',Math.PI,230,.059,16);
  arc('TUBELESS',Math.PI/2,215,.048,13);
  arc('ROTATION',-Math.PI/2,215,.048,13);
  for(const a of [-Math.PI/2,Math.PI/2]) {
    g.save();g.rotate(a);g.strokeStyle='rgba(78,80,82,.6)';g.lineWidth=2;
    for(let k=0;k<8;k++){g.beginPath();g.moveTo(-15+k*4,-225);g.lineTo(-14+k*4,-236);g.stroke();}g.restore();
  }
  const result=new T.CanvasTexture(c); result.colorSpace=T.SRGBColorSpace;
  result.anisotropy=4; maps.set(key,protectResource(result));return result;
}

// Imported S15 meshes deliberately omit UVs. Create local coordinates only
// on exterior surfaces that use the new procedural micro-detail. Geometry
// positions, normals, wheel pivots and model bounds remain untouched.
export function ensureExteriorUV(mesh, mode='surface') {
  const source=mesh.geometry;
  if(source.attributes.uv) return;
  const geom=mesh.geometry=source.clone();
  geom.computeBoundingBox();
  const bounds=geom.boundingBox, center=bounds.getCenter(new T.Vector3()), size=bounds.getSize(new T.Vector3());
  const p=geom.attributes.position, n=geom.attributes.normal, uv=new Float32Array(p.count*2);
  const dims=[size.x,size.y,size.z];
  const axis=dims.indexOf(Math.min(...dims));
  const a=(axis+1)%3,b=(axis+2)%3;
  const v=new T.Vector3(), normal=new T.Vector3();
  for(let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i);
    if(mode==='tyre') {
      const x=v.getComponent(a)-center.getComponent(a),y=v.getComponent(b)-center.getComponent(b);
      uv[2*i]=.5+Math.atan2(y,x)/(2*Math.PI);
      uv[2*i+1]=.5+(v.getComponent(axis)-center.getComponent(axis))/Math.max(.001,dims[axis]);
    } else if(mode==='rotor') {
      uv[2*i]=.5+(v.getComponent(a)-center.getComponent(a))/Math.max(.001,dims[a]);
      uv[2*i+1]=.5+(v.getComponent(b)-center.getComponent(b))/Math.max(.001,dims[b]);
    } else {
      if(n) normal.fromBufferAttribute(n,i); else normal.set(0,1,0);
      const abs=[Math.abs(normal.x),Math.abs(normal.y),Math.abs(normal.z)];
      const d=abs.indexOf(Math.max(...abs));
      uv[2*i]=v.getComponent((d+1)%3)*3;
      uv[2*i+1]=v.getComponent((d+2)%3)*3;
    }
  }
  geom.setAttribute('uv',new T.BufferAttribute(uv,2));
}

// Imported low-poly body panels often have duplicate corner vertices with
// slightly different normals. Blend only neighboring orientations of the
// SAME panel. Creases, panel gaps, and all vertex positions remain intact.
export function softenPaintNormals(mesh) {
  const source=mesh.geometry;
  if(!source.attributes.normal || source.attributes.position.count>180000) return;
  const geom=mesh.geometry=source.clone();
  geom.computeBoundingBox();
  const size=geom.boundingBox.getSize(new T.Vector3()).length();
  const eps=Math.max(size*.00001,.000001);
  const pos=geom.attributes.position, normal=geom.attributes.normal;
  const buckets=new Map();
  for(let i=0;i<pos.count;i++) {
    const key=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(x=>Math.round(x/eps)).join(':');
    let indices=buckets.get(key);if(!indices)buckets.set(key,indices=[]);indices.push(i);
  }
  const old=normal.array.slice(), v=new T.Vector3(), sum=new T.Vector3(), a=new T.Vector3();
  for(const indices of buckets.values()) {
    if(indices.length===1) continue;
    for(const i of indices) {
      a.fromArray(old,i*3);sum.set(0,0,0);
      for(const j of indices) {
        v.fromArray(old,j*3);
        if(a.dot(v)>.78)sum.add(v);
      }
      if(sum.lengthSq()>.1) {sum.normalize();normal.setXYZ(i,sum.x,sum.y,sum.z);}
    }
  }
  normal.needsUpdate=true;
}

// A small metal registration assembly is fitted to imports with a blank
// registration recess. A ray-grid samples the original panel before adding
// anything; the mesh is skipped when a real mounting face is not found.
export function fitRearRegistration(root,id) {
  if(!['aoyama','rx7'].includes(id)||typeof document==='undefined')return null;
  root.updateMatrixWorld(true);
  const candidates=[];root.traverse(o=>{if(o.isMesh&&!o.userData.ground&&!o.material.transparent&&
    (id==='aoyama'?['body','dark-trim'].includes(o.material.name):['Material.007','Material.006','Material.009','Material.001','Material.005'].includes(o.material.name))) candidates.push(o);});
  const ray=new T.Raycaster(),direction=new T.Vector3(0,0,1);
  const normalMatrix=new T.Matrix3(),normal=new T.Vector3();
  const project=(x,y)=>{ray.set(new T.Vector3(x,y,-4),direction);const list=ray.intersectObjects(candidates,false);
    for(const hit of list){normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(hit.object.matrixWorld));
      if(normal.z<-.60)return hit.point.z;
    }return null;
  };
  const ys=id==='aoyama'?[.461,.49,.43,.52]:[.465,.49,.43,.52];
  let selected=null;
  for(const yc of ys){
    const hits=[];for(const dx of [-.171,0,.171])for(const dy of [-.083,0,.083])hits.push(project(dx,yc+dy));
    if(hits.some(z=>z===null))continue;
    const min=Math.min(...hits),max=Math.max(...hits);
    if(max-min>.050)continue;
    const score=max-min+.025*Math.abs(yc-ys[0]);if(!selected||score<selected.score)selected={y:yc,z:min-.007,score};
  }
  if(!selected)return null;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const g=canvas.getContext('2d');const grad=g.createLinearGradient(0,0,0,256);grad.addColorStop(0,'#e1e3d7');grad.addColorStop(.55,'#d4d7cc');grad.addColorStop(1,'#bcc2bb');g.fillStyle=grad;g.fillRect(0,0,512,256);
  g.strokeStyle='#858f80';g.lineWidth=3;g.strokeRect(5,5,502,246);
  const label=(txt,size,x,y)=>{g.font='600 '+size+'px Arial, sans-serif';g.textAlign='center';g.fillStyle='#849383';g.fillText(txt,x+1,y+2);g.fillStyle='#274b35';g.fillText(txt,x,y);};
  label('湾岸  300',45,256,67);label(id==='aoyama'?'・ 34-08':'・ 07-16',97,256,188);label('WANGAN',14,256,235);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const group=new T.Group();group.name='Rear registration recess assembly';group.position.set(0,selected.y,selected.z);
  const frame=new T.Mesh(new T.BoxGeometry(.350,.175,.010),new T.MeshStandardMaterial({color:0x15181c,roughness:.71,metalness:.15}));
  group.add(frame);
  const plate=new T.Mesh(new T.PlaneGeometry(.332,.160),new T.MeshStandardMaterial({map,roughness:.48,metalness:.17}));
  plate.rotation.y=Math.PI;plate.position.z=-.006;group.add(plate);
  const screwMat=new T.MeshStandardMaterial({color:0x9aa2a1,metalness:.85,roughness:.28});
  const slotMat=new T.MeshStandardMaterial({color:0x313431,roughness:.68});
  for(const x of [-.127,.127]){
    const bolt=new T.Mesh(new T.CylinderGeometry(.005,.005,.004,12).rotateX(Math.PI/2),screwMat);bolt.position.set(x,.055,-.008);group.add(bolt);
    const slot=new T.Mesh(new T.BoxGeometry(.006,.001,.001),slotMat);slot.position.set(x,.055,-.0103);group.add(slot);
  }
  root.add(group);return group;
}

// Add embossed sidewall identification to the native S15 tires. The exact
// wheel width and radius are taken from the tire itself in steering-rig
// space; the overlay spins with the original tire without moving any pivot.
export function detailNativeS15Wheels(rigs) {
 const map=sidewallTexture('s15');if(!map)return;
 const metal=new T.MeshStandardMaterial({color:0x8e9296,metalness:.82,roughness:.37});
 for(const rig of rigs){
   rig.updateMatrixWorld(true);const spin=rig.userData.spin;
   let tire=null,rotor=null;spin.traverse(o=>{if(o.isMesh&&/^(Tyre|Tire Rubber)$/.test(o.material.name))tire=o;if(o.isMesh&&/^(Rotor|Brake Rotor)$/.test(o.material.name))rotor=o;});
   if(!tire)continue;
   const inverse=new T.Matrix4().copy(spin.matrixWorld).invert(),v=new T.Vector3();
   function box(o){const b=new T.Box3(),m=inverse.clone().multiply(o.matrixWorld);for(let i=0;i<o.geometry.attributes.position.count;i++)b.expandByPoint(v.fromBufferAttribute(o.geometry.attributes.position,i).applyMatrix4(m));return b;}
   const b=box(tire),center=b.getCenter(new T.Vector3()),size=b.getSize(new T.Vector3()),r=Math.min(size.y,size.z)*.5,sign=Math.sign(rig.position.x);
   if(r<.20||r>.55)continue;
   const label=new T.Mesh(new T.PlaneGeometry(r*2,r*2),new T.MeshStandardMaterial({map,transparent:true,alphaTest:.1,depthWrite:false,roughness:.89,side:T.DoubleSide}));
   label.rotation.y=sign*Math.PI/2;label.position.set(sign>0?b.max.x+.0008:b.min.x-.0008,center.y,center.z);label.name='Native tire molded sidewall identification';spin.add(label);
   // Night model's original disc is missing a non-spinning caliper. A compact
   // bridge with two hardware heads is attached only when no native one exists.
   const hasCaliper=rig.children.some(o=>o.material?.name==='Caliper');
   if(rotor&&!hasCaliper){
     const rb=box(rotor),rc=rb.getCenter(new T.Vector3()),rs=rb.getSize(new T.Vector3()),rr=Math.min(rs.y,rs.z)*.5;
     if(rr>.10&&rr<r){
       const caliper=new T.Mesh(new T.BoxGeometry(.046,rr*.69,.050),new T.MeshStandardMaterial({color:0x7d2824,roughness:.43,metalness:.31}));
       caliper.name='Fixed rearward caliper';caliper.position.set(rc.x+sign*.012,rc.y,rc.z-rr*.82);rig.add(caliper);
       for(const y of [-rr*.22,rr*.22]){const bolt=new T.Mesh(new T.CylinderGeometry(.008,.008,.004,8).rotateZ(Math.PI/2),metal);bolt.position.set(sign*.026,y,0);caliper.add(bolt);}
     }
   }
 }
}
