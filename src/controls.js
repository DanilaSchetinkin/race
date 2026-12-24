// Standard Gamepad layout. Ignore stick drift and noisy trigger values.
export function readPad(pad) {
  if (!pad || pad.mapping !== "standard") return null;
  const axis = pad.axes[0] || 0;
  const stick = Math.max(0, (Math.abs(axis) - 0.12) / 0.88);
  const pedal = index => Math.max(0, ((pad.buttons[index]?.value || 0) - 0.05) / 0.95);
  const pressed = index => Boolean(pad.buttons[index]?.pressed);
  return {
    steer: -Math.sign(axis) * stick * (0.55 + 0.45 * stick),
    throttle: pedal(7), brake: pedal(6),
    handbrake: pressed(0), kick: pressed(2),
    shift: Number(pressed(5)) - Number(pressed(4)),
  };
}
