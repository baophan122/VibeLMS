#!/usr/bin/env bash
set -euo pipefail

MODEL_DIR="${KOKORO_MODEL_DIR:-./data/kokoro}"
mkdir -p "$MODEL_DIR"

BASE_URL="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"

ACTIVE_TMP=""
cleanup_tmp() {
  if [ -n "${ACTIVE_TMP:-}" ] && [ -f "$ACTIVE_TMP" ]; then
    rm -f "$ACTIVE_TMP"
  fi
}
trap cleanup_tmp EXIT INT TERM

download() {
  local target="$1"
  local url="$2"
  if [ -f "$target" ]; then
    echo "[skip] $target already exists"
    return
  fi
  echo "[download] $target"
  ACTIVE_TMP="${target}.tmp"
  rm -f "$ACTIVE_TMP"
  curl -fsSL "$url" -o "$ACTIVE_TMP"
  mv "$ACTIVE_TMP" "$target"
  ACTIVE_TMP=""
}

# Kokoro-82M INT8 quantized ONNX (~92 MB, fast & lightweight on CPU VPS)
download "$MODEL_DIR/kokoro-v1.0.int8.onnx" \
  "$BASE_URL/kokoro-v1.0.int8.onnx"

# Kokoro v1.0 multi-speaker voice embeddings (UK + US voices)
download "$MODEL_DIR/voices-v1.0.bin" \
  "$BASE_URL/voices-v1.0.bin"

echo "[done] Kokoro-82M ONNX models ready in $MODEL_DIR"
