import {cleanPose} from './netValidationV7.js';

const APP_ID = "danilaschetinkin.github.io/race";
const MAX_PLAYERS = 4;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const POSE_INTERVAL_MS = 50;
const CONNECT_TIMEOUT_MS = 12000;
const HOST_CLAIM_MS = 1800;
const HOST_WAIT_MS = 18000;

// Public relay used only when a direct WebRTC path fails.
// The IPv4 address stays as a fallback if the hostname does not resolve.
export const TURN_SERVERS = [
  {
    urls: [
      "turn:turn.evan-brass.net:3478?transport=udp",
      "turn:5.78.133.88:3478?transport=udp",
      "turn:turn.evan-brass.net:3478?transport=tcp",
      "turns:turn.evan-brass.net:443?transport=tcp",
    ],
    username: "user",
    credential: "password",
  },
];

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(message)), ms);
    }),
  ]);
}

function randomCode() {
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    const query = url.searchParams.get("room");
    if (query) return normalizeRoomCode(query);
  } catch {
    // Plain room codes and partial invite links are handled below.
  }
  const nested = raw.match(/[?&#]room=([^&#\s]+)/i);
  if (nested) {
    try {
      return normalizeRoomCode(decodeURIComponent(nested[1]));
    } catch {
      return normalizeRoomCode(nested[1]);
    }
  }
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

export function inviteUrl(code) {
  const url = new URL(location.href);
  url.searchParams.set("room", code);
  url.hash = "";
  return url.href;
}

function emptySession() {
  return { hostId: null, map: "parking", mode: "once", wet: false, phase: "lobby" };
}

function validSession(next) {
  return (
    next &&
    typeof next === "object" &&
    (next.hostId === null || typeof next.hostId === "string") &&
    (next.map === "parking" || next.map === "touge" || next.map === "wangan") &&
    (next.mode === "once" || next.mode === "endless" || next.mode === "duel") &&
    (next.wet === undefined || typeof next.wet === "boolean") &&
    (next.phase === "lobby" || next.phase === "drive")
  );
}

function validProfile(next) {
  return (
    next &&
    typeof next === "object" &&
    typeof next.car === "string" &&
    typeof next.name === "string" &&
    Number.isFinite(next.slot) &&
    Number.isFinite(next.score)
  );
}

function validPose(next) {
  return (
    next &&
    typeof next === "object" &&
    Number.isFinite(next.x) &&
    Number.isFinite(next.y) &&
    Number.isFinite(next.z) &&
    Number.isFinite(next.yaw) &&
    Number.isFinite(next.speed) && Number.isFinite(next.slip) && (next.steer === undefined || Number.isFinite(next.steer))
  );
}

export function createNet(handlers = {}) {
  let room = null;
  let profileState = null;
  let sessionState = null;
  let poseAction = null;
  let selfId = null;
  let code = "";
  let host = false;
  let lastPoseAt = 0;
  let status = "idle";
  let claimTimer = 0;
  let joinedAt = 0;

  function connectedPeerIds() {
    return Object.values(room?.getPeers?.() || {})
      .map((peer) => peer?.userId)
      .filter(Boolean);
  }

  function waitingForHost() {
    if (!room || host || hostIsPresent()) return false;
    const known = new Set(roster().map((player) => player.id));
    if (connectedPeerIds().some((id) => !known.has(id))) return true;
    return connectedPeerIds().length === 0 && Date.now() - joinedAt < HOST_WAIT_MS;
  }

  function emitStatus(next, detail = "") {
    status = next;
    handlers.onStatus?.(next, detail);
  }

  function roster() {
    if (!profileState || !selfId) return [];
    const all = profileState.getAll();
    const hostId = sessionState?.get()?.hostId;
    return Object.entries(all)
      .map(([id, profile]) => ({
        id,
        self: id === selfId,
        ...profile,
        host: Boolean(profile.host) || id === hostId,
      }))
      .sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
  }

  function hostIsPresent() {
    if (!profileState) return false;
    const all = profileState.getAll();
    const hostId = sessionState?.get()?.hostId;
    if (hostId && all[hostId]) return true;
    return Object.values(all).some((profile) => profile.host);
  }

  function scheduleHostClaim() {
    clearTimeout(claimTimer);
    if (!room || !selfId || host || hostIsPresent()) return;
    claimTimer = setTimeout(() => {
      claimHostIfNeeded();
    }, HOST_CLAIM_MS);
  }

  async function claimHostIfNeeded() {
    if (!room || !selfId || !sessionState || host || hostIsPresent()) return;
    if (waitingForHost()) {
      scheduleHostClaim();
      return;
    }
    const players = roster();
    const leader = [...players].sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!leader || leader.id !== selfId) {
      scheduleHostClaim();
      return;
    }
    const session = sessionState.get() || emptySession();
    host = true;
    publishProfile({
      name: "Хост",
      host: true,
      slot: 0,
    });
    await sessionState.set({
      hostId: selfId,
      map: session.map || handlers.getMap?.() || "parking",
      wet: session.wet ?? handlers.getWet?.() ?? false,
      mode: session.mode || handlers.getMode?.() || "once",
      phase: session.phase === "drive" ? "lobby" : session.phase || "lobby",
      start: 0,
    });
    handlers.onHost?.();
    handlers.onRoster?.(roster());
    handlers.onSession?.(sessionState.get());
    emitStatus("ready", "Комната открыта.");
  }

  function nextSlot() {
    const used = new Set(roster().map((player) => player.slot));
    for (let slot = 0; slot < MAX_PLAYERS; slot += 1) {
      if (!used.has(slot)) return slot;
    }
    return roster().length % MAX_PLAYERS;
  }

  function publishProfile( partial ) {
    if (!profileState) return;
    const current = profileState.get() || {};
    profileState.set({
      name: partial.name ?? current.name ?? "Игрок",
      car: partial.car ?? current.car ?? "kaze",
      slot: Number.isFinite(partial.slot) ? partial.slot : current.slot ?? 0,
      score: Number.isFinite(partial.score) ? partial.score : current.score ?? 0,
      playing: partial.playing ?? current.playing ?? false,
      host: partial.host ?? current.host ?? host,
    });
    handlers.onRoster?.(roster());
  }

  let connectionAttempt=0;
  async function connect(nextCode, asHost) {
    await leave();
    code = normalizeRoomCode(nextCode);
    if (code.length < 4) {
      emitStatus("error", "Код комнаты слишком короткий.");
      return false;
    }

    host = asHost;
    emitStatus("connecting", asHost ? "Создаём комнату…" : "Подключаемся к комнате…");

    const attempt=++connectionAttempt;
    let joinRoom;
    try {
      ({joinRoom} = await import("trystero"));
      if(attempt!==connectionAttempt)return false;
    } catch {
      if(attempt!==connectionAttempt)return false;
      await leave();
      emitStatus("error", "Не загрузился сетевой модуль. Проверьте соединение и обновите страницу.");
      return false;
    }
    room = joinRoom(
      {
        appId: APP_ID,
        identity: "none",
        maxUsers: MAX_PLAYERS,
        turnConfig: TURN_SERVERS,
      },
      code,
    );

    profileState = room.makeUserState(
      "player",
      { name: "Игрок", car: "kaze", slot: 0, score: 0, playing: false },
      { validate: validProfile, maxBytes: 1024 },
    );
    sessionState = room.makeState("session", emptySession(), { validate: validSession });
    poseAction = room.makeAction("pose");

    poseAction.onMessage((pose, { userId }) => {
      const safe=cleanPose(pose);if(!safe||userId===selfId)return;
      handlers.onPose?.(userId,safe);
    });

    profileState.onChange(() => {
      handlers.onRoster?.(roster());
      scheduleHostClaim();
    }, { replay: true });
    sessionState.onChange((session) => {
      if (selfId && session?.hostId) host = session.hostId === selfId;
      handlers.onSession?.(session);
      scheduleHostClaim();
    }, { replay: true });

    room.onUserJoin(() => {
      handlers.onRoster?.(roster());
      if (status === "error") {
        emitStatus("ready", host ? "Комната открыта." : "Вы в комнате.");
      }
      if (host && sessionState.get()?.hostId === selfId) {
        sessionState.set((prev) => ({ ...prev }));
      } else {
        scheduleHostClaim();
      }
    });
    room.onUserLeave(( { userId } ) => {
      handlers.onLeave?.(userId);
      handlers.onRoster?.(roster());
      if (host && sessionState.get()?.hostId === selfId) {
        sessionState.set((prev) => ({ ...prev }));
      } else if (!hostIsPresent()) {
        emitStatus("ready", "Хост вышел. Назначаем нового.");
        scheduleHostClaim();
      }
    });

    room.onError((err) => {
      const alone = Object.keys(room.getPeers()).length === 0;
      if (err.code === "room-full" && alone) {
        emitStatus("error", "В комнате уже четыре игрока.");
        return;
      }
      if (err.code === "peer-connect-failed") {
        emitStatus(
          "error",
          err.turnConfigured
            ? "Не удалось соединиться с другом. Попробуйте другую сеть или Wi-Fi."
            : "Прямое соединение не установилось. Попробуйте другую сеть.",
        );
        return;
      }
      if (err.code === "relay-failed") {
        emitStatus("error", "Не удалось найти комнату. Проверьте интернет.");
      }
    });

    try {
      const self = await withTimeout(room.getSelf(), CONNECT_TIMEOUT_MS, "timeout");
      selfId = self.userId;
      joinedAt = Date.now();
    } catch (error) {
      console.error(error);
      emitStatus("error", "Не удалось войти в комнату. Проверьте интернет и попробуйте ещё раз.");
      await leave();
      return false;
    }

    publishProfile({
      name: asHost ? "Хост" : "Друг",
      host: asHost,
      slot: asHost ? 0 : Math.max(1, nextSlot()),
      score: 0,
      playing: false,
    });

    if (asHost) {
      await sessionState.set({
        hostId: selfId,
        map: handlers.getMap?.() || "parking",
        wet: handlers.getWet?.() ?? false,
        mode: handlers.getMode?.() || "once",
        phase: "lobby",
      });
    } else {
      scheduleHostClaim();
    }

    emitStatus("ready", asHost ? "Комната открыта." : "Вы в комнате.");
    handlers.onRoster?.(roster());
    handlers.onSession?.(sessionState.get());
    return true;
  }

  async function leave() {
    connectionAttempt++;
    const current = room;
    clearTimeout(claimTimer);
    claimTimer = 0;
    room = null;
    profileState = null;
    sessionState = null;
    poseAction = null;
    selfId = null;
    host = false;
    code = "";
    lastPoseAt = 0;
    joinedAt = 0;
    if (current) {
      try {
        await current.leave();
      } catch (error) {
        console.error(error);
      }
    }
    emitStatus("idle");
    handlers.onRoster?.([]);
  }

  return {
    get active() {
      return Boolean(room && selfId);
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
    roster,
    session() {
      return sessionState?.get() || emptySession();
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
    setProfile: publishProfile,
    async setSession( partial ) {
      if (!host || !sessionState || !selfId) return;
      const current = sessionState.get() || emptySession();
      await sessionState.set({
        hostId: selfId,
        map: partial.map ?? current.map,
        wet: partial.wet ?? current.wet ?? false,
        start: partial.start ?? current.start ?? 0,
        mode: partial.mode ?? current.mode,
        phase: partial.phase ?? current.phase,
      });
    },
    sendPose(pose) {
      if (!poseAction || !room) return;
      const now = performance.now();
      if (now - lastPoseAt < POSE_INTERVAL_MS) return;
      lastPoseAt = now;
      poseAction.send(pose).catch(() => {});
    },
  };
}
