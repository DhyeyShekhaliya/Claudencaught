import { CONFIG as C } from "../../shared/config";
import type { GameEvent, Snapshot } from "../../shared/types";
import { audio } from "../audio";
import { pickLine } from "../content/lines";
import { send } from "../net";
import { bus, isTouch, store } from "../state";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

let root: HTMLElement;
let els: Record<string, HTMLElement> = {};

export function initHud() {
  root = document.createElement("div");
  root.className = "hud";
  root.hidden = true;
  root.innerHTML = `
    <div class="top">
      <div class="role-badge" id="role"></div>
      <div class="meters">
        <div class="meter class"><span class="m-label">🎓 Class pool</span><div class="m-bar"><div id="mClass"></div></div><span id="tClass"></span></div>
        <div class="meter stolen"><span class="m-label">🥷 Stolen</span><div class="m-bar"><div id="mStolen"></div></div><span id="tStolen"></span></div>
      </div>
      <div class="timer" id="timer">3:00</div>
      <button class="mute" id="mute" aria-label="mute"></button>
    </div>
    <div class="wallet" id="wallet"></div>
    <div class="banner" id="banner" hidden></div>
    <div class="ticker" id="ticker"></div>
    <div class="toast" id="toast"></div>
    <div class="status" id="status"></div>
    <div class="actions" id="actions">
      <button class="act work" id="aWork"><b>CLAIM</b><small>hold E</small></button>
      <button class="act accuse" id="aAccuse"><b>🚨 ACCUSE</b><small>Space</small><i class="cd"></i></button>
      <button class="act pick" id="aPick"><b>💸 STEAL</b><small>F</small><i class="cd"></i></button>
      <button class="act skill" id="aQ"><b></b><small>Q</small><span class="ch"></span></button>
      <button class="act skill" id="aR"><b>${C.SKILLS.gathiya.emoji} Gathiya</b><small>R</small><span class="ch"></span></button>
      <button class="act skill" id="aC"><b>${C.SKILLS.chai.emoji} Chai</b><small>C</small><span class="ch"></span></button>
      <div class="emotes">${C.EMOTES.map((e, i) => `<button class="emo" data-i="${i}">${e}</button>`).join("")}</div>
    </div>
    <div class="joy" id="joy"><div class="joy-knob" id="knob"></div></div>
  `;
  document.getElementById("ui")!.appendChild(root);
  root.querySelectorAll<HTMLElement>("[id]").forEach((e) => (els[e.id] = e));

  els.mute.textContent = audio.muted ? "🔇" : "🔊";
  els.mute.addEventListener("click", () => (els.mute.textContent = audio.toggleMute() ? "🔇" : "🔊"));

  // action buttons
  const tap = (id: string, action: string) =>
    els[id].addEventListener("pointerdown", (e) => {
      e.preventDefault();
      bus.emit("action", action);
    });
  tap("aAccuse", "accuse");
  tap("aPick", "pick");
  tap("aQ", "q");
  tap("aR", "r");
  tap("aC", "c");
  const work = els.aWork;
  const setWork = (v: boolean) => {
    store.input.workBtn = v;
    work.classList.toggle("down", v);
  };
  work.addEventListener("pointerdown", (e) => (e.preventDefault(), setWork(true)));
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => work.addEventListener(ev, () => setWork(false)));
  root.querySelectorAll<HTMLButtonElement>(".emo").forEach((b) =>
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      send({ t: "emote", i: Number(b.dataset.i) });
    }),
  );

  initJoystick();

  bus.on("phase", (p: string) => {
    root.hidden = p !== "playing";
    if (p === "playing") {
      els.ticker.innerHTML = "";
      els.banner.hidden = true;
    }
  });
  bus.on("you", () => {
    const thief = store.role === "thief";
    els.role.className = `role-badge ${thief ? "thief" : "student"}`;
    els.role.textContent = thief ? "🥷 THIEF" : "🎓 STUDENT";
    root.classList.toggle("is-thief", thief);
    els.aWork.querySelector("b")!.textContent = thief ? "😈 SIPHON" : "💻 CLAIM";
    const q = thief ? C.SKILLS.fafda : C.SKILLS.dhokla;
    els.aQ.querySelector("b")!.textContent = `${q.emoji} ${q.name.split(" ")[0]}`;
    els.aQ.title = q.desc;
  });
  bus.on("state", (s: Snapshot) => update(s));
  bus.on("event", (e: GameEvent) => onEvent(e));
  bus.on("toast", (t: { text: string }) => toast(t.text));
}

