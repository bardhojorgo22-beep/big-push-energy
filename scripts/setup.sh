#!/usr/bin/env bash
# Runs on the Sprite (or any x64 Linux): fetches the two free models and llama.cpp into ./models. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p models/llama data
LLAMA=https://github.com/ggml-org/llama.cpp/releases/download/b13805/llama-b13805-bin-ubuntu-x64.tar.gz
WRITER=https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/e87f176479d0855a907a41277aca2f8ee7a09523/Qwen3.5-4B-Q4_K_M.gguf
WRITER_SHA=00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4
[ -x models/llama/llama-server ] || curl -fsSL "$LLAMA" | tar xz -C models/llama --strip-components=1
if ! echo "$WRITER_SHA  models/writer.gguf" | sha256sum -c --quiet 2>/dev/null; then
  curl -fL --retry 5 -C - -o models/writer.part "$WRITER"
  echo "$WRITER_SHA  models/writer.part" | sha256sum -c --quiet
  mv models/writer.part models/writer.gguf
fi
npm ci --omit=dev --no-audit --no-fund
# The natural voice: Pocket TTS in its own Python. If this fails, Kokoro speaks instead.
UV=https://github.com/astral-sh/uv/releases/download/0.14.0/uv-x86_64-unknown-linux-gnu.tar.gz
( [ -x models/uv/uv ] || { mkdir -p models/uv && curl -fsSL "$UV" | tar xz -C models/uv --strip-components=1; }
  export UV_PYTHON_INSTALL_DIR="$PWD/models/python" UV_CACHE_DIR="$PWD/models/uvcache"
  [ -x models/voice/bin/python ] || models/uv/uv venv -q --python 3.12 models/voice
  models/uv/uv pip install -q --python models/voice/bin/python --index-url https://download.pytorch.org/whl/cpu torch==2.16.0+cpu
  models/uv/uv pip install -q --python models/voice/bin/python pocket-tts==4.0.1 tokenizers==0.23.3
  rm -rf models/uvcache
  echo '{"voice":"bill_boerst","lines":[{"text":"Testing, one, two."}]}' | models/voice/bin/python -I src/say.py | wc -c | grep -qE '[0-9]{5}' && echo "natural voice ready"
) || echo "natural voice not installed, Kokoro will speak"
node -e 'import("./src/voice.js").then(v => v.loadVoice()).then(() => console.log("voice ready"))'
echo "setup done"
