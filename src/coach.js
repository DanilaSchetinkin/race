// One linked sequence. Short neutral intervals are allowed during a transition.
export function createCoach() {
  let phase=0, side=0, hold=0, gap=0, caught=0, time=0, sum=0, entry=0;
  let reason="";
  function reset(message="") {
    phase=side=hold=gap=caught=time=sum=entry=0;
    reason=message;
  }
  function step(s,dt,hit) {
    if(phase===3) return;
    const speed=s.speed*3.6;
    const angle=Math.abs(s.slip)*180/Math.PI;
    const sign=Math.sign(s.slip);
    const valid=speed>=30 && angle>=15 && angle<=55 && !s.reverse;
    if(hit || s.reverse || angle>66) {
      if(phase) reset(hit?"Удар":s.reverse?"Задний ход":"Разворот");
      return;
    }
    if(!phase) {
      if(!valid) return;
      phase=1;side=sign;entry=speed;reason="";
    }
    if(valid) {sum+=angle*dt;time+=dt;}
    if(phase===1){
      if(valid && sign===side && s.throttle>.15 && !s.rearLocked) {
        hold+=dt;gap=0;
        if(hold>=.75) phase=2;
      } else if((gap+=dt)>.45) reset("Дуга прервалась");
    } else if(phase===2) {
      if(valid && sign===side) gap=0;
      else gap+=dt;
      if(gap>1.25) return reset("Поздняя перекладка");
      caught=valid && sign===-side ? caught+dt : 0;
      if(caught>=.3) {
        phase=3;
        reason=Math.round(entry)+" → "+Math.round(speed)+" км/ч";
      }
    }
  }
  function view(){
    return [
      ["Вход в занос","30+ км/ч",reason || "Угол 15–55°"],
      ["Удержи газом",hold.toFixed(1)+" с","Цель 0,75 с · 15–55°"],
      ["Смени сторону","2 / 3","Удержи угол 0,3 с"],
      ["Связка готова",reason,"Средний угол "+Math.round(sum/(time||1))+"°"]
    ][phase];
  }
  return {step,view,reset};
}
