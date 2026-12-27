// The existing licensed mono recordings stay intact. These calibrations
// describe their timbre in this game, not a claim of exact real-engine models.
// [pulses/rev, recording RPM, cutoff, sub level, exhaust harmonics, intake, turbo tone]
const engines = {
  aoyama: [3, 3400, 1680, .073, [1,.46,.20,.09,.04], .071, 0],
  kaze: [2, 2700, 2920, .035, [1,.27,.68,.24,.23,.11], .12, 0],
  guren: [3, 3400, 1860, .089, [1,.68,.18,.27,.11,.07], .078, 660],
  soryu: [2, 5350, 3600, .031, [1,.23,.57,.35,.32,.12], .135, 0],
  rx7: [2, 5200, 4550, .027, [1,.76,.19,.61,.09,.32,.22], .09, 1190],
  kurogane: [4, 1530, 1220, .116, [1,.36,.15,.06,.12], .055, 0],
  s15: [2, 5100, 2840, .069, [1,.66,.29,.26,.18,.11], .098, 780],
};
const exhaust = {
  aoyama: [.082,120,10], kaze: [.126,201,14],
  guren: [.22,107,9], soryu: [.10,218,15],
  rx7: [.235,216,16], kurogane: [.155,88,8], s15: [.202,147,12],
};
// Local active-car acoustic signatures: resonance, load response, sample
// contribution, combustion harmonics, intake geometry and turbo character.
// Legacy parked/hidden profiles keep the neutral defaults.
const detail = {
  aoyama: {res: 260, resSweep:240, resGain:2.5, blend:.48, sample:1.04, attack:.04,
    intakeSweep:1550, intakeRev:1.25, shift:.085, whine:.006, bassShift:.5, cam:1.49, camGain:.011, turboAir:0, valve:0},
  kaze: {res: 690, resSweep:520, resGain:2.1, blend:.62, sample:.92, attack:.014,
    intakeSweep:2600, intakeRev:2.1, shift:.11, whine:.012, bassShift:.5, cam:2.0, camGain:.022, turboAir:0, valve:0},
  rx7: {res: 950, resSweep:530, resGain:2.0, blend:.78, sample:.99, attack:.018,
    intakeSweep:2750, intakeRev:1.8, shift:.10, whine:.014, bassShift:.5, cam:2.02, camGain:.035, turboAir:.055, valve:.19},
  s15: {res: 405, resSweep:380, resGain:2.7, blend:.54, sample:1.02, attack:.019,
    intakeSweep:1850, intakeRev:1.5, shift:.105, whine:.01, bassShift:.5, cam:1.5, camGain:.018, turboAir:.059, valve:.25}
};
const neutral = {res:400,resSweep:0,resGain:0,blend:.43,sample:1,attack:.029,
  intakeSweep:2050,intakeRev:1,shift:.115,whine:.008,bassShift:.5,cam:1.49,camGain:.018,turboAir:.045,valve:.27};
const limit = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const finite = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const speedCurve = (value, threshold, upper) => limit((value-threshold)/(upper-threshold));

