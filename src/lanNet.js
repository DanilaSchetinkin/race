import {cleanPose} from './netValidationV7.js';
import { normalizeRoomCode } from "./net.js";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const POSE_INTERVAL_MS = 50;
const CONNECT_TIMEOUT_MS = 15000;

function randomCode() {
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

function emptySession() {
  return { hostId: null, map: "parking", mode: "once", wet: false, phase: "lobby", start: 0 };
}

function wsEndpoint() {
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${location.host}/lan-ws`;
}

export async function fetchLanUrls() {
  try {
    const res = await fetch("./lan-info", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.urls) ? data.urls : [];
  } catch {
    return [];
  }
}

export function createLanNet(handlers = {}) {
  let socket = null;
  let selfId = null;
  let code = "";
  let host = false;
  let status = "idle";
  let lastPoseAt = 0;
  let currentRoster = [];
  let currentSession = emptySession();
  let currentProfile = { name: "Игрок", car: "kaze", slot: 0, score: 0, playing: false };

  function emitStatus(next, detail = "") {
    status = next;
    handlers.onStatus?.(next, detail);
  }

  function formatRoster(list) {
    return (list || []).map((player) => ({
      ...player,
      self: player.id === selfId,
    }));
  }

  function send(msg) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(msg));
  }

  async function connect(nextCode, asHost) {
    await leave();
    code = normalizeRoomCode(nextCode);
    if (code.length < 4) {
      emitStatus("error", "Код комнаты слишком короткий.");
      return false;
    }

    emitStatus("connecting", asHost ? "Открываем локальную комнату…" : "Подключаемся по локальной сети…");

    return new Promise((resolve) => {
      let settled = false,timer;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };

      let ws;
      try {
        ws = new WebSocket(wsEndpoint());
      } catch {
        emitStatus("error", "Локальная сеть доступна только при запуске через Play-LAN.cmd или npm run dev.");
        done(false);
        return;
      }

      socket = ws;
      function fail(message) {
        if (socket === ws) {
          leave();
          emitStatus("error", message);
        }
        done(false);
      }
      function armTimeout() {
        clearTimeout(timer);
        timer = setTimeout(() => fail("Локальный сервер не отвечает. Запустите Play-LAN.cmd на компьютере."), CONNECT_TIMEOUT_MS);
      }
      armTimeout();

      ws.addEventListener("open", () => {
        if (socket !== ws) return done(false);
        // Initial scene loading can delay the open event on slower devices.
        // Give the server a full response window after the join is sent.
        armTimeout();
        send({
          type: "join",
          code,
          asHost,
          profile: currentProfile,
          session: {
            map: handlers.getMap?.() || "parking",
            mode: handlers.getMode?.() || "once",
            wet: handlers.getWet?.() ?? false,
          },
        });
      });

      ws.addEventListener("message", (event) => {
        if (socket !== ws) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === "welcome") {
          selfId = msg.selfId;
          code = msg.code;
          host = Boolean(msg.host);
          currentSession = msg.session || emptySession();
          currentRoster = formatRoster(msg.roster);
          emitStatus("ready", host ? "Локальная комната открыта." : "Вы в локальной комнате.");
          handlers.onRoster?.(currentRoster);
          handlers.onSession?.(currentSession);
          done(true);
          return;
        }
        if (msg.type === "roster") {
          currentRoster = formatRoster(msg.roster);
          handlers.onRoster?.(currentRoster);
          return;
        }
        if (msg.type === "session") {
          // The host applies its changes synchronously. An older echo can
          // arrive after Escape and otherwise start the race a second time.
          if (host && msg.session?.hostId === selfId) return;
          const wasHost = host;
          currentSession = msg.session || emptySession();
          if (selfId && currentSession.hostId) host = currentSession.hostId === selfId;
          if (!wasHost && host) handlers.onHost?.();
          handlers.onSession?.(currentSession);
          return;
        }
        if (msg.type === "pose") {
          const pose=cleanPose(msg.pose);if(msg.id&&msg.id!==selfId&&pose)handlers.onPose?.(msg.id,pose);
          return;
        }
        if (msg.type === "leave") {
          if (msg.id) handlers.onLeave?.(msg.id);
          return;
        }
        if (msg.type === "error") {
          fail(msg.message || "Ошибка локальной комнаты.");
        }
      });

      ws.addEventListener("error", () => {
        if (!settled) {
          fail("Локальная сеть доступна только при запуске через Play-LAN.cmd или npm run dev.");
        }
      });

      ws.addEventListener("close", () => {
        if (socket !== ws) return done(false);
        const wasActive = Boolean(selfId);
        socket = null;
        selfId = null;
        host = false;
        code = "";
        currentRoster = [];
        currentSession = emptySession();
        if (!settled) {
          emitStatus("error", "Локальная сеть доступна только при запуске через Play-LAN.cmd или npm run dev.");
          done(false);
        } else if (wasActive) {
          emitStatus("error", "Связь с локальным сервером прервалась.");
          handlers.onRoster?.([]);
        }
      });
    });
  }

  async function leave() {
    const current = socket;
    socket = null;
    selfId = null;
    host = false;
    code = "";
    lastPoseAt = 0;
    currentRoster = [];
    currentSession = emptySession();
    if (current) {
      try {
        if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify({ type: "leave" }));
        current.close();
      } catch {
        // Ignore close errors.
      }
    }
    emitStatus("idle");
    handlers.onRoster?.([]);
  }

  return {
    get active() {
      return Boolean(socket && socket.readyState === WebSocket.OPEN && selfId);
    },
    get host() {
      return host;
    },
    get code() {
      return code;
    },
    get selfId() {
      return selfId;
    },
    get status() {
      return status;
    },
    roster() {
      return currentRoster;
    },
    session() {
      return currentSession;
    },
    createRoom() {
      return connect(randomCode(), true);
    },
    joinRoom(nextCode) {
      return connect(nextCode, false);
    },
    rejoinRoom(nextCode, asHost) {
      return connect(nextCode, Boolean(asHost));
    },
    leave,
    setProfile(partial) {
      currentProfile = { ...currentProfile, ...partial };
      send({ type: "profile", profile: currentProfile });
    },
    async setSession(partial) {
      if (!host || !selfId) return;
      currentSession = {
        ...currentSession,
        ...partial,
        hostId: selfId,
      };
      send({ type: "session", session: currentSession });
    },
    sendPose(pose) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      if (now - lastPoseAt < POSE_INTERVAL_MS) return;
      lastPoseAt = now;
      send({ type: "pose", pose });
    },
  };
}
