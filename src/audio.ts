// Audio: uses mp3s from public/audio/ when present, otherwise falls back to a
// built-in synth (garba-ish 6/8 groove + chiptune SFX) so the game always has sound.

export type Sfx =
  | "click" | "claim" | "coin" | "steal" | "robbed" | "falseAlarm" | "kick" | "caught"
  | "whoosh" | "trap" | "dash" | "chai" | "qrleak" | "win" | "lose" | "start" | "tick";

const SFX_FILES: Sfx[] = [
  "click", "claim", "coin", "steal", "robbed", "falseAlarm", "kick", "caught",
  "whoosh", "trap", "dash", "chai", "qrleak", "win", "lose", "start", "tick",
];

async function exists(url: string, typePrefix: string) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok && (r.headers.get("content-type") ?? "").startsWith(typePrefix);
  } catch {
    return false;
  }
}

class AudioMgr {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  muted = localStorage.getItem("cc-muted") === "1";
  files: Partial<Record<string, string>> = {};
  musicMode: "off" | "lobby" | "game" = "off";
  intense = false;
  buffers: Partial<Record<"game" | "lobby", AudioBuffer>> = {};
  musicSrc: AudioBufferSourceNode | null = null;
  private step = 0;
  private nextTime = 0;
  private schedTimer: number | null = null;

  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.4;
    this.musicBus.connect(this.master);
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.7;
    this.sfxBus.connect(this.master);

