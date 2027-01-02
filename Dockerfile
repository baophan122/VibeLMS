# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS base

ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# Runtime deps: sqlite3 CLI for safe backups, gosu for dropping privileges to non-root `node`,
# espeak-ng & Python venv for Kokoro-82M ONNX TTS, ffmpeg & libsndfile1 for audio/video ASR & speaker embeddings,
# ghostscript & qpdf for background web-optimized / linearized PDF previews
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 python3-venv \
    espeak-ng \
    ffmpeg \
    libsndfile1 \
    ghostscript \
    qpdf \
    sqlite3 curl ca-certificates gosu \
  && rm -rf /var/lib/apt/lists/*

# Isolated Python venv with pinned Kokoro-82M ONNX (kept at /opt/piper-venv for drop-in compatibility with existing VPS compose configs)
RUN python3 -m venv /opt/piper-venv \
  && /opt/piper-venv/bin/pip install --no-cache-dir kokoro-onnx==0.7.0

# Bake Kokoro-82M INT8 quantized ONNX model & v1.0 voice pack outside /app/data so host volume mounts do not hide them
RUN mkdir -p /opt/kokoro-models \
  && curl -fsSL "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx" -o /opt/kokoro-models/kokoro-v1.0.int8.onnx.tmp \
  && (echo "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb  /opt/kokoro-models/kokoro-v1.0.int8.onnx.tmp" | sha256sum -c - || { rm -f /opt/kokoro-models/kokoro-v1.0.int8.onnx.tmp; exit 1; }) \
  && mv /opt/kokoro-models/kokoro-v1.0.int8.onnx.tmp /opt/kokoro-models/kokoro-v1.0.int8.onnx \
  && curl -fsSL "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin" -o /opt/kokoro-models/voices-v1.0.bin.tmp \
  && (echo "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d  /opt/kokoro-models/voices-v1.0.bin.tmp" | sha256sum -c - || { rm -f /opt/kokoro-models/voices-v1.0.bin.tmp; exit 1; }) \
  && mv /opt/kokoro-models/voices-v1.0.bin.tmp /opt/kokoro-models/voices-v1.0.bin

# Isolated Python venv with pure-ONNX Cohere Transcribe 2.0 Nano (onnx-asr + onnxruntime)
# plus pinned sherpa-onnx (CPU ONNX Runtime, zero PyTorch/CUDA bloat) for offline speaker diarization
# Kept at /opt/phonon-venv for drop-in compatibility with existing VPS compose configs
RUN python3 -m venv /opt/phonon-venv \
  && /opt/phonon-venv/bin/pip install --no-cache-dir --upgrade pip \
  && /opt/phonon-venv/bin/pip install --no-cache-dir \
     "onnx-asr[cpu,hub]>=0.14.1,<0.15" \
     "onnxruntime>=1.20,<2" \
     "numpy>=1.26,<3" \
     "soundfile>=0.12,<1" \
     sherpa-onnx==2.0.4

# Bake and verify English WeSpeaker ResNet34-LM ONNX embedding model for fast ASR-guided spectral diarization
# outside /app/data so host volume mounts do not shadow it (no heavy pyannote segmentation model needed)
RUN mkdir -p /opt/diar-models \
  && curl -fsSL "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx" -o /opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx.tmp \
  && (echo "ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b  /opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx.tmp" | sha256sum -c - || { rm -f /opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx.tmp; exit 1; }) \
  && mv /opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx.tmp /opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx

# Bake and verify Cohere Transcribe 2.0 Nano (INT8 ONNX) and Silero VAD outside /app/data so host volume
# mounts do not shadow them, then verify completely offline as non-root `node` so CI fails fast on missing files
RUN mkdir -p /opt/asr-models/hf /opt/asr-models/xdg \
  && HF_HOME=/opt/asr-models/hf XDG_CACHE_HOME=/opt/asr-models/xdg \
     /opt/phonon-venv/bin/python3 -c 'import onnxruntime as rt, onnx_asr; opts = rt.SessionOptions(); opts.intra_op_num_threads = 1; opts.inter_op_num_threads = 1; opts.execution_mode = rt.ExecutionMode.ORT_SEQUENTIAL; opts.enable_cpu_mem_arena = False; opts.enable_mem_pattern = False; onnx_asr.load_vad("silero", sess_options=opts); onnx_asr.load_model("istupakov/cohere-transcribe-2.0-nano-onnx", quantization="int8", sess_options=opts).with_timestamps()' \
  && find /opt/asr-models -type d -name ".locks" -exec rm -rf {} + \
  && chmod -R a+rX /opt/kokoro-models /opt/asr-models /opt/diar-models /opt/piper-venv /opt/phonon-venv \
  && chown -R node:node /opt/asr-models \
  && HF_HUB_OFFLINE=1 HF_HOME=/opt/asr-models/hf XDG_CACHE_HOME=/opt/asr-models/xdg \
     gosu node /opt/phonon-venv/bin/python3 -c 'import onnxruntime as rt, onnx_asr, sherpa_onnx; opts = rt.SessionOptions(); opts.intra_op_num_threads = 1; opts.inter_op_num_threads = 1; opts.execution_mode = rt.ExecutionMode.ORT_SEQUENTIAL; opts.enable_cpu_mem_arena = False; opts.enable_mem_pattern = False; vad = onnx_asr.load_vad("silero", sess_options=opts); m = onnx_asr.load_model("istupakov/cohere-transcribe-2.0-nano-onnx", quantization="int8", sess_options=opts).with_timestamps(); cfg = sherpa_onnx.SpeakerEmbeddingExtractorConfig(model="/opt/diar-models/wespeaker_en_voxceleb_resnet34_LM.onnx", num_threads=1, debug=False, provider="cpu"); assert cfg.validate(); ext = sherpa_onnx.SpeakerEmbeddingExtractor(cfg); assert vad is not None and m is not None and ext is not None; print("[ASR] Offline bake verification passed.")'

FROM base AS build
# Native build toolchain only in build stage (for better-sqlite3), kept out of final runner image
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
  && rm -rf /var/lib/apt/lists/*

ARG GIT_SHA=local
ARG BUILD_TIME=""
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .
# Provide dummy DATABASE_URL during build so Prisma client generation succeeds without live DB
ENV DATABASE_URL="file:./data/vibelms.db"
ENV NEXT_PUBLIC_GIT_SHA=${GIT_SHA}
ENV NEXT_PUBLIC_BUILD_TIME=${BUILD_TIME}
RUN npx prisma generate && npm run build && rm -rf .next/cache && npm prune --omit=dev --legacy-peer-deps

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV OMP_WAIT_POLICY=PASSIVE
ENV PYTHONUTF8=1
ENV PYTHONIOENCODING=utf-8
ENV PYTHON_BIN=/opt/piper-venv/bin/python3
ENV KOKORO_MODEL_DIR=/opt/kokoro-models
ENV KOKORO_IDLE_TIMEOUT_SEC=600
ENV KOKORO_CPU_THREADS=2
ENV TTS_CACHE_MAX_MB=1500
ENV PHONON_PYTHON_BIN=/opt/phonon-venv/bin/python3
ENV HF_HOME=/opt/asr-models/hf
ENV XDG_CACHE_HOME=/opt/asr-models/xdg
ENV HF_HUB_OFFLINE=1
ENV ASR_MODEL_NAME=istupakov/cohere-transcribe-2.0-nano-onnx
ENV ASR_QUANTIZATION=int8
ENV ASR_LANGUAGE=en
ENV ASR_VAD_MAX_SPEECH_SEC=22
ENV ASR_VAD_MIN_SILENCE_MS=900
ENV ASR_VAD_MERGE_GAP_SEC=1.2
ENV PHONON_IDLE_TIMEOUT_SEC=600
ENV PHONON_BURST_IDLE_TIMEOUT_SEC=120
ENV PHONON_CONCURRENCY=2
ENV PHONON_CPU_THREADS=2
ENV PHONON_CHUNK_SEC=300
ENV DIAR_MODEL_DIR=/opt/diar-models
ENV DIAR_ENABLED=1
ENV DIAR_NUM_THREADS=2
ENV DIAR_MAX_SPEAKERS=6
ENV PREVIEW_CACHE_MAX_MB=3000
ENV PDF_OPTIMIZE_THRESHOLD_MB=15
ENV UPLOAD_DIR=/app/data/uploads
ENV DATABASE_URL="file:/app/data/vibelms.db"

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/src/generated ./src/generated
COPY --from=build /app/src/lib ./src/lib
COPY --from=build /app/scripts ./scripts

# Prepare writable directories for the non-root `node` user (UID 1000).
# `docker-entrypoint.sh` fixes ownership of mounted host volumes on startup and drops to `node` via gosu.
RUN mkdir -p /app/data/uploads /app/data/kokoro /app/backups /app/.next/cache \
  && chown -R node:node /app/data /app/backups /app/.next/cache \
  && chmod +x /app/scripts/*.sh

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["sh", "/app/scripts/docker-entrypoint.sh"]
