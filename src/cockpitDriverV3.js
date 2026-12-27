import * as T from 'three';
import { createDriverAnimation, driverRimPose } from './driverAnimationV6.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Original geometry, designed in local metres for the existing RHD driver eye.
const V=(x,y,z)=>new T.Vector3(x,y,z), UP=V(0,1,0);
const mat=(color,roughness=.85,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
function mesh(g, geo, m, x=0,y=0,z=0){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.receiveShadow=true;g.add(o);return o;}
function box(g,m,x,y,z,w,h,d,r=.004){return mesh(g,new RoundedBoxGeometry(w,h,d,2,Math.min(w,h,d)*Math.min(.24,r/Math.min(w,h,d))),m,x,y,z);}
function segment(g,m,r0,r1){return mesh(g,new T.CylinderGeometry(r1,r0,1,12),m);}
function setSegment(o,a,b){const d=b.clone().sub(a);o.position.copy(a).add(b).multiplyScalar(.5);o.scale.y=d.length();o.quaternion.setFromUnitVectors(UP,d.normalize());}
function line(g,m,a,b,r=.002){const o=segment(g,m,r,r);setSegment(o,a,b);return o;}

// Remove only the two parked donor wiper blades from the cloned generic
// windshield mesh. The mirrors, roof, seals, and exterior S15 remain intact.
function clearParkedDonor(root){
  const edits=[];root.updateMatrixWorld(true);
  root.traverse(n=>{
    if(!n.isMesh||!n.geometry.index||!/^Greenhouse[_ ](Carbon[_ ]satin|Window[_ ]seals|Rubber[_ ]seal)$/i.test(n.name))return;
    const source=n.geometry,p=source.attributes.position,idx=source.index,parents=Array.from({length:p.count},(_,i)=>i),same=new Map();
    const find=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;};
    const join=(a,b)=>{parents[find(a)]=find(b);};
    for(let i=0;i<p.count;i++){
      const key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*10000)).join(':');
      if(same.has(key))join(i,same.get(key));else same.set(key,i);
    }
    for(let i=0;i<idx.count;i+=3){join(idx.getX(i),idx.getX(i+1));join(idx.getX(i),idx.getX(i+2));}
    const bounds=new Map(),tmp=V(0,0,0);
    for(let i=0;i<p.count;i++){
      const key=find(i);if(!bounds.has(key))bounds.set(key,new T.Box3());tmp.fromBufferAttribute(p,i);n.localToWorld(tmp);root.worldToLocal(tmp);bounds.get(key).expandByPoint(tmp);
    }
    const remove=new Set();for(const [key,b] of bounds){const w=b.max.x-b.min.x;if(b.min.y>.93&&b.max.y<1.015&&b.min.z>.69&&b.max.z<.94&&w>.24&&w<.65&&Math.max(Math.abs(b.min.x),Math.abs(b.max.x))<.69&&(b.min.x>-.02||b.max.x<.02))remove.add(key);}
    if(!remove.size)return;const keep=[];
    for(let i=0;i<idx.count;i+=3){const ia=idx.getX(i);if(!remove.has(find(ia)))keep.push(ia,idx.getX(i+1),idx.getX(i+2));}
    const trimmed=source.clone();trimmed.setIndex(keep);edits.push({n,source,trimmed});n.geometry=trimmed;
  });
  return active=>{for(const e of edits)e.n.geometry=active?e.trimmed:e.source;};
}
function createWipers(root,detail,spec){
  const donorVisible=clearParkedDonor(root);const rubber=mat(0x15191b,.91),steel=mat(0x262b2c,.55,.35);
  const pivotZ=spec.id==='s15'?.835:.772, pivotY=spec.id==='s15'?.943:.954;
  const mounts=[-.52,.11].map((x,i)=>{
    const holder=new T.Group();holder.position.set(x,pivotY,pivotZ);holder.rotation.x=-.69;detail.add(holder);
    mesh(holder,new T.CylinderGeometry(.012,.012,.014,14),steel,0,0,0).rotation.x=Math.PI/2;
    const sweep=new T.Group();holder.add(sweep);
    const L=i===0?.34:.32;
    line(sweep,steel,V(0,0,0),V(L*.86,.015,-.003),.0055);
    // Blade bracket and thin rubber lip are separate pieces.
    box(sweep,steel,L*.88,.007,-.008,.30,.010,.008,.002);
    box(sweep,rubber,L*.88,.001,-.012,.308,.011,.006,.002);
    for(let n=0;n<3;n++)box(sweep,steel,L*.88-.095+n*.095,.014,-.008,.018,.010,.006,.001);
    return {sweep,rest:.075+i*.035,range:1.04-i*.07};
  });
  return {update(phase){const travel=.5-.5*Math.cos(phase*Math.PI*2);for(const w of mounts)w.sweep.rotation.z=w.rest+w.range*travel;},setVisible:donorVisible};
}

