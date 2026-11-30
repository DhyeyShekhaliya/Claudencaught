import Phaser from "phaser";
import { CONFIG as C } from "../../shared/config";
import { DESKS, MAP_H, MAP_W, SNACK_TABLE, TEACHER_DESK, WALL, dist, moveWithCollision } from "../../shared/map";
import { F, type GameEvent, type PubPlayer, type Snapshot } from "../../shared/types";
import { audio } from "../audio";
import { send } from "../net";
import { bus, store } from "../state";
import { playKick } from "./kick";

const hex = (c: string) => Phaser.Display.Color.HexStringToColor(c).color;

interface Avatar {
  c: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  glow: Phaser.GameObjects.Ellipse;
  ice: Phaser.GameObjects.Text;
  emote: Phaser.GameObjects.Text;
  tx: number;
  ty: number;
  f: number;
  color: string;
  label: string;
  seen: number;
}

export class World extends Phaser.Scene {
  avatars = new Map<string, Avatar>();
  stationObjs: { img: Phaser.GameObjects.Image; bar: Phaser.GameObjects.Graphics; glow: Phaser.GameObjects.Ellipse }[] = [];
  traps = new Map<number, Phaser.GameObjects.Image>();
  crumbsG!: Phaser.GameObjects.Graphics;
  reticle!: Phaser.GameObjects.Graphics;
  prompt!: Phaser.GameObjects.Text;
  keys!: Record<string, Phaser.Input.Keyboard.Key>;
  me = { x: 0, y: 0, init: false };
  lastSent = { dx: 0, dy: 0, work: false, at: 0 };
  cutscene = false;
  lastWallet = 0;
  pendingGain = 0;
  gainTimer = 0;
  unsubs: (() => void)[] = [];

  constructor() {
    super("World");
  }

  create() {
    this.drawMap();
    this.crumbsG = this.add.graphics().setDepth(2);
    this.reticle = this.add.graphics().setDepth(5000);
    this.prompt = this.add
      .text(0, 0, "", { fontFamily: "Rubik", fontSize: "13px", color: "#fff", backgroundColor: "#1f1e1dcc", padding: { x: 6, y: 3 } })
      .setOrigin(0.5, 1)
      .setDepth(5001)
      .setVisible(false);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, MAP_W, MAP_H);
    cam.setBackgroundColor("#2a2522");
    this.fitCamera();
    this.scale.on("resize", () => this.fitCamera());

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT,E,SPACE,F,Q,R,C,ONE,TWO,THREE,FOUR") as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on("keydown", (ev: KeyboardEvent) => this.onKey(ev));

