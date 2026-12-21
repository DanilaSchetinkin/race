export function createAudio() {
  let ctx = null;
  let engine = null;
  let engineGain = null;
  let squeal = null;
  let squealGain = null;
  let started = false;

  function ensure() {
    if (ctx) return;
    ctx = new AudioContext();

    engine = ctx.createOscillator();
    engine.type = "sawtooth";
    engine.frequency.value = 70;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engine.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engine.start();

    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    squeal = ctx.createBufferSource();
    squeal.buffer = noise;
    squeal.loop = true;
    const squealFilter = ctx.createBiquadFilter();
    squealFilter.type = "bandpass";
    squealFilter.frequency.value = 1800;
    squealFilter.Q.value = 0.8;
    squealGain = ctx.createGain();
    squealGain.gain.value = 0;
    squeal.connect(squealFilter);
    squealFilter.connect(squealGain);
    squealGain.connect(ctx.destination);
    squeal.start();
  }

  return {
    async start() {
      ensure();
      if (ctx.state === "suspended") await ctx.resume();
      started = true;
    },
    update(speed, slip, throttle) {
      if (!started || !ctx) return;
      const rpm = 70 + speed * 7 + throttle * 30;
      engine.frequency.setTargetAtTime(rpm, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(0.03 + throttle * 0.04 + speed * 0.0008, ctx.currentTime, 0.08);
      const squealAmt = Math.min(1, Math.max(0, (Math.abs(slip) - 0.18) * 2.2)) * Math.min(1, speed / 18);
      squealGain.gain.setTargetAtTime(squealAmt * 0.05, ctx.currentTime, 0.06);
    },
    stop() {
      if (!engineGain || !squealGain || !ctx) return;
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      squealGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
  };
}
