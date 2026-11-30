/**
 * Bot players for testing Claudencaught.
 *
 *   npm run bots -- ABCD          # 5 bots join room ABCD
 *   npm run bots -- ABCD 8        # 8 bots
 *   npm run bots -- ABCD 6 --start --loop   # bots-only: a bot hosts, starts, and replays rounds
 *
 * Env: PARTY_HOST (default 127.0.0.1:1999). Use your deployed host to test production,
 *      e.g. PARTY_HOST=claudencaught.<sub>.workers.dev npm run bots -- ABCD
 */
import { CONFIG as C } from "../shared/config";
import { STATION_POS, collides, dist, moveWithCollision, randomSpawn } from "../shared/map";
import { F, type ClientMsg, type ServerMsg, type Snapshot } from "../shared/types";

const args = process.argv.slice(2);
const room = (args.find((a) => /^[A-Za-z]{4}$/.test(a)) ?? "").toUpperCase();
const count = Number(args.find((a) => /^\d+$/.test(a)) ?? 5);
const autoStart = args.includes("--start");
const loop = args.includes("--loop");
const host = process.env.PARTY_HOST ?? "127.0.0.1:1999";
// local addresses (with a port, or a bare IP) use ws://, deployed hosts use wss://
const proto = /:\d+$/.test(host) || /^(localhost|\d+\.\d+\.\d+\.\d+)$/.test(host) ? "ws" : "wss";

if (!room) {
  console.log("Usage: npm run bots -- <ROOM CODE> [count] [--start] [--loop]");
  process.exit(1);
}

const NAMES = [
  "Sonnet Sid", "Haiku Hema", "Opus Om", "Fable Falguni", "Token Tarak", "Prompt Priya",
  "Cache Chirag", "Agent Alpa", "Context Kavya", "MCP Mehul", "Diff Dhruv", "Lint Leela",
  "Regex Rushi", "Commit Krupa", "Merge Manan", "Bug Bhavin", "Patch Pooja", "Stack Smit",
];
const rand = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const chance = (p: number) => Math.random() < p;
const log = (name: string, msg: string) => console.log(`[${new Date().toLocaleTimeString()}] ${name.padEnd(15)} ${msg}`);

