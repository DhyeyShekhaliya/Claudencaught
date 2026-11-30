import type { Phase, Role, ServerMsg, Snapshot } from "../shared/types";

type LobbyMsg = Extract<ServerMsg, { t: "lobby" }>;
type ResultsMsg = Extract<ServerMsg, { t: "results" }>;

export const store = {
  myId: "",
  room: "",
  name: "",
  color: "",
  role: null as Role | null,
  teammates: [] as string[],
  phase: "lobby" as Phase,
  lobby: null as LobbyMsg | null,
  snap: null as Snapshot | null,
  results: null as ResultsMsg | null,
  input: { kx: 0, ky: 0, jx: 0, jy: 0, workKey: false, workBtn: false },
};

type Handler = (data: any) => void;
const handlers = new Map<string, Set<Handler>>();

export const bus = {
  on(type: string, fn: Handler) {
    if (!handlers.has(type)) handlers.set(type, new Set());
    handlers.get(type)!.add(fn);
    return () => handlers.get(type)!.delete(fn);
  },
  emit(type: string, data?: unknown) {
    handlers.get(type)?.forEach((fn) => fn(data));
  },
};

export const isTouch = () => matchMedia("(pointer: coarse)").matches;
