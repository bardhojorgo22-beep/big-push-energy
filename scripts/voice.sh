#!/usr/bin/env bash
# Installs Buck's natural voice (Pocket TTS, in its own Python) into ./models. Done once; run again it only looks. Without it Kokoro speaks.
set -euo pipefail
cd "$(dirname "$0")/.."
WANT="pocket-tts 4.0.1, torch 2.16.0, parselmouth 0.4.7, stuart_bell"
[ "$(cat models/voice/installed 2>/dev/null)" != "$WANT" ] || { echo "natural voice is there"; exit 0; }
export UV_PYTHON_INSTALL_DIR="$PWD/models/python" UV_CACHE_DIR="$PWD/models/uvcache" HF_HOME="$PWD/models/hf"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsSL -o "$T/uv.tgz" https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-unknown-linux-gnu.tar.gz
echo "5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9  $T/uv.tgz" | sha256sum -c --quiet
tar xzf "$T/uv.tgz" -C "$T" --strip-components=1
[ -x models/voice/bin/python ] || "$T/uv" venv -q --python 3.12 models/voice
"$T/uv" pip install -q --python models/voice/bin/python --index-url https://download.pytorch.org/whl/cpu torch==2.16.0+cpu
"$T/uv" pip install -q --python models/voice/bin/python pocket-tts==4.0.1 tokenizers==0.23.3 praat-parselmouth==0.4.7
rm -rf models/uvcache
N=$(echo '{"voice":"stuart_bell","lines":[{"text":"Testing, ONE, two!","mood":"yell"}]}' | models/voice/bin/python -I src/say.py 2>models/voice/last-error | wc -c)
[ "$N" -gt 40000 ] || { echo "the natural voice says nothing: $(tail -n 1 models/voice/last-error)"; exit 1; }
echo "$WANT" > models/voice/installed; echo "natural voice ready"
