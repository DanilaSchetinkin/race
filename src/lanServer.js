import {cleanProfile,cleanSession,cleanPose} from './netValidationV7.js';
import crypto from "node:crypto";
import os from "node:os";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_PLAYERS = 4;
const MAX_FRAME=16*1024;

export function encodeWsFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (pos + 2 > buffer.length) break;
      len = buffer.readUInt16BE(pos);
      pos += 2;
    } else if (len === 127) {
      if (pos + 8 > buffer.length) break;
      len = Number(buffer.readBigUInt64BE(pos));
      pos += 8;
    }
    if(!masked||!Number.isSafeInteger(len)||len>MAX_FRAME||(b0&0x80)===0)throw new Error("invalid frame");
    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + len > buffer.length) break;
    let payload = buffer.subarray(pos + maskLen, pos + maskLen + len);
    if (masked) {
      const mask = buffer.subarray(pos, pos + 4);
      const out = Buffer.alloc(len);
      for (let i = 0; i < len; i += 1) out[i] = payload[i] ^ mask[i & 3];
      payload = out;
    }
    frames.push({ opcode, payload });
    offset = pos + maskLen + len;
  }
  return { frames, rest: buffer.subarray(offset) };
}

function lanUrls(port) {
  const urls = [];
  let nets;try{nets=os.networkInterfaces();}catch{return urls;}
  for (const list of Object.values(nets)) {
    for (const info of list || []) {
      if (info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}/`);
      }
    }
  }
  return urls;
}

function emptySession(hostId = null) {
  return { hostId, map: "parking", mode: "once", wet: false, phase: "lobby", start: 0 };
}

export function attachLanServer(httpServer) {
  const rooms = new Map();

  function roomRoster(room) {
    return [...room.players.entries()]
      .map(([id, entry]) => ({
        id,
        ...entry.profile,
        host: id === room.hostId,
      }))
      .sort((a, b) => a.slot - b.slot || a.id.localeCompare(b.id));
  }

  function nextSlot(room) {
    const used = new Set([...room.players.values()].map((p) => p.profile.slot));
    for (let slot = 0; slot < MAX_PLAYERS; slot += 1) {
      if (!used.has(slot)) return slot;
    }
    return room.players.size % MAX_PLAYERS;
  }

  function sendJson(socket, msg) {
    if (!socket.writable) return;
    try {
      socket.write(encodeWsFrame(JSON.stringify(msg)));
    } catch {
      // Ignore closed sockets.
    }
  }

  function broadcast(room, msg, exceptId = null) {
    const frame = encodeWsFrame(JSON.stringify(msg));
    for (const [id, entry] of room.players) {
      if (id === exceptId || !entry.socket.writable) continue;
      try {
        entry.socket.write(frame);
      } catch {
        // Ignore closed sockets.
      }
    }
  }

  function removeClient(client) {
    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    client.roomCode = "";
    if (!room) return;
    room.players.delete(client.id);
    if (room.players.size === 0) {
      rooms.delete(room.code);
      return;
    }
    if (room.hostId === client.id) {
      const nextHostId = [...room.players.keys()].sort()[0];
      room.hostId = nextHostId;
      room.session = {
        ...room.session,
        hostId: nextHostId,
        phase: room.session.phase === "drive" ? "lobby" : room.session.phase,
        start: 0,
      };
      const nextHost = room.players.get(nextHostId);
      if (nextHost) {
        nextHost.profile = { ...nextHost.profile, name: "Хост", host: true, slot: 0 };
      }
      broadcast(room, { type: "session", session: room.session });
    }
    broadcast(room, { type: "leave", id: client.id });
    broadcast(room, { type: "roster", roster: roomRoster(room) });
  }

  function handleMessage(client, msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "join") {
      const code = String(msg.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (code.length < 4) {
        sendJson(client.socket, { type: "error", message: "Код комнаты слишком короткий." });
        return;
      }
      let room = rooms.get(code);
      if(msg.asHost&&room){sendJson(client.socket,{type:"error",message:"Код уже занят. Создайте другую комнату."});return;}
      if(!msg.asHost&&!room){sendJson(client.socket,{type:"error",message:"Комната не найдена."});return;}
      removeClient(client);
      if (!room) {
        room = {
          code,
          hostId: msg.asHost ? client.id : null,
          session: emptySession(msg.asHost ? client.id : null),
          players: new Map(),
        };
        rooms.set(code, room);
      }
      if (room.players.size >= MAX_PLAYERS) {
        sendJson(client.socket, { type: "error", message: "В комнате уже четыре игрока." });
        return;
      }
      const becomeHost = Boolean(msg.asHost) || !room.hostId || !room.players.has(room.hostId);
      if (becomeHost) {
        room.hostId = client.id;
        room.session = {
          ...room.session,
          hostId: client.id,
          ...cleanSession(msg.session),
          phase: "lobby",
          start: 0,
        };
      }
      const profile = {
        name: becomeHost ? "Хост" : "Друг",
        car: cleanProfile(msg.profile).car || "kaze",
        slot: becomeHost ? 0 : Math.max(1, nextSlot(room)),
        score: 0,
        playing: false,
        host: becomeHost,
      };
      room.players.set(client.id, { socket: client.socket, profile });
      client.roomCode = code;
      const roster = roomRoster(room);
      sendJson(client.socket, {
        type: "welcome",
        selfId: client.id,
        code,
        host: becomeHost,
        session: room.session,
        roster,
      });
      broadcast(room, { type: "roster", roster }, client.id);
      if (becomeHost) broadcast(room, { type: "session", session: room.session }, client.id);
      return;
    }

    const room = client.roomCode ? rooms.get(client.roomCode) : null;
    if (!room) return;

    if (msg.type === "profile") {
      const entry = room.players.get(client.id);
      if (!entry || !msg.profile || typeof msg.profile !== "object") return;
      entry.profile = {
        ...entry.profile,
        ...cleanProfile(msg.profile),
        host: client.id === room.hostId,
      };
      broadcast(room, { type: "roster", roster: roomRoster(room) });
      return;
    }

    if (msg.type === "session") {
      if (client.id !== room.hostId || !msg.session || typeof msg.session !== "object") return;
      room.session = {
        ...room.session,
        ...cleanSession(msg.session),
        hostId: room.hostId,
      };
      broadcast(room, { type: "session", session: room.session });
      return;
    }

    if (msg.type === "pose") {
      const pose=cleanPose(msg.pose);if(!pose)return;
      const now=Date.now();if(now-(client.lastPose||0)<25)return;client.lastPose=now;
      broadcast(room, { type: "pose", id: client.id, pose }, client.id);
      return;
    }

    if (msg.type === "leave") {
      removeClient(client);
    }
  }

  httpServer.on("upgrade", (req, socket) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname !== "/lan-ws") return;
    const key = req.headers["sec-websocket-key"];
    if (!key) {
      socket.destroy();
      return;
    }
    const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const client = {
      id: crypto.randomUUID(),
      socket,
      roomCode: "",
    };
    let buffer = Buffer.alloc(0);

    socket.on("data", (chunk) => {
      if(buffer.length+chunk.length>MAX_FRAME*4){socket.destroy();return;}
      buffer = Buffer.concat([buffer, chunk]);
      let decoded;try{decoded=decodeWsFrames(buffer);}catch{socket.destroy();return;}
      const { frames, rest } = decoded;
      buffer = Buffer.from(rest);
      for (const frame of frames) {
        if (frame.opcode === 0x8) {
          socket.end();
          return;
        }
        if (frame.opcode === 0x9) {
          socket.write(encodeWsFrame(frame.payload.toString("utf8"), 0xa));
          continue;
        }
        if (frame.opcode === 0x1) {
          try {
            handleMessage(client, JSON.parse(frame.payload.toString("utf8")));
          } catch {
            // Ignore malformed messages.
          }
        }
      }
    });

    socket.on("close", () => removeClient(client));
    socket.on("error", () => removeClient(client));
  });
}

export function lanVitePlugin() {
  function configure(server) {
    if (server.httpServer) attachLanServer(server.httpServer);
    server.middlewares.use("/lan-info", (req, res) => {
      const address = server.httpServer?.address();
      const port = typeof address === "object" && address ? address.port : 5173;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(JSON.stringify({ ok: true, urls: lanUrls(port) }));
    });
  }
  return {
    name: "drift-king-lan",
    configureServer: configure,
    configurePreviewServer: configure,
  };
}
