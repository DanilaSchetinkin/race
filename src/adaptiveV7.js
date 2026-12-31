const tiers=['low','medium','high'];
export function adaptiveQuality(initial='medium',ceiling='high'){
 const maxTier=tiers.includes(ceiling)?tiers.indexOf(ceiling):2;
 const clamp=name=>tiers[Math.min(maxTier,tiers.indexOf(name))];
 let tier=clamp(tiers.includes(initial)?initial:'medium'),elapsed=0,f=[],good=0,scale=1;
 return {
  get tier(){return tier;},
  get scale(){return scale;},
  reset(name=tier){tier=tiers.includes(name)?clamp(name):tier;scale=1;elapsed=0;f=[];good=0;},
  sample(ms){
   if(!Number.isFinite(ms)||ms<2||ms>1500)return null;
   elapsed+=ms;f.push(ms);
   if(elapsed<2600||f.length<16)return null;
   const sorted=[...f].sort((a,b)=>a-b),avg=f.reduce((a,b)=>a+b,0)/f.length,p95=sorted[Math.ceil(f.length*.95)-1];
   elapsed=0;f=[];let next=tier;
   if(avg>21||p95>34){
     good=0;
     if(tier==='low'){
       // Isolated stalls are unlikely to improve with fewer pixels.
       if(avg>21)scale=Math.max(.70,Math.round((scale-.10)*10)/10);
     }
     else next=tiers[tiers.indexOf(tier)-1];
   } else if(avg<15&&p95<21){
     if(++good>=3){
       if(scale<1)scale=Math.min(1,Math.round((scale+.10)*10)/10);
       else next=tiers[Math.min(maxTier,tiers.indexOf(tier)+1)];
       good=0;
     }
   } else good=0;
   if(next===tier)return null;tier=next;return tier;
  }
 };
}
