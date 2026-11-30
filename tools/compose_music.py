"""Original chiptune soundtrack for Claudencaught (style reference: a retro pixel-art
"turbo whistle" explainer — driving four-on-the-floor kick, square-wave arpeggios,
pulse bass and a rising turbo-whistle sweep). Renders seamless loops to public/audio/.

Run: python3 tools/compose_music.py
"""
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter

SR = 32000
BPM = 150
STEP = 60 / BPM / 4  # one 16th note = 0.1 s
OUT = Path(__file__).resolve().parent.parent / "public" / "audio"
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def hz(m: float) -> float:
    return 440.0 * 2 ** ((m - 69) / 12)


def env(n: int, attack=0.004, decay=0.25, sustain=0.0) -> np.ndarray:
    t = np.arange(n) / SR
    a = np.minimum(1, t / attack)
    d = sustain + (1 - sustain) * np.exp(-t / decay)
    e = a * d
    rel = min(n, int(0.01 * SR))
    e[-rel:] *= np.linspace(1, 0, rel)
    return e


def pulse(freq, dur, duty=0.5, vib=0.0, vib_rate=6.0) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = freq * (1 + vib * np.sin(2 * np.pi * vib_rate * t) * np.minimum(1, t / 0.15))
    ph = np.cumsum(f) / SR
    return np.where((ph % 1) < duty, 1.0, -1.0)


def tri(freq, dur) -> np.ndarray:
    t = np.arange(int(dur * SR)) / SR
    return 2 * np.abs(2 * ((t * freq) % 1) - 1) - 1


def noise(dur) -> np.ndarray:
    return rng.uniform(-1, 1, int(dur * SR))


def bandpass(x, lo, hi):
    b, a = butter(2, [lo / (SR / 2), hi / (SR / 2)], btype="band")
    return lfilter(b, a, x)


def highpass(x, f):
    b, a = butter(2, f / (SR / 2), btype="high")
    return lfilter(b, a, x)


def kick():
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    f = 45 + 125 * np.exp(-t / 0.035)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.11)
    click = noise(0.006) * 0.4
    body[: len(click)] += click
    return body


def snare():
    n = noise(0.18)
    s = bandpass(n, 1200, 6000) * env(len(n), decay=0.06)
    s += tri(190, 0.18) * env(int(0.18 * SR), decay=0.04) * 0.6
    return s


def hat(open_=False):
    d = 0.12 if open_ else 0.035
    n = highpass(noise(d), 7000)
    return n * env(len(n), decay=d / 2.5)


class Track:
    def __init__(self, bars: int):
        self.n = int(bars * 16 * STEP * SR)
        self.bus = {k: np.zeros(self.n) for k in ["drums", "bass", "arp", "lead", "fx"]}

    def add(self, bus: str, sig: np.ndarray, step: float, gain: float):
        i = int(round(step * STEP * SR))
        # wrap around so the loop tail feeds the loop head (seamless)
        end = i + len(sig)
        if end <= self.n:
            self.bus[bus][i:end] += sig * gain
        else:
            cut = self.n - i
            self.bus[bus][i:] += sig[:cut] * gain
            self.bus[bus][: end - self.n] += sig[cut:] * gain

    def echo(self, bus: str, steps: float, fb: float, mix: float):
        d = int(steps * STEP * SR)
        x = self.bus[bus]
        y = x.copy()
        tap = x.copy()
        for _ in range(4):
            tap = np.roll(tap, d) * fb
            y += tap * mix / fb
        self.bus[bus] = y

    def mix(self, gains: dict) -> np.ndarray:
        out = sum(self.bus[k] * g for k, g in gains.items())
        out = np.tanh(out * 1.3) / np.tanh(1.3)
        return out / (np.max(np.abs(out)) + 1e-9) * 0.89


# chords as MIDI (root, third, fifth) — A harmonic minor flavour
CH = {
    "Am": (57, 60, 64),
    "F": (53, 57, 60),
    "C": (48, 52, 55),
    "G": (55, 59, 62),
    "E": (52, 56, 59),  # G# = the harmonic-minor bite
    "Dm": (50, 53, 57),
}


