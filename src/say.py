"""Says lines with Kyutai's Pocket TTS on the processor. JSON in: {voice, lines: [{text, speed}]}. Out: for each line a 4-byte length and 24 kHz float samples.
Started per show and gone afterwards, so the writer gets its memory back."""
import json, os, struct, sys
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
import numpy as np
import torch
from pocket_tts import TTSModel

RATE = 24000


def faster(x, speed):
    """WSOLA: shorter, at the same pitch."""
    if abs(speed - 1) < .02 or len(x) < 4000: return x
    n, hop, reach = 960, 480, 240
    win, out, norm = np.hanning(n), np.zeros(int(len(x) / speed) + 2 * n), np.zeros(int(len(x) / speed) + 2 * n)
    x = np.concatenate([x, np.zeros(2 * n + reach)]); at, last, end = 0, 0, len(x) - 2 * n - reach
    while int(at * speed) < end:
        want = int(at * speed); lo = max(0, want - reach); best = want
        if at:
            goal = x[last + hop:last + hop + n]; area = x[lo:want + reach + n]
            score = np.correlate(area, goal, "valid") / np.sqrt(np.convolve(area ** 2, np.ones(n), "valid") + 1e-6)
            best = lo + int(score.argmax())
        out[at:at + n] += x[best:best + n] * win; norm[at:at + n] += win; last = best; at += hop
    return (out[:at] / np.maximum(norm[:at], 1e-3))


def main():
    order = json.load(sys.stdin); sys.stdout, pipe = sys.stderr, sys.stdout.buffer
    torch.set_num_threads(int(os.environ.get("VOICE_THREADS", "4")))
    model = TTSModel.load_model(); voice = model.get_state_for_audio_prompt(order["voice"])
    for i, line in enumerate(order["lines"]):
        words, best = max(1, len(line["text"].split())), None
        for go in range(3):  # now and then it mumbles on or stops early: take the first normal length, else the nearest
            torch.manual_seed(7 + 31 * i + go)
            x = model.generate_audio(voice, line["text"]).numpy().astype(np.float32); off = abs(np.log(len(x) / RATE / (words * .36 + .4)))
            if best is None or off < best[0]: best = (off, x)
            if off < .6: break
        x = faster(best[1], line.get("speed", 1)).astype("<f4"); pipe.write(struct.pack("<I", len(x))); pipe.write(x.tobytes()); pipe.flush()


main()
