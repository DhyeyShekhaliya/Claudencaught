# Claudencaught 🥷💸

> Someone floated the Fable credits QR in the group chat at Claude Build Day… now there are **thieves** in the classroom.

A 3-minute multiplayer party game for 5–20 people. Everyone joins (scan the QR!) as a Claude Code critter. A few are secretly **Thieves** stealing Fable credits; the **Students** claim credits for the class and try to catch them. Get it right and cartoon-Jensen walks in and **kicks the thief off the map**. Get it wrong and you're frozen with a 🤡.

## How to play
| | |
|---|---|
| Move | WASD / arrows · touch joystick |
| Claim / Siphon | hold **E** at a laptop |
| Accuse closest player | **Space** — thief → kicked 🦵, innocent → *you* freeze 10s |
| Pickpocket (thieves) | **F** |
| Dhokla MCP trap (students) / Fafda disguise (thieves) | **Q** |
| Gathiya Dash (thieves leave crumbs!) | **R** |
| Chai Break — everyone freezes, once per round | **C** |
| Emotes | **1–4** |

Tells: laptops flash **red** when siphoned, Dhokla traps make thieves glow **SUS**, Gathiya crumbs give away dashing thieves. Mid-round the **QR Leak** hits: 3× credits for 15s — pure chaos, perfect cover.

## Run locally
```bash
npm install
npm run dev          # game server (wrangler) on :1999 + Vite on :5173 (also on your LAN IP for phones)
```
Open http://localhost:5173 in a few tabs (each tab = a player). For phones on the same Wi-Fi, open the Network URL Vite prints — the lobby QR points there.

## Host a game from your laptop (no deploy needed)
```bash
npm run host        # builds, then serves the game + game server on one port (5173)
```
Open the **Network** URL it prints (e.g. `http://192.168.x.x:5173`) — or just `localhost:5173`; the lobby QR
automatically points at your laptop's Wi-Fi address. Everyone on the same Wi-Fi scans and plays.
Keep the laptop awake and plugged in.

If the venue Wi-Fi blocks devices from reaching each other (common on guest networks),
use a free tunnel instead — no account needed:
```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:5173    # prints https://<random>.trycloudflare.com
```
Open that `trycloudflare.com` URL on your laptop and create the room there — the QR will use it, and it works from any network (even mobile data).

## Test with bots
```bash
npm run dev   # or: npm run host   # terminal 1
# open http://localhost:5173, create a room, note the 4-letter code (e.g. ABCD)
npm run bots -- ABCD 6            # terminal 2: 6 bots join; you're host → press Start
PARTY_HOST=localhost:5173 npm run bots -- ABCD 6   # same, through the single-port proxy
npm run bots -- TEST 8 --start --loop   # bots-only match that replays forever (watch at /?room=TEST)
```
Bots wander the hall, claim/siphon at laptops, pickpocket, drop dhokla traps, dash, emote and
sometimes accuse (occasionally wrongly). Point them at production with
`PARTY_HOST=claudencaught.<your-subdomain>.workers.dev npm run bots -- ABCD`.

## Deploy (GitHub → Vercel + Cloudflare)
Vercel can't hold WebSockets, so the game server is a Cloudflare Worker + Durable Objects
([PartyServer](https://github.com/cloudflare/partykit/tree/main/packages/partyserver)) — free tier is plenty.
1. `npx wrangler login` (opens the browser once)
2. `npm run deploy:party` → prints your URL, e.g. `https://claudencaught.<your-subdomain>.workers.dev`
3. In Vercel: import the GitHub repo, add env var `VITE_PARTY_HOST=claudencaught.<your-subdomain>.workers.dev` (no `https://`), deploy.

## Assets pipeline
- `tools/process_assets.py` turns `Assets/` (raw art) into game sprites in `public/assets/`: tintable Claude critter (+ `> <` squint face), Jensen sticker with legs, pixelated lobby backdrop.
- `tools/compose_music.py` renders the original chiptune soundtrack (150 BPM, A minor, four-on-the-floor + square arps + turbo-whistle riser) to `public/audio/bgm-*.wav`. Tweak the melody/progression there and re-run.

## Make it yours
- **Art** → `public/assets/` (see `public/assets/README.md`). Missing files fall back to built-in pixel art.
- **Music / SFX / voice lines** → `public/audio/` (see `public/audio/README.md`). Missing files fall back to a built-in synth.
- **Gujarati slang & Jensen one-liners** → `src/content/lines.ts`
- **Balance** (round length, targets, cooldowns, skills) → `shared/config.ts`
- **Classroom layout** (desks, laptops, snack table) → `shared/map.ts`

## Code map
```
party/server.ts      authoritative game server (rooms, roles, 15Hz tick, rules)
shared/              config, message types, map + collision (used by both sides)
src/scenes/World.ts  Phaser world: map, avatars, prediction/interpolation
src/scenes/kick.ts   the Jensen kick cutscene
src/ui/              DOM screens (home, lobby+QR, role reveal, results) and HUD
src/audio.ts         music/SFX (files or synth fallback)
```
