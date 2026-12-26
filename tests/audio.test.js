import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { powertrains } from "../src/powertrains.js";

test("each engine has a distinct, audible mono PCM loop", () => {
  const loops = [];
  for (const id of Object.keys(powertrains)) {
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

test("exhaust fades on all seven chassis", () => {
  for (const id of Object.keys(powertrains)) {
    const chassis = new Group();
    const update = createExhaust({ chassis }, id);
    const root = chassis.children[0];
    update(true, .016);
    assert.ok(root.visible && root.position.z < 0);
    assert.equal(root.children.length, ["s15","guren","kurogane"].includes(id) ? 6 : 3);
    update(false, .12);
    assert.equal(root.visible, false);
  }
});