// Each glove is a purpose-built, closed anatomical hand in steering-wheel
// units (the original GLB scales the hub by 2.55). Local +y is radially out,
// +z faces the driver. The 8.5 mm rim is contacted by the palm, fingers and
// opposed thumb; the fingers are individual tapered articulated volumes.
function loft(rings,sides=20){
  const pos=[],col=[],uv=[],idx=[];
  for(let i=0;i<rings.length;i++){
    const r=rings[i],c=V(...r.p),t=V(...rings[Math.min(i+1,rings.length-1)].p).sub(V(...rings[Math.max(i-1,0)].p)).normalize();
    const u=V(1,0,0).addScaledVector(t,-t.x).normalize(),v=new T.Vector3().crossVectors(u,t).normalize();
    for(let j=0;j<=sides;j++){
      const a=2*Math.PI*j/sides,x=Math.cos(a),y=Math.sin(a);
      const q=c.clone().addScaledVector(u,r.w*x).addScaledVector(v,r.d*y);
      pos.push(q.x,q.y,q.z);uv.push(j/sides,i/(rings.length-1));
      // Color embedded in the geometry distinguishes dorsal fabric and
      // palm grip rubber, with a narrow darker stitch in a natural crease.
      const shade=(.69+.31*Math.max(0,y))*(r.shade??1)-.022*Math.cos(4*a);
      col.push(shade,shade,shade);
      if(i<rings.length-1&&j<sides){const k=i*(sides+1)+j,l=k+sides+1;idx.push(k,l,k+1,k+1,l,l+1);}
    }
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(col,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
  // Close the nearly-point caps without relying on visible separate spheres.
  return geo;
}
function seamCurve(group,material,pts,r=.00037){
  return mesh(group,new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>V(...p))),Math.max(8,pts.length*4),r,5,false),material);
}
let gloveGrain;
function getGloveGrain(){
  if(gloveGrain)return gloveGrain;
  const n=96,data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x),v=128+10*Math.sin(x*2.15)*Math.cos(y*2.15)+7*Math.sin(x*13.7+y*21.1);
    data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
  }
  gloveGrain=new T.DataTexture(data,n,n);gloveGrain.wrapS=gloveGrain.wrapT=T.RepeatWrapping;
  gloveGrain.magFilter=T.LinearFilter;gloveGrain.minFilter=T.LinearMipmapLinearFilter;gloveGrain.generateMipmaps=true;
  gloveGrain.repeat.set(3,3);gloveGrain.needsUpdate=true;return gloveGrain;
}
function gloveModel(group,thumbSign,spec){
  const cloth=new T.MeshStandardMaterial({color:0x515a61,roughness:.89,vertexColors:true,bumpMap:getGloveGrain(),bumpScale:.00038,side:T.DoubleSide});
  const cuff=new T.MeshStandardMaterial({color:0x373c40,roughness:.95,vertexColors:true,side:T.DoubleSide});
  const thread=mat(0x646c70,.95);
  const bend=(x,y,z)=>{const a=T.MathUtils.clamp((-y-.006)/.030,0,1),k=Math.pow(a,1.3);return V(x-thumbSign*.020*k,y+.008*k,z+.003*k);};
  const Ring=(p,w,d,shade=1)=>({p,w,d,shade});
  const wristRing=(p,w,d,shade=1)=>({p:bend(...p).toArray(),w,d,shade});
  // Flattened palm with wide metacarpals and compact, rectangular
  // knuckle line. The narrow wrist and cuff grow into the palm smoothly.
  const palma=[
    wristRing([0,-.030,.023],.0105,.0074,.7),wristRing([0,-.026,.022],.0116,.0077,.82),
    wristRing([thumbSign*.001,-.020,.020],.0125,.0075),wristRing([thumbSign*.0016,-.013,.018],.0157,.0082),
    wristRing([thumbSign*.0014,-.006,.0155],.0172,.0074),wristRing([0,.001,.0138],.0168,.0061),
    wristRing([0,.005,.0125],.0153,.005,.89),wristRing([0,.008,.012],.0128,.0032,.83),
    wristRing([0,.010,.012],.0001,.0001,.8)
  ];
  mesh(group,loft(palma,24),cloth).name="Glove palm";
  // Four naturally staggered phalanges. Index and middle are longer,
  // pinky shorter. Flatten the tips on the front of the rim, not pointing
  // outward as talons. Their inner surfaces meet the real circular rim.
  for(let i=0;i<4;i++){
    const order=thumbSign>0?3-i:i, x=-.012+i*.008;
    const length=[.0015,.0025,.001,-.0017][order],w=[.0041,.0042,.0038,.0033][order];
    const y0=.003+(order===3?-.002:0),tipx=x+(i-1.5)*.0005;
    mesh(group,loft([
      Ring([x,y0,.0132],w,.0053), Ring([x,.008+length*.4,.014],w,.0044),
      Ring([tipx,.013+length,.0085],w*.94,.0044,.94),
      Ring([tipx,.015+length*.55,.0017],w*.88,.0039,.90),
      Ring([tipx,.010+length*.5,-.0068],w*.80,.0037,.85),
      Ring([tipx,.004+length*.4,-.0118],w*.76,.0035,.79),
      Ring([tipx,.001+length*.3,-.0115],w*.6,.0027,.81),
      Ring([tipx,-.001+length*.3,-.0103],.0001,.0001,.8)
    ],16),cloth).name="Glove finger "+order;
    // Flat thread, recessed along the bent phalanx rather than spherical pads.
    seamCurve(group,thread,[[x-w*.72,.008+length*.4,.0172],[x,.0094+length*.4,.0182],[x+w*.72,.008+length*.4,.0172]],.00027);
  }
  // Opposed thumb crosses the near INSIDE of the rim. It starts at the
  // thenar eminence on the index side; the distal tip wraps in front.
  const t=thumbSign;
  mesh(group,loft([
    Ring([t*.011,-.014,.016],.0058,.007),Ring([t*.0155,-.011,.016],.0060,.0063),
    Ring([t*.019,-.0085,.013],.0055,.0052),Ring([t*.020,-.0108,.007],.0048,.0048),
    Ring([t*.019,-.0125,.001],.0044,.0042),Ring([t*.0175,-.0095,-.006],.0039,.0038),
    Ring([t*.014,-.0065,-.010],.0034,.0032),Ring([t*.0125,-.0048,-.0098],.0001,.0001)
  ],18),cloth).name="Glove opposing thumb";
  // Muted racing glove reinforcement stitched onto the curved backhand.
  // Shallow conformal panel, no raised knuckle armor.
  // Dorsal panel is dyed into the smooth palm instead of stacked on top.
  const palm=group.getObjectByName("Glove palm").geometry,colors=palm.attributes.color;
  for(let i=0;i<colors.count;i++){
    const p=palm.attributes.position,x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(z>.019&&y<-.005&&y>-.021&&Math.abs(x)<.0105){colors.setXYZ(i,colors.getX(i)*.78,colors.getY(i)*.86,colors.getZ(i)*.91);}
  }
  seamCurve(group,thread,[[-.010,-.020,.0268],[-.012,-.011,.025],[-.008,-.004,.0228],[.008,-.004,.0228],[.012,-.011,.025],[.010,-.020,.0268]].map(p=>bend(...p).toArray()),.00023);

  // Gauntlet cuff wraps the entire hand-to-sleeve transition; no separate
  // rigid cuff cylinder and exterior seams are small, dark stitching.
  mesh(group,loft([
    wristRing([0,-.038,.023],.0122,.0100,.76),wristRing([0,-.035,.023],.0130,.0103,.88),
    wristRing([0,-.030,.023],.0126,.0094),wristRing([0,-.026,.022],.0130,.0097,.83),
    wristRing([0,-.023,.022],.0129,.0095,.78)
  ],24),cuff).name="Glove gauntlet";
  // A true bent centreline maintains the cuff's elliptical cross-section
  // and lets the sleeve join without shearing any glove triangles.
  return bend(0,-.036,.023);
}

