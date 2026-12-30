"""Says lines with Kyutai's Pocket TTS on the processor, then plays the salesman: Praat bends the melody, the tempo and the punch of every phrase.
JSON in: {voice, keep: [abbreviations], lines: [{text, mood}]}; words in CAPITALS are the ones he leans on. Out: for each line a 4-byte length and 24 kHz float samples.
Started per show and gone afterwards, so the writer gets its memory back."""
import json, os, re, struct, sys
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
import numpy as np
import parselmouth
import torch
from parselmouth.praat import call
from pocket_tts import TTSModel

RATE = 24000
# melody: how much bigger the ups and downs get. hz: where his voice sits, so a shout is a shout on every take. climb: extra semitones per phrase. punch: semitones on a stressed word.
# slow: how long a stressed word is held. speed: tempo of the rest. edge: dB of shouting bite.
FEEL = {
    "yo": dict(melody=1.5, hz=185, climb=0, punch=3, slow=2.0, speed=.8, edge=6),
    "shout": dict(melody=1.45, hz=185, climb=1.2, punch=3.5, slow=1.3, speed=1.25, edge=6),
    "yell": dict(melody=1.4, hz=138, climb=.6, punch=3, slow=1.25, speed=1.3, edge=4),
    "normal": dict(melody=1.35, hz=116, climb=.2, punch=2, slow=1.2, speed=1.28, edge=2),
    "whisper": dict(melody=1.2, hz=92, climb=0, punch=1, slow=1.15, speed=1, edge=0),
    "legal": dict(melody=.9, hz=98, climb=0, punch=0, slow=1, speed=1.55, edge=1),
}
BIG = re.compile(r"\b[A-Z][A-Z'-]{2,}\b")


KEEP = set()  # real abbreviations: spelled out, never shouted


def calm(text):
    return re.sub(r"\b[A-Z][A-Z'-]+\b", lambda w: w[0] if w[0] in KEEP else w[0].lower(), text)


def phrases(text):
    """He breathes at every full stop, and at a comma in a long sentence."""
    out = []
    for s in re.findall(r"[^.!?]+[.!?…]*\s*|[.!?…]+\s*", text):
        s = s.strip()
        if not re.search(r"\w", s):
            if out: out[-1] += s
        elif out and len(out[-1].split()) < 2 and len(s.split()) < 4: out[-1] += " " + s
        else: out.append(s)
    return out or [text]


def take(model, voice, text, seed, legal):
    """Now and then the model mumbles on or stops early. Of two tries at a normal length he keeps the liveliest."""
    words, best = max(1, len(text.split())), None
    for go in range(1 if legal else 2):
        torch.manual_seed(seed + 101 * go)
        x = model.generate_audio(voice, text).numpy().astype(np.float64)
        off = abs(np.log(len(x) / RATE / (words * .34 + .45)))
        f = parselmouth.Sound(x, RATE).to_pitch(pitch_floor=75, pitch_ceiling=450).selected_array["frequency"]; f = f[f > 0]
        life = np.std(12 * np.log2(f / np.median(f))) if len(f) > 8 else 0
        score = min(life, 6) - (0 if off < .55 else 20 * off)
        if best is None or score > best[0]: best = (score, x)
    return best[1]


def trim(x):
    loud = np.flatnonzero(np.abs(x) > .015)
    return x[max(0, loud[0] - 1400):loud[-1] + 1500] if len(loud) else x