// Pure mapping of existing physics telemetry into sound parameters; never writes
// to the car state. It is also exercised by tests without requiring Web Audio.
export function audioFrame(s, wet, options = {}) {
  const id = s.spec?.id || "s15";
  const [pulses, reference, cutoff, low, , intake, turboTone] = engines[id] || engines.s15;
  const d=detail[id] || neutral;
  const rpm = limit(finite(s.rpm,950), 650, 10500);
  const rev = limit(rpm / finite(s.spec?.drive?.redline,7600));
  const gas = limit(finite(s.throttle));
  const clutch = limit(finite(s.clutch,1));
  const load = limit(s.burnout ? 1 : s.blip ? .72 : s.kickTime > .19 ? gas : gas * clutch);
  const speed = Math.abs(finite(s.speed));
  const slip = speedCurve(Math.abs(finite(s.slip)),.075,.7);
  const wheel = Array.isArray(s.wheels) ? s.wheels : [];
  // In addition to lateral angle, each wheel's longitudinal slip drives
  // tyre sound, so wheelspin is audible while the vehicle is barely moving.
  function scrub(indices) {
    const wheelSlip = Math.max(0,...indices.map(i=>Math.abs(finite(wheel[i]?.slip))));
    return limit(Math.max(slip*speedCurve(speed,2,17), speedCurve(wheelSlip,.09,.75) * speedCurve(speed,1.5,12), s.burnout ? .84 : 0));
  }
  const left = scrub([0,2]), right = scrub([1,3]);
  const boost = s.spec?.drive?.turbo ? limit(finite(s.boost)) : 0;
  const moving = speedCurve(speed,.2,38);
  const rain = wet ? .025+.048*speedCurve(speed,0,45) : 0;
  const shift = s.shiftTime > .005 ? .45+.25*clutch : 1;
  // Sequential rotary turbos introduce a second audible tone after crossover;
  // this reads the existing engine spec and never changes boost computation.
  const second=turboTone && s.spec?.drive?.turbo?.second ? speedCurve(rpm,s.spec.drive.turbo.second,s.spec.drive.turbo.second+1400)*boost : 0;
  const slipMax=Math.max(left,right);
  return {
    id, rev, gas, load, boost, speed,
    pitch: rpm/60*pulses,
    samplePitch: limit(rpm/reference,.33,2.7),
    sampleGain: (.09 + rev*.16 + load*.42)*shift*d.sample,
    engineResHz:d.res+d.resSweep*rev,
    engineResGain:d.resGain*(.4+.6*load),
    engineAttack:d.attack,
    harmonicBlend:d.blend,
    camRatio:d.cam,
    camGain:(.004+d.camGain*rev)*(.35+.65*load),
    exhaustLP: 420+rev*cutoff+load*(cutoff*.9+250),
    sub: low*(.57+.73*load)*shift,
    subRatio:d.bassShift,
    synth: (.041+.097*load+.019*rev)*shift,
    intakeGain: intake*(.10+load*.86)*(.26+rev**d.intakeRev*.74),
    intakeHz: 460+rev*d.intakeSweep+load*720,
    turboHz: turboTone+boost*(id==="rx7"?2260:1700)+rev*185,
    turboGain: (turboTone ? .031 : 0)*boost*(.24+.76*load),
    secondTurboGain: second*.025,
    secondTurboHz: 1750+second*2050+rev*300,
    turboAirGain: boost*d.turboAir*(.22+.78*load),
    valveGain:d.valve,
    shiftGain:d.shift,
    whineGain:d.whine,
    // Quieter on wet asphalt; wider, lower hiss under wheelspin.
    tyreLeft: left*(wet?.071:.13), tyreRight: right*(wet?.071:.13),
    tyreHz: (wet?780:1120)+speed*(wet?20:29)+slip*355,
    tyreRaspGain: slipMax*(wet?.017:.039),
    tyreRaspHz: 440+slipMax*590+speed*12,
    treadGain: (left+right)*.018*(wet?1.18:1),
    rollGain: moving**.65*(wet?.061:.037),
    sprayGain: wet ? moving*.066+slipMax*.039 : 0,
    windGain: speedCurve(speed,5,50)**1.5*.08,
    rainGain: rain,
    brakeGain: speedCurve(speed,1,16)*limit(finite(s.brakePressure))*(1-load)*.025,
    gravelGain: speedCurve(speed,2,24)*speedCurve(Math.abs(finite(s.edge)),Math.max(0,finite(s.edgeLimit,100)-.45),Math.max(.5,finite(s.edgeLimit,100)+.45))*.06,
    interior: Boolean(options.interior),
    garage: options.surface==="parking",
  };
}

