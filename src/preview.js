let previous;
export function preview(world,selected,map) {
  const title=document.querySelector("#preview-car");
  title.textContent=selected.name;
  document.querySelector("#preview-engine").textContent=selected.drive.engine;
  if(previous===world) return;
  previous=world;
  const pts=world.samples.map(s=>s.point);
  const x=pts.map(p=>p.x), z=pts.map(p=>p.z);
  const left=Math.min(...x), top=Math.min(...z);
  const width=Math.max(...x)-left, depth=Math.max(...z)-top;
  const k=Math.min(410/width,180/depth);
  const canvas=document.querySelector("#route-preview");
  const ctx=canvas.getContext("2d");
  ctx.clearRect(0,0,480,240);
  ctx.save();
  ctx.translate(240-(left+width/2)*k,120-(top+depth/2)*k);
  ctx.scale(k,k);
  ctx.lineWidth=6/k;ctx.lineCap="round";
  let length=0;
  pts.forEach((p,i)=>{
    const q=pts[(i+1)%pts.length];
    length+=p.distanceTo(q);
    ctx.strokeStyle=world.kind==="parking"?["#62edf3","#ffae54","#9bf58e"][Math.round(p.y/6)]:"#62edf3";
    ctx.beginPath();ctx.moveTo(p.x,p.z);ctx.lineTo(q.x,q.z);ctx.stroke();
  });
  ctx.fillStyle="white";ctx.strokeStyle="#0a1120";ctx.lineWidth=4/k;
  ctx.beginPath();ctx.arc(world.spawn.x,world.spawn.z,10/k,0,Math.PI*2);ctx.fill();ctx.stroke();
  ctx.restore();
  document.querySelector("#preview-map").textContent=map.name;
  document.querySelector("#preview-distance").textContent=Math.round(length)+" м";
}
