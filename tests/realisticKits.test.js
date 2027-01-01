import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_CARS } from "../src/activeFleet.js";
import { createVehicleState, resetVehicle, stepVehicle } from "../src/physics.js";
import { stock } from "../src/drivetrain.js";
import { chassisKit, steeringSetup } from "../src/realisticKits.js";
import { resolveHandling } from "../src/realisticHandling.js";
import { createChain } from "../src/scoring.js";

const road = { kind: "parking", constrain: () => ({ crashed: false, onRoad: true }) };
const deg = a => a * 180 / Math.PI;

function trial(car, tune, { wet = false, fps = 60, entry = 65, dir = 1, hand = 0, counter = 0, gas = 1 } = {}) {
  const s = createVehicleState(car, { x: 0, z: 0, yaw: 0 });
  const input = { handling: "realistic", tune, wet, throttle: 1, steer: 0 };
  const step = () => stepVehicle(s, input, 1 / fps, road);
  for (let i = 0; i < fps * 10 && s.speed * 3.6 < entry; i++) step();
  assert.ok(s.speed * 3.6 >= entry && Math.abs(s.yaw) < .001);
  let peak = 0, course, angle;
  for (let i = 0; i < fps * 3; i++) {
    const t = i / fps;
    input.handbrake = t < hand;
    input.steer = t < (hand || 1.5) ? dir : t < 1.5 + counter && !hand ? -dir : 0;
    input.digitalSteer = !!input.steer;
    if (t >= 1.5) input.throttle = gas;
    step();
    peak = Math.max(peak, Math.abs(deg(s.slip)));
    if (i + 1 === 1.5 * fps) {
      course = dir * deg(Math.atan2(s.vx, s.vz));
      angle = dir * deg(s.slip);
    }
  }
  assert.equal(s.arcadeLoad, 0);
  assert.equal(s.sportAssistCorrection, 0);
  return { course, angle, peak, end: dir * deg(s.slip), speed: s.speed };
}

for (const car of ACTIVE_CARS) {
  const kit = chassisKit(car.id, "drift");
  test(car.name + " Realistic chassis improves entry with unchanged engine and no electronic aid", () => {
    const factory = trial(car, chassisKit(car.id, "factory"));
    assert.deepEqual(factory, trial(car, stock));
    assert.ok(!kit.tc && !kit.esp && !kit.power && !kit.boost);
    for (const fps of [30, 60, 144]) for (const dir of [-1, 1]) {
      const tuned = trial(car, kit, { fps, dir });
      assert.ok(tuned.course > factory.course && tuned.angle > factory.angle + 6);
      assert.ok(tuned.end > 16 && tuned.peak < 52 && tuned.speed > 8);
    }
  });
  test(car.name + " allows correction, linked turns and overrotation", () => {
    const held = trial(car, kit);
    const trim = trial(car, kit, { counter: .3 });
    assert.ok(trim.end < held.end - 5 && trim.end > -5);
    assert.ok(trial(car, kit, { counter: 1.5 }).end < -16);
    assert.ok(trial(car, kit, { hand: .65 }).peak > 66);
    assert.ok(trial(car, kit, { gas: car.drive.arcThrottle }).end > 16);
    for (const wet of [false, true]) for (const entry of [50, 65, 80]) {
      assert.ok(trial(car, kit, { wet, entry }).peak < 60);
    }
  });
}

test("pressure, differential lock and coast preload each affect actual tyre dynamics", () => {
  const car = ACTIVE_CARS.find(c => c.id === "kaze");
  const kit = chassisKit(car.id, "drift");
  assert.ok(trial(car, { ...kit, front: 2.8 }).angle < trial(car, kit).angle);
  assert.ok(trial(car, { ...kit, rear: 2.8 }).angle > trial(car, kit).angle);
  assert.ok(trial(car, { ...kit, diff: 65 }).peak > trial(car, kit).peak);
  assert.ok(trial(car, { ...kit, preload: 0 }, { gas: 0 }).peak > trial(car, kit, { gas: 0 }).peak);
  assert.equal(resolveHandling("realistic", "solo", false), "realistic");
  assert.equal(resolveHandling("realistic", "solo", true), "classic");
  assert.equal(resolveHandling("realistic", "lan", false), "classic");
});

