const tiers=['low','medium','high'];
export function adaptiveQuality(initial='medium'){
 let tier=tiers.includes(initial)?initial:'medium',elapsed=0,f=[],good=0;
 return {
  get tier(){return tier;},
  reset(name=tier){tier=tiers.includes(name)?name:tier;elapsed=0;f=[];good=0;},
  sample(ms){
   if(!Number.isFinite(ms)||ms<2||ms>1500)return null;
   elapsed+=ms;f.push(ms);
   if(elapsed<2600||f.length<16)return null;
   const sorted=[...f].sort((a,b)=>a-b),avg=f.reduce((a,b)=>a+b,0)/f.length,p95=sorted[Math.ceil(f.length*.95)-1];
   elapsed=0;f=[];let next=tier;
   if(avg>27||p95>48){good=0;next=tiers[Math.max(0,tiers.indexOf(tier)-1)];}
   else if(avg<15&&p95<21){if(++good>=3){next=tiers[Math.min(2,tiers.indexOf(tier)+1)];good=0;}}
   else good=0;
   if(next===tier)return null;tier=next;return tier;
  }
 };
}
