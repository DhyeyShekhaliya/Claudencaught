import { Server, routePartykitRequest, type Connection } from "partyserver";
import { CONFIG as C } from "../shared/config";
import { STATION_POS, dist, moveWithCollision, randomSpawn } from "../shared/map";
import {
  F,
  type ActionKey,
  type Award,
  type ClientMsg,
  type GameEvent,
  type LobbyPlayer,
  type Phase,
  type PubPlayer,
  type Role,
  type ServerMsg,
  type Snapshot,
} from "../shared/types";

interface Player {
  id: string;
  name: string;
  color: string;
  connected: boolean;
  spectator: boolean; // joined mid-round, waits for next round
  role: Role;
  x: number;
  y: number;
  dx: number;
  dy: number;
  work: boolean;
  wallet: number;
  busted: boolean;
  frozenUntil: number;
  stunnedUntil: number;
  susUntil: number;
  dashUntil: number;
  disguiseUntil: number;
  disguise: { name: string; color: string } | null;
  pickReadyAt: number;
  accuseReadyAt: number;
  q: number;
  r: number;
  emote: { e: string; until: number } | null;
  stats: { claimed: number; stolen: number; robbed: number; falseAcc: number; busts: number };
}

interface Station {
  id: number;
  x: number;
  y: number;
  amt: number;
  flickUntil: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const cleanName = (s: unknown) =>
  String(s ?? "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 16) || "Anon Claude";

type Env = { Main: DurableObjectNamespace<GameRoom> };

/** One instance (Durable Object) per room code. */
export class GameRoom extends Server<Env> {
  phase: Phase = "lobby";
  players = new Map<string, Player>();
  hostId: string | null = null;
  stations: Station[] = [];
  traps: { id: number; x: number; y: number }[] = [];
  crumbs: { x: number; y: number; until: number }[] = [];
  trapSeq = 0;
  startAt = 0;
  qrLeakDone = false;
  qrLeakUntil = 0;
  chaiUntil = 0;
  chaiUsed = false;
  classTarget = 0;
  stealTarget = 0;
  timer: ReturnType<typeof setInterval> | null = null;
  lastResults: ServerMsg | null = null;

  // ---------- connection lifecycle ----------

  onConnect(conn: Connection) {
    const p = this.players.get(conn.id);
    if (p) {
      p.connected = true;
      this.sendLobby();
      if (this.phase === "playing" && !p.spectator) this.sendYou(p);
      if (this.phase === "results" && this.lastResults) this.send(conn, this.lastResults);
    } else {
      this.send(conn, this.lobbyMsg());
    }
  }

  onClose(conn: Connection) {
    const p = this.players.get(conn.id);
    if (!p) return;
    if (this.phase === "lobby") this.players.delete(conn.id);
    else p.connected = false; // keep them in the round so a refresh can rejoin
    if (this.hostId === conn.id) {
      const next = [...this.players.values()].find((x) => x.connected);
      this.hostId = next?.id ?? null;
    }
    if (![...this.players.values()].some((x) => x.connected)) this.stopLoop();
    this.sendLobby();
  }

  onMessage(sender: Connection, raw: string | ArrayBuffer | ArrayBufferView) {
    if (typeof raw !== "string") return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const p = this.players.get(sender.id);

    switch (msg.t) {
      case "join":
        return this.handleJoin(sender, msg.name, msg.color);
      case "start":
        if (sender.id === this.hostId && this.phase !== "playing") this.startRound(sender);
        return;
      case "toLobby":
        if (sender.id === this.hostId && this.phase === "results") {
          this.phase = "lobby";
          for (const [id, pl] of this.players) if (!pl.connected) this.players.delete(id);
          this.sendLobby();
        }
        return;
      case "input":
        if (!p) return;
        p.dx = clamp(Number(msg.dx) || 0, -1, 1);
        p.dy = clamp(Number(msg.dy) || 0, -1, 1);
        p.work = !!msg.work;
        return;
      case "act":
        if (p && this.phase === "playing") this.handleAction(p, sender, msg.a);
        return;
      case "emote": {
        const e = C.EMOTES[Number(msg.i)];
        if (p && e) p.emote = { e, until: Date.now() + C.EMOTE_MS };
        return;
      }
    }
  }

  // ---------- lobby ----------

  handleJoin(conn: Connection, name: string, color: string) {
    let p = this.players.get(conn.id);
    const safeColor = (C.COLORS as readonly string[]).includes(color) ? color : C.COLORS[0];
    if (!p) {
      if (this.players.size >= C.MAX_PLAYERS) {
        this.send(conn, { t: "error", msg: "Room is full (max " + C.MAX_PLAYERS + ")." });
        return;
      }
      p = this.newPlayer(conn.id, cleanName(name), safeColor);
      p.spectator = this.phase === "playing";
      this.players.set(conn.id, p);
    } else {
      p.name = cleanName(name);
      p.color = safeColor;
    }
    p.connected = true;
    if (!this.hostId || !this.players.get(this.hostId)?.connected) this.hostId = conn.id;
    this.sendLobby();
    if (this.phase === "results" && this.lastResults) this.send(conn, this.lastResults);
  }

  newPlayer(id: string, name: string, color: string): Player {
    return {
      id, name, color,
      connected: true, spectator: false, role: "student",
      x: 800, y: 600, dx: 0, dy: 0, work: false, wallet: 0, busted: false,
      frozenUntil: 0, stunnedUntil: 0, susUntil: 0, dashUntil: 0, disguiseUntil: 0, disguise: null,
      pickReadyAt: 0, accuseReadyAt: 0, q: 0, r: 0, emote: null,
      stats: { claimed: 0, stolen: 0, robbed: 0, falseAcc: 0, busts: 0 },
    };
  }

  lobbyMsg(): ServerMsg {
    const players: LobbyPlayer[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isHost: p.id === this.hostId,
      spectator: p.spectator,
      connected: p.connected,
    }));
    return { t: "lobby", phase: this.phase, room: this.name, hostId: this.hostId, players };
  }

