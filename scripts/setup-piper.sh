#!/usr/bin/env bash
set -euo pipefail

MODEL_DIR="${PIPER_MODEL_DIR:-./data/piper}"
mkdir -p "$MODEL_DIR"

BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0"

download() {
  local target="$1"
  local url="$2"
  if [ -f "$target" ]; then
    echo "[skip] $target already exists"
    return
  fi
  echo "[download] $target"
  curl -fsSL "$url" -o "${target}.tmp"
  mv "${target}.tmp" "$target"
}

# UK Voice — Alba (medium)
download "$MODEL_DIR/en_GB-alba-medium.onnx" \
  "$BASE_URL/en/en_GB/alba/medium/en_GB-alba-medium.onnx"
download "$MODEL_DIR/en_GB-alba-medium.onnx.json" \
  "$BASE_URL/en/en_GB/alba/medium/en_GB-alba-medium.onnx.json"

# US Voice — Lessac (medium)
download "$MODEL_DIR/en_US-lessac-medium.onnx" \
  "$BASE_URL/en/en_US/lessac/medium/en_US-lessac-medium.onnx"
download "$MODEL_DIR/en_US-lessac-medium.onnx.json" \
  "$BASE_URL/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json"

echo "[done] PiperTTS UK/US voice models ready in $MODEL_DIR"
