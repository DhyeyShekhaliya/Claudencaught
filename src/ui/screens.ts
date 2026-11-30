import QRCode from "qrcode";
import { CONFIG as C } from "../../shared/config";
import type { ServerMsg } from "../../shared/types";
import { audio } from "../audio";
import { pickLine } from "../content/lines";
import { connect, newRoomCode, send } from "../net";
import { bus, store } from "../state";

type LobbyMsg = Extract<ServerMsg, { t: "lobby" }>;
type ResultsMsg = Extract<ServerMsg, { t: "results" }>;

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

let screen: HTMLElement;

function show(html: string, cls = "") {
  screen.className = `screen ${cls}`;
  screen.innerHTML = html;
  screen.hidden = false;
}

function hide() {
  screen.hidden = true;
  screen.innerHTML = "";
}

function joinUrl(room: string) {
  let base = (import.meta.env.VITE_PUBLIC_URL as string | undefined) || location.origin;
  // opened on the laptop as localhost? phones can't reach that — use the laptop's Wi-Fi address
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && __LAN_IP__ !== "localhost") {
    base = `${location.protocol}//${__LAN_IP__}:${location.port}`;
  }
  return `${base}/?room=${room}`;
}

const LOGO = `<h1 class="logo"><span>Claude</span><span class="n">n</span><span>caught</span></h1>`;

// ---------- home ----------