// A soft, anatomically tapered forearm extending from the cuff. Shoulder
// and elbow are below the original camera; their positions adapt to steering
// rather than pulling straight tubes from fixed points as the wheel turns.
function sleeveMesh(detail,material){
  const rings=30,sides=22,positions=new Float32Array((rings+1)*(sides+1)*3),colors=new Float32Array(positions.length),uv=new Float32Array((rings+1)*(sides+1)*2),indices=[];
  for(let i=0;i<=rings;i++)for(let j=0;j<=sides;j++){
    const k=(i*(sides+1)+j)*3,a=j/sides*Math.PI*2;
    const u=(i*(sides+1)+j)*2;uv[u]=j/sides;uv[u+1]=i/rings;
    const shade=.91+.06*Math.cos(a)-.035*Math.cos(i*.8+a*4);
    colors[k]=colors[k+1]=colors[k+2]=shade;
    if(i<rings&&j<sides){const b=i*(sides+1)+j,c=b+sides+1;indices.push(b,b+1,c,c,b+1,c+1);}
  }
  const geo=new T.BufferGeometry(),pos=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);geo.setAttribute('color',new T.BufferAttribute(colors,3));geo.setAttribute('uv',new T.BufferAttribute(uv,2));geo.setIndex(indices);
  const cloth=material.clone();cloth.vertexColors=true;cloth.roughness=.97;cloth.bumpMap=getGloveGrain();cloth.bumpScale=.0007;cloth.side=T.DoubleSide;
  const object=mesh(detail,geo,cloth);object.name="Driver fabric sleeve";object.frustumCulled=false;
  const a=V(0,0,0),b=V(0,0,0),tangent=V(0,0,0),q=V(0,0,0),normal=V(0,0,0);
  function update(shoulder,elbow,wrist,approach){
    const fore=wrist.clone().sub(elbow).normalize();
    const preWrist=wrist.clone().addScaledVector(fore.lerp(approach,.32).normalize(),-.025);
    const curve=new T.CatmullRomCurve3([shoulder,shoulder.clone().lerp(elbow,.48),elbow,elbow.clone().lerp(preWrist,.5),preWrist,wrist],false,'centripetal');
    for(let i=0;i<=rings;i++){
      const t=i/rings,center=curve.getPoint(t);curve.getTangent(t,tangent);
      a.crossVectors(tangent,Math.abs(tangent.y)>.94?V(0,0,1):UP).normalize();b.crossVectors(tangent,a).normalize();
      const broad=.035+.009*Math.sin(Math.PI*t*.83)-.013*t;
      const base=T.MathUtils.lerp(broad,.025,Math.pow(t,6));
      const inside=Math.exp(-Math.pow((t-.43)/.16,2)),gather=Math.exp(-Math.pow((t-.87)/.09,2));
      for(let j=0;j<=sides;j++){
        const angle=j/sides*Math.PI*2,k=i*(sides+1)+j;
        const fold=.0014*Math.sin(angle*5+t*33)+.0036*inside*Math.sin(t*75+angle*2)+.0023*gather*Math.sin(t*105-angle);
        normal.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b,Math.sin(angle)*.84);
        q.copy(center).addScaledVector(normal,base+fold*(1-Math.pow(t,14)));pos.setXYZ(k,q.x,q.y,q.z);
      }
    }
    pos.needsUpdate=true;geo.computeVertexNormals();
  }
  return {update,object};
}

