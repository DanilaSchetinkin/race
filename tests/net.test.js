import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRoomCode } from "../src/net.js";

test("plain room codes stay short and uppercase", () => {
  assert.equal(normalizeRoomCode("96p3"), "96P3");
  assert.equal(normalizeRoomCode("  ab-12  "), "AB12");
});

test("invite links keep the room query instead of the hostname", () => {
  assert.equal(
    normalizeRoomCode("https://danilaschetinkin.github.io/race/?room=96P3"),
    "96P3",
  );
  assert.equal(normalizeRoomCode("/race/?room=kaze"), "KAZE");
  assert.equal(normalizeRoomCode("https://example.com/race?room=touge"), "TOUGE");
});
