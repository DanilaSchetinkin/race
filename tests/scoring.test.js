import test from "node:test";
import assert from "node:assert/strict";
import { createChain } from "../src/scoring.js";

const car = { speed: 15, slip: 0.4 };
test("only sustained, connected opposite slides earn a transition", () => {
  const chain = createChain();
  const tick = (side, dt) => chain.update({ ...car, slip: side * 0.4 }, dt, false, 0, false);
  tick(1, 0.35);
  tick(0, 0.2);
  assert.equal(tick(-1, 0.1).message, "");
  const turn = tick(-1, 0.21);
  assert.equal(turn.points, 250 + 15 * 0.4 * 0.21 * 18);
  assert.equal(tick(-1, 0.1).points, 15 * 0.4 * 0.1 * 18);
  tick(0, 0.9);
  assert.equal(tick(1, 0.4).points, 15 * 0.4 * 0.4 * 18);
  chain.update(car, 0.1, true, 0, false);
  assert.equal(tick(-1, 0.4).message, "");
});

test("precise drifting doubles clip points, a crash cancels the bonus", () => {
  const chain = createChain();
  assert.equal(chain.update({ speed: 10, slip: 0 }, 0.1, false, 0, true).points, 180);
  assert.equal(chain.update(car, 0.1, false, 0, true).points, 360 + 10.8);
  assert.equal(chain.update(car, 0.1, true, 0, true).points, 0);
});

test("components, precise clips and held transitions share one multiplier",()=>{
  const chain=createChain();
  for(let i=0;i<60;i++)chain.update(car,.1,false,0,false);
  const tick=chain.update({...car,slip:-.4},.31,false,.2,true);
  assert.equal(tick.combo,5);
  assert.equal(tick.zone,"precise");
  assert.equal(tick.transitionPoints,1250);
  assert.equal(tick.clipPoints,1800);
  assert.equal(tick.anglePoints+tick.transitionPoints+tick.clipPoints,tick.points);
  const crash=chain.update(car,.02,true,0,true);
  assert.equal(crash.reason,"Удар");
  assert.equal(crash.points,0);
  assert.equal(crash.combo,1);
  assert.equal(chain.update(car,.02,true,0,true).reason,"");
});
test("grace window and reset reasons are edge triggered",()=>{
  const chain=createChain();
  const step=(slip,dt,speed=15)=>chain.update({speed,slip},dt,false,0,false);
  step(.4,1.5);
  assert.equal(step(0,.4).hold,.4);
  assert.equal(step(0,.5).reason,"Долго по прямой");
  assert.equal(step(0,.1).reason,"");
  step(.4,.5);
  assert.equal(step(1.15,.1).reason,"Слишком большой угол");
  step(.4,.5);
  assert.equal(step(.4,.1,2).reason,"Малая скорость");
  assert.equal(step(0,1).points,0);
  for(const [a,zone] of [[.16,"idle"],[.17,"score"],[.28,"precise"],[.9,"precise"],[.91,"score"],[1.15,"over"]])assert.equal(step(a,.01).zone,zone);
});

import { createScoreTotals } from "../src/scoreTotals.js";
import { tandemReason, tandemQuality } from "../src/drivetrain.js";
test("finish numbers reconcile across laps and duel roles",()=>{
  const totals=createScoreTotals();
  const part={anglePoints:11.91,transitionPoints:250,clipPoints:360};
  let score=0;
  for(const factor of [1,.871,1.34,0]){
    totals.add(part,factor);
    score+=621.91*factor;
    assert.equal(totals.display(score).reduce((a,b)=>a+b),Math.floor(score));
    totals.newLap();
    assert.deepEqual(totals.display(0,true),[0,0,0]);
  }
  totals.reset();
  assert.deepEqual(totals.display(0),[0,0,0]);
});
test("zero tandem reasons follow the original bonus boundaries",()=>{
  const a={...car,x:0,y:0,z:0,yaw:0}, b={...a,x:5};
  assert.ok(tandemQuality(a,b)>0);
  assert.equal(tandemReason(a,null),"Нет партнёра");
  for(const [delta,why] of [[{x:14},"Далеко"],[{x:2},"Слишком близко"],[{y:1.4},"Другой этаж"],
    [{yaw:1},"Разный курс"],[{slip:-.4},"Разный угол"],[{speed:25},"Разная скорость"],[{slip:0},"Нет общего заноса"]]){
    const partner={...b,...delta};
    assert.equal(tandemQuality(a,partner),0);
    assert.equal(tandemReason(a,partner),why);
  }
});
test("a full spin interrupts the series only once",()=>{
  const chain=createChain();
  let count=0;
  for(let i=0;i<80;i++){
    const tick=chain.update({...car,x:0,y:0,z:0,yaw:i*.1},.03,false,0,false);
    if(tick.reason==="Разворот") count++;
  }
  assert.equal(count,1);
});
