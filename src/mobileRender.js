// Device capability defaults, not user-agent-driven gameplay. Keep touch
// laptops on their desktop presets; phones/tablets get conservative GPU
// budgets while their explicit chosen quality name stays intact.
export function isMobileRenderDevice(win=globalThis.window,nav=globalThis.navigator){
  if(!win||!nav)return false;
  const ua=String(nav.userAgent||"");
  if(nav.userAgentData?.mobile===true||/Android|iPhone|iPad|iPod/i.test(ua))return true;
  if(nav.platform==="MacIntel"&&Number(nav.maxTouchPoints)>1)return true; // iPad desktop UA
  return Boolean(Number(nav.maxTouchPoints)>0&&win.matchMedia?.("(pointer: coarse)")?.matches&&win.matchMedia?.("(hover: none)")?.matches);
}
const names=new Set(["low","medium","high"]);
export function resolveInitialQuality(saved,mobile=isMobileRenderDevice()){
  return names.has(saved)?saved:mobile?"low":"high";
}
export function readSavedRenderQuality(storage){
  try{
    const value=JSON.parse((storage??globalThis.localStorage)?.getItem("dk.options")||"null")?.quality;
    return names.has(value)?value:undefined;
  }catch{return undefined;}
}
export const MOBILE_RENDER_BUDGET=Object.freeze({
  low:Object.freeze({pixelRatio:1,maxPixels:450000,shadowSize:0,aa:"fxaa",contactAO:false,contactTier:"medium",lens:false}),
  medium:Object.freeze({pixelRatio:1.15,maxPixels:700000,shadowSize:512,aa:"fxaa",contactAO:false,contactTier:"medium",lens:true}),
  high:Object.freeze({pixelRatio:1.35,maxPixels:1050000,shadowSize:1024,aa:"fxaa",contactAO:true,contactTier:"medium",lens:true})
});
// Limit offscreen HDR, depth and postprocessing costs on high-DPI screens.
// The HUD still uses the browser's native CSS resolution.
const desktopPixels={low:1600*900,medium:1920*1080,high:2560*1440};
export function renderPixelRatio(name,viewport,mobile=isMobileRenderDevice()){
  const ratio=Number(viewport?.devicePixelRatio)||1;
  const desktopCap=name==="high"?2:name==="medium"?1.5:1;
  const area=Math.max(1,(Number(viewport?.innerWidth)||1)*(Number(viewport?.innerHeight)||1));
  if(!mobile)return Math.min(ratio,desktopCap,Math.sqrt((desktopPixels[name]??desktopPixels.low)/area));
  const budget=MOBILE_RENDER_BUDGET[name]||MOBILE_RENDER_BUDGET.low;
  return Math.min(ratio,budget.pixelRatio,Math.sqrt(budget.maxPixels/area));
}
