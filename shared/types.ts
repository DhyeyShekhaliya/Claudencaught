export type Role = "student" | "thief";
export type Phase = "lobby" | "playing" | "results";

// Flags packed into PubPlayer.f
export const F = {
  FROZEN: 1,
  STUNNED: 2,
  SUS: 4,
  DASH: 8,
  WORKING: 16,
  TEAMMATE: 32, // only set in thief viewers' snapshots
  ME: 64,
} as const;

export interface LobbyPlayer {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  spectator: boolean;
  connected: boolean;
}

export interface PubPlayer {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  f: number;
  e?: string; // emote
}

export interface PubStation {
  id: number;
  x: number;
  y: number;
  amt: number;
  flick: boolean;
}

export interface MeState {
  wallet: number;
  busted: boolean;
  spectator: boolean;
  pickIn: number; // ms until pickpocket ready
  accuseIn: number;
  q: number; // charges of role skill (dhokla / fafda)
  r: number; // gathiya charges
  chai: boolean; // team chai still available
  frozenMs: number;
  stunnedMs: number;
  dashMs: number;
  disguiseMs: number;
}

export interface Snapshot {
  t: "state";
  players: PubPlayer[];
  stations: PubStation[];
  traps: { id: number; x: number; y: number }[];
  crumbs: [number, number][];
  classTotal: number;
  stolenTotal: number;
  classTarget: number;
  stealTarget: number;
  timeLeft: number;
  qrLeakMs: number;
  chaiMs: number;
  me: MeState | null;
}

export interface Award {
  emoji: string;
  title: string;
  name: string;
  color: string;
  value: string;
}

export type GameEvent =
  | { k: "busted"; thief: { id: string; name: string; color: string; x: number; y: number }; by: string }
  | { k: "false"; accuser: string; accuserId: string; target: string }
  | { k: "robbed"; amount: number } // private to victim
  | { k: "pickpocket" } // public ticker, no names
  | { k: "pickok"; amount: number; victim: string } // private to thief
  | { k: "qrleak" }
  | { k: "chai"; by: string }
  | { k: "trapped"; name: string; x: number; y: number }
  | { k: "trapset" } // private
  | { k: "dash"; id: string }
  | { k: "disguise" } // private
  | { k: "nobody" }; // private: nothing in range

export type ServerMsg =
  | { t: "lobby"; phase: Phase; room: string; hostId: string | null; players: LobbyPlayer[] }
  | { t: "you"; id: string; role: Role; teammates: string[]; classTarget: number; stealTarget: number }
  | Snapshot
  | { t: "event"; e: GameEvent }
  | {
      t: "results";
      winner: Role;
      reason: string;
      classTotal: number;
      stolenTotal: number;
      classTarget: number;
      stealTarget: number;
      roles: { id: string; name: string; color: string; role: Role; busted: boolean }[];
      awards: Award[];
    }
  | { t: "error"; msg: string };

export type ActionKey = "accuse" | "pick" | "q" | "r" | "c";

export type ClientMsg =
  | { t: "join"; name: string; color: string }
  | { t: "start" }
  | { t: "toLobby" }
  | { t: "input"; dx: number; dy: number; work: boolean }
  | { t: "act"; a: ActionKey }
  | { t: "emote"; i: number };
