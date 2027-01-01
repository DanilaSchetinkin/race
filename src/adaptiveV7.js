const tiers=['low','medium','high'];
export const fpsGoals=[30,60,90,120];
export function adaptiveQuality(initial='medium',ceiling='high',{deferHigh=false}={}){
 const maxTier=tiers.includes(ceiling)?tiers.indexOf(ceiling):2;
 const clamp=name=>tiers[Math.min(maxTier,tiers.indexOf(name))];
 let tier=clamp(tiers.includes(initial)?initial:'medium'),elapsed=0,f=[],good=0,scale=1;
 let goal=60, measurement=null, pending=false, trialFailed=false;
 let queued=null, pressure=0;
 function clearWindow(){queued=null;pressure=0;elapsed=0;f=[];good=0;measurement=null;pending=false;}
 return {
  get tier(){return tier;},
  get scale(){return scale;},
  get goal(){return goal;},
  get measurement(){return measurement;},
  get pendingHigh(){return pending;},
  setGoal(fps){
    if(!fpsGoals.includes(fps)||fps===goal)return;
    goal=fps;clearWindow();trialFailed=false;
  },
  reset(name=tier){
    tier=tiers.includes(name)?clamp(name):tier;scale=1;clearWindow();trialFailed=false;
  },
  enterGarage(){
    const next=pending?'high':queued;
    clearWindow();
    if(!next||next===tier)return false;
    tier=next;scale=1;
    return true;
  },
  sample(ms,defer=false){
   if(!Number.isFinite(ms)||ms<2||ms>1500)return null;
   elapsed+=ms;f.push(ms);
   if(elapsed<2600||f.length<16)return null;
   const sorted=[...f].sort((a,b)=>a-b),avg=f.reduce((a,b)=>a+b,0)/f.length,p95=sorted[Math.ceil(f.length*.95)-1];
   measurement={fps:1000/avg,p95,tier,scale};
   elapsed=0;f=[];let next=tier;
   const budget=60/goal;
   if(avg>21*budget||p95>34*budget){
     pending=false;
     if(tier==='high')trialFailed=true;
     good=0;
     if(tier==='low'){
       // Isolated stalls are unlikely to improve with fewer pixels.
       if(avg>21*budget)scale=Math.max(.70,Math.round((scale-.10)*10)/10);
     }
     else next=tiers[tiers.indexOf(tier)-1];
   // A vsync-limited 60 Hz device cannot average below 15 ms. Recover
   // lost resolution in small steps there, keeping tier upgrades stricter.
   } else if((avg<15*budget || (scale<1 && avg<17.3*budget)) && p95<21*budget){
     // Require ample headroom for the larger shadow maps and SMAA.
     // Never compile High shaders in the middle of a race.
     if(deferHigh&&tier==='medium'&&maxTier===2){
       queued=null;pressure=0;
       if(!trialFailed&&avg<12*budget&&p95<16*budget){
         if(++good>=3)pending=true;
       }else{good=0;pending=false;}
       return null;
     }
     if(++good>=3){
       if(scale<1)scale=Math.min(1,Math.round((scale+.10)*10)/10);
       else next=tiers[Math.min(maxTier,tiers.indexOf(tier)+1)];
       good=0;
     }
   } else {good=0;pending=false;}
   // Structural changes can recompile lighting and shadow programs mid-drive.
   // Keep pixel scaling live, but apply a new tier on returning to the garage.
   if(defer){
     if(tiers.indexOf(next)<tiers.indexOf(tier)){
       queued=++pressure>=2?next:null;
     }else{
       pressure=0;
       if(next!==tier)queued=next;
       else if(!good || tiers.indexOf(queued)<tiers.indexOf(tier))queued=null;
     }
     return null;
   }
   if(next===tier)return null;tier=next;return tier;
  }
 };
}