export function driverGripPose(side,turn,flatBottom=false){
  const visualTurn=.83*Math.tanh(turn/.93),angle=(side<0?Math.PI*.925:Math.PI*.075)-turn+visualTurn;
  const x=.068*Math.cos(angle),y=.068*Math.sin(angle),flat=flatBottom&&y<-.059;
  return {x,y:flat?-.059:y,z:0,rotation:(flat?angle-Math.PI/2+Math.min(1,(-.059-y)/.009)*(-Math.PI/2-angle+Math.round((angle+Math.PI/2)/(2*Math.PI))*2*Math.PI):angle-Math.PI/2)+side*.24,visualTurn};
}
function createDriverHands(detail,hub,spec){
  if(!hub)return {update(){},setVisible(){}};
  const sleeveMat=mat(0x363e45,.98),motion=createDriverAnimation();
  const hands=[-1,1].map(side=>{
    const g=new T.Group();g.name=side<0?'Driver left glove':'Driver right glove';hub.add(g);
    const wrist=gloveModel(g,-side,spec),sleeve=sleeveMesh(detail,sleeveMat);
    return {g,wrist,sleeve,side};
  });
  const gearLever=detail.getObjectByName('Driver gear lever visual'),knob=detail.getObjectByName('Model specific gear knob');
  const brakeLever=detail.getObjectByName('Driver handbrake visual'),handle=detail.getObjectByName('Leather handbrake');
  const pedals=['clutch','brake','throttle'].map(n=>detail.getObjectByName('Driver '+n+' pedal visual'));
  const toRoot=new T.Vector3(),approach=new T.Vector3(),worldQ=new T.Quaternion(),hubQ=new T.Quaternion();
  const gearQ=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(V(0,0,1),V(1,0,0),V(0,1,0)));
  let last=0;
  const update=(state,visualDt)=>{
    const now=performance.now(),dt=last?Math.min(.066,Math.max(.001,(now-last)/1000)):1/60;last=now;
    const p=motion.step(state,visualDt??dt),flat=['s15','guren'].includes(spec.id);
    if(gearLever){
      const lane=Math.max(-1,Math.min(1,Math.floor((p.gear-1)/2)-1)),forward=p.gear%2===1?1:-1;
      const engaged=p.shiftAge<.42?T.MathUtils.smoothstep(p.shiftAge,.11,.32):1;
      gearLever.rotation.z=T.MathUtils.lerp(gearLever.rotation.z,-lane*.18*engaged,.14);
      gearLever.rotation.x=T.MathUtils.lerp(gearLever.rotation.x,forward*.19*engaged,.14);
    }
    if(brakeLever)brakeLever.rotation.x=-p.handAmount*.31;
    pedals.forEach((pedal,i)=>{if(pedal)pedal.rotation.x=-p.pedals[i]*(i===2?.22:.29);});
    const target=p.mode==='handbrake'?handle:knob;
    for(let i=0;i<2;i++){
      const h=hands[i],pose=driverRimPose(h.side,p.angles[i],p.turn,flat,p.lifts[i]);
      h.g.position.set(pose.x,pose.y,pose.z);h.g.rotation.set(0,0,pose.rotation);
      // Left hand is nearest the RHD centre tunnel. Clear the rim first,
      // then arc across the driver-facing side of the wheel to the lever.
      // The return follows the same path in reverse; right hand steers.
      if(i===0&&target&&p.reach>0){
        target.getWorldPosition(toRoot);detail.worldToLocal(toRoot);toRoot.y+=p.mode==='handbrake'?.006:.012;
        detail.localToWorld(toRoot);hub.worldToLocal(toRoot);
        const t=p.reach,clear=h.g.position.clone().add(V(0,0,.063));
        const ease=T.MathUtils.smoothstep(t,.22,1);
        h.g.position.lerp(clear,T.MathUtils.smoothstep(t,0,.22));
        h.g.position.lerp(toRoot,ease);
        h.g.position.z+=.016*Math.sin(ease*Math.PI);
        detail.getWorldQuaternion(worldQ).multiply(gearQ);hub.getWorldQuaternion(hubQ).invert();
        h.g.quaternion.slerp(hubQ.multiply(worldQ),ease);
      }
      h.g.updateWorldMatrix(true,false);toRoot.copy(h.wrist);h.g.localToWorld(toRoot);detail.worldToLocal(toRoot);
      const wrist=toRoot.clone();
      approach.set(0,-.009,.018);h.g.localToWorld(approach);detail.worldToLocal(approach);approach.sub(wrist).normalize();
      const shoulder=V(-.405-h.side*.155,.775,-.405);
      // Elbow swings with the hand in a limited anatomical arc, never up
      // into the instrument cluster. Sleeve shape follows the wrist axis.
      const elbow=V(T.MathUtils.clamp(shoulder.x-h.side*.035+(wrist.x-shoulder.x)*.24,-.65,.015),Math.min(wrist.y-.18,.70),Math.min(wrist.z-.16,-.16));
      h.sleeve.update(shoulder,elbow,wrist,approach);
    }
  };
  return {update,setVisible(active){for(const h of hands){h.g.visible=active;h.sleeve.object.visible=active;}if(!active){motion.reset();last=0;}}};
}

