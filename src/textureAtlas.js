import * as T from "three";

// Pack the small, fixed sets of non-repeating signs and facade variants.
// Try each possible row width. Round up to a multiple of the gutter so
// adjacent edges stay aligned across the first few mip levels.
export function canvasAtlas(images,{scale=1,anisotropy=4}={}){
  const pad=8;
  const tiles=[...new Set(images)].map(image=>({
    image,w:Math.round(image.width*scale),h:Math.round(image.height*scale)
  })).sort((a,b)=>b.h-a.h||b.w-a.w);
  let best;
  const widest=Math.max(...tiles.map(t=>t.w))+2*pad;
  for(let limit=widest;limit<=2048;limit+=pad){
    const row=[];
    let x=0,y=0,width=0,height=0;
    for(const t of tiles){
      if(x+t.w+2*pad>limit){x=0;y=height;}
      row.push({...t,x:x+pad,y:y+pad});
      x+=t.w+2*pad;
      width=Math.max(width,x);
      height=Math.max(height,y+t.h+2*pad);
    }
    if(height<=2048&&(!best||width*height<best.width*best.height))best={row,width,height};
  }
  if(!best||!tiles.length)throw new RangeError("Invalid or oversized texture atlas");
  const {width,height,row}=best,rects=new Map();
  const canvas=document.createElement("canvas");
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext("2d");
  // Extrude the edge pixels including corners for bilinear and mip filtering.
  function spans(src,pos,size){
    return [[0,1,pos-pad,pad],[0,src,pos,size],[src-1,1,pos+size,pad]];
  }
  for(const {image,x,y,w,h} of row){
    for(const [sx,sw,dx,dw] of spans(image.width,x,w))
      for(const [sy,sh,dy,dh] of spans(image.height,y,h))
        ctx.drawImage(image,sx,sy,sw,sh,dx,dy,dw,dh);
    rects.set(image,new T.Vector4(x/width,1-(y+h)/height,w/width,h/height));
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=anisotropy;
  return {texture,rects};
}

export function atlasUV(shader){
  shader.vertexShader="attribute vec4 atlasRect;\n"+shader.vertexShader.replace(
    "#include <uv_vertex>","#include <uv_vertex>\nvMapUv=atlasRect.xy+vMapUv*atlasRect.zw;");
}

export function panelBatch(scene,name,{roughness=.65,double=false,receive=true,emission=.14}={}){
  const panels=[];
  function add(map,x,y,z,yaw,w,h,glow=emission){
    panels.push({image:map.image,x,y,z,yaw,w,h,glow});
  }
  function flush(){
    if(!panels.length)return;
    const {texture,rects}=canvasAtlas(panels.map(p=>p.image),{anisotropy:8});
    const geo=new T.PlaneGeometry(1,1),count=panels.length;
    const uv=new Float32Array(count*4),intensities=new Float32Array(count);
    geo.setAttribute("atlasRect",new T.InstancedBufferAttribute(uv,4));
    geo.setAttribute("panelGlow",new T.InstancedBufferAttribute(intensities,1));
    const mat=new T.MeshStandardMaterial({map:texture,roughness,emissive:0xffffff,side:double?T.DoubleSide:T.FrontSide});
    mat.customProgramCacheKey=()=>"parking-panel-atlas";
    mat.onBeforeCompile=shader=>{
      atlasUV(shader);
      shader.vertexShader="attribute float panelGlow; varying float vPanelGlow;\n"+shader.vertexShader.replace(
        "#include <begin_vertex>","#include <begin_vertex>\nvPanelGlow=panelGlow;");
      // The unlit and lit portions previously sampled the exact same texture.
      shader.fragmentShader="varying float vPanelGlow;\n"+shader.fragmentShader.replace(
        "#include <emissivemap_fragment>","totalEmissiveRadiance*=diffuseColor.rgb*vPanelGlow;");
    };
    const mesh=new T.InstancedMesh(geo,mat,count),obj=new T.Object3D();
    panels.forEach(({image,x,y,z,yaw,w,h,glow},i)=>{
      rects.get(image).toArray(uv,i*4);
      intensities[i]=glow;
      obj.position.set(x,y,z);obj.rotation.y=yaw;obj.scale.set(w,h,1);
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
    });
    mesh.receiveShadow=receive;mesh.name=name;scene.add(mesh);
    panels.length=0;
    return mesh;
  }
  return {add,flush};
}
