"""Records Buck's ready-made shows with Chatterbox (MIT), a voice model with a dial for emotion. Too slow for a live show, so only the samples use it:
BPE_PYTHON=<python> BPE_SAY=scripts/drama.py BPE_CHATTERBOX=<model folder> STEP=voice node scripts/samples.mjs
Same conversation as src/say.py: JSON in, for each line a 4-byte length and 24 kHz float samples out. Every line gets a few takes; a speech
recogniser listens to all of them, and the clearest one goes on air."""
import difflib, gc, json, os, re, struct, sys, time
os.environ.pop("HF_HOME", None); os.environ.pop("HF_HUB_OFFLINE", None)  # the recogniser is not the voice: it lives in the usual cache
import numpy as np, onnxruntime as ort, scipy.io.wavfile as wavfile
from faster_whisper import WhisperModel
from scipy.signal import resample_poly
from tokenizers import Tokenizer

RATE, START, STOP, HUSH = 24000, 6561, 6562, 4299
HOME = os.environ["BPE_CHATTERBOX"]; TAKES = int(os.environ.get("TAKES", "3"))
# emotion, how strictly he sticks to the text, temperature. Tacky, not obnoxious: one real shout per show, the rest is charm.
FEEL = {"yo": (1.1, .3, .8), "shout": (1.1, .3, .8), "yell": (.8, .4, .8), "normal": (.6, .5, .75), "whisper": (.4, .5, .7), "legal": (.35, .5, .6)}
SHOUT = re.compile(r"^(but wait|look who|this is buck|stay right)", re.I)
SMALL = {str(i): w for i, w in enumerate("zero one two three four five six seven eight nine ten".split())} | {"15": "fifteen", "60": "sixty", "40": "forty", "100": "one hundred"}
heard = lambda t: re.sub(r"[^a-z]", "", re.sub(r"\d+", lambda m: SMALL.get(m[0], m[0]), t.lower().replace("%", " percent").replace("$", " dollar ")))
RUDE = re.compile(r"\b(f+u+c+k|shit|suck|dick|bitch)", re.I)

opts = ort.SessionOptions(); opts.intra_op_num_threads = int(os.environ.get("VOICE_THREADS", "8")); opts.log_severity_level = 3
part = lambda n: ort.InferenceSession(f"{HOME}/onnx/{n}.onnx", opts, providers=["CPUExecutionProvider"])


def words(emb, lm, tok, names, cond, text, feel, rng):
    """The first half: from text to 25 sound tokens a second."""
    ex, cfg, temp = feel; ids = np.array([tok.encode(text).ids], np.int64); n = ids.shape[1]; pos = np.where(ids >= START, 0, np.arange(n)[None] - 1)
    look = lambda i, p: emb.run(None, {"input_ids": i, "position_ids": p, "exaggeration": np.array([ex], np.float32)})[0]
    x = np.concatenate([cond, look(ids, pos)], 1); blind = x.copy(); blind[:, cond.shape[1]:cond.shape[1] + n - int((ids >= START).sum())] = 0  # hears the voice, not the words
    x = np.concatenate([x, blind]); past = {k: np.zeros((2, 16, 0, 64), np.float32) for k in names}; got, size = [START], x.shape[1]
    for i in range(int(25 * (len(text) / 9 + 2))):
        out, *now = lm.run(None, {"inputs_embeds": x, "attention_mask": np.ones((2, size), np.int64), **past}); past = dict(zip(names, now))
        q = out[:, -1].astype(np.float64); q = q[0] + cfg * (q[0] - q[1]); s = np.unique(got); q[s] = np.where(q[s] < 0, q[s] * 1.2, q[s] / 1.2)
        p = np.exp((q - q.max()) / temp); p[p < .05] = 0; t = int(rng.choice(len(p), p=p / p.sum())); got.append(t)
        if t == STOP: break
        x = np.repeat(look(np.array([[t]], np.int64), np.array([[i + 1]], np.int64)), 2, 0); size += 1
    return [t for t in got[1:] if t < START]


def main():
    order = json.load(sys.stdin); sys.stdout, pipe = sys.stderr, sys.stdout.buffer; t0 = time.time()
    r, a = wavfile.read(os.path.join(os.path.dirname(os.path.abspath(__file__)), "buck.wav")); a = resample_poly(a.astype(np.float32) / 32768, RATE, r)[:RATE * 6]
    cond, before, who, how = part("speech_encoder").run(None, {"audio_values": a[None].astype(np.float32)}); gc.collect()
    emb, lm, tok = part("embed_tokens"), part("language_model_q4"), Tokenizer.from_file(f"{HOME}/tokenizer.json"); names = [i.name for i in lm.get_inputs() if i.name.startswith("past")]
    for line in order["lines"]: line["text"] = re.sub(r"\b(GET|POST|PUT|PATCH|DELETE|HEAD)\b", lambda m: m[0].lower(), line["text"])  # words, not letters
    said = []
    for k, line in enumerate(order["lines"]):
        mood = "shout" if line["mood"] == "yell" and SHOUT.match(line["text"]) else line["mood"]
        said.append([words(emb, lm, tok, names, cond, line["text"], FEEL.get(mood, FEEL["normal"]), np.random.default_rng(int(os.environ.get("SEED", "5")) + 97 * k + g)) for g in range(TAKES)])
    del emb, lm; gc.collect(); dec, ear = part("conditional_decoder"), WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=8)
    for line, takes in zip(order["lines"], said):
        row = np.array([[t for x in takes for t in x + [HUSH] * 6]], np.int64)
        y = dec.run(None, {"speech_tokens": np.concatenate([before, row], 1), "speaker_embeddings": who, "speaker_features": how})[0].squeeze(); step, at, best = len(y) / row.shape[1], 0, None
        for x in takes:
            z = y[int(at * step):int((at + len(x) + 3) * step)].astype(np.float32); at += len(x) + 6
            text = " ".join(s.text.strip() for s in ear.transcribe(resample_poly(z, 2, 3).astype(np.float32), condition_on_previous_text=False)[0])
            match = difflib.SequenceMatcher(None, heard(line["text"]), heard(text), autojunk=False).ratio() - (5 if RUDE.search(text) else 0)
            if best is None or match > best[0] + .005: best = (match, z, text)
        match, z, text = best; print(f"heard {match:.2f} {line['mood']}: {text}", flush=True)
        if match < .88: sys.exit(f"nobody would understand this one: {line['text']} -> {text}")
        z = (z / (np.sqrt((z ** 2).mean()) + 1e-6) * .12).astype("<f4"); pipe.write(struct.pack("<I", len(z))); pipe.write(z.tobytes()); pipe.flush()
    print(f"recorded in {time.time() - t0:.0f} s", flush=True)


main()
