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
