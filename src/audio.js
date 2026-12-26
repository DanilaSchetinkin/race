// Reference RPM is a tuning point for the recording, not measured telemetry.
// Pulses per revolution, reference RPM, exhaust cutoff, low end, harmonics.
const engines = {
  aoyama: [3, 2350, 1300, .084, [1,.51,.23,.08]],
  kaze: [2, 2800, 2160, .052, [1,.32,.54,.24,.14]],
  guren: [3, 2550, 1580, .092, [1,.68,.18,.27,.11]],
  soryu: [2, 5350, 3250, .037, [1,.23,.57,.35,.32,.12]],
  rx7: [2, 5800, 3800, .043, [1,.83,.08,.54,.06,.24]],
  kurogane: [4, 3600, 990, .119, [1,.36,.15,.06]],
  s15: [2, 5100, 2450, .072, [1,.62,.34,.31,.16,.09]],
};
// Exhaust pulse level, exhaust resonance (Hz), limiter cadence (Hz).
const exhaust = {
  aoyama: [.09, 132, 10], kaze: [.115, 185, 13],
  guren: [.22, 107, 9], soryu: [.10, 218, 15],
  rx7: [.245, 196, 16], kurogane: [.155, 88, 8], s15: [.19, 151, 12],
};

export function createAudio() {
  let crack, thump, gate, flutter;
  let volume = 0.65;
  let ctx, master, motor, bass, turbo, tyres, road, valve, clunk, filter;
  let boost = 0, lastShift = 0, lastGas = 0;

  const recordings = new Map();
  let active;
  function selectEngine(id) {
    active = id;
    const harmonics = engines[id][4];
    motor.source.setPeriodicWave(ctx.createPeriodicWave(
      new Float32Array(harmonics.length+1), new Float32Array([0,...harmonics])));
    for(const sample of recordings.values()) {
      sample?.level.setTargetAtTime(0,ctx.currentTime,.018);
    }
    if(recordings.has(id))return;
    recordings.set(id,null);
    fetch(import.meta.env.BASE_URL+"audio/"+id+".wav")
      .then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer()})
      .then(data=>ctx.decodeAudioData(data))
      .then(buffer=>{
        const src=ctx.createBufferSource(), gain=ctx.createGain();
        src.buffer=buffer;
        src.loop=true;
        gain.gain.value=0;
        src.connect(gain).connect(filter);
        src.start();
        recordings.set(id,{pitch:src.playbackRate,level:gain.gain});
      }).catch(error=>console.warn("Engine sample",id,error));
  }

  function voice(type, frequency, destination = master) {
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(destination);
    source.start();
    return { source, pitch: source.frequency, level: gain.gain };
  }

  const signals = {};
  function silence() {
    for (const {level} of Object.values(signals)) {
      level.cancelScheduledValues(ctx.currentTime);
      level.setValueAtTime(0,ctx.currentTime);
    }
  }

  function init() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    signals.transition = voice("triangle", 1440);
    signals.clip = voice("sine", 790);
    signals.break = voice("triangle", 165);
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    gate = ctx.createGain();
    filter.connect(gate).connect(master);
    flutter = voice("sine", 10, gate.gain);
    thump = voice("sine", 140);
    motor = voice("sawtooth", 55, filter);
    bass = voice("triangle", 35, filter);
    turbo = voice("sine", 900);
    clunk = voice("sine", 90);
    const noise = ctx.createBufferSource();
    noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noise.loop = true;
    function band(hz, q) {
      const tone = ctx.createBiquadFilter();
      tone.type = "bandpass";
      tone.frequency.value = hz;
      tone.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      noise.connect(tone).connect(gain).connect(master);
      return gain.gain;
    }
    crack = band(980, .85);
    tyres = band(1660, 3);
    road = band(750, 0.7);
    valve = band(3300, 1.5);
    noise.start();
  }

  return {
    volume(value) {
      volume = value;
      if (ctx && !volume) silence();
    },
    signal(kind) {
      if (!ctx || !volume) return;
      const {level,pitch} = signals[kind];
      const now = ctx.currentTime;
      const [from,to,duration] = kind === "clip" ? [690,1080,.135] :
        kind === "transition" ? [1880,1280,.068] : [190,78,.2];
      pitch.cancelScheduledValues(now);
      pitch.setValueAtTime(from,now);
      pitch.exponentialRampToValueAtTime(to,now+duration);
      level.cancelScheduledValues(now);
      level.setValueAtTime(0,now);
      level.linearRampToValueAtTime(.14,now+.004);
      level.exponentialRampToValueAtTime(.0001,now+duration);
      level.setValueAtTime(0,now+duration+.001);
    },
    async start() {
      if (!window.AudioContext) return;
      if (!ctx) init();
      boost = lastGas = lastShift = 0;
      for (const param of [crack, thump.level, flutter.level]) {
        param.cancelScheduledValues(ctx.currentTime);
        param.setValueAtTime(0, ctx.currentTime);
      }
      gate.gain.setValueAtTime(1, ctx.currentTime);
      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.04);
      if (ctx.state === "suspended") await ctx.resume();
    },
    update(s, wet, dt, pop = false) {
      if (!ctx) return;
      const now = ctx.currentTime;
      const set = (param, value, time = 0.035) => param.setTargetAtTime(value, now, time);
      const pulse = (param, level, decay) => {
        param.cancelScheduledValues(now);
        param.setValueAtTime(level, now);
        set(param, 0, decay);
      };
      const gas = s.throttle;
      const load = s.burnout ? 1 : s.blip ? 0.7 : s.kickTime > 0.19 ? gas : gas * s.clutch;
      const id=s.spec.id;
      if(active!==id)selectEngine(id);
      const [pulses,reference,cutoff,low]=engines[id];
      const hz = s.rpm / 60 * pulses;
      const [strength, pitch, cadence] = exhaust[id];
      // Audio-rate modulation keeps the cut regular even at low frame rates.
      set(flutter.pitch, cadence);
      set(flutter.level, s.limiter ? .41 : 0, .009);
      set(gate.gain, s.limiter ? .59 : 1, .009);
      const sample=recordings.get(id);
      const rev=Math.min(1,s.rpm/s.spec.drive.redline);
      if(sample){
        set(sample.pitch,Math.max(.32,Math.min(2.45,(s.rpm/reference)**.81)),.025);
        set(sample.level,.12+.14*rev+.46*load,.023);
      }
      set(motor.pitch, hz);
      set(bass.pitch, hz / 2);
      set(filter.frequency, 290 + rev * cutoff + load * (cutoff + 340));
      set(motor.level, (sample ? .48 : 1) * (.042 + load * .102), .018);
      set(bass.level, low * (.59 + load * .65));
      const boosted = Boolean(s.spec.drive.turbo);
      if (s.shiftCount !== lastShift) {
        if (s.shiftCount > lastShift) {
          pulse(clunk.level, 0.19, 0.04);
          if (boosted) pulse(valve, 0.24 * boost, 0.095);
        }
        lastShift = s.shiftCount;
      }
      if (volume && pop) {
          const level = strength * (.55 + .45 * rev + .24 * boost);
          thump.pitch.cancelScheduledValues(now);
          thump.pitch.setValueAtTime(pitch, now);
          thump.pitch.exponentialRampToValueAtTime(pitch * .42, now + .072);
          pulse(thump.level, level, .038);
          pulse(crack, level * 1.65, .021);
      }
      if (boosted && lastGas > 0.6 && gas <= 0.6) pulse(valve, 0.29 * boost, 0.12);
      lastGas = gas;
      boost = s.boost;
      set(turbo.pitch, (id==="rx7"?1250:id==="guren"?610:850) + boost * 1700);
      set(turbo.level, 0.018 * boost);
      const slip = Math.min(1, Math.max(0, (Math.abs(s.slip) - 0.14) * 2.4));
      set(tyres, s.burnout ? 0.12 : slip * Math.min(1, s.speed / 15) * (wet ? 0.055 : 0.12));
      set(road, (wet ? 0.035 : 0) + Math.min(1, s.speed / 40) * (wet ? 0.095 : 0.035));
    },
    stop() {
      silence();
      if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    },
  };
}
