# Audio drop-in
Any file missing here falls back to the built-in synth.

- `bgm-lobby.mp3`, `bgm-game.mp3` — looping music (game track speeds up in the last 30s)
- `sfx-<name>.mp3` for: click, claim, coin, steal, robbed, falseAlarm, kick, caught, whoosh, trap, dash, chai, qrleak, win, lose, start, tick
- `voice/*.mp3` — Gujarati voice lines; reference them from `src/content/lines.ts` via `audio: "voice/your-file.mp3"`