export function createAudio() {
  let volume=.65, ctx, master, mixBus, sound, cabin, dry, echoWet, echo;
  let motor,bass,mechanical,turbo,turbo2,turboAir,bov,driveWhine,thump,gate,flutter,crack,clunk,shiftClick;
  let tyresL,tyresR,tyreRasp,tread,road,spray,wind,rain,gravel,brake,intake,valve,filter,rumble,resonator,early,earlyWet;
  let active, running=false, boost=0,lastShift=0,lastGas=0,lastBrake=0;
  const recordings=new Map(), signals={};
  const now=()=>ctx.currentTime;
  const set=(p,v,t=.035)=>{if(p) p.setTargetAtTime(v,now(),t)};
  function pulse(p,v,decay) {
    p.cancelScheduledValues(now());
    p.setValueAtTime(Math.max(.00001,v),now());
    p.setTargetAtTime(0,now(),decay);
  }
  function selectEngine(id) {
    active=id;
    const harmonics=(engines[id]||engines.s15)[4], real=new Float32Array(harmonics.length+1), imag=new Float32Array(harmonics.length+1);
    // Phase offsets keep a dense combustion pulse from sounding like a
    // stack of perfectly aligned electronic organ harmonics.
    harmonics.forEach((v,i)=>{const a=.33*i*i;real[i+1]=Math.sin(a)*v;imag[i+1]=Math.cos(a)*v});
    motor.source.setPeriodicWave(ctx.createPeriodicWave(real,imag));
    for(const sample of recordings.values()) if(sample) set(sample.level,0,.03);
    if(recordings.has(id))return;
    recordings.set(id,null);
    fetch((import.meta.env?.BASE_URL || "./")+"audio/"+id+".wav")
      .then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer()})
      .then(data=>ctx.decodeAudioData(data))
      .then(buffer=>{
        const src=ctx.createBufferSource(), gain=ctx.createGain(), eq=ctx.createBiquadFilter();
        src.buffer=buffer;src.loop=true;gain.gain.value=0;
        eq.type="highpass";eq.frequency.value=id==="rx7"?116:45;eq.Q.value=.5;
        src.connect(eq).connect(gain).connect(filter);src.start();
        recordings.set(id,{pitch:src.playbackRate,level:gain.gain});
      }).catch(e=>{recordings.delete(id);console.warn("Engine sample",id,e)});
  }
  function voice(type,hz,destination=sound) {
    const source=ctx.createOscillator(),gain=ctx.createGain();
    source.type=type;source.frequency.value=hz;gain.gain.value=0;
    source.connect(gain);gain.connect(destination);source.start();
    return {source,pitch:source.frequency,level:gain.gain};
  }
  function noiseBuffer(seed,pink=false) {
    const b=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate), data=b.getChannelData(0);
    let z=0;
    for(let i=0;i<data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)|0;
      const x=(seed>>>0)/2147483648-1;
      z=.91*z+.25*x;
      data[i]=pink ? limit(.6*x+z,-1,1) : x;
    }
    const source=ctx.createBufferSource();
    source.buffer=b;source.loop=true;source.start();return source;
  }
  function band(source,hz,q=1,type="bandpass",pan=0,destination=sound) {
    const tone=ctx.createBiquadFilter(),gain=ctx.createGain();
    tone.type=type;tone.frequency.value=hz;tone.Q.value=q;
    gain.gain.value=0;source.connect(tone).connect(gain);
    if(pan&&ctx.createStereoPanner){
      const p=ctx.createStereoPanner();p.pan.value=pan;gain.connect(p).connect(destination);
    }else gain.connect(destination);
    return {level:gain.gain,pitch:tone.frequency};
  }
  function init(AudioContextClass) {
    ctx=new AudioContextClass();
    master=ctx.createGain();master.gain.value=0;
    const limiter=ctx.createDynamicsCompressor();
    limiter.threshold.value=-12;limiter.knee.value=9;limiter.ratio.value=7;
    limiter.attack.value=.004;limiter.release.value=.105;
    master.connect(limiter).connect(ctx.destination);
    mixBus=ctx.createGain();mixBus.gain.value=.93;mixBus.connect(master);
    sound=ctx.createGain();cabin=ctx.createBiquadFilter();cabin.type="lowpass";cabin.frequency.value=18000;
    dry=ctx.createGain();dry.gain.value=1;sound.connect(cabin).connect(dry).connect(mixBus);
    echo=ctx.createDelay(.4);echo.delayTime.value=.083;
    echoWet=ctx.createGain();echoWet.gain.value=.012;
    const echoTone=ctx.createBiquadFilter();echoTone.type="lowpass";echoTone.frequency.value=1900;
    const feedback=ctx.createGain();feedback.gain.value=.19;
    cabin.connect(echo).connect(echoTone).connect(echoWet).connect(mixBus);
    echoTone.connect(feedback).connect(echo);
    // A quieter early reflection makes concrete sound like an enclosed space
    // without creating a repeated, rhythmic echo. Cabin remains filtered.
    early=ctx.createDelay(.12);early.delayTime.value=.031;
    earlyWet=ctx.createGain();earlyWet.gain.value=0;
    cabin.connect(early).connect(earlyWet).connect(mixBus);
    signals.transition=voice("triangle",1440,mixBus);
    signals.clip=voice("sine",790,mixBus);
    signals.break=voice("triangle",165,mixBus);
    filter=ctx.createBiquadFilter();filter.type="lowpass";filter.Q.value=.55;
    resonator=ctx.createBiquadFilter();resonator.type="peaking";resonator.frequency.value=400;resonator.Q.value=.95;resonator.gain.value=0;
    gate=ctx.createGain();filter.connect(resonator).connect(gate).connect(sound);
    flutter=voice("sine",10,gate.gain);
    motor=voice("sawtooth",55,filter);
    bass=voice("triangle",35,filter);
    mechanical=voice("sine",100,filter);
    driveWhine=voice("sine",250);
    turbo=voice("sine",900);turbo2=voice("sine",2000);bov=voice("triangle",1800);
    thump=voice("sine",140);
    clunk=voice("sine",90);
    const white=noiseBuffer(2113), texture=noiseBuffer(469,true), other=noiseBuffer(78311);
    crack=band(white,1030,.8);
    tyresL=band(texture,1660,2.7,"bandpass",-.42);
    tyresR=band(other,1720,2.5,"bandpass",.42);
    tread=band(texture,440,.7);tyreRasp=band(white,950,.95);
    road=band(texture,295,.68,"lowpass");
    rumble=band(other,99,.72,"lowpass");
    spray=band(white,2300,.55,"bandpass");
    wind=band(texture,570,.54,"lowpass");
    rain=band(other,4900,.58,"bandpass");
    valve=band(white,3300,1.5);
    turboAir=band(white,3500,2.1);
    intake=band(other,1400,.95);
    shiftClick=band(texture,720,.87);
    gravel=band(other,850,1.1);
    brake=band(white,2600,4.0);
  }
  function silence(){
    if(!ctx)return;
    const voices=[motor,bass,mechanical,turbo,turbo2,turboAir,bov,driveWhine,thump,flutter,crack,clunk,
      shiftClick,tyresL,tyresR,tyreRasp,tread,road,rumble,spray,wind,rain,gravel,brake,intake,valve,...Object.values(signals)];
    for(const sample of recordings.values()) if(sample)voices.push(sample);
    for(const voice of voices) if(voice?.level){
      voice.level.cancelScheduledValues(now());voice.level.setTargetAtTime(0,now(),.012);
    }
  }
  return {
    volume(value){
      volume=limit(Number(value)||0);
      if(ctx&&running)set(master.gain,volume,.04);
      if(!volume)silence();
    },
    signal(kind){
      if(!ctx||!volume||!running||!signals[kind])return;
      const {level,pitch}=signals[kind];
      const [from,to,duration]=kind==="clip"?[690,1080,.135]:kind==="transition"?[1880,1280,.068]:[190,78,.2];
      pitch.cancelScheduledValues(now());pitch.setValueAtTime(from,now());pitch.exponentialRampToValueAtTime(to,now()+duration);
      level.cancelScheduledValues(now());level.setValueAtTime(0,now());level.linearRampToValueAtTime(.105,now()+.004);
      level.exponentialRampToValueAtTime(.0001,now()+duration);level.setValueAtTime(0,now()+duration+.001);
    },
    async start(){
      const AudioContextClass=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!AudioContextClass)return;
      try{
        if(!ctx)init(AudioContextClass);
        silence();running=true;boost=lastGas=lastShift=lastBrake=0;
        gate.gain.setValueAtTime(1,now());set(master.gain,volume,.04);
      }catch(error){running=false;ctx=null;console.warn("Audio unavailable",error);return;}
      if(ctx.state!=="running"&&ctx.state!=="closed"){try{await ctx.resume();}catch{}}
    },
    resume(){
      // iOS may set an audio context to interrupted on app switch. A
      // subsequent trusted touch can resume it without resetting the engine.
      if(ctx&&running&&ctx.state!=="running"&&ctx.state!=="closed"){try{ctx.resume()?.catch?.(()=>{});}catch{}}
    },
    update(s,wet,dt,pop=false,options={}){
      if(!ctx||!running||!volume)return;
      const f=audioFrame(s,wet,options), id=f.id;
      if(active!==id){selectEngine(id);lastShift=finite(s.shiftCount);lastGas=f.gas;boost=f.boost}
      const [strength,pitch,cadence]=exhaust[id]||exhaust.s15;
      const sample=recordings.get(id);
      // A regular audio-rate ignition cut, independent of display FPS.
      set(flutter.pitch,cadence);set(flutter.level,s.limiter?.38:0,.009);
      set(gate.gain,s.limiter?.62:1,.009);
      if(sample){
        set(sample.pitch,f.samplePitch,f.engineAttack);set(sample.level,f.sampleGain,.026);
      }
      set(motor.pitch,f.pitch,f.engineAttack);set(bass.pitch,f.pitch*f.subRatio,.032);
      set(mechanical.pitch,f.pitch*f.camRatio,f.engineAttack);
      set(mechanical.level,f.camGain);
      set(motor.level,(sample ? f.harmonicBlend : 1)*f.synth,.022);
      set(bass.level,f.sub);set(filter.frequency,f.exhaustLP);
      set(resonator.frequency,f.engineResHz,.065);set(resonator.gain,f.engineResGain,.07);
      set(intake.pitch,f.intakeHz);set(intake.level,f.intakeGain,.05);
      const shifts=finite(s.shiftCount);
      if(shifts!==lastShift){
        if(shifts>lastShift){
          clunk.pitch.cancelScheduledValues(now());clunk.pitch.setValueAtTime(125+f.rev*35,now());clunk.pitch.exponentialRampToValueAtTime(54,now()+.055);
          pulse(clunk.level,f.shiftGain,.032);pulse(shiftClick.level,f.shiftGain*.92,.023);
          if(f.boost>.04)pulse(valve.level,.19*boost,.082);
        }
        lastShift=shifts;
      }
      if(pop){
        const level=strength*(.52+.44*f.rev+.19*boost);
        thump.pitch.cancelScheduledValues(now());thump.pitch.setValueAtTime(pitch,now());
        thump.pitch.exponentialRampToValueAtTime(pitch*.40,now()+.075);
        pulse(thump.level,level,.039);pulse(crack.level,level*1.45,.019);
      }
      if(lastGas>.62&&f.gas<.42&&boost>.08){
        valve.pitch.cancelScheduledValues(now());valve.pitch.setValueAtTime(2800+boost*1800,now());valve.pitch.exponentialRampToValueAtTime(1250,now()+.145);
        pulse(valve.level,f.valveGain*boost,.10);
        if(f.valveGain>.12){
          // A short descending compressor/blowoff chirp, not a notification.
          bov.pitch.cancelScheduledValues(now());bov.pitch.setValueAtTime(id==="rx7"?2550:2050,now());
          bov.pitch.exponentialRampToValueAtTime(1160,now()+.092);
          pulse(bov.level,.037*boost,.025);
        }
      }
      lastGas=f.gas;boost=f.boost;
      set(turbo.pitch,Math.max(20,f.turboHz),.045);set(turbo.level,f.turboGain);
      set(turboAir.pitch,2100+f.boost*3500,.06);set(turboAir.level,f.turboAirGain,.055);
      set(turbo2.pitch,Math.max(20,f.secondTurboHz),.05);set(turbo2.level,f.secondTurboGain,.04);
      set(driveWhine.pitch,130+f.speed*13+f.rev*75,.045);
      set(driveWhine.level,(id==="kurogane"?.019:f.whineGain)*speedCurve(f.speed,1,22)*(.36+.64*f.load));
      for(const [v,amp] of [[tyresL,f.tyreLeft],[tyresR,f.tyreRight]]){
        set(v.pitch,f.tyreHz+(v===tyresL?-45:65));set(v.level,amp,.027);
      }
      set(tread.level,f.treadGain);set(tyreRasp.level,f.tyreRaspGain,.04);set(tyreRasp.pitch,f.tyreRaspHz,.04);set(road.level,f.rollGain,.09);
      set(road.pitch,320+speedCurve(f.speed,0,45)*540);
      set(rumble.level,f.rollGain*.24,.08);
      set(spray.level,f.sprayGain,.075);set(wind.level,f.windGain,.12);
      set(rain.level,f.rainGain,.18);set(gravel.level,f.gravelGain,.045);
      set(brake.level,f.brakeGain,.03);
      set(cabin.frequency,f.interior?(f.garage?2650:3050):18000,.11);
      set(dry.gain,f.interior?.83:1,.09);
      set(echo.delayTime,f.garage?.085:.12,.19);
      set(echoWet.gain,f.garage?(f.interior?.09:.18):.018,.14);
      set(earlyWet.gain,f.garage?(f.interior?.045:.082):.004,.14);
    },
    stop(){
      running=false;silence();
      if(ctx)set(master.gain,0,.04);
    },
  };
}