def act(x, text, feel, climb):
    """Bends one phrase. A stressed word is looked for where it should be: letters before it, letters after it."""
    snd = parselmouth.Sound(x, RATE); T = snd.duration
    m = call(snd, "To Manipulation", .01, 75, 450); tier = call(m, "Extract pitch tier"); n = call(tier, "Get number of points")
    size, hits = max(1, len(text)), [((w.start() / max(1, len(text))) * T, (w.end() / max(1, len(text))) * T) for w in BIG.finditer(text) if w[0] not in KEEP]
    near = lambda t: max([np.exp(-(max(0, a - t, t - b) / .09) ** 2) for a, b in hits] or [0])
    if n > 3:
        pts = [(call(tier, "Get time from index", i), call(tier, "Get value at index", i)) for i in range(1, n + 1)]; mid = np.median([v for _, v in pts])
        up = float(np.clip(12 * np.log2(feel["hz"] / mid), -4, 10))
        call(tier, "Remove points between", 0, T)
        for t, v in pts:
            st = 12 * np.log2(v / mid); st = np.clip(st, -9, 9) * feel["melody"] + up + climb + feel["punch"] * near(t)
            call(tier, "Add point", t, float(np.clip(mid * 2 ** (st / 12), 72, 520)))
        call([m, tier], "Replace pitch tier")
    dur = call("Create DurationTier", "d", 0, T)
    for t in np.arange(0, T, .03): call(dur, "Add point", float(t), float((1 + (feel["slow"] - 1) * near(t)) / feel["speed"]))
    call([m, dur], "Replace duration tier")
    y = call(m, "Get resynthesis (overlap-add)").values[0]
    warp = np.interp(np.linspace(0, 1, len(y)), np.linspace(0, 1, 200), [near(t) for t in np.linspace(0, T, 200)])
    return y * (1 + .5 * warp) if feel["punch"] else y


def edge(x, db):
    """A raised voice is brighter, not only louder."""
    if not db: return x
    f = np.fft.rfft(x); hz = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(f * 10 ** (db / 20 * np.clip(np.log2(np.maximum(hz, 1) / 900), -.5, 1.4) / 1.4), len(x))


def breathy(x):
    """A stage whisper: the same mouth, but air instead of a voice."""
    n, hop = 512, 128; win = np.hanning(n); x = np.concatenate([np.zeros(n), x, np.zeros(n)]); out = np.zeros(len(x)); rng = np.random.default_rng(3)
    for i in range(0, len(x) - n, hop):
        f = np.fft.rfft(x[i:i + n] * win); mag = np.convolve(np.abs(f), np.ones(7) / 7, "same"); mag[:6] *= .15
        out[i:i + n] += np.fft.irfft(mag * np.exp(2j * np.pi * rng.random(len(f))), n) * win
    out *= np.sqrt((x ** 2).mean() / ((out ** 2).mean() + 1e-9)); return (.8 * out + .3 * x)[n:-n]


def main():
    order = json.load(sys.stdin); KEEP.update(order.get("keep", [])); sys.stdout, pipe = sys.stderr, sys.stdout.buffer
    torch.set_num_threads(int(os.environ.get("VOICE_THREADS", "4")))
    model = TTSModel.load_model(temp=order.get("temp", .5)); voice = model.get_state_for_audio_prompt(order["voice"])
    for i, line in enumerate(order["lines"]):
        line.setdefault("mood", "normal")
        if line["mood"] == "yell" and re.match("but wait", line["text"], re.I): line["mood"] = "shout"  # one real shout per show: tacky, not obnoxious
        feel, parts = FEEL.get(line["mood"], FEEL["normal"]), []
        for k, p in enumerate(phrases(line["text"])):
            if k and line["mood"] == "shout": feel = FEEL["yell"]  # only the "But wait!" itself
            x = trim(take(model, voice, calm(p), 7 + 31 * i + 7 * k, line["mood"] == "legal"))
            x = edge(act(x, p, feel, min(3, k) * feel["climb"]), feel["edge"])
            if line["mood"] == "whisper": x = breathy(x)
            parts += [x / (np.sqrt((x ** 2).mean()) + 1e-6) * (.2 if feel is FEEL["shout"] else .11), np.zeros(int(RATE * (.03 if line["mood"] in ("yell", "shout", "legal") else .1)))]
        x = np.concatenate(parts[:-1]).astype("<f4"); pipe.write(struct.pack("<I", len(x))); pipe.write(x.tobytes()); pipe.flush()


main()
