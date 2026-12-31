import * as T from "three";

// A single transparent footprint follows the road plane, independent of body roll.
function footprint(width, length) {
  const size=128, pixels=new Uint8Array(size*size*4);
  for (let j=0; j<size; j++) for (let i=0; i<size; i++) {
    const x=Math.abs((i+.5)/size*2-1), z=Math.abs((j+.5)/size*2-1);
    const side=Math.hypot((x-.50)*5, Math.max(0,z-.28)*7);
    const bumper=Math.hypot(Math.max(0,x-.32)*5,(z-.68)*7);
    // Keep the contact patches dark where the tyres meet the road.
    const clear=T.MathUtils.smoothstep(Math.hypot((x-.42)*1.25,z-.395),.075,.18);
    const alpha=(Math.exp(-side*side)+.7*Math.exp(-bumper*bumper))*clear;
    const offset=(j*size+i)*4;
    pixels.fill(255,offset,offset+3);
    pixels[offset+3]=Math.min(255,Math.round(235*alpha));
  }
  const map=new T.DataTexture(pixels,size,size);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(width*1.98,length*1.46),
    new T.MeshBasicMaterial({map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2}));
  mesh.name="Underglow";
  mesh.userData.ground=true;
  mesh.userData.underglow=true;
  mesh.rotation.x=-Math.PI/2;
  // The parking surface is 40 mm above the route, with raised paint on top.
  mesh.position.y=.078;
  return mesh;
}

export function bindUnderglow(root, spec) {
  let glow;
  return color => {
    if (!color && !glow) return;
    if (!glow) {
      glow = footprint(spec.width,spec.length);
      root.add(glow);
    }
    glow.visible=!!color;
    if (color) glow.material.color.set(color);
  };
}