    this.unsubs.push(
      bus.on("state", (s: Snapshot) => this.onState(s)),
      bus.on("event", (e: GameEvent) => this.onEvent(e)),
      bus.on("phase", () => this.resetRound()),
      bus.on("action", (a: string) => this.doAction(a)),
    );
    this.events.once("shutdown", () => this.unsubs.forEach((u) => u()));
  }

  fitCamera() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const spectating = !store.snap?.me || store.snap.me.busted;
    const portrait = height > width;
    const z = spectating
      ? Math.min(width / MAP_W, height / MAP_H)
      : Phaser.Math.Clamp(portrait ? (height / MAP_H) * 0.95 : Math.min(width / 1250, height / 800), 0.5, 1.3);
    cam.setZoom(z);
    if (spectating) cam.centerOn(MAP_W / 2, MAP_H / 2);
  }

  // ---------- map ----------

  drawMap() {
    if (this.registry.get("realClassroom")) {
      this.add.image(0, 0, "classroom").setOrigin(0).setDisplaySize(MAP_W, MAP_H).setDepth(0);
    } else {
      const g = this.add.graphics().setDepth(0);
      // floor tiles
      for (let y = 0; y < MAP_H; y += 50)
        for (let x = 0; x < MAP_W; x += 50) {
          g.fillStyle(((x + y) / 50) % 2 === 0 ? 0xe9e1d2 : 0xe1d8c7, 1);
          g.fillRect(x, y, 50, 50);
        }
      // walls
      g.fillStyle(0x4b3f36, 1);
      g.fillRect(0, 0, MAP_W, WALL);
      g.fillRect(0, MAP_H - WALL, MAP_W, WALL);
      g.fillRect(0, 0, WALL, MAP_H);
      g.fillRect(MAP_W - WALL, 0, WALL, MAP_H);
      // whiteboard / projector wall
      g.fillStyle(0xfafafa, 1).fillRect(520, 4, 560, 30);
      g.lineStyle(3, 0x9a9a9a).strokeRect(520, 4, 560, 30);
      // door
      g.fillStyle(0x8a5a35, 1).fillRect(MAP_W - WALL, 460, WALL, 90);
      // windows
      g.fillStyle(0x9fd3f0, 1);
      for (const y of [140, 330, 700, 860]) g.fillRect(6, y, 28, 70);
      // desks
      for (const d of DESKS) {
        g.fillStyle(0x000000, 0.12).fillRect(d.x + 4, d.y + 6, d.w, d.h);
        g.fillStyle(0xa87b4f, 1).fillRect(d.x, d.y, d.w, d.h);
        g.fillStyle(0x8b6239, 1).fillRect(d.x, d.y + d.h - 8, d.w, 8);
        g.fillStyle(0x3a3a3a, 1).fillRect(d.x + 18, d.y + 14, 34, 22);
        g.fillStyle(0x3a3a3a, 1).fillRect(d.x + 86, d.y + 14, 34, 22);
      }
      // teacher desk
      const t = TEACHER_DESK;
      g.fillStyle(0x6e4a2b, 1).fillRect(t.x, t.y, t.w, t.h);
      // snack table
      const s = SNACK_TABLE;
      g.fillStyle(0xd6c3a0, 1).fillRect(s.x, s.y, s.w, s.h);
      for (let i = 0; i < 5; i++) {
        g.fillStyle(i % 2 ? 0xf5d547 : 0xe2a33b, 1).fillCircle(s.x + 35, s.y + 25 + i * 42, 14);
      }
      // rug in the aisle
      g.fillStyle(0xd97757, 0.08).fillRoundedRect(690, 250, 220, 640, 20);

      this.add
        .text(800, 19, "CLAUDE BUILD DAY  •  FABLE CREDITS 🎟️", { fontFamily: "'Press Start 2P'", fontSize: "13px", color: "#d97757" })
        .setOrigin(0.5)
        .setDepth(1);
      this.add
        .text(s.x + 35, s.y - 12, "SNACKS", { fontFamily: "'Press Start 2P'", fontSize: "9px", color: "#4b3f36" })
        .setOrigin(0.5)
        .setDepth(1);
    }
  }

  ensureStations(s: Snapshot) {
    if (this.stationObjs.length) return;
    for (const st of s.stations) {
      const glow = this.add.ellipse(st.x, st.y + 4, 120, 70, 0xd97757, 0.18).setDepth(3);
      const img = this.add.image(st.x, st.y, "station").setDepth(st.y);
      if (img.width > 80) img.setDisplaySize(56, 36);
      const bar = this.add.graphics().setDepth(4000);
      this.add
        .text(st.x, st.y + 28, "FABLE CREDITS", { fontFamily: "'Press Start 2P'", fontSize: "7px", color: "#4b3f36" })
        .setOrigin(0.5)
        .setDepth(3);
      this.stationObjs.push({ img, bar, glow });
    }
  }

  // ---------- avatars ----------

  avatarFor(p: PubPlayer): Avatar {
    let a = this.avatars.get(p.id);
    if (a) return a;
    const glow = this.add.ellipse(0, 6, 54, 30, 0xffd400, 0).setStrokeStyle(0);
    const body = this.add.image(0, 0, "avatar");
    if (body.width > 64) body.setDisplaySize(54, 54 * (body.height / body.width));
    else body.setScale(1.3);
    const name = this.add
      .text(0, -34, p.name, { fontFamily: "Rubik", fontStyle: "600", fontSize: "12px", color: "#1f1e1d", stroke: "#ffffff", strokeThickness: 3 })
      .setOrigin(0.5, 1);
    const ice = this.add.text(0, 0, "🧊", { fontSize: "34px" }).setOrigin(0.5).setAlpha(0);
    const emote = this.add.text(0, -48, "", { fontSize: "26px" }).setOrigin(0.5, 1);
    const c = this.add.container(p.x, p.y, [glow, body, ice, name, emote]);
    a = { c, body, name, glow, ice, emote, tx: p.x, ty: p.y, f: 0, color: "", label: "", seen: 0 };
    this.avatars.set(p.id, a);
    return a;
  }

  onState(s: Snapshot) {
    this.ensureStations(s);
    const now = this.time.now;

    // players
    for (const p of s.players) {
      const a = this.avatarFor(p);
      a.seen = now;
      a.tx = p.x;
      a.ty = p.y;
      a.f = p.f;
      if (a.color !== p.color) {
        a.color = p.color;
        a.body.setTint(hex(p.color));
      }
      const isMe = (p.f & F.ME) !== 0;
      const label = isMe ? `${p.name} (you)` : p.name;
      if (a.label !== label) {
        a.label = label;
        a.name.setText(label);
      }
      a.name.setColor(p.f & F.TEAMMATE ? "#c2311a" : isMe ? "#b4532f" : "#1f1e1d");
      a.emote.setText(p.e ?? "");
      if (isMe && !this.me.init) {
        this.me = { x: p.x, y: p.y, init: true };
        a.c.setPosition(p.x, p.y);
        this.cameras.main.startFollow(a.c, true, 0.12, 0.12);
        this.fitCamera();
      }
      if (isMe) {
        const err = dist(this.me.x, this.me.y, p.x, p.y);
        const moving = this.inputVec().len > 0;
        if (err > 90) this.me = { x: p.x, y: p.y, init: true };
        else if (!moving || err > 40) {
          this.me.x += (p.x - this.me.x) * 0.25;
          this.me.y += (p.y - this.me.y) * 0.25;
        }
      }
    }
    for (const [id, a] of this.avatars) {
      if (a.seen !== now) {
        a.c.destroy();
        this.avatars.delete(id);
        if (id === store.myId) {
          this.me.init = false;
          this.cameras.main.stopFollow();
          this.fitCamera();
        }
      }
    }

    // stations
    s.stations.forEach((st, i) => {
      const o = this.stationObjs[i];
      if (!o) return;
      const pct = st.amt / C.STATION_CAPACITY;
      o.bar.clear();
      o.bar.fillStyle(0x1f1e1d, 0.7).fillRect(st.x - 28, st.y - 34, 56, 7);
      o.bar.fillStyle(st.flick ? 0xff3b30 : 0x6bbf59, 1).fillRect(st.x - 27, st.y - 33, 54 * pct, 5);
      o.img.setTint(st.flick ? 0xff5a4f : 0xffffff);
      o.glow.setFillStyle(s.qrLeakMs > 0 ? 0xffd400 : st.flick ? 0xff3b30 : 0xd97757, s.qrLeakMs > 0 ? 0.45 : 0.18);
    });

    // traps
    const live = new Set(s.traps.map((t) => t.id));
    for (const [id, img] of this.traps) if (!live.has(id)) (img.destroy(), this.traps.delete(id));
    for (const t of s.traps) {
      if (!this.traps.has(t.id)) {
        const img = this.add.image(t.x, t.y + 8, "dhokla").setDepth(5).setAlpha(0.9);
        if (img.width > 64) img.setDisplaySize(36, 24);
        this.tweens.add({ targets: img, scaleY: img.scaleY * 0.85, yoyo: true, repeat: -1, duration: 500 });
        this.traps.set(t.id, img);
      }
    }

    // crumbs
    this.crumbsG.clear();
    this.crumbsG.fillStyle(0xe2a33b, 1);
    for (const [x, y] of s.crumbs) this.crumbsG.fillRect(x - 3 + ((x * 7) % 5), y + 10 + ((y * 3) % 6), 5, 4);

    // wallet gains → floating +N
    const me = s.me;
    if (me) {
      const diff = me.wallet - this.lastWallet;
      if (diff > 0) this.pendingGain += diff;
      this.lastWallet = me.wallet;
      audio.setIntense(s.timeLeft < 30_000);
    }
  }

  resetRound() {
    for (const a of this.avatars.values()) a.c.destroy();
    this.avatars.clear();
    for (const t of this.traps.values()) t.destroy();
    this.traps.clear();
    this.me.init = false;
    this.lastWallet = 0;
    this.pendingGain = 0;
    this.cameras.main.stopFollow();
    this.fitCamera();
  }

  // ---------- input ----------

  inputVec() {
    const k = this.keys;
    let x = 0;
    let y = 0;
    if (k.A.isDown || k.LEFT.isDown) x -= 1;
    if (k.D.isDown || k.RIGHT.isDown) x += 1;
    if (k.W.isDown || k.UP.isDown) y -= 1;
    if (k.S.isDown || k.DOWN.isDown) y += 1;
    x += store.input.jx;
    y += store.input.jy;
    const len = Math.hypot(x, y);
    if (len > 1) (x /= len), (y /= len);
    return { x, y, len: Math.min(1, len) };
  }

  onKey(ev: KeyboardEvent) {
    if (store.phase !== "playing" || (ev.target as HTMLElement)?.tagName === "INPUT") return;
    const map: Record<string, string> = { Space: "accuse", KeyF: "pick", KeyQ: "q", KeyR: "r", KeyC: "c" };
    if (map[ev.code]) this.doAction(map[ev.code]);
    const em = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(ev.code);
    if (em >= 0) send({ t: "emote", i: em });
  }

  doAction(a: string) {
    if (store.phase !== "playing") return;
    send({ t: "act", a: a as "accuse" | "pick" | "q" | "r" | "c" });
  }

  update(_t: number, deltaMs: number) {
    if (store.phase !== "playing") return;
    const dt = Math.min(deltaMs, 100) / 1000;
    const v = this.inputVec();
    const work = this.keys.E.isDown || store.input.workBtn;
    const dx = Math.round(v.x * 100) / 100;
    const dy = Math.round(v.y * 100) / 100;
    const now = performance.now();
    if (dx !== this.lastSent.dx || dy !== this.lastSent.dy || work !== this.lastSent.work || now - this.lastSent.at > 250) {
      send({ t: "input", dx, dy, work });
      this.lastSent = { dx, dy, work, at: now };
    }

    const me = store.snap?.me;
    // predict own movement
    if (this.me.init && me && !me.busted && me.frozenMs <= 0 && me.stunnedMs <= 0 && v.len > 0) {
      const speed = C.SPEED * (me.dashMs > 0 ? C.DASH_MULT : 1) * dt;
      [this.me.x, this.me.y] = moveWithCollision(this.me.x, this.me.y, v.x * speed, v.y * speed);
    }

    // interpolate + animate
    const k = Math.min(1, dt * 12);
    for (const [id, a] of this.avatars) {
      if (id === store.myId && this.me.init) a.c.setPosition(this.me.x, this.me.y);
      else a.c.setPosition(a.c.x + (a.tx - a.c.x) * k, a.c.y + (a.ty - a.c.y) * k);
      a.c.setDepth(a.c.y + 10);
      const moving = Math.abs(a.tx - a.c.x) + Math.abs(a.ty - a.c.y) > 1.5 || (id === store.myId && v.len > 0);
      const t = this.time.now / 1000;
      const stunned = a.f & F.STUNNED;
      a.body.y = stunned ? -Math.abs(Math.sin(t * 14)) * 10 : moving ? -Math.abs(Math.sin(t * 16)) * 3 : 0;
      a.body.angle = moving && !stunned ? Math.sin(t * 16) * 6 : a.f & F.WORKING ? Math.sin(t * 30) * 3 : 0;
      a.glow.setFillStyle(a.f & F.SUS ? 0xffd400 : a.f & F.DASH ? 0xe2a33b : 0x000000, a.f & F.SUS ? 0.55 + Math.sin(t * 10) * 0.2 : a.f & F.DASH ? 0.4 : 0.15);
      a.ice.setAlpha(a.f & F.FROZEN ? 0.85 : 0);
      a.body.setAlpha(a.f & F.FROZEN ? 0.7 : 1);
    }

    this.drawHelpers();

    // floating +credits
    this.gainTimer += deltaMs;
    if (this.gainTimer > 650 && this.pendingGain >= 1) {
      this.floatText(this.me.x, this.me.y - 40, `+${Math.floor(this.pendingGain)}`, store.role === "thief" ? "#ff5a4f" : "#2f9e44");
      if (this.pendingGain > 5) audio.sfx("claim");
      this.pendingGain = 0;
      this.gainTimer = 0;
    }
  }

  /** Station prompt + accuse reticle around the nearest player. */
  drawHelpers() {
    this.reticle.clear();
    this.prompt.setVisible(false);
    const s = store.snap;
    if (!s?.me || s.me.busted || !this.me.init) return;

    const near = s.stations.find((st) => dist(this.me.x, this.me.y, st.x, st.y) < C.STATION_RANGE);
    if (near) {
      const verb = store.role === "thief" ? "siphon 😈" : "claim";
      this.prompt.setText(`Hold E / CLAIM to ${verb}`).setPosition(near.x, near.y - 40).setVisible(true);
    }

    let best: Avatar | null = null;
    let bd: number = C.ACCUSE_RANGE;
    for (const [id, a] of this.avatars) {
      if (id === store.myId) continue;
      const d = dist(this.me.x, this.me.y, a.c.x, a.c.y);
      if (d < bd) (bd = d), (best = a);
    }
    if (best) {
      const t = this.time.now / 300;
      this.reticle.lineStyle(2, 0xff3b30, 0.9);
      const r = 30 + Math.sin(t) * 2;
      this.reticle.strokeCircle(best.c.x, best.c.y, r);
      for (let i = 0; i < 4; i++) {
        const ang = t * 0.5 + (i * Math.PI) / 2;
        this.reticle.lineBetween(best.c.x + Math.cos(ang) * (r - 6), best.c.y + Math.sin(ang) * (r - 6), best.c.x + Math.cos(ang) * (r + 6), best.c.y + Math.sin(ang) * (r + 6));
      }
    }
  }

  floatText(x: number, y: number, text: string, color: string, size = 18) {
    const t = this.add
      .text(x, y, text, { fontFamily: "'Press Start 2P'", fontSize: `${size}px`, color, stroke: "#1f1e1d", strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(6000);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 1100, ease: "Cubic.easeOut", onComplete: () => t.destroy() });
  }

  // ---------- events ----------

  onEvent(e: GameEvent) {
    switch (e.k) {
      case "busted": {
        this.cutscene = true;
        playKick(this, e.thief, e.by, () => {
          this.cutscene = false;
          const a = this.avatars.get(store.myId);
          if (a && this.me.init) this.cameras.main.startFollow(a.c, true, 0.12, 0.12);
          else this.fitCamera();
        });
        break;
      }
      case "false": {
        audio.sfx("falseAlarm");
        const a = this.avatars.get(e.accuserId);
        if (a) this.floatText(a.c.x, a.c.y - 50, "🤡 FALSE ALARM", "#ffd400", 12);
        if (e.accuserId === store.myId) this.cameras.main.shake(300, 0.01);
        break;
      }
      case "robbed":
        audio.sfx("robbed");
        this.cameras.main.shake(500, 0.015);
        this.floatText(this.me.x, this.me.y - 40, `-${e.amount}`, "#ff3b30", 20);
        break;
      case "pickok":
        audio.sfx("steal");
        break;
      case "trapped":
        audio.sfx("trap");
        this.floatText(e.x, e.y - 50, "STUCK IN DHOKLA!", "#f5d547", 11);
        break;
      case "trapset":
        audio.sfx("trap");
        break;
      case "dash":
        audio.sfx("dash");
        break;
      case "disguise":
        audio.sfx("whoosh");
        break;
      case "qrleak":
        audio.sfx("qrleak");
        this.cameras.main.flash(400, 255, 212, 0);
        break;
      case "chai":
        audio.sfx("chai");
        break;
      case "nobody":
        audio.sfx("tick");
        this.floatText(this.me.x, this.me.y - 40, "nobody close", "#ffffff", 9);
        break;
    }
  }
}