def bass_bar(tr: Track, bar: int, chord: str, gain=0.5, busy=True):
    root = CH[chord][0] - 12
    for s in range(0, 16, 2):
        m = root + (12 if (s // 2) % 2 else 0) if busy else root
        if not busy and s % 4:
            continue
        sig = pulse(hz(m), STEP * (1.7 if busy else 3.6), duty=0.25) * env(int(STEP * (1.7 if busy else 3.6) * SR), decay=0.18)
        tr.add("bass", sig, bar * 16 + s, gain)


ARP_SHAPE = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3]


def arp_bar(tr: Track, bar: int, chord: str, gain=0.22, every=1, octave=24):
    r, t3, f5 = CH[chord]
    tones = [r, t3, f5, r + 12, t3 + 12]
    for s in range(0, 16, every):
        m = tones[ARP_SHAPE[s]] + octave
        sig = pulse(hz(m), STEP * every * 0.9, duty=0.125) * env(int(STEP * every * 0.9 * SR), decay=0.07)
        tr.add("arp", sig, bar * 16 + s, gain)


def drums_bar(tr: Track, bar: int, fill=False, snares=True, sixteenths=False):
    for b in range(4):
        tr.add("drums", kick(), bar * 16 + b * 4, 0.95)
        if snares and b in (1, 3):
            tr.add("drums", snare(), bar * 16 + b * 4, 0.5)
    for s in range(16):
        if sixteenths or s % 2 == 1:
            tr.add("drums", hat(open_=(s % 4 == 2 and not sixteenths)), bar * 16 + s, 0.16 if s % 2 else 0.1)
    if fill:
        for s in (12, 13, 14, 15):
            tr.add("drums", snare(), bar * 16 + s, 0.35 + 0.08 * (s - 12))


def lead_notes(tr: Track, bar0: int, notes, gain=0.2):
    for bar, phrase in enumerate(notes):
        for st, ln, m in phrase:
            dur = ln * STEP * 0.95
            sig = pulse(hz(m), dur, duty=0.5, vib=0.006) * env(int(dur * SR), decay=0.5, sustain=0.55)
            tr.add("lead", sig, (bar0 + bar) * 16 + st, gain)


def turbo_whistle(tr: Track, start_step: float, steps: int, f0=380, f1=1900, gain=0.22):
    """The signature: a whistle that spools up like a turbo, plus a rising air whoosh."""
    dur = steps * STEP
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (t / dur) ** 1.6
    w = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.25 * np.sin(4 * np.pi * np.cumsum(f) / SR)
    amp = (t / dur) ** 1.2 * (1 - np.clip((t - dur + 0.05) / 0.05, 0, 1))
    tr.add("fx", w * amp, start_step, gain)
    air = bandpass(noise(dur), 800, 5000) * amp * 0.6
    tr.add("fx", air, start_step, gain * 0.6)


MELODY_B = [
    [(0, 3, 76), (3, 3, 74), (6, 2, 72), (8, 4, 71), (12, 4, 72)],
    [(0, 3, 69), (3, 3, 72), (6, 2, 77), (8, 6, 76), (14, 2, 74)],
    [(0, 3, 72), (3, 3, 76), (6, 2, 79), (8, 4, 77), (12, 4, 76)],
    [(0, 6, 74), (6, 2, 71), (8, 4, 67), (12, 4, 71)],
    [(0, 3, 81), (3, 3, 79), (6, 2, 76), (8, 4, 72), (12, 4, 76)],
    [(0, 3, 77), (3, 3, 76), (6, 2, 72), (8, 6, 69), (14, 2, 72)],
    [(0, 4, 74), (4, 4, 71), (8, 4, 79), (12, 4, 74)],
    [(0, 4, 80), (4, 4, 76), (8, 8, 71)],
]


def game_track():
    prog = ["Am", "F", "C", "G", "Am", "F", "G", "E"]
    tr = Track(16)
    for bar in range(16):
        ch = prog[bar % 8]
        b_section = bar >= 8
        bass_bar(tr, bar, ch)
        arp_bar(tr, bar, ch, gain=0.17 if b_section else 0.22)
        drums_bar(tr, bar, fill=bar in (7, 15), snares=bar != 0, sixteenths=b_section)
    lead_notes(tr, 8, MELODY_B)
    turbo_whistle(tr, 14 * 16, 32)  # spools up over the last two bars → loop drop
    turbo_whistle(tr, 6 * 16 + 8, 8, f0=900, f1=1500, gain=0.1)  # small mid-phrase whistle
    tr.echo("arp", 3, 0.35, 0.35)
    tr.echo("lead", 3, 0.3, 0.25)
    return tr.mix({"drums": 0.9, "bass": 0.75, "arp": 0.8, "lead": 0.8, "fx": 0.9})


def lobby_track():
    prog = ["Am", "F", "C", "G", "Dm", "F", "G", "E"]
    tr = Track(8)
    for bar in range(8):
        ch = prog[bar]
        bass_bar(tr, bar, ch, gain=0.4, busy=False)
        arp_bar(tr, bar, ch, gain=0.18, every=2)
        tr.add("drums", kick(), bar * 16, 0.7)
        tr.add("drums", kick(), bar * 16 + 10, 0.45)
        tr.add("drums", snare(), bar * 16 + 8, 0.25)
        for s in range(2, 16, 4):
            tr.add("drums", hat(), bar * 16 + s, 0.1)
        # soft triangle pad on the chord
        for k, m in enumerate(CH[ch]):
            sig = tri(hz(m + 12), 16 * STEP) * env(int(16 * STEP * SR), attack=0.08, decay=1.2, sustain=0.3)
            tr.add("lead", sig, bar * 16, 0.07)
    turbo_whistle(tr, 7 * 16, 16, f0=500, f1=1400, gain=0.12)
    tr.echo("arp", 3, 0.4, 0.4)
    return tr.mix({"drums": 0.8, "bass": 0.7, "arp": 0.9, "lead": 0.9, "fx": 0.8})


for name, fn in [("bgm-game", game_track), ("bgm-lobby", lobby_track)]:
    audio = fn()
    wavfile.write(OUT / f"{name}.wav", SR, (audio * 32767).astype(np.int16))
    print(name, f"{len(audio) / SR:.1f}s")