  sendLobby() {
    this.broadcast(JSON.stringify(this.lobbyMsg()));
  }

  send(conn: Connection, msg: ServerMsg) {
    conn.send(JSON.stringify(msg));
  }

  sendTo(id: string, msg: ServerMsg) {
    const conn = this.getConnection(id);
    if (conn) conn.send(JSON.stringify(msg));
  }

  event(e: GameEvent, to?: string) {
    const msg: ServerMsg = { t: "event", e };
    if (to) this.sendTo(to, msg);
    else this.broadcast(JSON.stringify(msg));
  }

  sendYou(p: Player) {
    const teammates =
      p.role === "thief"
        ? [...this.players.values()].filter((o) => o.role === "thief" && o.id !== p.id && !o.spectator).map((o) => o.id)
        : [];
    this.sendTo(p.id, { t: "you", id: p.id, role: p.role, teammates, classTarget: this.classTarget, stealTarget: this.stealTarget });
  }

  // ---------- round ----------

  startRound(conn: Connection) {
    for (const [id, pl] of this.players) if (!pl.connected) this.players.delete(id);
    const roster = [...this.players.values()];
    if (roster.length < C.MIN_PLAYERS) {
      this.send(conn, { t: "error", msg: `Need at least ${C.MIN_PLAYERS} players.` });
      return;
    }
    // shuffle + assign roles
    for (let i = roster.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [roster[i], roster[j]] = [roster[j], roster[i]];
    }
    const thieves = Math.max(1, Math.round(roster.length / C.PLAYERS_PER_THIEF));
    roster.forEach((p, i) => {
      const fresh = this.newPlayer(p.id, p.name, p.color);
      fresh.role = i < thieves ? "thief" : "student";
      [fresh.x, fresh.y] = randomSpawn();
      fresh.q = fresh.role === "student" ? C.SKILLS.dhokla.charges : C.SKILLS.fafda.charges;
      fresh.r = C.SKILLS.gathiya.charges;
      this.players.set(p.id, fresh);
    });

    this.classTarget = (roster.length - thieves) * C.CLASS_PER_STUDENT;
    this.stealTarget = thieves * C.STEAL_PER_THIEF;
    this.stations = STATION_POS.map(([x, y], id) => ({ id, x, y, amt: C.STATION_START, flickUntil: 0 }));
    this.traps = [];
    this.crumbs = [];
    this.startAt = Date.now();
    this.qrLeakDone = false;
    this.qrLeakUntil = 0;
    this.chaiUntil = 0;
    this.chaiUsed = false;
    this.lastResults = null;
    this.phase = "playing";

    this.sendLobby();
    for (const p of this.players.values()) this.sendYou(p);
    this.stopLoop();
    this.timer = setInterval(() => this.tick(), 1000 / C.TICK_HZ);
  }

