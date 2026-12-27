import * as T from 'three';
const FONT='"Noto Sans CJK JP","Yu Gothic","Hiragino Kaku Gothic ProN",Arial,sans-serif';
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function texture(c){const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;}
const lightBg=hex=>{
 const c=new T.Color(hex);return .2126*c.r+.7152*c.g+.0722*c.b>.40;
};
// Separate image and radiance masks keep colored boards and dark letters
// out of the bloom extractor. Thin perimeter tubes can glow more brightly
// than the actual readable glyphs. Both canvases use identical typography.
export function nightSignTextures({title,sub='',bg='#16474a',ink='#f2f4d0',accent='#73d7bd',width=512,height=180,align='center',vertical=false,neon=true}){
 const c=canvas(width,height),e=canvas(width,height),g=c.getContext('2d'),m=e.getContext('2d'),bright=lightBg(bg);
 g.fillStyle=bg;g.fillRect(0,0,width,height);
 m.fillStyle=bright?'#656565':'#000000';m.fillRect(0,0,width,height);
 const line=Math.max(2,Math.round(Math.min(width,height)*.023)),inset=line*1.65;
 g.strokeStyle=accent;g.lineWidth=line;g.strokeRect(inset,inset,width-inset*2,height-inset*2);
 m.strokeStyle=neon?accent:'#777777';m.lineWidth=line;m.strokeRect(inset,inset,width-inset*2,height-inset*2);
 // A lower-intensity inner stripe prevents the frame from becoming a flat white box.
 if(neon){g.strokeStyle=ink;g.globalAlpha=.42;g.lineWidth=Math.max(1,line*.36);g.strokeRect(inset*2.15,inset*2.15,width-inset*4.3,height-inset*4.3);g.globalAlpha=1;}
 for(const [ctx,mask] of [[g,false],[m,true]]){
  ctx.fillStyle=mask?(bright?'#070707':'#b0b0b0'):ink;
  ctx.textAlign=align;ctx.textBaseline='middle';
  if(vertical){
   ctx.textAlign='center';ctx.font=`bold ${Math.round(width*.58)}px ${FONT}`;
   const chars=Array.from(title).slice(0,5),pitch=(height-2*inset-8)/Math.max(1,chars.length);
   chars.forEach((ch,j)=>ctx.fillText(ch,width*.5,inset+4+(j+.50)*pitch,width*.82));
  }else{
   const x=align==='left'?width*.055:width*.5,limit=width*.90;
   ctx.font=`bold ${Math.round(height*.40)}px ${FONT}`;
   ctx.fillText(title,x,height*(sub?.34:.51),limit);
   if(sub){ctx.font=`bold ${Math.round(height*.20)}px ${FONT}`;ctx.fillText(sub,x,height*.72,limit);}
  }
 }
 const map=texture(c),emission=texture(e);
 map.userData.nightEmission=emission;
 return {map,emission,bright};
}
export function nightSignMaterial(textures,{strength=2.2,double=false}={}){
 return new T.MeshStandardMaterial({map:textures.map,emissiveMap:textures.emission,emissive:new T.Color(0xffffff),emissiveIntensity:strength,color:0xffffff,
   roughness:.74,metalness:0,side:double?T.DoubleSide:T.FrontSide});
}
