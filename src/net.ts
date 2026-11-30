import PartySocket from "partysocket";
import type { ClientMsg, ServerMsg } from "../shared/types";
import { bus, store } from "./state";

let socket: PartySocket | null = null;

function partyHost() {
  const env = import.meta.env.VITE_PARTY_HOST as string | undefined;
  if (env) return env;
  return location.host; // same origin: Vite proxies /parties to the local game server
}

/** Stable per-tab id so a refresh rejoins the same player. */
function playerId() {
  let id = sessionStorage.getItem("cc-id");
  if (!id) {
    id = Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem("cc-id", id);
  }
  return id;
}

export function connect(room: string, name: string, color: string) {
  socket?.close();
  store.room = room;
  store.name = name;
  store.color = color;
  store.myId = playerId();
  socket = new PartySocket({ host: partyHost(), room: room.toLowerCase(), id: store.myId });

  socket.addEventListener("open", () => send({ t: "join", name, color }));
  socket.addEventListener("message", (ev) => {
    let msg: ServerMsg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    switch (msg.t) {
      case "lobby": {
        const prev = store.phase;
        store.lobby = msg;
        store.phase = msg.phase;
        bus.emit("lobby", msg);
        if (prev !== msg.phase) bus.emit("phase", msg.phase);
        break;
      }
      case "you":
        store.role = msg.role;
        store.teammates = msg.teammates;
        bus.emit("you", msg);
        break;
      case "state":
        store.snap = msg;
        bus.emit("state", msg);
        break;
      case "event":
        bus.emit("event", msg.e);
        break;
      case "results":
        store.results = msg;
        bus.emit("results", msg);
        break;
      case "error":
        bus.emit("error", msg.msg);
        break;
    }
  });
}

export function send(msg: ClientMsg) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ";
export function newRoomCode() {
  let s = "";
  for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}