  stopLoop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  active() {
    return [...this.players.values()].filter((p) => !p.spectator && !p.busted);
  }

  tick() {
    const now = Date.now();
    const dt = 1 / C.TICK_HZ;
    const elapsed = now - this.startAt;
    const chai = now < this.chaiUntil;
    const leak = now < this.qrLeakUntil;

    // QR leak event
    if (!this.qrLeakDone && elapsed >= C.QR_LEAK_AT) {
      this.qrLeakDone = true;
      this.qrLeakUntil = now + C.QR_LEAK_MS;
      this.event({ k: "qrleak" });
    }

    const alive = this.active();
    for (const p of alive) {
      const canMove = !chai && now >= p.frozenUntil && now >= p.stunnedUntil;
      if (canMove && (p.dx || p.dy)) {
        const len = Math.hypot(p.dx, p.dy) || 1;
        const speed = C.SPEED * (now < p.dashUntil ? C.DASH_MULT : 1) * dt;
        [p.x, p.y] = moveWithCollision(p.x, p.y, (p.dx / len) * speed, (p.dy / len) * speed);
      }

      if (p.role === "thief") {
        // dhokla traps
        for (let i = this.traps.length - 1; i >= 0; i--) {
          const t = this.traps[i];
          if (dist(p.x, p.y, t.x, t.y) < C.TRAP_RADIUS + C.PLAYER_R) {
            this.traps.splice(i, 1);
            p.stunnedUntil = now + C.TRAP_STUN_MS;
            p.susUntil = now + C.SUS_MS;
            p.disguiseUntil = 0;
            this.event({ k: "trapped", name: p.name, x: Math.round(p.x), y: Math.round(p.y) });
          }
        }
        // gathiya crumbs
        if (now < p.dashUntil) this.crumbs.push({ x: Math.round(p.x), y: Math.round(p.y), until: now + C.CRUMB_MS });
      }

      // claiming / siphoning
      if (p.work && canMove) {
        const st = this.nearestStation(p);
        if (st && st.amt > 0) {
          const rate = (p.role === "student" ? C.CLAIM_RATE : C.SIPHON_RATE) * (leak ? C.QR_LEAK_MULT : 1);
          const take = Math.min(st.amt, rate * dt);
          st.amt -= take;
          p.wallet += take;
          if (p.role === "student") p.stats.claimed += take;
          else {
            p.stats.stolen += take;
            if (Math.random() < C.SIPHON_FLICKER_CHANCE) st.flickUntil = now + 350;
          }
        }
      }
    }

    for (const st of this.stations) st.amt = Math.min(C.STATION_CAPACITY, st.amt + C.STATION_REGEN * dt);
    this.crumbs = this.crumbs.filter((c) => c.until > now).slice(-300);

    const { classTotal, stolenTotal } = this.totals();

    // win checks
    const thievesLeft = alive.filter((p) => p.role === "thief").length;
    if (classTotal >= this.classTarget) return this.endRound("student", "The class claimed all the credits! 🎓");
    if (stolenTotal >= this.stealTarget) return this.endRound("thief", "The thieves walked off with the credits! 🥷");
    if (thievesLeft === 0) return this.endRound("student", "Every thief got kicked by Jensen! 🦵");
    if (alive.filter((p) => p.role === "student").length === 0)
      return this.endRound("thief", "No students left. Thieves own the classroom.");
    if (elapsed >= C.ROUND_MS) {
      const cs = classTotal / this.classTarget;
      const ts = stolenTotal / this.stealTarget;
      return ts > cs
        ? this.endRound("thief", "Time's up — the thieves were ahead! ⏰")
        : this.endRound("student", "Time's up — the class held on! ⏰");
    }

    this.broadcastState(now, classTotal, stolenTotal);
  }

  totals() {
    let classTotal = 0;
    let stolenTotal = 0;
    for (const p of this.players.values()) {
      if (p.spectator) continue;
      if (p.role === "student") classTotal += p.wallet;
      else stolenTotal += p.wallet;
    }
    return { classTotal: Math.floor(classTotal), stolenTotal: Math.floor(stolenTotal) };
  }

