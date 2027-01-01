import * as T from "three";

// Three keys the GPU allocation by Source + sampler/format, not UV transform.
// Clones can repeat independently while sharing one decoded image and upload.
// Retain the source only while a map still owns a view or is waiting for it.
export function surfacePool(load) {
  const sources=new Map();
  return async function acquire(name,repeat=1){
    let entry=sources.get(name);
    if(!entry){
      entry={users:0,ready:Promise.resolve().then(()=>load(name))};
      sources.set(name,entry);
    }
    entry.users++;
    let texture;
    function release(){
      texture?.removeEventListener("dispose",release);
      if(--entry.users===0)sources.delete(name);
    }
    try{
      const source=await entry.ready;
      texture=source.clone();
      texture.repeat.setScalar(repeat);
      texture.addEventListener("dispose",release);
      return texture;
    }catch(error){
      release();
      throw error;
    }
  };
}

export const terrainTexture=surfacePool(async name=>{
  const tex=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+"touge-real/"+name);
  if(name.endsWith("-rough.jpg"))tex.format=T.RGFormat; // StandardMaterial reads green
  else if(!name.endsWith("-normal.jpg"))tex.colorSpace=T.SRGBColorSpace;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.anisotropy=tex.format===T.RGFormat?4:8;
  return tex;
});