function startSlide(car, { fps=60, wet=false, dir=1, assist=true, coast=.5 }={}) {
  const chain=createChain();
  const s=createVehicleState(car, { x:0, z:0, yaw:0 });
  const input={ handling:"realistic", tune:chassisKit(car.id,"drift"), wet, transferAssist:assist };
  function hold(seconds, steer=0, throttle=1, handbrake=false) {
    let peak=0, longest=0, arc=0, zero=null, transitions=0;
    const start=Math.sign(s.slip);
    for(let i=0;i<Math.round(fps*seconds);i++){
      stepVehicle(s,{...input,steer,throttle,handbrake,digitalSteer:!!steer},1/fps,road);
      if(chain.update(s,1/fps,false,0,false).transitionPoints>0)transitions++;
      const angle=Math.abs(deg(s.slip));
      peak=Math.max(peak,angle);
      if(s.slip*start<0 && zero===null)zero=(i+1)/fps;
      arc=angle>=16 && angle<=52 && s.speed>8?arc+1/fps:0;
      longest=Math.max(longest,arc);
      assert.ok(Math.abs(deg(s.wheelAngle))<=steeringSetup(car.id).lock+.01);
    }
    return {peak,longest,zero,transitions};
  }
  for(let i=0;i<10*fps && s.speed*3.6<65;i++)hold(1/fps);
  hold(1.5,dir);
  hold(coast);
  assert.ok(deg(s.slip)*dir>16);
  return {s,hold};
}

for(const car of ACTIVE_CARS){
  test(car.name+" can catch the second arc after releasing the steering key",()=>{
    for(const dir of [-1,1])for(const fps of [30,60,144])for(const wet of [false,true]){
      const {s,hold}=startSlide(car,{dir,fps,wet,coast:1});
      const swap=hold(1.35,-dir);
      assert.ok(swap.zero!==null && swap.zero<.95 && swap.peak<52);
      assert.ok(deg(s.slip)*dir < -16);
      const course=Math.atan2(s.vx,s.vz);
      const exit=hold(1.5);
      assert.equal(swap.transitions+exit.transitions,1);
      assert.ok(exit.longest>1 && exit.peak<52);
      assert.ok((Math.atan2(s.vx,s.vz)-course)*dir<-.15);
      assert.ok(s.slip*dir<0 && s.speed>8);
    }
  });
  test(car.name+" links both ways repeatedly with partial throttle and no handbrake",()=>{
    const {s,hold}=startSlide(car);
    for(const side of [-1,1,-1,1]){
      const turn=hold(1.5,side,car.drive.arcThrottle);
      assert.equal(turn.transitions,1);
      assert.ok(turn.zero!==null && turn.zero<1 && turn.peak<52);
      assert.ok(deg(s.slip)*side>16 && s.speed>8);
    }
  });
}

test("assisted release catches rising slip at speed without reversing the slide",()=>{
  for(const car of ACTIVE_CARS)for(const wet of [false,true])for(const dir of [-1,1]){
    for(const fps of [30,60,144]){
      const s=createVehicleState(car,{x:0,z:0,yaw:0});
      const input={handling:"realistic",transferAssist:true,tune:chassisKit(car.id,"drift"),wet,throttle:1,steer:0};
      const track={...road,kind:"touge"};
      const step=()=>stepVehicle(s,input,1/fps,track);
      for(let i=0;i<fps*10&&s.speed*3.6<100;i++)step();
      assert.ok(s.speed*3.6>=100);
      input.steer=dir;
      for(let i=0;i<fps;i++)step();
      assert.ok(dir*deg(s.slip)>10);
      input.steer=0;
      for(let i=0;i<fps*2;i++){
        step();
        assert.ok(dir*deg(s.slip)>0&&dir*deg(s.slip)<52,car.id+" release "+deg(s.slip));
        assert.ok(Math.abs(deg(s.wheelAngle))<=steeringSetup(car.id).lock+.01);
      }
    }
  }
});

test("a tap trims the angle and handbrake or reset releases the steering assistance",()=>{
  const car=ACTIVE_CARS.find(c=>c.id==="kaze");
  const {s,hold}=startSlide(car);
  const baseline=startSlide(car,{assist:false});
  assert.ok(Math.abs(s.slip-baseline.s.slip)<1e-8);
  const before=s.slip;
  hold(.10,-1);
  hold(.35);
  assert.ok(s.slip>0 && s.slip<before && s.rackTime>0);
  hold(.2,-1,1,true);
  assert.equal(s.rackTime,0);
  assert.equal(s.rackSide,0);
  resetVehicle(s,{x:0,z:0,yaw:0});
  assert.equal(s.rackRate,0);
  assert.equal(s.rackSlip,null);
});

test("arc and sharp presets share the same engine and stay distinct in a 65 km/h dry turn",()=>{
  for (const car of ACTIVE_CARS) {
    const arc=chassisKit(car.id,"arc"), sharp=chassisKit(car.id,"sharp");
    assert.equal(arc.power,stock.power); assert.equal(sharp.boost,stock.boost);
    for(const dir of [-1,1]){
      const a=trial(car,arc,{dir}), b=trial(car,sharp,{dir});
      assert.ok(a.end>16 && a.end<37 && b.end>a.end+7 && b.peak<54,car.id);
    }
  }
});
