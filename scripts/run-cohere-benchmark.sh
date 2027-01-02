#!/usr/bin/env bash
# Zero-impact VPS benchmark wrapper for Cohere Transcribe 2.0 Nano INT8 (onnx-asr).
# Installs exclusively into /tmp/cohere-bench-venv and caches models in /tmp/cohere-bench-cache
# without modifying production /opt/phonon-venv or /app/data.
#
# Usage:
#   bash scripts/run-cohere-benchmark.sh [/path/to/audio_or_video.mp3] [--compare-phonon] [--threads 2]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BENCH_PY="${SCRIPT_DIR}/benchmark-cohere-nano.py"
BENCH_VENV="/tmp/cohere-bench-venv"
BENCH_CACHE="/tmp/cohere-bench-cache"
REPORT_PATH="/tmp/cohere-bench-report.json"

if [ ! -f "$BENCH_PY" ]; then
  echo "Error: benchmark script not found at $BENCH_PY" >&2
  exit 1
fi

TARGET_MEDIA=""
EXTRA_ARGS=()

if [ "$#" -gt 0 ] && [[ "$1" != --* ]]; then
  TARGET_MEDIA="$1"
  shift
fi
if [ "$#" -gt 0 ]; then
  EXTRA_ARGS=("$@")
fi

# Auto-discover a sample media file if none was explicitly provided (read-only scan)
if [ -z "$TARGET_MEDIA" ]; then
  SEARCH_ROOT="${UPLOAD_DIR:-/app/data/uploads}"
  if [ -d "$SEARCH_ROOT" ]; then
    TARGET_MEDIA="$(find "$SEARCH_ROOT" -maxdepth 4 -type f \
      \( -iname '*.mp3' -o -iname '*.m4a' -o -iname '*.wav' -o -iname '*.ogg' -o -iname '*.mp4' -o -iname '*.webm' \) \
      ! -path '*/tts/*' ! -path '*/previews/*' ! -path '*/.tmp/*' \
      -size +200k 2>/dev/null | head -n 1 || true)"
  fi
fi

if [ -z "$TARGET_MEDIA" ] || [ ! -f "$TARGET_MEDIA" ]; then
  echo "Usage: bash scripts/run-cohere-benchmark.sh /path/to/sample.mp3 [--compare-phonon] [--threads 2]" >&2
  echo "No sample audio/video file was supplied or auto-discovered under ${UPLOAD_DIR:-/app/data/uploads}." >&2
  exit 2
fi

PYTHON_HOST="${PYTHON_HOST:-python3}"
if ! command -v "$PYTHON_HOST" >/dev/null 2>&1; then
  echo "Error: python3 is required to run this benchmark." >&2
  exit 1
fi

echo "[bench] Setting up isolated venv at ${BENCH_VENV} (production /opt/phonon-venv untouched)..."
mkdir -p "$BENCH_CACHE"
if [ ! -x "${BENCH_VENV}/bin/python3" ]; then
  "$PYTHON_HOST" -m venv "$BENCH_VENV"
fi

"${BENCH_VENV}/bin/pip" install --quiet --upgrade pip
"${BENCH_VENV}/bin/pip" install --quiet --no-cache-dir \
  "onnx-asr[cpu,hub]>=0.14.0" \
  onnxruntime \
  soundfile \
  numpy

export HF_HOME="${BENCH_CACHE}/hf"
export XDG_CACHE_HOME="${BENCH_CACHE}/xdg"
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-2}"
export OMP_WAIT_POLICY="PASSIVE"
export PYTHONUTF8=1
export PYTHONIOENCODING=utf-8

# Automatically compare against production Phonon 2.5 if available and not explicitly disabled
HAS_COMPARE_FLAG=0
for arg in "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"; do
  if [ "$arg" = "--compare-phonon" ]; then
    HAS_COMPARE_FLAG=1
    break
  fi
done
if [ "$HAS_COMPARE_FLAG" -eq 0 ] && [ -x "/opt/phonon-venv/bin/python3" ] && [ -f "${SCRIPT_DIR}/phonon_worker.py" ]; then
  EXTRA_ARGS+=("--compare-phonon")
fi

echo "[bench] Target media: ${TARGET_MEDIA}"
set +e
"${BENCH_VENV}/bin/python3" "$BENCH_PY" \
  "$TARGET_MEDIA" \
  --output "$REPORT_PATH" \
  "${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"}"
BENCH_EXIT=$?
set -e

echo ""
echo "[bench] Report written to: ${REPORT_PATH}"
echo "[bench] To clean up all temporary benchmark files (zero footprint left behind):"
echo "        rm -rf ${BENCH_VENV} ${BENCH_CACHE} ${REPORT_PATH}"
exit "$BENCH_EXIT"
