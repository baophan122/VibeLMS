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

verify_sha256() {
  local file="$1"
  local expected="$2"
  local actual=""
  if command -v sha256sum >/dev/null 2>&1; then
    actual=$(sha256sum "$file" | awk '{print $1}')
  elif command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 "$file" | awk '{print $1}')
  else
    echo "[error] Neither sha256sum nor shasum is installed to verify $file" >&2
    return 1
  fi
  if [ "$actual" != "$expected" ]; then
    echo "[error] SHA-256 mismatch for $file (expected $expected, got $actual)" >&2
    return 1
  fi
}

download() {
  local target="$1"
  local url="$2"
  local expected_sha256="$3"
  if [ -f "$target" ]; then
    if verify_sha256 "$target" "$expected_sha256"; then
      echo "[skip] $target already exists (checksum verified)"
      return
    fi
    echo "[warn] Existing $target failed checksum verification; re-downloading..." >&2
    rm -f "$target"
  fi
  echo "[download] $target"
  ACTIVE_TMP="${target}.tmp"
  rm -f "$ACTIVE_TMP"
  curl -fsSL "$url" -o "$ACTIVE_TMP"
  if ! verify_sha256 "$ACTIVE_TMP" "$expected_sha256"; then
    rm -f "$ACTIVE_TMP"
    ACTIVE_TMP=""
    exit 1
  fi
  mv "$ACTIVE_TMP" "$target"
  ACTIVE_TMP=""
}

# Kokoro-82M INT8 quantized ONNX (~92 MB, fast & lightweight on CPU VPS)
download "$MODEL_DIR/kokoro-v1.0.int8.onnx" \
  "$BASE_URL/kokoro-v1.0.int8.onnx" \
  "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb"

# Kokoro v1.0 multi-speaker voice embeddings (UK + US voices)
download "$MODEL_DIR/voices-v1.0.bin" \
  "$BASE_URL/voices-v1.0.bin" \
  "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"

echo "[done] Kokoro-82M ONNX models ready in $MODEL_DIR"
