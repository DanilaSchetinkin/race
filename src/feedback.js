export function createFeedback(host, combo, audio) {
  const timers = new Map();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const slots = {};
  for (const name of ["transition","clip","break"]) {
    const el = document.createElement("span");
    el.className = name;
    slots[name] = el;
  }
  function flash(el, duration, rise) {
    for (const effect of el.getAnimations()) effect.cancel();
    if (!reduced.matches) el.animate(rise ?
      [{transform:"translateY(5px)",opacity:.86},{opacity:1,offset:.12},{opacity:1,offset:.79},{transform:"translateY(-4px)",opacity:0}] :
      [{color:"#ffdf81",textShadow:"0 0 12px #fc8"},{color:"#fff"}],duration);
  }
  function notify(kind, text, sound=true) {
    const el = slots[kind];
    el.textContent = text;
    host.append(el);
    clearTimeout(timers.get(el));
    const duration = kind==="break" ? 1400 : 870;
    timers.set(el,setTimeout(()=>el.remove(),duration));
    flash(el,duration,true);
    if (sound) audio.signal(kind);
  }
  function clear() {
    for(const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    host.replaceChildren();
    for(const effect of combo.getAnimations()) effect.cancel();
  }
  return {clear, notify, update(result) {
    if (result.comboUp) flash(combo,330,false);
    if (result.transitionPoints) notify("transition","Перекладка +"+result.transitionPoints);
    if (result.clipPoints) notify("clip",(result.zone==="precise" ? "Точный клип +" : "Клип +")+result.clipPoints);
    if (result.reason) notify("break",result.reason+" · серия сброшена",["Удар","Разворот"].includes(result.reason));
  }};
}
