import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { powertrains } from "../src/powertrains.js";
const active = ["aoyama","kaze","rx7","s15"];

test("each engine has a distinct, audible mono PCM loop", () => {
  const loops = [];
  for (const id of active) {
    const wav = readFileSync(new URL("../public/audio/" + id + ".wav", import.meta.url));
    assert.equal(wav.toString("ascii", 8, 12), "WAVE");
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.readUInt32LE(40), wav.length - 44);
    const pcm = wav.subarray(44);
    let sum = 0;
    for (let i = 0; i < pcm.length; i += 2) sum += pcm.readInt16LE(i) ** 2;
    assert.ok(Math.sqrt(sum / (pcm.length / 2)) > 1000, id + " is too quiet");
    assert.ok(!loops.some(other => other.equals(pcm)), id + " duplicates another engine");
    loops.push(pcm);
  }
});

import { Group } from "three";
import { createOverrun, createExhaust } from "../src/exhaust.js";

test("one exhaust pulse on lift, blocked during shifts and reverse", () => {
  const pulse = createOverrun();
  const s = { spec: { drive: powertrains.s15 }, rpm: 6500 };
  const gas = throttle => pulse({ ...s, throttle }, .02);
  gas(1);
  assert.equal(gas(0), true);
  assert.equal(gas(0), false);
  gas(1);
  assert.equal(gas(0), false);
  pulse({ ...s, throttle: 1 }, .5);
  s.shiftTime = .1;
  assert.equal(gas(0), false);
  s.shiftTime = 0;
  s.reverse = true;
  gas(1);
  assert.equal(gas(0), false);
});

test("exhaust fades on all four active chassis", () => {
  for (const id of active) {
    const chassis = new Group();
    const update = createExhaust({ chassis }, id);
    const root = chassis.children[0];
    update(true, .016);
    assert.ok(root.visible && root.position.z < 0);
    assert.equal(root.children.length, id==="s15" ? 6 : 3);
    update(false, .12);
    assert.equal(root.visible, false);
  }
});

import { audioFrame } from "../src/audio.js";
const soundState = (id, other={}) => ({spec:{id,drive:powertrains[id]},rpm:3800,throttle:.75,clutch:1,speed:14,slip:0,wheels:[{slip:0},{slip:0},{slip:0},{slip:0}],...other});

test("audio maps telemetry to unique finite profiles on all four active engines",()=>{
  const profiles=new Set();
  for(const id of active){
    const s=soundState(id), before=JSON.stringify(s), f=audioFrame(s,false);
    assert.equal(JSON.stringify(s),before,"audio mutated physics state");
    assert.ok(Object.values(f).filter(v=>typeof v==="number").every(Number.isFinite));
    profiles.add([f.pitch,f.samplePitch,f.exhaustLP,f.sub,f.intakeGain].join("/"));
    assert.ok(audioFrame({...s,rpm:6200},false).pitch>f.pitch);
    assert.ok(audioFrame({...s,throttle:0},false).sampleGain<f.sampleGain);
  }
  assert.equal(profiles.size,4);
});

test("tyre sound reacts to wheels, slip and rain; atmosphere reacts to the scene",()=>{
  const s=soundState("s15");
  const straight=audioFrame(s,false);
  const drifting=audioFrame({...s,slip:.5},false);
  assert.ok(drifting.tyreLeft>straight.tyreLeft);
  const wheelspin=audioFrame({...s, wheels:[{slip:0},{slip:0},{slip:.8},{slip:0}]},false);
  assert.ok(wheelspin.tyreLeft>wheelspin.tyreRight);
  const wet=audioFrame({...s,slip:.5},true,{interior:true,surface:"parking"});
  assert.ok(wet.tyreLeft<drifting.tyreLeft && wet.sprayGain>0 && wet.rainGain>0 && wet.interior && wet.garage);
  assert.ok(audioFrame({...s,speed:0,burnout:true},false).tyreLeft>0);
  assert.ok(audioFrame({...s,speed:0},false).rollGain===0);
  assert.ok(audioFrame({...s,boost:.8},false).turboGain>0);
  assert.equal(audioFrame(soundState("kaze",{boost:.8}),false).turboGain,0);
});

import { createAudio } from "../src/audio.js";
test("sound graph survives car changes, limiter, shifts, volume, and stopping", async ()=>{
  const previousWindow=globalThis.window, previousCtx=globalThis.AudioContext, previousFetch=globalThis.fetch;
  const writes=[];
  function param(v=0){
    return {value:v, setTargetAtTime(v,t,tc){assert.ok(Number.isFinite(v)&&Number.isFinite(t)&&tc>0);this.value=v;writes.push(v)}, setValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v}, exponentialRampToValueAtTime(v){assert.ok(v>0);this.value=v},linearRampToValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v},cancelScheduledValues(){}};
  }
  const node=()=>({connect(n){assert.ok(n);return n},start(){}});
  class Context {
    currentTime=1;sampleRate=1000;state="running";destination=node();
    createGain(){return {...node(),gain:param()}}
    createBiquadFilter(){return {...node(),frequency:param(),Q:param(),gain:param()}}
    createDynamicsCompressor(){return {...node(),threshold:param(),knee:param(),ratio:param(),attack:param(),release:param()}}
    createDelay(){return {...node(),delayTime:param()}}
    createOscillator(){return {...node(),frequency:param(),setPeriodicWave(){}}}
    createBufferSource(){return {...node(),playbackRate:param(1)}}
    createStereoPanner(){return {...node(),pan:param()}}
    createBuffer(_,n){const data=new Float32Array(n);return {getChannelData:()=>data}}
    createPeriodicWave(){return {}}
    decodeAudioData(){return Promise.resolve({})}
  }
  try{
    globalThis.AudioContext=Context;globalThis.window={AudioContext:Context};
    globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(16)});
    const audio=createAudio();audio.stop();audio.volume(.3);await audio.start();
    for(const id of active){
      audio.update(soundState(id,{rpm:6600,slip:.5,boost:.8}),true,.016,false,{surface:"parking",interior:true});
      await Promise.resolve();await Promise.resolve();await Promise.resolve();await Promise.resolve();
      audio.update(soundState(id,{rpm:6700,throttle:0,shiftCount:1,limiter:true}),false,.016,true);
      audio.signal("transition");audio.signal("clip");
    }
    audio.volume(0);audio.volume(.8);audio.stop();
    assert.ok(writes.length>200);
  }finally{
    globalThis.window=previousWindow;globalThis.AudioContext=previousCtx;globalThis.fetch=previousFetch;
  }
});

test("active engine acoustics distinguish naturally aspirated and staged turbo response", ()=>{
  const frames=Object.fromEntries(active.map(id=>[id,audioFrame(soundState(id,{rpm:6600,boost:.8}),false)]));
  assert.ok(frames.kaze.engineAttack<frames.aoyama.engineAttack);
  assert.ok(frames.aoyama.pitch>frames.kaze.pitch);
  assert.ok(frames.rx7.engineResHz>frames.s15.engineResHz);
  assert.equal(frames.aoyama.turboGain,0);
  assert.equal(frames.kaze.turboGain,0);
  assert.ok(frames.rx7.secondTurboGain>0);
  assert.equal(frames.s15.secondTurboGain,0);
  assert.ok(frames.s15.valveGain>frames.rx7.valveGain);
  const scrub=soundState("s15",{slip:.7,speed:30});
  assert.ok(audioFrame(scrub,true).sprayGain>audioFrame({...scrub,slip:0},true).sprayGain);
  assert.ok(audioFrame(scrub,false).tyreRaspGain>audioFrame(scrub,true).tyreRaspGain);
});