    const checks = [
      ...SFX_FILES.map(async (n) => {
        const u = `/audio/sfx-${n}.mp3`;
        if (await exists(u, "audio")) this.files[n] = u;
      }),
      this.loadMusic("game"),
      this.loadMusic("lobby"),
    ];
    await Promise.all(checks);
    if (this.musicMode !== "off") this.music(this.musicMode, true);
  }

  /** bgm-<mode>.wav (preferred: loops gaplessly) or .mp3, decoded into a buffer. */
  private async loadMusic(mode: "game" | "lobby") {
    for (const ext of ["wav", "mp3"]) {
      const url = `/audio/bgm-${mode}.${ext}`;
      if (!(await exists(url, "audio"))) continue;
      try {
        const data = await (await fetch(url)).arrayBuffer();
        this.buffers[mode] = await this.ctx!.decodeAudioData(data);
        return;
      } catch {
        /* try next */
      }
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem("cc-muted", this.muted ? "1" : "0");
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }

  // ---------- music ----------

  music(mode: "off" | "lobby" | "game", force = false) {
    if (mode === this.musicMode && !force) return;
    this.musicMode = mode;
    this.intense = false;
    this.stopMusic();
    if (!this.ctx || mode === "off") return;

    const buf = this.buffers[mode] ?? (mode === "lobby" ? this.buffers.game : undefined);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = mode === "game" ? 1.0 : 0.75;
      src.connect(g).connect(this.musicBus);
      src.start();
      this.musicSrc = src;
      return;
    }
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.schedTimer = window.setInterval(() => this.schedule(), 25);
  }

  setIntense(on: boolean) {
    if (on === this.intense) return;
    this.intense = on;
    // last 30s: the track spools up like a turbo (faster + higher)
    if (this.musicSrc && this.ctx) this.musicSrc.playbackRate.setTargetAtTime(on ? 1.12 : 1, this.ctx.currentTime, 0.6);
  }

  private stopMusic() {
    if (this.schedTimer) clearInterval(this.schedTimer);
    this.schedTimer = null;
    if (this.musicSrc) {
      try {
        this.musicSrc.stop();
      } catch {
        /* already stopped */
      }
      this.musicSrc = null;
    }
  }

  // 6/8 garba-flavoured loop: 12 eighth-note steps per pattern, 4 patterns per phrase
  private schedule() {
    const ctx = this.ctx!;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(this.step, this.nextTime);
      const stepDur = this.musicMode === "lobby" ? 0.19 : this.intense ? 0.125 : 0.155;
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 48;
    }
  }

  private playStep(step: number, t: number) {
    const s = step % 12;
    const bar = Math.floor(step / 12);
    const game = this.musicMode === "game";
    const roots = [146.83, 146.83, 130.81, 110]; // D D C A
    const root = roots[bar];

    // dhol: deep "dha" on 0 & 6, lighter on 3 & 9
    if (s === 0 || s === 6) this.drum(t, 110, 0.5);
    if (s === 3 || s === 9) this.drum(t, 160, 0.28);
    if (game && (s === 5 || s === 11)) this.drum(t, 190, 0.15);
    // tali (clap) on the off-beats
    if (s === 3 || s === 9) this.noise(t, 0.06, 0.18, 2500, this.musicBus);
    // shaker
    if (game || s % 2 === 0) this.noise(t, 0.025, 0.06, 7000, this.musicBus);
    // bass
    if (s === 0 || s === 6 || (game && s === 8)) this.tone(root / 2, 0.22, "triangle", 0.35, t, undefined, this.musicBus);
    // lead melody (D major pentatonic-ish), only in game
    if (game) {
      const mel = [
        [0, 2, -1, 4, -1, 2, 0, -1, 4, 5, 4, -1],
        [7, -1, 5, 4, -1, 2, 4, -1, 2, 0, -1, -1],
        [-1, 0, 2, -1, 4, 5, 7, -1, 5, 4, 2, -1],
        [4, -1, 2, 0, -1, 2, -1, 4, 2, -1, 0, -1],
      ][bar][s];
      if (mel >= 0) {
        const scale = [0, 2, 4, 5, 7, 9, 11, 12];
        const semis = scale[mel % 8] + (mel >= 8 ? 12 : 0);
        this.tone(293.66 * Math.pow(2, semis / 12), 0.13, "square", 0.07, t, undefined, this.musicBus);
      }
    } else if (s === 0) {
      this.tone(root * 2, 0.6, "sine", 0.12, t, undefined, this.musicBus);
      this.tone(root * 3, 0.6, "sine", 0.06, t, undefined, this.musicBus);
    }
  }

  // ---------- sfx ----------

  sfx(name: Sfx) {
    if (!this.ctx || this.muted) return;
    const f = this.files[name];
    if (f) {
      const el = new Audio(f);
      el.volume = 0.8;
      el.play().catch(() => {});
      return;
    }
    const t = this.ctx.currentTime;
    const S = this.sfxBus;
    switch (name) {
      case "click": this.tone(660, 0.05, "square", 0.12, t, 880, S); break;
      case "tick": this.tone(1200, 0.03, "square", 0.08, t, undefined, S); break;
      case "claim": this.tone(880, 0.06, "square", 0.08, t, 1320, S); break;
      case "coin":
        this.tone(988, 0.07, "square", 0.12, t, undefined, S);
        this.tone(1319, 0.16, "square", 0.12, t + 0.07, undefined, S);
        break;
      case "steal": this.tone(700, 0.22, "sawtooth", 0.14, t, 180, S); break;
      case "robbed":
        this.tone(500, 0.4, "sawtooth", 0.18, t, 90, S);
        this.noise(t, 0.2, 0.15, 1500, S);
        break;
      case "falseAlarm": // sad trombone
        [392, 370, 349, 311].forEach((f, i) => this.tone(f, i === 3 ? 0.7 : 0.28, "triangle", 0.25, t + i * 0.3, i === 3 ? 280 : undefined, S));
        break;
      case "whoosh": this.noise(t, 0.35, 0.25, 900, S, 3000); break;
      case "kick":
        this.tone(160, 0.3, "sine", 0.7, t, 40, S);
        this.noise(t, 0.12, 0.5, 1200, S);
        this.tone(1400, 0.5, "sine", 0.06, t + 0.1, 2400, S); // flying-away whistle
        break;
      case "caught":
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.12, "square", 0.15, t + i * 0.09, undefined, S));
        this.tone(1047, 0.5, "square", 0.12, t + 0.36, undefined, S);
        break;
      case "trap":
        this.tone(220, 0.15, "sine", 0.35, t, 620, S);
        this.tone(620, 0.2, "sine", 0.3, t + 0.15, 180, S);
        break;
      case "dash":
        this.tone(300, 0.18, "square", 0.1, t, 900, S);
        this.noise(t, 0.15, 0.1, 4000, S);
        break;
      case "chai":
        this.tone(1047, 1.0, "sine", 0.2, t, undefined, S);
        this.tone(1568, 1.0, "sine", 0.12, t + 0.05, undefined, S);
        break;
      case "qrleak":
        for (let i = 0; i < 6; i++) this.tone(i % 2 ? 660 : 880, 0.18, "square", 0.12, t + i * 0.18, undefined, S);
        break;
      case "start":
        for (let i = 0; i < 10; i++) this.drum(t + i * 0.06, 180, 0.2);
        this.noise(t + 0.6, 0.8, 0.3, 6000, S);
        break;
      case "win":
        [523, 659, 784].forEach((f, i) => this.tone(f, 0.15, "square", 0.15, t + i * 0.12, undefined, S));
        [523, 659, 784, 1047].forEach((f) => this.tone(f, 0.9, "triangle", 0.12, t + 0.4, undefined, S));
        break;
      case "lose":
        [523, 466, 415, 392].forEach((f, i) => this.tone(f, 0.35, "triangle", 0.2, t + i * 0.25, undefined, S));
        break;
    }
  }

  /** Play a voice line file if the line has one. */
  voice(file?: string) {
    if (!file || this.muted) return;
    const el = new Audio(`/audio/${file}`);
    el.volume = 0.9;
    el.play().catch(() => {});
  }

  // ---------- synth primitives ----------

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, t: number, slideTo?: number, out?: AudioNode) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out ?? this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private drum(t: number, freq: number, vol: number) {
    this.tone(freq, 0.18, "sine", vol, t, freq * 0.45, this.musicMode === "off" ? this.sfxBus : this.musicBus);
  }

  private noise(t: number, dur: number, vol: number, freq: number, out: AudioNode, sweepTo?: number) {
    const ctx = this.ctx!;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(freq, t);
    if (sweepTo) filt.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt).connect(g).connect(out);
    src.start(t);
  }
}

export const audio = new AudioMgr();