class Bot {
  ws!: WebSocket;
  id = "bot-" + Math.random().toString(36).slice(2, 8);
  role: "student" | "thief" | null = null;
  snap: Snapshot | null = null;
  lobby: Extract<ServerMsg, { t: "lobby" }> | null = null;
  goal: [number, number] | null = null;
  goalUntil = 0;
  workUntil = 0;
  wanderUntil = 0;
  lastPos: [number, number] = [0, 0];
  lastMoveCheck = 0;
  lastSent = "";
  timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    public name: string,
    public color: string,
  ) {}

  connect() {
    this.ws = new WebSocket(`${proto}://${host}/parties/main/${room.toLowerCase()}?_pk=${this.id}`);
    this.ws.onopen = () => this.send({ t: "join", name: this.name, color: this.color });
    this.ws.onmessage = (e) => this.onMsg(JSON.parse(String(e.data)) as ServerMsg);
    this.ws.onclose = () => this.timer && clearInterval(this.timer);
    this.timer = setInterval(() => this.think(), 100);
  }

  send(m: ClientMsg) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  isHost() {
    return this.lobby?.hostId === this.id;
  }

  onMsg(m: ServerMsg) {
    switch (m.t) {
      case "lobby":
        this.lobby = m;
        if (m.phase === "lobby" && autoStart && this.isHost()) {
          setTimeout(() => this.lobby?.phase === "lobby" && this.send({ t: "start" }), 2500);
        }
        break;
      case "you":
        this.role = m.role;
        this.goal = null;
        log(this.name, m.role === "thief" ? "🥷 is a THIEF" : "🎓 is a student");
        break;
      case "state":
        this.snap = m;
        break;
      case "event": {
        const e = m.e;
        if (e.k === "busted" && e.thief.name === this.name) log(this.name, `🦵 got kicked by Jensen (busted by ${e.by})`);
        if (e.k === "false" && e.accuserId === this.id) log(this.name, `🤡 wrongly accused ${e.target}`);
        if (e.k === "busted" && e.by === this.name) log(this.name, `🕵️ busted ${e.thief.name}!`);
        if (e.k === "pickok") log(this.name, `💸 pickpocketed ${e.victim} for ${e.amount}`);
        break;
      }
      case "results":
        if (this === bots[0]) console.log(`\n=== ${m.winner === "student" ? "STUDENTS" : "THIEVES"} WIN — ${m.reason} ===\n`);
        this.role = null;
        if (loop && this.isHost()) setTimeout(() => this.send({ t: "start" }), 8000);
        break;
      case "error":
        log(this.name, `error: ${m.msg}`);
        break;
    }
  }

  me() {
    return this.snap?.players.find((p) => p.f & F.ME);
  }

  think() {
    const s = this.snap;
    const me = this.me();
    if (this.lobby?.phase !== "playing" || !s?.me || !me || s.me.busted) return this.input(0, 0, false);
    if (s.me.frozenMs > 0 || s.me.stunnedMs > 0) return this.input(0, 0, false);
    const now = Date.now();
    const others = s.players.filter((p) => !(p.f & F.ME));
    const nearest = (range: number, filter = (_: (typeof others)[number]) => true) =>
      others.filter(filter).map((p) => ({ p, d: dist(me.x, me.y, p.x, p.y) })).filter((o) => o.d < range).sort((a, b) => a.d - b.d)[0];

    // ---- actions ----
    if (chance(0.02)) this.send({ t: "emote", i: Math.floor(Math.random() * C.EMOTES.length) });

    if (this.role === "student") {
      const sus = nearest(C.ACCUSE_RANGE, (p) => (p.f & F.SUS) !== 0);
      if (sus && s.me.accuseIn === 0 && chance(0.06)) this.send({ t: "act", a: "accuse" });
      else if (s.me.accuseIn === 0 && nearest(C.ACCUSE_RANGE - 10) && chance(0.0008)) this.send({ t: "act", a: "accuse" }); // paranoia
      if (s.me.q > 0 && chance(0.0015)) this.send({ t: "act", a: "q" }); // dhokla trap
      if (s.me.chai && chance(0.0006)) this.send({ t: "act", a: "c" });
    } else if (this.role === "thief") {
      const victim = nearest(C.PICKPOCKET_RANGE - 5, (p) => !(p.f & F.TEAMMATE));
      if (victim && s.me.pickIn === 0 && s.timeLeft < C.ROUND_MS - 12_000 && chance(0.08)) {
        this.send({ t: "act", a: "pick" });
        if (s.me.r > 0 && chance(0.5)) this.send({ t: "act", a: "r" }); // dash away
        this.goal = randomSpawn();
        this.goalUntil = now + 3000;
      }
      if (s.me.q > 0 && chance(0.002)) this.send({ t: "act", a: "q" }); // fafda disguise
      // thieves sometimes "accuse" to look innocent
      if (s.me.accuseIn === 0 && nearest(C.ACCUSE_RANGE - 10, (p) => !(p.f & F.TEAMMATE)) && chance(0.002)) this.send({ t: "act", a: "accuse" });
    }
    if (s.me.r > 0 && chance(0.0015)) this.send({ t: "act", a: "r" });

    // ---- movement ----
    if (now < this.workUntil) {
      const st = s.stations.find((x) => dist(me.x, me.y, x.x, x.y) < C.STATION_RANGE - 8);
      if (st && st.amt > 5) return this.input(0, 0, true);
      this.workUntil = 0;
    }
    if (!this.goal || now > this.goalUntil) this.pickGoal(s, now);
    const [gx, gy] = this.goal!;
    const d = dist(me.x, me.y, gx, gy);
    const atStation = STATION_POS.some(([sx, sy]) => sx === gx && sy === gy) && d < C.STATION_RANGE - 12;
    if (atStation) {
      this.workUntil = now + 3000 + Math.random() * 5000;
      this.goal = null;
      return this.input(0, 0, true);
    }
    if (d < 30) {
      this.goal = null;
      return this.input(0, 0, false);
    }

    // stuck detection → wander
    if (now - this.lastMoveCheck > 1200) {
      if (dist(me.x, me.y, ...this.lastPos) < 6) this.wanderUntil = now + 900;
      this.lastPos = [me.x, me.y];
      this.lastMoveCheck = now;
    }
    let ang = Math.atan2(gy - me.y, gx - me.x);
    if (now < this.wanderUntil) ang += Math.PI / 2 + Math.random();
    // steer around desks: try angles fanning out from the direct line
    for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, Math.PI]) {
      const a = ang + off;
      const [nx, ny] = moveWithCollision(me.x, me.y, Math.cos(a) * 24, Math.sin(a) * 24);
      if (dist(nx, ny, me.x, me.y) > 18 && !collides(nx, ny)) return this.input(Math.cos(a), Math.sin(a), false);
    }
    this.input(Math.cos(ang), Math.sin(ang), false);
  }

  pickGoal(s: Snapshot, now: number) {
    const stations = s.stations.filter((x) => x.amt > 60);
    if (stations.length && chance(0.75)) {
      const st = rand(stations);
      this.goal = [st.x, st.y];
    } else this.goal = randomSpawn();
    this.goalUntil = now + 12000;
  }

  input(dx: number, dy: number, work: boolean) {
    const key = `${dx.toFixed(2)},${dy.toFixed(2)},${work}`;
    if (key === this.lastSent && Math.random() > 0.1) return;
    this.lastSent = key;
    this.send({ t: "input", dx: Math.round(dx * 100) / 100, dy: Math.round(dy * 100) / 100, work });
  }
}

const bots: Bot[] = [];
const names = [...NAMES].sort(() => Math.random() - 0.5);
for (let i = 0; i < count; i++) {
  const b = new Bot(names[i % names.length], C.COLORS[i % C.COLORS.length]);
  bots.push(b);
  setTimeout(() => b.connect(), i * 250);
}
console.log(`🤖 ${count} bots joining room ${room} on ${proto}://${host}${autoStart ? " (auto-start)" : ""}${loop ? " (loop)" : ""}  — Ctrl+C to stop`);
process.on("SIGINT", () => {
  bots.forEach((b) => b.ws?.close());
  process.exit(0);
});
