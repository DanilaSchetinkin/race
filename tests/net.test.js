import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRoomCode, TURN_SERVERS } from "../src/net.js";
import { encodeWsFrame } from "../src/lanServer.js";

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

test("friends rooms include a relay for networks that block a direct path", () => {
  const urls = TURN_SERVERS.flatMap((server) => server.urls);
  assert.ok(urls.some((url) => url.startsWith("turn:")));
  assert.ok(urls.some((url) => url.startsWith("turns:") && url.includes(":443")));
  assert.ok(TURN_SERVERS.every((server) => server.username && server.credential));
});

test("LAN server encodes text WebSocket frames cleanly", () => {
  const frame = encodeWsFrame("ok");
  assert.equal(frame[0], 0x81);
  assert.equal(frame[1], 2);
  assert.equal(frame.subarray(2).toString("utf8"), "ok");
});