  nearestStation(p: Player) {
    let best: Station | null = null;
    let bd: number = C.STATION_RANGE;
    for (const s of this.stations) {
      const d = dist(p.x, p.y, s.x, s.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  nearestPlayer(p: Player, range: number, filter: (o: Player) => boolean) {
    let best: Player | null = null;
    let bd = range;
    for (const o of this.active()) {
      if (o.id === p.id || !filter(o)) continue;
      const d = dist(p.x, p.y, o.x, o.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  handleAction(p: Player, conn: Connection, a: ActionKey) {
    const now = Date.now();
    if (p.spectator || p.busted) return;
    const helpless = now < p.frozenUntil || now < p.stunnedUntil || now < this.chaiUntil;

    switch (a) {
      case "accuse": {
        if (helpless || now < p.accuseReadyAt) return;
        const target = this.nearestPlayer(p, C.ACCUSE_RANGE, () => true);
        if (!target) return this.event({ k: "nobody" }, p.id);
        p.accuseReadyAt = now + C.ACCUSE_CD;
        if (target.role === "thief") {
          target.busted = true;
          const confiscated = target.wallet * C.BUST_CONFISCATE_PCT;
          target.wallet -= confiscated;
          p.wallet += confiscated + C.BUST_BONUS;
          p.stats.busts++;
          this.event({
            k: "busted",
            thief: { id: target.id, name: target.name, color: target.color, x: Math.round(target.x), y: Math.round(target.y) },
            by: p.name,
          });
        } else {
          p.frozenUntil = now + C.FALSE_FREEZE_MS;
          p.stats.falseAcc++;
          this.event({ k: "false", accuser: p.name, accuserId: p.id, target: target.name });
        }
        return;
      }
      case "pick": {
        if (p.role !== "thief" || helpless || now < p.pickReadyAt) return;
        const victim = this.nearestPlayer(p, C.PICKPOCKET_RANGE, (o) => o.role === "student");
        if (!victim) return this.event({ k: "nobody" }, p.id);
        p.pickReadyAt = now + C.PICKPOCKET_CD;
        const amount = Math.floor(Math.min(victim.wallet * C.PICKPOCKET_PCT, C.PICKPOCKET_MAX));
        victim.wallet -= amount;
        victim.stats.robbed += amount;
        p.wallet += amount;
        p.stats.stolen += amount;
        this.event({ k: "robbed", amount }, victim.id);
        this.event({ k: "pickok", amount, victim: victim.name }, p.id);
        this.event({ k: "pickpocket" });
        return;
      }
      case "q": {
        if (helpless || p.q <= 0) return;
        p.q--;
        if (p.role === "student") {
          this.traps.push({ id: ++this.trapSeq, x: Math.round(p.x), y: Math.round(p.y) });
          if (this.traps.length > 30) this.traps.shift();
          this.event({ k: "trapset" }, p.id);
        } else {
          const students = this.active().filter((o) => o.role === "student");
          const pick = students[Math.floor(Math.random() * students.length)];
          if (pick) {
            p.disguise = { name: pick.name, color: pick.color };
            p.disguiseUntil = now + C.DISGUISE_MS;
          }
          this.event({ k: "disguise" }, p.id);
        }
        return;
      }
      case "r": {
        if (helpless || p.r <= 0) return;
        p.r--;
        p.dashUntil = now + C.DASH_MS;
        this.event({ k: "dash", id: p.id });
        return;
      }
      case "c": {
        if (p.role !== "student" || this.chaiUsed || helpless) return;
        this.chaiUsed = true;
        this.chaiUntil = now + C.CHAI_MS;
        this.event({ k: "chai", by: p.name });
        return;
      }
    }
    void conn;
  }

  broadcastState(now: number, classTotal: number, stolenTotal: number) {
    const alive = this.active();
    const timeLeft = Math.max(0, C.ROUND_MS - (now - this.startAt));
    const stations = this.stations.map((s) => ({
      id: s.id,
      x: s.x,
      y: s.y,
      amt: Math.floor(s.amt),
      flick: now < s.flickUntil,
    }));
    const crumbs = this.crumbs.map((c) => [c.x, c.y] as [number, number]);

    for (const conn of this.getConnections()) {
      const viewer = this.players.get(conn.id);
      const viewerThief = !!viewer && !viewer.spectator && viewer.role === "thief";
      const seeAll = !viewer || viewer.spectator || viewer.busted;

      const players: PubPlayer[] = alive.map((p) => {
        let f = 0;
        if (now < p.frozenUntil || now < this.chaiUntil) f |= F.FROZEN;
        if (now < p.stunnedUntil) f |= F.STUNNED;
        if (now < p.susUntil) f |= F.SUS;
        if (now < p.dashUntil) f |= F.DASH;
        if (p.work && this.nearestStation(p)) f |= F.WORKING;
        if (viewerThief && p.role === "thief") f |= F.TEAMMATE;
        if (viewer && p.id === viewer.id) f |= F.ME;
        const disguised = now < p.disguiseUntil && p.disguise && !viewerThief && !seeAll;
        return {
          id: p.id,
          name: disguised ? p.disguise!.name : p.name,
          color: disguised ? p.disguise!.color : p.color,
          x: Math.round(p.x),
          y: Math.round(p.y),
          f,
          e: p.emote && p.emote.until > now ? p.emote.e : undefined,
        };
      });

      const inRound = viewer && !viewer.spectator;
      const snap: Snapshot = {
        t: "state",
        players,
        stations,
        traps: viewerThief && !viewer!.busted ? [] : this.traps,
        crumbs,
        classTotal,
        stolenTotal,
        classTarget: this.classTarget,
        stealTarget: this.stealTarget,
        timeLeft,
        qrLeakMs: Math.max(0, this.qrLeakUntil - now),
        chaiMs: Math.max(0, this.chaiUntil - now),
        me: inRound
          ? {
              wallet: Math.floor(viewer!.wallet),
              busted: viewer!.busted,
              spectator: false,
              pickIn: Math.max(0, viewer!.pickReadyAt - now),
              accuseIn: Math.max(0, viewer!.accuseReadyAt - now),
              q: viewer!.q,
              r: viewer!.r,
              chai: !this.chaiUsed,
              frozenMs: Math.max(0, viewer!.frozenUntil - now, this.chaiUntil - now),
              stunnedMs: Math.max(0, viewer!.stunnedUntil - now),
              dashMs: Math.max(0, viewer!.dashUntil - now),
              disguiseMs: Math.max(0, viewer!.disguiseUntil - now),
            }
          : null,
      };
      conn.send(JSON.stringify(snap));
    }
  }

  endRound(winner: Role, reason: string) {
    this.stopLoop();
    const { classTotal, stolenTotal } = this.totals();
    const inRound = [...this.players.values()].filter((p) => !p.spectator);

    const award = (emoji: string, title: string, pick: (p: Player) => number, fmt: (v: number) => string, pool = inRound) => {
      let best: Player | null = null;
      for (const p of pool) if (pick(p) > 0 && (!best || pick(p) > pick(best))) best = p;
      return best ? { emoji, title, name: best.name, color: best.color, value: fmt(pick(best)) } : null;
    };
    const awards = [
      award("🥷", "Biggest Credit Goblin", (p) => (p.role === "thief" ? p.stats.stolen : 0), (v) => `${Math.floor(v)} credits stolen`),
      award("🕵️", "Detective Claude", (p) => p.stats.busts, (v) => `${v} thie${v === 1 ? "f" : "ves"} busted`),
      award("🤡", "Most Paranoid", (p) => p.stats.falseAcc, (v) => `${v} false alarm${v === 1 ? "" : "s"}`),
      award("💸", "Generous Donor", (p) => p.stats.robbed, (v) => `got robbed of ${Math.floor(v)}`),
      award("💻", "Credit Farmer", (p) => (p.role === "student" ? p.stats.claimed : 0), (v) => `${Math.floor(v)} claimed`),
    ].filter(Boolean) as Award[];

    this.phase = "results";
    this.lastResults = {
      t: "results",
      winner,
      reason,
      classTotal,
      stolenTotal,
      classTarget: this.classTarget,
      stealTarget: this.stealTarget,
      roles: inRound.map((p) => ({ id: p.id, name: p.name, color: p.color, role: p.role, busted: p.busted })),
      awards,
    };
    this.broadcast(JSON.stringify(this.lastResults));
    for (const p of this.players.values()) p.spectator = false;
    this.sendLobby();
  }
}

// Worker entry: routes /parties/main/<room> to the GameRoom Durable Object for that room.
export default {
  async fetch(request: Request, env: Env) {
    return (await routePartykitRequest(request, env)) || new Response("Claudencaught game server 🥷", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