function renderHome(prefillRoom?: string) {
  const savedName = localStorage.getItem("cc-name") ?? "";
  const savedColor = localStorage.getItem("cc-color") ?? C.COLORS[Math.floor(Math.random() * C.COLORS.length)];
  show(
    `
    <div class="card home">
      ${LOGO}
      <p class="tag">Someone floated the Fable credits QR in the group chat.<br/>Now there are <b>thieves</b> in the classroom. 🥷💸</p>
      <label class="lbl">Your name</label>
      <input id="name" maxlength="16" placeholder="e.g. Dhyey" value="${esc(savedName)}" autocomplete="off" />
      <label class="lbl">Your Claude colour</label>
      <div class="colors">${C.COLORS.map((c) => `<button class="sw${c === savedColor ? " on" : ""}" data-c="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div>
      ${
        prefillRoom
          ? `<button class="btn big" id="join">Join room ${esc(prefillRoom)} →</button>
             <button class="link" id="other">or create a new room</button>`
          : `<button class="btn big" id="create">Create room</button>
             <div class="row"><input id="code" maxlength="4" placeholder="CODE" autocomplete="off" /><button class="btn" id="join">Join</button></div>`
      }
      <p class="err" id="err"></p>
    </div>`,
    "home-bg",
  );
  let color = savedColor;
  screen.querySelectorAll<HTMLButtonElement>(".sw").forEach((b) =>
    b.addEventListener("click", () => {
      screen.querySelectorAll(".sw").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      color = b.dataset.c!;
      audio.unlock().then(() => audio.sfx("click"));
    }),
  );
  const go = (room: string) => {
    const name = $<HTMLInputElement>("#name").value.trim();
    if (!name) return ($("#err").textContent = "Pick a name first 🙂");
    if (!/^[A-Z]{4}$/.test(room)) return ($("#err").textContent = "Room codes are 4 letters.");
    localStorage.setItem("cc-name", name);
    localStorage.setItem("cc-color", color);
    audio.unlock().then(() => {
      audio.sfx("click");
      audio.music("lobby");
    });
    history.replaceState(null, "", `?room=${room}`);
    connect(room, name, color);
    renderLobby(null);
  };
  $("#create")?.addEventListener("click", () => go(newRoomCode()));
  $("#join")?.addEventListener("click", () => go(prefillRoom ?? $<HTMLInputElement>("#code").value.trim().toUpperCase()));
  $("#other")?.addEventListener("click", () => {
    history.replaceState(null, "", "/");
    renderHome();
  });
  $<HTMLInputElement>("#code")?.addEventListener("keydown", (e) => e.key === "Enter" && $("#join").click());
}

// ---------- lobby ----------

async function renderLobby(msg: LobbyMsg | null) {
  const room = store.room;
  const isHost = !!msg && msg.hostId === store.myId;
  const players = msg?.players ?? [];
  const connected = players.filter((p) => p.connected);
  const canStart = connected.length >= C.MIN_PLAYERS;

  if (!$(".lobby", screen)) {
    show(
      `
      <div class="lobby">
        <div class="card qr-card">
          ${LOGO}
          <p class="tag small">Scan to join — yes, we're floating the QR on purpose this time 😏</p>
          <img id="qr" alt="Join QR" />
          <div class="code">${esc(room)}</div>
          <button class="link" id="copy">copy link</button>
        </div>
        <div class="card players-card">
          <h2>In the classroom <span id="count"></span></h2>
          <ul id="plist"></ul>
          <div id="hostArea"></div>
        </div>
        <div class="card how">
          <h2>How to play</h2>
          <div class="how-grid">
            <div><b>🎓 Students</b><br/>Hold <kbd>E</kbd> at a laptop to claim Fable credits for the class. Fill the class pool to win.</div>
            <div><b>🥷 Thieves</b><br/>Siphon laptops (looks like claiming!) and pickpocket with <kbd>F</kbd>. Steal enough and you win.</div>
            <div><b>🚨 Accuse</b><br/><kbd>Space</kbd> on the closest player. Thief → Jensen kicks them out. Innocent → <i>you</i> freeze 🤡</div>
            <div><b>🥨 Snacks</b><br/><kbd>Q</kbd> Dhokla MCP trap / Fafda disguise · <kbd>R</kbd> Gathiya dash · <kbd>C</kbd> Chai break</div>
          </div>
          <p class="hint">Watch for laptops flashing <span class="red">red</span> — someone's siphoning. Emotes: <kbd>1</kbd>–<kbd>4</kbd></p>
        </div>
      </div>`,
      "lobby-bg",
    );
    const url = joinUrl(room);
    $<HTMLImageElement>("#qr").src = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#1f1e1d", light: "#ffffff" } });
    $("#copy").addEventListener("click", () => {
      navigator.clipboard?.writeText(url);
      $("#copy").textContent = "copied ✓";
    });
  }

  $("#count").textContent = `${connected.length}/${C.MAX_PLAYERS}`;
  $("#plist").innerHTML = players
    .map(
      (p) =>
        `<li class="${p.connected ? "" : "off"}"><span class="dot" style="--c:${p.color}"></span>${esc(p.name)}${p.id === store.myId ? " <i>(you)</i>" : ""}${p.isHost ? " 👑" : ""}</li>`,
    )
    .join("");
  $("#hostArea").innerHTML = isHost
    ? `<button class="btn big" id="start" ${canStart ? "" : "disabled"}>Start round 🚀</button>
       <p class="hint">${canStart ? `${Math.max(1, Math.round(connected.length / C.PLAYERS_PER_THIEF))} thief/thieves will be picked secretly.` : `Need at least ${C.MIN_PLAYERS} players.`}</p>`
    : `<p class="hint wait">Waiting for the host to start…</p>`;
  $("#start")?.addEventListener("click", () => {
    audio.sfx("click");
    send({ t: "start" });
  });
}

// ---------- role reveal ----------

function roleReveal(you: { classTarget: number; stealTarget: number }) {
  const thief = store.role === "thief";
  const mates = store.lobby?.players.filter((p) => store.teammates.includes(p.id)).map((p) => esc(p.name)) ?? [];
  const el = document.createElement("div");
  el.className = `reveal ${thief ? "thief" : "student"}`;
  el.innerHTML = `
    <div class="reveal-inner">
      <div class="reveal-emoji">${thief ? "🥷" : "🎓"}</div>
      <div class="reveal-sub">You are a</div>
      <div class="reveal-role">${thief ? "THIEF" : "STUDENT"}</div>
      <div class="reveal-goal">${
        thief
          ? `Steal ${you.stealTarget} credits as a crew. Siphon laptops & pickpocket (F). Don't get kicked.${mates.length ? `<br/><b>Your crew:</b> ${mates.join(", ")}` : ""}`
          : `Claim ${you.classTarget} credits for the class (hold E). Catch the thieves (Space).`
      }</div>
    </div>`;
  const hello = pickLine("roundStart");
  el.querySelector(".reveal-inner")!.insertAdjacentHTML("afterbegin", `<div class="reveal-hello">${esc(hello.text)}</div>`);
  document.body.appendChild(el);
  audio.sfx("start");
  setTimeout(() => audio.voice(hello.audio), 350);
  setTimeout(() => el.classList.add("out"), 2800);
  setTimeout(() => el.remove(), 3300);
}

// ---------- results ----------

function renderResults(r: ResultsMsg) {
  const studentsWon = r.winner === "student";
  const mine = r.roles.find((p) => p.id === store.myId);
  const iWon = mine ? mine.role === r.winner : false;
  audio.music("lobby");
  audio.sfx(iWon ? "win" : "lose");
  const line = pickLine(studentsWon ? "studentsWin" : "thievesWin");
  audio.voice(line.audio);
  const isHost = store.lobby?.hostId === store.myId;

  show(
    `
    <div class="card results ${studentsWon ? "sw-win" : "th-win"}">
      <div class="res-emoji">${studentsWon ? "🎓🎉" : "🥷💸"}</div>
      <h1>${studentsWon ? "STUDENTS WIN" : "THIEVES WIN"}</h1>
      <p class="reason">${esc(r.reason)}</p>
      <p class="guj">“${esc(line.text)}”</p>
      ${mine ? `<p class="you-result">${iWon ? "You won! 🏆" : "You lost 😭"}</p>` : ""}
      <div class="totals"><span>🎓 Class: <b>${r.classTotal}</b>/${r.classTarget}</span><span>🥷 Stolen: <b>${r.stolenTotal}</b>/${r.stealTarget}</span></div>
      <h2>Awards</h2>
      <div class="awards">${
        r.awards.length
          ? r.awards
              .map((a) => `<div class="award"><div class="a-emoji">${a.emoji}</div><div><div class="a-title">${esc(a.title)}</div><div class="a-name"><span class="dot" style="--c:${a.color}"></span>${esc(a.name)} · ${esc(a.value)}</div></div></div>`)
              .join("")
          : `<p class="hint">Nobody did anything award-worthy 😴</p>`
      }</div>
      <h2>Who was who</h2>
      <ul class="roles">${r.roles
        .map((p) => `<li class="${p.role}"><span class="dot" style="--c:${p.color}"></span>${esc(p.name)} — ${p.role === "thief" ? `🥷 thief${p.busted ? " (kicked 🦵)" : ""}` : "🎓 student"}</li>`)
        .join("")}</ul>
      ${
        isHost
          ? `<div class="row center"><button class="btn big" id="again">Play again 🔁</button><button class="btn ghost" id="toLobby">Back to lobby</button></div>`
          : `<p class="hint wait">Waiting for the host to start another round…</p>`
      }
    </div>`,
    "results-bg",
  );
  $("#again")?.addEventListener("click", () => send({ t: "start" }));
  $("#toLobby")?.addEventListener("click", () => send({ t: "toLobby" }));
}

// ---------- wiring ----------

export function initScreens() {
  screen = document.createElement("div");
  screen.className = "screen";
  $("#ui").appendChild(screen);

  const params = new URLSearchParams(location.search);
  const room = params.get("room")?.toUpperCase();
  renderHome(room && /^[A-Z]{4}$/.test(room) ? room : undefined);

  bus.on("lobby", (msg: LobbyMsg) => {
    if (msg.phase === "lobby") renderLobby(msg);
    if (msg.phase === "playing") {
      const me = msg.players.find((p) => p.id === store.myId);
      if (me?.spectator) hide();
    }
  });
  bus.on("you", (you: { classTarget: number; stealTarget: number }) => {
    hide();
    roleReveal(you);
    audio.music("game");
  });
  bus.on("results", (r: ResultsMsg) => renderResults(r));
  bus.on("error", (m: string) => {
    const e = $("#err") ?? $(".hint", screen);
    if (e) e.textContent = m;
    else alertToast(m);
  });
}

function alertToast(m: string) {
  bus.emit("toast", { text: m });
}
