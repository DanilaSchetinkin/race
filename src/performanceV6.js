// An opt-in diagnostics panel. No input, physics, frame clock or quality
// changes; renderer statistics accumulate only when the user requests it.
export function summarizeFrames(frames) {
  const values=frames.filter(f=>Number.isFinite(f.ms)&&f.ms>0);
  const mean=key=>{const a=values.map(f=>f[key]).filter(Number.isFinite);return a.length?a.reduce((s,x)=>s+x,0)/a.length:null;};
  const ms=values.map(f=>f.ms).sort((a,b)=>a-b);
  const quantile=q=>ms.length?ms[Math.min(ms.length-1,Math.max(0,Math.ceil(q*ms.length)-1))]:null;
  const avg=mean("ms"),p95=quantile(.95),p99=quantile(.99);
  const slow=ms.slice(-Math.max(1,Math.ceil(ms.length*.01))),slowMean=slow.length?slow.reduce((a,b)=>a+b,0)/slow.length:null;
  return {frames:values.length,fps:avg?1000/avg:null,frameMs:avg,p95Ms:p95,p99Ms:p99,onePercentLowFps:slowMean?1000/slowMean:null,
    cpuSubmitMs:mean("cpu"),gpuMs:mean("gpu"),drawCalls:mean("calls"),triangles:mean("triangles"),longFrames:values.filter(f=>f.ms>33.33).length};
}
export function perfSessionKey(meta) {
  return [meta.map,meta.quality,meta.car,meta.camera,meta.wet?"wet":"dry",meta.playing?"drive":"garage",meta.mode||""].join("|");
}
function gpuTimer(renderer) {
  const context=renderer.getContext();
  const ext=context.getExtension("EXT_disjoint_timer_query_webgl2");
  if(!ext||typeof context.createQuery!=="function")return {begin(){},end(){},poll(){return null;},available:false};
  const pending=[];let active=null,latest=null,dead=false;
  return {available:true,begin(){
    if(dead||pending.length>=8||active||context.isContextLost())return;
    try{if(context.getQuery(ext.TIME_ELAPSED_EXT,context.CURRENT_QUERY))return;active=context.createQuery();context.beginQuery(ext.TIME_ELAPSED_EXT,active);}catch{dead=true;active=null;}
  },end(){
    if(!active)return;
    try{context.endQuery(ext.TIME_ELAPSED_EXT);pending.push(active);}catch{dead=true;context.deleteQuery(active);}active=null;
  },poll(){
    let result=null;
    try{
      if(context.getParameter(ext.GPU_DISJOINT_EXT)){for(const q of pending)context.deleteQuery(q);pending.length=0;latest=null;return null;}
      while(pending.length&&context.getQueryParameter(pending[0],context.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift(),ns=context.getQueryParameter(q,context.QUERY_RESULT);
        context.deleteQuery(q);if(Number.isFinite(ns)&&ns>0){latest=ns/1e6;result=latest;}
      }
    }catch{dead=true;}
    return result;
  }};
}
export function createPerformancePanel(renderer) {
  const noop= {enabled:false,begin(){},end(){}};
  if(typeof document==="undefined"||typeof location==="undefined"||new URLSearchParams(location.search).get("perf")!=="1")return noop;
  const panel=document.createElement("aside");panel.id="dk-performance-v6";
  panel.setAttribute("aria-label","Диагностика производительности");
  panel.style.cssText="position:fixed;bottom:12px;left:50%;transform:translateX(-50%);z-index:90;background:#0b141de8;color:#e5f3e8;border:1px solid #80b4a1a0;border-radius:7px;padding:8px 11px;font:12px/1.45 Consolas,monospace;max-width:calc(100vw - 20px);box-shadow:0 6px 25px #0007;";
  const text=document.createElement("div");text.style.cssText="white-space:pre-wrap;";
  const row=document.createElement("div");row.style.cssText="display:flex;gap:6px;margin-top:5px;";
  const save=document.createElement("button"),clear=document.createElement("button");
  for(const button of [save,clear])button.style.cssText="background:#1d3335;color:#e1fff5;border:1px solid #739a90;border-radius:4px;padding:4px 8px;cursor:pointer;";
  save.textContent="Скачать JSON";clear.textContent="Сброс";
  row.append(save,clear);panel.append(text,row);document.body.append(panel);
  const timer=gpuTimer(renderer),buckets=new Map();let start=0,previous=0,interval=0,lastPaint=0,key="",warm=0,metadata=null;
  const device=(()=>{try{const gl=renderer.getContext(),e=gl.getExtension("WEBGL_debug_renderer_info");return {renderer:e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):"unavailable",vendor:e?gl.getParameter(e.UNMASKED_VENDOR_WEBGL):"unavailable",gpuTimer:timer.available};}catch{return {gpuTimer:false};}})();
  function report(){
    return {version:"V6",capturedAt:new Date().toISOString(),device,viewport:{width:innerWidth,height:innerHeight,pixelRatio:renderer.getPixelRatio()},sessions:Array.from(buckets,([id,b])=>({id,meta:b.meta,summary:summarizeFrames(b.frames),samples:b.frames}))};
  }
  clear.onclick=()=>{buckets.clear();key="";warm=0;previous=0;text.textContent="Диагностика · прогрев…";};
  save.onclick=()=>{
    const blob=new Blob([JSON.stringify(report(),null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="DriftKing-V6-perf-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  window.__dkPerf=report;
  renderer.info.autoReset=false; // accumulate every pass, including mirrors/shadows
  return {enabled:true,begin(){
    start=performance.now();interval=previous?start-previous:0;previous=start;
    renderer.info.reset();timer.begin();
  },end(meta){
    const end=performance.now();timer.end();const gpu=timer.poll();
    const next=perfSessionKey(meta);
    if(next!==key){key=next;warm=end+1500;metadata={...meta};}
    if(document.visibilityState!=="hidden"&&end>=warm&&interval>0&&interval<15000){
      if(!buckets.has(key))buckets.set(key,{meta:metadata,frames:[]});
      const data=buckets.get(key).frames;
      data.push({ms:interval,cpu:end-start,gpu,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles});
      if(data.length>900)data.shift();
    }
    if(end-lastPaint>250){
      lastPaint=end;
      const stats=summarizeFrames(buckets.get(key)?.frames||[]);
      const fmt=(n,d=1)=>Number.isFinite(n)?Number(n).toFixed(d):"—";
      text.textContent=stats.frames<5?"V6 PERF · прогрев 1,5 с…":`V6 PERF · ${meta.map} / ${meta.quality} · ${stats.frames} кадров\n${fmt(stats.fps)} FPS | avg ${fmt(stats.frameMs)} ms | p95 ${fmt(stats.p95Ms)} ms | p99 ${fmt(stats.p99Ms)} ms\nCPU submit ${fmt(stats.cpuSubmitMs)} ms · GPU ${fmt(stats.gpuMs)} ms · ${fmt(stats.drawCalls,0)} calls · ${fmt(stats.triangles/1000,0)}k tris`;
    }
  }};
}