function fmtTime(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

let lastSec = -1;
function update(s: Snapshot) {
  const me = s.me;
  els.mClass.style.width = `${Math.min(100, (s.classTotal / C.CLASS_TARGET) * 100)}%`;
  els.mStolen.style.width = `${Math.min(100, (s.stolenTotal / C.STEAL_TARGET) * 100)}%`;
  els.tClass.textContent = `${s.classTotal}/${C.CLASS_TARGET}`;
  els.tStolen.textContent = `${s.stolenTotal}/${C.STEAL_TARGET}`;
  els.timer.textContent = fmtTime(s.timeLeft);
  els.timer.classList.toggle("hurry", s.timeLeft < 30_000);
  const sec = Math.ceil(s.timeLeft / 1000);
  if (sec !== lastSec && sec <= 10 && sec > 0) audio.sfx("tick");
  lastSec = sec;

  if (s.qrLeakMs > 0) {
    els.banner.hidden = false;
    els.banner.innerHTML = `📲 QR LEAKED IN THE GROUP CHAT! <b>${C.QR_LEAK_MULT}× credits</b> · ${Math.ceil(s.qrLeakMs / 1000)}s`;
  } else if (s.chaiMs > 0) {
    els.banner.hidden = false;
    els.banner.innerHTML = `☕ CHAI BREAK — everybody freeze! · ${Math.ceil(s.chaiMs / 1000)}s`;
  } else els.banner.hidden = true;

  if (!me) {
    els.role.className = "role-badge spec";
    els.role.textContent = "👀 SPECTATING";
    els.actions.hidden = true;
    els.joy.hidden = true;
    els.wallet.textContent = "";
    els.status.textContent = "Joined mid-round — you're in next round!";
    return;
  }
  if (me.busted) {
    els.actions.hidden = true;
    els.joy.hidden = true;
    els.status.textContent = "🦵 Jensen kicked you out. Spectating…";
    els.wallet.textContent = "";
    return;
  }
  els.actions.hidden = false;
  els.joy.hidden = !isTouch();
  els.wallet.innerHTML = `💳 <b>${me.wallet}</b> credits`;

  const status: string[] = [];
  if (me.frozenMs > 0 && s.chaiMs <= 0) status.push(`🧊 Frozen ${Math.ceil(me.frozenMs / 1000)}s`);
  if (me.stunnedMs > 0) status.push(`🟨 Stuck in dhokla!`);
  if (me.dashMs > 0) status.push(`🥨 Dashing!`);
  if (me.disguiseMs > 0) status.push(`🥖 Disguised ${Math.ceil(me.disguiseMs / 1000)}s`);
  els.status.textContent = status.join("  ·  ");

  const thief = store.role === "thief";
  cd(els.aAccuse, me.accuseIn, C.ACCUSE_CD);
  els.aPick.hidden = !thief;
  cd(els.aPick, me.pickIn, C.PICKPOCKET_CD);
  els.aQ.querySelector(".ch")!.textContent = `×${me.q}`;
  els.aQ.classList.toggle("empty", me.q <= 0);
  els.aR.querySelector(".ch")!.textContent = `×${me.r}`;
  els.aR.classList.toggle("empty", me.r <= 0);
  els.aC.hidden = thief;
  els.aC.querySelector(".ch")!.textContent = me.chai ? "team ×1" : "used";
  els.aC.classList.toggle("empty", !me.chai);
}

function cd(btn: HTMLElement, left: number, total: number) {
  const i = btn.querySelector<HTMLElement>(".cd")!;
  i.style.height = `${(left / total) * 100}%`;
  btn.classList.toggle("cooling", left > 0);
}

function toast(text: string, kind = "") {
  const t = document.createElement("div");
  t.className = `toast-item ${kind}`;
  t.textContent = text;
  els.toast.appendChild(t);
  setTimeout(() => t.classList.add("out"), 2300);
  setTimeout(() => t.remove(), 2800);
}

function tick(html: string) {
  const t = document.createElement("div");
  t.className = "tick";
  t.innerHTML = html;
  els.ticker.prepend(t);
  while (els.ticker.children.length > 5) els.ticker.lastElementChild!.remove();
  setTimeout(() => t.classList.add("out"), 6000);
  setTimeout(() => t.remove(), 6600);
}

function say(key: string, kind = "") {
  const line = pickLine(key);
  toast(line.text, kind);
  audio.voice(line.audio);
}

function onEvent(e: GameEvent) {
  switch (e.k) {
    case "busted":
      tick(`🦵 <b>${esc(e.thief.name)}</b> was a thief! Busted by <b>${esc(e.by)}</b>`);
      setTimeout(() => say("caught", "big"), 3000);
      break;
    case "false":
      tick(`🤡 <b>${esc(e.accuser)}</b> wrongly accused <b>${esc(e.target)}</b>`);
      if (e.accuserId === store.myId) say("falseAlarm", "bad");
      break;
    case "robbed":
      say("robbed", "bad");
      break;
    case "pickpocket":
      tick(`💸 Someone just got pickpocketed…`);
      break;
    case "pickok":
      toast(`💸 Yoinked ${e.amount} from ${e.victim}`, "good");
      break;
    case "qrleak":
      say("qrLeak", "big");
      tick(`📲 Someone floated the QR! ${C.QR_LEAK_MULT}× credits for ${C.QR_LEAK_MS / 1000}s`);
      break;
    case "chai":
      say("chai");
      tick(`☕ <b>${esc(e.by)}</b> called a chai break`);
      break;
    case "trapped":
      say("trapped", "big");
      tick(`🟨 <b>${esc(e.name)}</b> stepped in a Dhokla MCP trap — SUS!`);
      break;
    case "trapset":
      toast("🟨 Dhokla MCP trap deployed (thieves can't see it)");
      break;
    case "disguise":
      toast("🥖 Fafda disguise on — you look like someone else");
      break;
  }
}

function initJoystick() {
  const joy = els.joy;
  const knob = els.knob;
  let active: number | null = null;
  const R = 50;
  const move = (e: PointerEvent) => {
    const r = joy.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2);
    let y = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(x, y);
    if (len > R) (x = (x / len) * R), (y = (y / len) * R);
    knob.style.transform = `translate(${x}px, ${y}px)`;
    store.input.jx = Math.abs(x) > 8 ? x / R : 0;
    store.input.jy = Math.abs(y) > 8 ? y / R : 0;
  };
  joy.addEventListener("pointerdown", (e) => {
    active = e.pointerId;
    joy.setPointerCapture(e.pointerId);
    move(e);
  });
  joy.addEventListener("pointermove", (e) => e.pointerId === active && move(e));
  const end = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    knob.style.transform = "";
    store.input.jx = store.input.jy = 0;
  };
  joy.addEventListener("pointerup", end);
  joy.addEventListener("pointercancel", end);
}
