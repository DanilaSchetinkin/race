// Procedural Web Audio. Reuse the same voices between runs.
export function createAudio() {
  let volume = 0.65;
  let ctx, master, motor, bass, turbo, tyres, road, valve, clunk, filter;
  let boost = 0, lastShift = 0, lastGas = 0;

  function voice(type, frequency, destination = master) {
    const source = ctx.createOscillator();
    source.type = type;
    source.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(destination);
    source.start();
    return { pitch: source.frequency, level: gain.gain };
  }

  function init() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.connect(master);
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
    tyres = band(1660, 3);
    road = band(750, 0.7);
    valve = band(3300, 1.5);
    noise.start();
  }

  return {
    volume(value) { volume = value; },
    async start() {
      if (!window.AudioContext) return;
      if (!ctx) init();
      boost = lastGas = lastShift = 0;
      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.04);
      if (ctx.state === "suspended") await ctx.resume();
    },
    update(s, wet, dt) {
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
      const pulses = { aoyama: 3, rx7: 2, kaze: 2, guren: 2, soryu: 1.5, kurogane: 4, s15: 2 };
      const hz = s.rpm / 60 * pulses[s.spec.id];
      set(motor.pitch, hz);
      set(bass.pitch, hz / 2);
      set(filter.frequency, 240 + hz * 2 + load * 900);
      set(motor.level, 0.035 + load * 0.085, 0.012);
      set(bass.level, 0.055 + load * 0.07);
      const boosted = Boolean(s.spec.drive.turbo);
      if (s.shiftCount !== lastShift) {
        if (s.shiftCount > lastShift) {
          pulse(clunk.level, 0.19, 0.04);
          if (boosted) pulse(valve, 0.24 * boost, 0.095);
        }
        lastShift = s.shiftCount;
      }
      if (boosted && lastGas > 0.6 && gas <= 0.6) pulse(valve, 0.29 * boost, 0.12);
      lastGas = gas;
      boost = s.boost;
      set(turbo.pitch, 800 + boost * 1700);
      set(turbo.level, 0.018 * boost);
      const slip = Math.min(1, Math.max(0, (Math.abs(s.slip) - 0.14) * 2.4));
      set(tyres, s.burnout ? 0.12 : slip * Math.min(1, s.speed / 15) * (wet ? 0.055 : 0.12));
      set(road, (wet ? 0.035 : 0) + Math.min(1, s.speed / 40) * (wet ? 0.095 : 0.035));
    },
    stop() {
      if (ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
    },
  };
}
