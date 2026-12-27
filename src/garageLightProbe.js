import * as T from 'three';

// A reflection probe shaped like a concrete parking deck. Broad white overhead
// strips and neutral walls give paint/metal a plausible reflection underneath a
// ceiling. There are no solar or city-sky hotspots in the indoor finish.
export function garageReflection() {
  const w=384,h=192,data=new Uint16Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,a=u*Math.PI*2;
    const overhead=T.MathUtils.smoothstep(v,.54,.88);
    const wall=Math.exp(-Math.abs(v-.50)*10);
    const field=.045+.095*overhead+.065*wall;
    const stripe=Math.pow(Math.abs(Math.cos(a*2.0)),36)*Math.exp(-Math.pow((v-.73)/.095,4));
    const strip=1.10*stripe*overhead;
    const warm=Math.pow(Math.max(0,Math.sin(a)),8)*Math.exp(-Math.pow((v-.59)/.055,2))*.28;
    const k=4*(y*w+x);data[k]=T.DataUtils.toHalfFloat(field*.89+strip+warm);
    data[k+1]=T.DataUtils.toHalfFloat(field*.99+strip*1.03+warm*.65);
    data[k+2]=T.DataUtils.toHalfFloat(field*1.06+strip*1.06+warm*.33);data[k+3]=15360;
  }
  const tex=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  tex.mapping=T.EquirectangularReflectionMapping;tex.needsUpdate=true;return tex;
}