function mirrorCharm(detail,spec){const thread=mat(0x423b32,.94),cloth=mat(spec.id==='rx7'?0x8b332c:spec.id==='aoyama'?0x304960:0x64513c,.84),metal=mat(0x8c8063,.48,.55);
  const pivot=new T.Group();pivot.position.set(.018,1.173,.132);detail.add(pivot);
  line(pivot,thread,V(0,0,0),V(0,-.090,0),.0012);
  const fob=box(pivot,cloth,0,-.111,.001,.022,.035,.005,.003);box(pivot,metal,0,-.117,-.003,.016,.002,.001,.0005);box(pivot,thread,0,-.128,0,.017,.002,.004,.001);
  for(let i=0;i<4;i++)line(pivot,thread,V(-.007+i*.004,-.128,0),V(-.007+i*.004,-.14,0),.0007);
  let tilt=0,fore=0;return s=>{const side=T.MathUtils.clamp((s.steerVisual||0)*.24+(s.roll||0)*2,-.34,.34),long=T.MathUtils.clamp((s.pitch||0)*3,-.25,.25);tilt+=(side-tilt)*.08;fore+=(long-fore)*.08;pivot.rotation.z=tilt;pivot.rotation.x=fore;};
}
export function attachCockpitDriverV3(root,detail,hub,spec){
  const wipers=createWipers(root,detail,spec),hands=createDriverHands(detail,hub,spec),charm=mirrorCharm(detail,spec);let phase=0;
  return {update(state,visualDt){phase=state.wet?(performance.now()%1550)/1550:0;wipers.update(phase);hands.update(state,visualDt);charm(state);},setVisible(active){wipers.setVisible(active);hands.setVisible(active);},get phase(){return phase;}};
}
