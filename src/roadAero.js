import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { carbonSurface } from "./exteriorDetail.js";

// Loft a closed cross-section along the car's X axis, in metres.
// Duplicate the vertices at each profile edge to keep the folds crisp.
function loft(section, steps = 32) {
  const pos = [], uv = [], indices = [];
  const count = section(0).length;
  for (let i=0; i<=steps; i++) {
    const points = section(i * 2 / steps - 1);
    const start = pos.length / 3;
    for (let j=0; j<count; j++) {
      const a = start + j*2, b = a + count*2;
      pos.push(...points[j], ...points[(j+1)%count]);
      uv.push(i/steps, j/count, i/steps, (j+1)/count);
      if (i<steps) indices.push(a,b,b+1, a,b+1,a+1);
    }
    if (i===0 || i===steps) {
      for (let j=1; j<count-1; j++) {
        const a = start+j*2;
        if (i===0) indices.push(start,a,a+2);
        else indices.push(start,a+2,a);
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function assemble(parent, name, material, pieces) {
  const geo = pieces.length===1 ? pieces[0] : mergeGeometries(pieces.map(g => g.index ? g.toNonIndexed() : g));
  // Match the body shader's vehicle-space stripes, droplets and road dust.
  if (material.userData.v3Coat) {
    const coord = geo.attributes.position.clone();
    for (let i=0;i<coord.count;i++) coord.setY(i,coord.getY(i)/1.285);
    geo.setAttribute("finishCoord",coord);
  }
  const obj = new T.Mesh(geo,material);
  obj.name = name;
  obj.castShadow = obj.receiveShadow = true;
  parent.add(obj);
}

function spoiler(group, design, paint, carbon, metal) {
  if (design === "duck") {
    assemble(group,"Deck lip",paint,[loft(t=>{
      const x=.61*t, y=.919-.035*t*t, z=-2.12+.166*t*t;
      const h=.09-.052*t*t;
      return [[x,y-.025,z+.124],[x,y+.011,z+.080],[x,y+h,z-.018],
              [x,y+h-.005,z-.048],[x,y-.034,z+.009]];
    })]);
    return;
  }
  const gt = design === "gt";
  const blade = loft(t=>{
    const x=t*(gt?.89:.705), y=gt?1.29+.016*t*t:1.074-.037*t*t;
    const z=gt?-2.07+.036*t*t:-2.022+.101*t*t;
    const chord=gt?.255:.183;
    return [[x,y,z+chord*.5],[x,y+.013,z+chord*.35],[x,y+.023,z-chord*.47],
            [x,y+.009,z-chord*.50],[x,y-.024,z+chord*.22],[x,y-.014,z+chord*.44]];
  });
  const panels=[blade], mounts=[];
  for(const s of [-1,1]) {
    const x = s*(gt?.383:.505);
    if (gt) {
      panels.push(new RoundedBoxGeometry(.016,.145,.337,2,.007)
        .rotateX(.14).translate(s*.891,1.296,-2.035));
      mounts.push(new RoundedBoxGeometry(.081,.022,.196,2,.008)
        .rotateX(-.11).translate(x,.918,-1.979));
      mounts.push(loft(t=>{
        const u=x+t*.011;
        return [[u,.92,-1.905],[u,1.275,-2.01],[u,1.293,-2.133],
                [u,1.196,-2.085],[u,.92,-2.031]];
      },1));
    } else {
      panels.push(loft(t=>{
        const h=(t+1)/2, u=x+t*.042;
        return [[u,.878,-1.83],[u,1.053,-1.887-h*.008],[u,1.060,-2.006],
                [u,.97,-1.962],[u,.879,-2.024]];
      },1));
    }
  }
  assemble(group,"Wing",gt?carbon:paint,panels);
  if (gt) assemble(group,"Uprights",metal,mounts);
}

function splitter(group, design, paint, carbon, metal) {
  const track=design==="track";
  const pieces=[loft(t=>{
    const x=t*(track?.887:.84);
    const z=2.223-.046*t*t-.348*t**4+(track?.111:.047);
    return [[x,.161,z-.192],[x,.147,z],[x,track?.117:.106,z-.005],
            [x,.108,z-.075],[x,.112,z-.198]];
  })];
  if(track) {
    const stays=[];
    for(const s of [-1,1]) {
      pieces.push(new RoundedBoxGeometry(.013,.113,.269,2,.006)
        .rotateX(.17).translate(s*.877,.167,1.855));
      stays.push(new T.CylinderGeometry(.006,.006,.326,10)
        .rotateX(-.49).translate(s*.319,.285,2.184));
    }
    assemble(group,"Support rods",metal,stays);
  }
  assemble(group,"Front lip",track?carbon:paint,pieces);
}

export function bindRoadAero(root) {
  const hood = root.getObjectByName("Bonnet_Moonstone");
  const shell = root.getObjectByName("Shell_Moonstone");
  if (!hood || !shell) return null;
  const original = hood.material;
  const carbon = carbonSurface(new T.MeshPhysicalMaterial({
    side:T.DoubleSide,clearcoat:.65,clearcoatRoughness:.22
  }));
  const metal = new T.MeshStandardMaterial({color:0x626b78,metalness:.76,roughness:.29,side:T.DoubleSide});
  // Child groups inherit the exterior's visibility in cockpit mode. A part
  // is built at most once for this local car, only when first selected.
  const options = new Map();
  function select(slot,design,make) {
    const name=slot+"-"+design;
    if (design && !options.has(name)) {
      const group = new T.Group();
      group.name=name;
      make(group,design,shell.material,carbon,metal);
      shell.add(group);
      options.set(name,group);
    }
    for (const [key,group] of options) {
      if (key.startsWith(slot+"-")) group.visible=key===name;
    }
  }
  return style=>{
    hood.material=style.hood==="carbon" ? carbon : original;
    select("wing",style.wing,spoiler);
    select("lip",style.lip,splitter);
  };
}
