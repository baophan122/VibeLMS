from __future__ import annotations

import atexit
import bisect
from collections.abc import Iterable
from contextlib import contextmanager
import gc
import importlib.util
import inspect
import json
import math
import os
import queue
import signal
import subprocess
import sys
import threading
import time
from typing import Any

try:
    import fcntl
except ImportError:  # Windows / non-POSIX
    fcntl = None  # type: ignore[assignment]


def _resolve_cpu_threads() -> str:
    raw = (
        os.environ.get("PHONON_CPU_THREADS")
        or os.environ.get("ASR_CPU_THREADS")
        or ""
    ).strip()
    default_n = min(2, max(1, os.cpu_count() or 2))
    if not raw:
        return str(default_n)
    try:
        val = int(float(raw))
    except Exception:
        return str(default_n)
    return str(max(1, min(8, val)))


# Cap CPU threads and configure model cache roots BEFORE importing numpy / onnxruntime
# so BLAS, OpenMP, ONNX Runtime, and Hugging Face Hub initialize with exact settings.
_cpu_threads = _resolve_cpu_threads()
os.environ.setdefault("OMP_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OPENBLAS_NUM_THREADS", _cpu_threads)
os.environ.setdefault("MKL_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
if os.path.isdir("/opt/asr-models"):
    os.environ.setdefault("HF_HOME", "/opt/asr-models/hf")
    os.environ.setdefault("XDG_CACHE_HOME", "/opt/asr-models/xdg")

import numpy as np

# Run ASR at slightly lower OS scheduling priority on POSIX so the Node.js web
# server remains responsive while ASR still uses all allocated vCPUs at 100%.
if hasattr(os, "nice"):
    try:
        os.nice(10)
    except OSError:
        pass

_script_dir = os.path.dirname(os.path.abspath(__file__))
if _script_dir not in sys.path:
    sys.path.insert(0, _script_dir)

from diarizer import diarize_utterances_with_embedder

SAMPLE_RATE = 16000
BYTES_PER_SAMPLE = 4  # float32 (pcm_f32le)

DEFAULT_MODEL_NAME = "istupakov/cohere-transcribe-2.0-nano-onnx"
DEFAULT_QUANTIZATION = "int8"
DEFAULT_LANGUAGE = "en"
DEFAULT_CHUNK_SEC = 300
DEFAULT_VAD_MAX_SPEECH_SEC = 22.0
DEFAULT_VAD_MIN_SILENCE_MS = 900
DEFAULT_VAD_MERGE_GAP_SEC = 1.2
DEFAULT_VAD_PAD_SEC = 0.12

_diar_thread_lock = threading.Lock()
_cached_emb_extractor = None
_cached_emb_key: tuple[str, int] | None = None
_active_procs_lock = threading.Lock()
_active_procs: tuple[subprocess.Popen, ...] = ()


def _register_active_proc(proc: subprocess.Popen) -> None:
    global _active_procs
    with _active_procs_lock:
        _active_procs = _active_procs + (proc,)


def _unregister_active_proc(proc: subprocess.Popen) -> None:
    global _active_procs
    with _active_procs_lock:
        _active_procs = tuple(p for p in _active_procs if p is not proc)


def _terminate_active_procs(*, from_signal: bool = False) -> None:
    global _active_procs
    # Read immutable tuple reference without acquiring _active_procs_lock so
    # signal handlers can never self-deadlock if SIGTERM/SIGINT interrupts a lock holder.
    procs = _active_procs
    for proc in procs:
        if proc.poll() is None:
            try:
                proc.terminate()
            except Exception:
                pass
    if from_signal:
        return
    deadline = time.monotonic() + 0.5
    for proc in procs:
        if proc.poll() is None:
            remaining = max(0.0, deadline - time.monotonic())
            try:
                proc.wait(timeout=remaining)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
    with _active_procs_lock:
        done = set(procs)
        _active_procs = tuple(p for p in _active_procs if p not in done)


def _handle_termination_signal(signum, _frame) -> None:
    _terminate_active_procs(from_signal=True)
    raise SystemExit(128 + signum)


atexit.register(_terminate_active_procs)
if hasattr(signal, "SIGTERM"):
    signal.signal(signal.SIGTERM, _handle_termination_signal)
if hasattr(signal, "SIGINT"):
    signal.signal(signal.SIGINT, _handle_termination_signal)


def _parse_chunk_sec(raw, fallback: int = DEFAULT_CHUNK_SEC) -> int:
    try:
        if raw is None or isinstance(raw, bool):
            val = fallback
        else:
            val = int(float(str(raw).strip()))
    except Exception:
        val = fallback
    return max(60, min(600, val))


def _parse_env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    norm = raw.strip().lower()
    if norm in ("1", "true", "yes", "on"):
        return True
    if norm in ("0", "false", "no", "off", ""):
        return False
    return default


def _parse_env_int(name: str, default: int, lo: int, hi: int) -> int:
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        val = int(float(raw.strip()))
    except Exception:
        return default
    return max(lo, min(hi, val))


def _parse_env_float(name: str, default: float, lo: float, hi: float) -> float:
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        val = float(raw.strip())
    except Exception:
        return default
    if not math.isfinite(val):
        return default
    return max(lo, min(hi, val))


def _normalize_language(raw: Any, default: str | None) -> str | None:
    if raw is None:
        return default
    val = str(raw).strip().lower()
    if not val or val == "auto":
        return None
    return val


def _resolve_model_name(argv: list[str] | None = None) -> str:
    args = sys.argv if argv is None else argv
    if len(args) > 1 and str(args[1]).strip():
        return str(args[1]).strip()
    env_model = (
        os.environ.get("ASR_MODEL_NAME")
        or os.environ.get("PHONON_MODEL_NAME")
        or ""
    ).strip()
    return env_model or DEFAULT_MODEL_NAME


def _resolve_quantization() -> str | None:
    raw = os.environ.get("ASR_QUANTIZATION")
    if raw is None:
        return DEFAULT_QUANTIZATION
    norm = raw.strip()
    if not norm:
        return DEFAULT_QUANTIZATION
    if norm.lower() in ("none", "default"):
        return None
    return norm


def _resolve_diar_embedding_model() -> str | None:
    """Resolve baked English WeSpeaker ONNX embedding model for ASR-guided diarization."""
    if not _parse_env_bool("DIAR_ENABLED", True):
        return None
    model_dir = (os.environ.get("DIAR_MODEL_DIR") or "/opt/diar-models").strip()
    if not model_dir or not os.path.isdir(model_dir):
        return None

    emb_path = os.path.join(model_dir, "wespeaker_en_voxceleb_resnet34_LM.onnx")
    if not os.path.isfile(emb_path):
        return None
    return emb_path


def _is_diarization_available() -> bool:
    if _resolve_diar_embedding_model() is None:
        return False
    try:
        return importlib.util.find_spec("sherpa_onnx") is not None
    except Exception:
        return False


def _get_cached_embedding_extractor(emb_model: str, num_threads: int):
    """Keep the lightweight (~26 MB) WeSpeaker ONNX extractor warm across jobs
    in the same worker process so we never re-parse the ONNX graph per file."""
    global _cached_emb_extractor, _cached_emb_key
    key = (emb_model, num_threads)
    if _cached_emb_extractor is not None and _cached_emb_key == key:
        return _cached_emb_extractor

    import sherpa_onnx

    config = sherpa_onnx.SpeakerEmbeddingExtractorConfig(
        model=emb_model,
        num_threads=num_threads,
        debug=False,
        provider="cpu",
    )
    if not config.validate():
        sys.stderr.write("[DIAR] Invalid sherpa-onnx speaker embedding config; skipping.\n")
        sys.stderr.flush()
        return None

    extractor = sherpa_onnx.SpeakerEmbeddingExtractor(config)
    _cached_emb_extractor = extractor
    _cached_emb_key = key
    return extractor


@contextmanager
def _acquire_diarization_lock():
    """Cross-worker exclusive lock so at most 1 diarization pass runs at a time
    when PHONON_CONCURRENCY >= 2, preventing OpenMP thread oversubscription on 3 vCPUs."""
    lock_path = os.environ.get("DIAR_LOCK_PATH", "/tmp/vibelms-diar.lock")
    with _diar_thread_lock:
        lock_file = None
        try:
            if fcntl is not None and lock_path:
                lock_file = open(lock_path, "a+")
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            yield
        finally:
            if lock_file is not None:
                try:
                    if fcntl is not None:
                        fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)
                except Exception:
                    pass
                try:
                    lock_file.close()
                except Exception:
                    pass


def _slice_pcm16_chunks(
    chunks: list[np.ndarray],
    chunk_ends: list[int],
    s_idx: int,
    e_idx: int,
) -> np.ndarray:
    """Slice [s_idx, e_idx) directly across chunked int16 PCM arrays using
    cumulative sample offsets without concatenating the full recording."""
    pos = max(0, int(s_idx))
    end = int(e_idx)
    if pos >= end or not chunks:
        return np.empty(0, dtype="<i2")
    c_idx = bisect.bisect_right(chunk_ends, pos)
    pieces: list[np.ndarray] = []
    while pos < end and c_idx < len(chunks):
        c_end = chunk_ends[c_idx]
        c_start = 0 if c_idx == 0 else chunk_ends[c_idx - 1]
        local_s = pos - c_start
        local_e = min(end, c_end) - c_start
        pieces.append(chunks[c_idx][local_s:local_e])
        pos = min(end, c_end)
        c_idx += 1
    if not pieces:
        return np.empty(0, dtype="<i2")
    if len(pieces) == 1:
        return pieces[0]
    return np.concatenate(pieces)


def _run_speaker_diarization(
    pcm16_chunks: list[np.ndarray],
    words: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], float]:
    """Run fast ASR-guided utterance diarization (WeSpeaker ONNX embeddings +
    Normalized Laplacian Spectral Clustering) directly on ASR sentence/pause
    boundaries, slicing per-utterance windows from chunked int16 audio (< 5 MB burst RAM)."""
    if not pcm16_chunks or not words:
        return [], 0.0

    emb_model = _resolve_diar_embedding_model()
    if emb_model is None:
        return [], 0.0

    num_threads = _parse_env_int("DIAR_NUM_THREADS", min(2, int(_cpu_threads)), 1, 4)
    max_speakers = _parse_env_int("DIAR_MAX_SPEAKERS", 6, 2, 10)
    edge_pad_samples = int(0.06 * SAMPLE_RATE)

    started = time.perf_counter()
    turns: list[dict[str, Any]] = []
    chunks_ref: list[np.ndarray] = []

    try:
        with _acquire_diarization_lock():
            extractor = _get_cached_embedding_extractor(emb_model, num_threads)
            if extractor is None:
                return [], 0.0

            chunks_ref = [c for c in pcm16_chunks if c.size > 0]
            pcm16_chunks.clear()
            if not chunks_ref:
                return [], 0.0

            chunk_ends: list[int] = []
            total_samples = 0
            for chunk in chunks_ref:
                total_samples += int(chunk.size)
                chunk_ends.append(total_samples)

            if total_samples < int(0.5 * SAMPLE_RATE):
                return [], 0.0

            buffered_sec = total_samples / float(SAMPLE_RATE)
            diar_words = [
                w for w in words
                if float(w.get("start", 0.0)) < buffered_sec
            ]
            if not diar_words:
                return [], 0.0

            def _embed_interval(start_sec: float, end_sec: float) -> np.ndarray | None:
                if start_sec >= buffered_sec:
                    return None
                s_idx = max(0, int(round(start_sec * SAMPLE_RATE)) - edge_pad_samples)
                e_idx = min(total_samples, int(round(end_sec * SAMPLE_RATE)) + edge_pad_samples)
                if e_idx - s_idx < int(0.4 * SAMPLE_RATE):
                    return None
                raw_slice = _slice_pcm16_chunks(chunks_ref, chunk_ends, s_idx, e_idx)
                slice_f32 = np.ascontiguousarray(
                    raw_slice.astype(np.float32) * (1.0 / 32768.0)
                )
                stream = extractor.create_stream()
                stream.accept_waveform(SAMPLE_RATE, slice_f32)
                stream.input_finished()
                if not extractor.is_ready(stream):
                    return None
                vec = extractor.compute(stream)
                if not vec:
                    return None
                return np.asarray(vec, dtype=np.float32)

            raw_turns = diarize_utterances_with_embedder(
                diar_words,
                _embed_interval,
                max_speakers=max_speakers,
            )
            turns = []
            for t in raw_turns:
                t_start = float(t["start"])
                t_end = min(float(t["end"]), buffered_sec)
                if t_start >= buffered_sec or t_end <= t_start:
                    continue
                turns.append(
                    {
                        "start": round(t_start, 3),
                        "end": round(t_end, 3),
                        "speaker": t["speaker"],
                    }
                )
    except Exception as exc:
        sys.stderr.write(f"[DIAR] Speaker diarization failed (graceful fallback): {exc}\n")
        sys.stderr.flush()
        return [], round(time.perf_counter() - started, 2)
    finally:
        pcm16_chunks.clear()
        chunks_ref.clear()
        gc.collect()

    return turns, round(time.perf_counter() - started, 2)


def _extract_attr_or_key(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _apply_edge_padding(
    spans: list[tuple[float, float]],
    audio_sec: float,
    pad_sec: float = DEFAULT_VAD_PAD_SEC,
) -> list[tuple[float, float]]:
    """Add symmetric non-overlapping edge padding clamped to neighboring midpoints
    and [0.0, audio_sec]."""
    if not spans:
        return []
    pad = max(0.0, float(pad_sec))
    max_t = max(0.0, float(audio_sec))
    if pad <= 0.0:
        return [(round(s, 3), round(e, 3)) for s, e in spans if e > s]

    n = len(spans)
    padded: list[tuple[float, float]] = []
    for i, (s, e) in enumerate(spans):
        left_bound = 0.0 if i == 0 else 0.5 * (spans[i - 1][1] + s)
        right_bound = max_t if i == n - 1 else 0.5 * (e + spans[i + 1][0])
        ps = max(left_bound, s - pad)
        pe = min(right_bound, e + pad)
        if pe > ps:
            padded.append((round(ps, 3), round(pe, 3)))
    return padded


def merge_vad_intervals(
    raw_spans,
    audio_sec: float,
    max_chunk_sec: float = DEFAULT_VAD_MAX_SPEECH_SEC,
    merge_gap_sec: float = DEFAULT_VAD_MERGE_GAP_SEC,
    pad_sec: float = DEFAULT_VAD_PAD_SEC,
) -> list[tuple[float, float]]:
    """Merge consecutive VAD speech spans across short mid-sentence pauses so
    Cohere decodes natural multi-sentence chunks (up to max_chunk_sec) instead
    of choppy ~4s fragments that cause bogus mid-sentence periods."""
    max_t = max(0.0, float(audio_sec))
    if max_t <= 0.0 or not raw_spans:
        return []

    max_len = max(1.0, float(max_chunk_sec))
    max_gap = max(0.0, float(merge_gap_sec))

    cleaned: list[tuple[float, float]] = []
    for item in raw_spans:
        if isinstance(item, (tuple, list)) and len(item) >= 2:
            raw_s, raw_e = item[0], item[1]
        else:
            raw_s = _extract_attr_or_key(item, "start", None)
            raw_e = _extract_attr_or_key(item, "end", None)
        if raw_s is None or raw_e is None:
            continue
        try:
            s_val = float(raw_s)
            e_val = float(raw_e)
        except Exception:
            continue
        if not (math.isfinite(s_val) and math.isfinite(e_val)):
            continue
        s_val = max(0.0, min(max_t, s_val))
        e_val = max(0.0, min(max_t, e_val))
        if e_val <= s_val:
            continue
        cleaned.append((s_val, e_val))

    if not cleaned:
        return []

    cleaned.sort(key=lambda pair: (pair[0], pair[1]))

    merged: list[list[float]] = []
    for s_val, e_val in cleaned:
        if not merged:
            merged.append([s_val, e_val])
            continue
        cur_s, cur_e = merged[-1]
        gap = s_val - cur_e
        combined_end = max(cur_e, e_val)
        if gap <= max_gap and (combined_end - cur_s) <= max_len:
            merged[-1][1] = combined_end
        else:
            next_s = max(s_val, cur_e)
            if e_val > next_s:
                merged.append([next_s, e_val])

    base_spans = [(pair[0], pair[1]) for pair in merged]
    return _apply_edge_padding(base_spans, max_t, pad_sec=pad_sec)


def _find_quietest_sample(
    audio_f32: Any,
    lo_idx: int,
    hi_idx: int,
    win_samples: int,
    step_samples: int,
) -> int:
    """Return the sample center of the lowest-RMS window inside [lo_idx, hi_idx]."""
    total = len(audio_f32)
    lo_i = max(0, min(total, lo_idx))
    hi_i = max(lo_i, min(total, hi_idx))
    if hi_i - lo_i <= win_samples:
        return (lo_i + hi_i) // 2

    half_win = win_samples // 2
    seg_lo = max(0, lo_i - half_win)
    seg_hi = min(total, hi_i + (win_samples - half_win))
    if seg_hi - seg_lo < win_samples:
        return (lo_i + hi_i) // 2

    # Fast O(N) vectorized NumPy prefix-sum RMS scan
    if (
        hasattr(np, "ndarray")
        and isinstance(audio_f32, np.ndarray)
        and hasattr(np, "cumsum")
        and hasattr(np, "argmin")
        and hasattr(np, "arange")
    ):
        seg = np.asarray(audio_f32[seg_lo:seg_hi], dtype=np.float64)
        csum = np.empty(seg.size + 1, dtype=np.float64)
        csum[0] = 0.0
        np.cumsum(seg * seg, out=csum[1:])
        max_start = seg.size - win_samples
        starts = np.arange(0, max_start + 1, step_samples, dtype=np.int64)
        if starts.size == 0:
            return (lo_i + hi_i) // 2
        energies = csum[starts + win_samples] - csum[starts]
        best_pos = int(np.argmin(energies))
        center = seg_lo + int(starts[best_pos]) + half_win
        return max(lo_i, min(hi_i, center))

    # Pure-Python O(N) fallback for sequence inputs / unit tests without NumPy
    seg_seq = audio_f32[seg_lo:seg_hi]
    n_seg = len(seg_seq)
    prefix = [0.0] * (n_seg + 1)
    acc = 0.0
    for i, sample in enumerate(seg_seq):
        v = float(sample)
        acc += v * v
        prefix[i + 1] = acc

    best_energy = float("inf")
    best_center = (lo_i + hi_i) // 2
    for start in range(0, n_seg - win_samples + 1, step_samples):
        energy = prefix[start + win_samples] - prefix[start]
        if energy < best_energy:
            best_energy = energy
            best_center = seg_lo + start + half_win
    return max(lo_i, min(hi_i, best_center))


def split_long_span_by_energy(
    audio_f32: Any,
    start_s: float,
    end_s: float,
    sample_rate: int = SAMPLE_RATE,
    max_chunk_sec: float = DEFAULT_VAD_MAX_SPEECH_SEC,
) -> list[tuple[float, float]]:
    """Split a continuous speech span longer than max_chunk_sec at the quietest
    0.2s RMS window between 0.6 * max_chunk_sec and max_chunk_sec so no chunk
    ever exceeds Cohere's safe decoding horizon."""
    sr = max(1, int(sample_rate))
    total_samples = len(audio_f32)
    total_dur = total_samples / float(sr)
    if total_dur <= 0.0:
        return []

    s_clamped = max(0.0, min(total_dur, float(start_s)))
    e_clamped = max(0.0, min(total_dur, float(end_s)))
    if e_clamped <= s_clamped:
        return []

    max_len = max(1.0, float(max_chunk_sec))
    if (e_clamped - s_clamped) <= max_len:
        return [(round(s_clamped, 3), round(e_clamped, 3))]

    win_samples = max(1, int(round(0.2 * sr)))
    step_samples = max(1, int(round(0.05 * sr)))
    min_tail = min(2.0, max_len * 0.25)

    pieces: list[tuple[float, float]] = []
    cur_s = s_clamped
    while (e_clamped - cur_s) > max_len:
        lo_s = cur_s + 0.6 * max_len
        hi_s = min(cur_s + max_len, e_clamped - min_tail)
        if hi_s <= lo_s:
            hi_s = min(cur_s + max_len, e_clamped)

        lo_idx = int(round(lo_s * sr))
        hi_idx = int(round(hi_s * sr))
        split_sample = _find_quietest_sample(audio_f32, lo_idx, hi_idx, win_samples, step_samples)
        split_s = max(lo_s, min(hi_s, split_sample / float(sr)))
        if split_s <= cur_s + 0.1:
            split_s = min(e_clamped, cur_s + max_len)

        pieces.append((round(cur_s, 3), round(split_s, 3)))
        cur_s = split_s

    if (e_clamped - cur_s) > 1e-3:
        pieces.append((round(cur_s, 3), round(e_clamped, 3)))
    return pieces


def _clamp_monotonic_words(
    words: list[dict[str, Any]],
    min_time: float = 0.0,
    max_time: float | None = None,
) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    floor_t = max(0.0, float(min_time))
    prev_start: float | None = None
    for w in words:
        text = str(w.get("text", "")).strip()
        if not text:
            continue
        try:
            s_val = float(w["start"])
            e_val = float(w["end"])
        except Exception:
            continue
        if not (math.isfinite(s_val) and math.isfinite(e_val)):
            continue
        s_val = max(floor_t, s_val)
        if prev_start is not None and s_val < prev_start:
            s_val = prev_start
        e_val = max(s_val, e_val)
        if max_time is not None and math.isfinite(max_time):
            cap = max(floor_t, float(max_time))
            s_val = min(s_val, cap)
            e_val = min(max(s_val, e_val), cap)
        prev_start = s_val
        out.append({"text": text, "start": round(s_val, 3), "end": round(e_val, 3)})
    return out


def extract_words_from_result(
    res: Any,
    offset_sec: float,
    chunk_dur: float,
) -> list[dict[str, Any]]:
    """Extract normalized, monotonic absolute word timings from an onnx-asr
    TimestampedResult / TimestampedSegmentResult (or dict/string fallback)."""
    if res is None:
        return []

    base_off = max(0.0, float(offset_sec))
    dur = max(0.0, float(chunk_dur))

    if isinstance(res, str):
        text = res.strip()
        tokens = None
        starts = None
        ends = None
        raw_words = None
        seg_start = None
        seg_end = None
    else:
        text = str(_extract_attr_or_key(res, "text", "") or "").strip()
        tokens = _extract_attr_or_key(res, "tokens", None)
        starts = _extract_attr_or_key(res, "timestamps", None)
        ends = _extract_attr_or_key(res, "end_timestamps", None)
        raw_words = _extract_attr_or_key(res, "words", None)
        seg_start = _extract_attr_or_key(res, "start", None)
        seg_end = _extract_attr_or_key(res, "end", None)

    # Determine timestamp base offset (relative to segment vs already absolute)
    seg_s: float | None = None
    seg_e: float | None = None
    if seg_start is not None:
        try:
            v = float(seg_start)
            if math.isfinite(v):
                seg_s = max(0.0, v)
        except Exception:
            seg_s = None
    if seg_end is not None:
        try:
            v = float(seg_end)
            if math.isfinite(v):
                seg_e = max(seg_s or 0.0, v)
        except Exception:
            seg_e = None

    max_abs: float | None = None
    if seg_s is not None and seg_e is not None and seg_e > seg_s:
        max_abs = base_off + seg_e
    elif dur > 0.0:
        max_abs = base_off + dur

    # Primary path: token-level alignment from onnx-asr TimestampedResult
    if tokens and starts:
        valid_starts: list[float] = []
        for t in starts:
            try:
                ft = float(t)
                if math.isfinite(ft):
                    valid_starts.append(ft)
            except Exception:
                continue

        if valid_starts:
            tok_offset = base_off
            if seg_s is not None and seg_s > 0.0:
                min_tok_t = min(valid_starts)
                max_tok_t = max(valid_starts)
                seg_len = max(0.0, (seg_e - seg_s) if seg_e is not None else dur)
                is_relative = (min_tok_t < seg_s - 0.05) or (
                    seg_s >= 0.5 and max_tok_t <= seg_len + 1.5
                )
                if is_relative:
                    tok_offset = base_off + seg_s

            fallback_end = (
                (base_off + seg_e)
                if (seg_e is not None and seg_e > (seg_s or 0.0))
                else (base_off + dur)
            )
            default_start = base_off + (seg_s or 0.0)

            words: list[dict[str, Any]] = []
            cur_text = ""
            cur_start: float | None = None
            cur_end: float | None = None
            pending_break = False

            n_starts = len(starts)
            n_ends = len(ends) if ends else 0

            for idx, raw_tok in enumerate(tokens):
                tok = str(raw_tok)
                if not tok:
                    continue
                has_leading_sep = tok[0] in (" ", "\u2581", "\t", "\n", "\r")
                has_trailing_sep = tok[-1] in (" ", "\u2581", "\t", "\n", "\r")
                piece = tok.strip(" \u2581\t\r\n")
                if not piece:
                    if cur_text:
                        pending_break = True
                    continue

                try:
                    t_start = (
                        max(0.0, float(starts[idx])) + tok_offset
                        if idx < n_starts
                        else (cur_end if cur_end is not None else default_start)
                    )
                except Exception:
                    t_start = cur_end if cur_end is not None else default_start

                t_end = t_start
                if idx < n_ends:
                    try:
                        t_end = max(t_start, max(0.0, float(ends[idx])) + tok_offset)
                    except Exception:
                        t_end = t_start
                elif idx + 1 < n_starts:
                    try:
                        t_end = max(t_start, max(0.0, float(starts[idx + 1])) + tok_offset)
                    except Exception:
                        t_end = t_start
                else:
                    t_end = max(t_start, fallback_end)

                starts_new_word = has_leading_sep or pending_break or cur_start is None
                pending_break = has_trailing_sep

                if starts_new_word and cur_text and cur_start is not None:
                    words.append(
                        {
                            "text": cur_text,
                            "start": cur_start,
                            "end": max(cur_start, cur_end if cur_end is not None else cur_start),
                        }
                    )
                    cur_text = piece
                    cur_start = t_start
                    cur_end = t_end
                else:
                    cur_text += piece
                    if cur_start is None:
                        cur_start = t_start
                    cur_end = max(cur_end if cur_end is not None else t_start, t_end)

            if cur_text and cur_start is not None:
                words.append(
                    {
                        "text": cur_text,
                        "start": cur_start,
                        "end": max(cur_start, cur_end if cur_end is not None else cur_start),
                    }
                )

            if words:
                return _clamp_monotonic_words(words, min_time=base_off, max_time=max_abs)

    # Secondary path: explicit pre-built words attribute/key
    if raw_words:
        parsed_words: list[dict[str, Any]] = []
        for w in raw_words:
            w_text = str(
                _extract_attr_or_key(w, "text", "")
                or _extract_attr_or_key(w, "word", "")
                or ""
            ).strip()
            if not w_text:
                continue
            w_s = _extract_attr_or_key(w, "start", None)
            w_e = _extract_attr_or_key(w, "end", None)
            if w_s is None:
                w_s = _extract_attr_or_key(w, "start_time", 0.0)
            if w_e is None:
                w_e = _extract_attr_or_key(w, "end_time", w_s)
            try:
                s_val = max(0.0, float(w_s)) + base_off
                e_val = max(s_val, max(0.0, float(w_e)) + base_off)
            except Exception:
                continue
            parsed_words.append({"text": w_text, "start": s_val, "end": e_val})
        if parsed_words:
            return _clamp_monotonic_words(parsed_words, min_time=base_off, max_time=max_abs)

    # Fallback: evenly distribute text words across the chunk when alignment is unavailable
    if text and dur > 0.0:
        parts = text.split()
        if parts:
            step = dur / float(len(parts))
            synth = [
                {
                    "text": part,
                    "start": base_off + i * step,
                    "end": base_off + (i + 1) * step,
                }
                for i, part in enumerate(parts)
            ]
            return _clamp_monotonic_words(synth, min_time=base_off, max_time=max_abs)

    return []


def _build_session_options(rt_module: Any, intra_threads: int):
    opts = rt_module.SessionOptions()
    opts.intra_op_num_threads = max(1, int(intra_threads))
    opts.inter_op_num_threads = 1
    opts.execution_mode = rt_module.ExecutionMode.ORT_SEQUENTIAL
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    return opts


def _load_asr_models(model_name: str, quantization: str | None, cpu_threads: int):
    import onnxruntime as rt
    import onnx_asr

    asr_opts = _build_session_options(rt, cpu_threads)
    vad_opts = _build_session_options(rt, 1)

    vad = onnx_asr.load_vad("silero", sess_options=vad_opts)
    load_kwargs: dict[str, Any] = {"sess_options": asr_opts}
    if quantization:
        load_kwargs["quantization"] = quantization
    base_model = onnx_asr.load_model(model_name, **load_kwargs)
    direct_ts = base_model.with_timestamps()
    return vad, direct_ts


def _normalize_vad_span_output(raw_output: Any, chunk_dur: float) -> list[tuple[float, float]]:
    """Normalize spans returned by onnx-asr VadAdapter.segment() or segment_batch()."""
    if raw_output is None:
        return []

    items = list(raw_output)
    if not items:
        return []

    # Unwrap batch-dimension output [[(s, e), ...]] or [generator_of_spans] from segment_batch
    if len(items) == 1:
        first = items[0]
        if (
            isinstance(first, Iterable)
            and not isinstance(first, (str, bytes, dict, tuple, list))
            and not hasattr(first, "start_sample")
            and not hasattr(first, "start")
        ):
            items = list(first)
            if not items:
                return []
        elif isinstance(first, (list, tuple)):
            if not first:
                return []
            if (
                isinstance(first[0], (list, tuple, dict))
                or hasattr(first[0], "start_sample")
                or hasattr(first[0], "start")
            ):
                items = list(first)

    spans: list[tuple[float, float]] = []
    for item in items:
        s_val: float | None = None
        e_val: float | None = None
        is_samples = False

        if hasattr(item, "start_sample") and hasattr(item, "end_sample"):
            s_val = float(item.start_sample)
            e_val = float(item.end_sample)
            is_samples = True
        elif hasattr(item, "start") and hasattr(item, "end"):
            s_val = float(item.start)
            e_val = float(item.end)
        elif isinstance(item, (tuple, list)) and len(item) >= 2:
            if len(item) == 3 and isinstance(item[0], int) and isinstance(item[1], int):
                # DetectedSpan(batch_index, start_sample, end_sample)
                s_val = float(item[1])
                e_val = float(item[2])
                is_samples = True
            else:
                s_val = float(item[0])
                e_val = float(item[1])
        elif isinstance(item, dict):
            if "start_sample" in item and "end_sample" in item:
                s_val = float(item["start_sample"])
                e_val = float(item["end_sample"])
                is_samples = True
            elif "start" in item and "end" in item:
                s_val = float(item["start"])
                e_val = float(item["end"])

        if s_val is None or e_val is None:
            continue
        if not (math.isfinite(s_val) and math.isfinite(e_val)):
            continue
        if is_samples or (chunk_dur > 0.0 and e_val > chunk_dur * 1.5):
            s_val /= float(SAMPLE_RATE)
            e_val /= float(SAMPLE_RATE)
        if e_val > s_val:
            spans.append((s_val, e_val))

    return spans


def _detect_vad_spans(
    vad: Any,
    audio_f32: np.ndarray,
    chunk_dur: float,
    max_chunk_sec: float,
    min_silence_ms: int,
) -> list[tuple[float, float]]:
    """Run Silero VAD to locate raw speech spans, gracefully falling back to
    energy-based chunking if the VAD API signature differs or yields empty on
    audible audio."""
    raw_spans: list[tuple[float, float]] = []
    vad_failed = False

    try:
        if vad is not None and hasattr(vad, "segment") and callable(vad.segment):
            try:
                out = vad.segment(
                    audio_f32,
                    sample_rate=SAMPLE_RATE,
                    min_silence_duration_ms=min_silence_ms,
                    max_speech_duration_s=max_chunk_sec,
                    min_speech_duration_ms=250,
                    speech_pad_ms=30,
                )
            except TypeError:
                out = vad.segment(audio_f32, sample_rate=SAMPLE_RATE)
            raw_spans = _normalize_vad_span_output(out, chunk_dur)
        elif vad is not None and hasattr(vad, "segment_batch") and callable(vad.segment_batch):
            batch_wav = audio_f32[None, :]
            batch_len = np.array([audio_f32.size], dtype=np.int64)
            try:
                out = vad.segment_batch(
                    batch_wav,
                    batch_len,
                    sample_rate=SAMPLE_RATE,
                    min_silence_duration_ms=min_silence_ms,
                    max_speech_duration_s=max_chunk_sec,
                )
            except TypeError:
                try:
                    out = vad.segment_batch(batch_wav, batch_len)
                except TypeError:
                    out = vad.segment_batch(batch_wav)
            raw_spans = _normalize_vad_span_output(out, chunk_dur)
        else:
            vad_failed = True
    except Exception as exc:
        vad_failed = True
        sys.stderr.write(f"[ASR] Silero VAD failed (falling back to energy chunking): {exc}\n")
        sys.stderr.flush()

    if raw_spans:
        return raw_spans

    if vad_failed:
        return split_long_span_by_energy(audio_f32, 0.0, chunk_dur, SAMPLE_RATE, max_chunk_sec)

    # VAD returned empty spans: fall back to energy chunking if audio is genuinely audible,
    # otherwise skip pure silence to avoid ASR hallucinations.
    rms = float(np.sqrt(np.mean(audio_f32 * audio_f32))) if audio_f32.size > 0 else 0.0
    if rms >= 0.001:
        return split_long_span_by_energy(audio_f32, 0.0, chunk_dur, SAMPLE_RATE, max_chunk_sec)
    return []


def _recognize_chunk(
    direct_ts: Any,
    slice_f32: np.ndarray,
    language: str | None,
    verbatim: bool,
) -> Any:
    """Decode one <= ~25s float32 PCM slice with onnx-asr TimestampedResultsAsrAdapter,
    safely adapting kwargs across onnx-asr minor versions."""
    min_samples = int(0.05 * SAMPLE_RATE)
    safe_min_samples = int(0.15 * SAMPLE_RATE)  # onnx-asr enforces >= 100 ms
    if slice_f32.size < min_samples:
        return None

    wav = np.ascontiguousarray(slice_f32, dtype=np.float32)
    if wav.size < safe_min_samples:
        wav = np.pad(wav, (0, safe_min_samples - wav.size), mode="constant")

    lang = _normalize_language(language, None)
    kwargs: dict[str, Any] = {
        "sample_rate": SAMPLE_RATE,
        "verbatim": bool(verbatim),
    }
    if lang is not None:
        kwargs["language"] = lang

    # Filter kwargs only when recognize() has explicit params without **kwargs
    try:
        sig = inspect.signature(direct_ts.recognize)
        has_var_kw = any(
            p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
        )
        if not has_var_kw:
            kwargs = {k: v for k, v in kwargs.items() if k in sig.parameters}
    except (TypeError, ValueError):
        pass

    def _call_with_fallbacks(call_kwargs: dict[str, Any]) -> Any:
        try:
            return direct_ts.recognize(wav, **call_kwargs)
        except TypeError:
            if "verbatim" in call_kwargs:
                trimmed = {k: v for k, v in call_kwargs.items() if k != "verbatim"}
                return _call_with_fallbacks(trimmed)
            if "language" in call_kwargs:
                trimmed = {k: v for k, v in call_kwargs.items() if k != "language"}
                return _call_with_fallbacks(trimmed)
            raise

    try:
        return _call_with_fallbacks(kwargs)
    except Exception as exc:
        if "language" in kwargs and "language" in type(exc).__name__.lower():
            sys.stderr.write(
                f"[ASR] Language '{kwargs['language']}' unsupported by model; retrying auto: {exc}\n"
            )
            sys.stderr.flush()
            fallback_kwargs = {k: v for k, v in kwargs.items() if k != "language"}
            return _call_with_fallbacks(fallback_kwargs)
        raise


def _transcribe_array_chunk(
    vad: Any,
    direct_ts: Any,
    audio_f32: np.ndarray,
    offset_sec: float,
    chunk_dur: float,
    *,
    max_chunk_sec: float = DEFAULT_VAD_MAX_SPEECH_SEC,
    min_silence_ms: int = DEFAULT_VAD_MIN_SILENCE_MS,
    merge_gap_sec: float = DEFAULT_VAD_MERGE_GAP_SEC,
    language: str | None = DEFAULT_LANGUAGE,
    verbatim: bool = False,
) -> tuple[str, list[dict[str, Any]], int]:
    """Transcribe an outer streaming PCM chunk using direct decode for short clips
    (<= max_chunk_sec) and smart merged-VAD + energy-split chunking for longer audio."""
    if chunk_dur <= max_chunk_sec:
        rms = float(np.sqrt(np.mean(audio_f32 * audio_f32))) if audio_f32.size > 0 else 0.0
        if not math.isfinite(rms) or rms < 0.001:
            return "", [], 0
        res = _recognize_chunk(direct_ts, audio_f32, language, verbatim)
        words = extract_words_from_result(res, offset_sec, chunk_dur)
        text = str(_extract_attr_or_key(res, "text", "") or "").strip() if res is not None else ""
        if not text and words:
            text = " ".join(w["text"] for w in words).strip()
        return text, words, 1 if res is not None else 0

    raw_spans = _detect_vad_spans(vad, audio_f32, chunk_dur, max_chunk_sec, min_silence_ms)
    if not raw_spans:
        return "", [], 0

    # Merge short mid-sentence pauses first, then energy-split any continuous span > max_chunk_sec,
    # and finally add non-overlapping edge padding clamped to neighbor midpoints.
    merged = merge_vad_intervals(
        raw_spans,
        chunk_dur,
        max_chunk_sec=max_chunk_sec,
        merge_gap_sec=merge_gap_sec,
        pad_sec=0.0,
    )
    bounded: list[tuple[float, float]] = []
    for s_val, e_val in merged:
        if (e_val - s_val) > max_chunk_sec:
            bounded.extend(
                split_long_span_by_energy(audio_f32, s_val, e_val, SAMPLE_RATE, max_chunk_sec)
            )
        else:
            bounded.append((s_val, e_val))

    final_spans = _apply_edge_padding(bounded, chunk_dur, pad_sec=DEFAULT_VAD_PAD_SEC)

    texts: list[str] = []
    words: list[dict[str, Any]] = []
    decoded_chunks = 0
    total_samples = int(audio_f32.size)

    for span_start, span_end in final_spans:
        s_idx = max(0, int(round(span_start * SAMPLE_RATE)))
        e_idx = min(total_samples, int(round(span_end * SAMPLE_RATE)))
        sub_dur = (e_idx - s_idx) / float(SAMPLE_RATE)
        if sub_dur < 0.05:
            continue

        slice_f32 = audio_f32[s_idx:e_idx]
        res = _recognize_chunk(direct_ts, slice_f32, language, verbatim)
        if res is None:
            continue
        decoded_chunks += 1

        sub_offset = offset_sec + (s_idx / float(SAMPLE_RATE))
        sub_words = extract_words_from_result(res, sub_offset, sub_dur)
        sub_text = str(_extract_attr_or_key(res, "text", "") or "").strip()
        if not sub_text and sub_words:
            sub_text = " ".join(w["text"] for w in sub_words).strip()

        if sub_text:
            texts.append(sub_text)
        if sub_words:
            if words:
                prev_start = float(words[-1]["start"])
                for w in sub_words:
                    if w["start"] < prev_start:
                        w["start"] = round(prev_start, 3)
                        if w["end"] < w["start"]:
                            w["end"] = w["start"]
                    prev_start = float(w["start"])
            words.extend(sub_words)

    return " ".join(texts).strip(), words, decoded_chunks


def _stream_audio_chunks(
    input_path: str,
    chunk_sec: int,
    stop_event: threading.Event | None = None,
):
    """Stream 16 kHz mono float32 PCM directly from ffmpeg stdout in bounded
    in-memory chunks, avoiding temporary WAV disk I/O and soundfile re-reads."""
    ffmpeg_bin = os.environ.get("FFMPEG_BIN", "ffmpeg")
    chunk_samples = _parse_chunk_sec(chunk_sec, DEFAULT_CHUNK_SEC) * SAMPLE_RATE
    chunk_bytes = chunk_samples * BYTES_PER_SAMPLE

    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-i",
        input_path,
        "-vn",
        "-sn",
        "-dn",
        "-af",
        "aresample=async=1:first_pts=0",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
        "-f",
        "f32le",
        "-acodec",
        "pcm_f32le",
        "pipe:1",
    ]

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    _register_active_proc(proc)
    stderr_chunks: list[bytes] = []

    def _drain_stderr():
        assert proc.stderr is not None
        while True:
            data = proc.stderr.read(4096)
            if not data:
                break
            if sum(len(c) for c in stderr_chunks) < 16384:
                stderr_chunks.append(data)

    err_thread = threading.Thread(target=_drain_stderr, daemon=True)
    err_thread.start()

    assert proc.stdout is not None
    leftover = b""
    yielded_any = False
    normal_eof = False
    ret = 0

    try:
        while True:
            if stop_event is not None and stop_event.is_set():
                break
            buf = bytearray(chunk_bytes)
            mv = memoryview(buf)
            filled = 0
            if leftover:
                n_left = len(leftover)
                mv[:n_left] = leftover
                filled = n_left
                leftover = b""

            while filled < chunk_bytes:
                if stop_event is not None and stop_event.is_set():
                    break
                to_read = min(1024 * 1024, chunk_bytes - filled)
                n = proc.stdout.readinto(mv[filled : filled + to_read])
                if not n:
                    break
                filled += n

            if stop_event is not None and stop_event.is_set():
                mv.release()
                break

            if filled == 0:
                mv.release()
                normal_eof = True
                break

            rem = filled % BYTES_PER_SAMPLE
            usable = filled - rem
            if rem:
                leftover = bytes(mv[usable:filled])
            mv.release()

            if usable > 0:
                audio_f32 = np.frombuffer(
                    buf, dtype="<f4", count=usable // BYTES_PER_SAMPLE
                )
                if audio_f32.size > 0:
                    yielded_any = True
                    yield audio_f32

            if filled < chunk_bytes:
                normal_eof = True
                break
    finally:
        try:
            proc.stdout.close()
        except Exception:
            pass
        if proc.poll() is None:
            if normal_eof:
                try:
                    ret = proc.wait(timeout=10.0)
                except subprocess.TimeoutExpired:
                    try:
                        proc.terminate()
                        ret = proc.wait(timeout=3.0)
                    except subprocess.TimeoutExpired:
                        try:
                            proc.kill()
                        except Exception:
                            pass
                        ret = proc.wait(timeout=3.0)
            else:
                try:
                    proc.terminate()
                    ret = proc.wait(timeout=5.0)
                except subprocess.TimeoutExpired:
                    try:
                        proc.kill()
                    except Exception:
                        pass
                    ret = proc.wait(timeout=3.0)
        else:
            ret = proc.returncode or 0
        _unregister_active_proc(proc)
        err_thread.join(timeout=2.0)

    if stop_event is not None and stop_event.is_set():
        return
    if ret != 0:
        err_text = b"".join(stderr_chunks).decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"Audio extraction failed: {err_text or f'ffmpeg exited with code {ret}'}")
    if not yielded_any:
        raise RuntimeError("No audio track found in media file")


def _iter_prefetched_chunks(input_path: str, chunk_sec: int):
    """Overlap ffmpeg chunk extraction with model decoding using a 1-chunk prefetch queue
    so chunk N+1 extracts while chunk N is being decoded (bounded to 1 extra chunk in RAM)."""
    prefetch_q: queue.Queue = queue.Queue(maxsize=1)
    stop_event = threading.Event()

    def _producer():
        try:
            for chunk in _stream_audio_chunks(input_path, chunk_sec, stop_event=stop_event):
                while not stop_event.is_set():
                    try:
                        prefetch_q.put(("chunk", chunk), timeout=0.25)
                        break
                    except queue.Full:
                        continue
                if stop_event.is_set():
                    return
            while not stop_event.is_set():
                try:
                    prefetch_q.put(("eof", None), timeout=0.25)
                    break
                except queue.Full:
                    continue
        except Exception as exc:
            while not stop_event.is_set():
                try:
                    prefetch_q.put(("error", exc), timeout=0.25)
                    break
                except queue.Full:
                    continue

    prod_thread = threading.Thread(target=_producer, daemon=True)
    prod_thread.start()

    try:
        while True:
            kind, payload = prefetch_q.get()
            if kind == "chunk":
                yield payload
            elif kind == "eof":
                break
            elif kind == "error":
                raise payload
    finally:
        stop_event.set()
        while True:
            try:
                prefetch_q.get_nowait()
            except queue.Empty:
                break
        prod_thread.join(timeout=5.0)


def main() -> int:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass

    model_name = _resolve_model_name()
    quantization = _resolve_quantization()
    default_language = _normalize_language(os.environ.get("ASR_LANGUAGE", DEFAULT_LANGUAGE), DEFAULT_LANGUAGE)
    default_chunk_sec = _parse_chunk_sec(os.environ.get("PHONON_CHUNK_SEC"), DEFAULT_CHUNK_SEC)
    vad_max_speech_sec = _parse_env_float("ASR_VAD_MAX_SPEECH_SEC", DEFAULT_VAD_MAX_SPEECH_SEC, 10.0, 28.0)
    vad_min_silence_ms = _parse_env_int("ASR_VAD_MIN_SILENCE_MS", DEFAULT_VAD_MIN_SILENCE_MS, 200, 3000)
    vad_merge_gap_sec = _parse_env_float("ASR_VAD_MERGE_GAP_SEC", DEFAULT_VAD_MERGE_GAP_SEC, 0.2, 3.0)
    threads_int = int(_cpu_threads)

    load_started = time.perf_counter()
    vad, direct_ts = _load_asr_models(model_name, quantization, threads_int)
    load_sec = round(time.perf_counter() - load_started, 2)

    diar_available = _is_diarization_available()
    diar_max_samples = _parse_env_int("DIAR_MAX_AUDIO_SEC", 3600, 60, 7200) * SAMPLE_RATE

    try:
        sys.stdout.write(
            json.dumps(
                {
                    "ready": True,
                    "model": model_name,
                    "quantization": quantization,
                    "loadSec": load_sec,
                    "runtime": "onnxruntime",
                    "threads": threads_int,
                    "diarAvailable": diar_available,
                }
            )
            + "\n"
        )
        sys.stdout.flush()
    except BrokenPipeError:
        return 0

    for raw_line in sys.stdin:
        line = raw_line.lstrip("\ufeff").strip()
        if not line:
            continue
        req_id = None
        diar_pcm16_chunks: list[np.ndarray] = []
        try:
            req = json.loads(line)
            if not isinstance(req, dict):
                raise ValueError("Invalid request payload: expected JSON object")
            req_id = req.get("reqId")
            audio_path = str(req.get("audioPath", "")).strip()
            chunk_sec = _parse_chunk_sec(req.get("chunkSec"), default_chunk_sec)
            want_diarize = bool(req.get("diarize", False)) and _is_diarization_available()
            want_verbatim = bool(req.get("verbatim", False))
            req_language = _normalize_language(req.get("language"), default_language)
            if not audio_path or not os.path.isfile(audio_path):
                raise FileNotFoundError("Media file not found")
            if os.path.getsize(audio_path) <= 0:
                raise ValueError("Media file is empty")

            job_started = time.perf_counter()
            decode_sec = 0.0
            all_texts: list[str] = []
            all_words: list[dict[str, Any]] = []
            total_chunks = 0
            offset_sec = 0.0
            buffered_diar_samples = 0

            for audio_f32 in _iter_prefetched_chunks(audio_path, chunk_sec):
                try:
                    dur = float(audio_f32.size) / float(SAMPLE_RATE)
                    if dur <= 0.05:
                        continue
                    t0 = time.perf_counter()
                    chunk_text, chunk_words, n_chunks = _transcribe_array_chunk(
                        vad,
                        direct_ts,
                        audio_f32,
                        offset_sec,
                        dur,
                        max_chunk_sec=vad_max_speech_sec,
                        min_silence_ms=vad_min_silence_ms,
                        merge_gap_sec=vad_merge_gap_sec,
                        language=req_language,
                        verbatim=want_verbatim,
                    )
                    decode_sec += time.perf_counter() - t0
                    total_chunks += n_chunks
                    if chunk_text:
                        all_texts.append(chunk_text)
                    if chunk_words:
                        all_words.extend(chunk_words)
                    if want_diarize and buffered_diar_samples < diar_max_samples:
                        remaining = diar_max_samples - buffered_diar_samples
                        sample_slice = (
                            audio_f32 if audio_f32.size <= remaining else audio_f32[:remaining]
                        )
                        chunk_i16 = (np.clip(sample_slice, -1.0, 1.0) * 32767.0).astype("<i2")
                        diar_pcm16_chunks.append(chunk_i16)
                        buffered_diar_samples += int(chunk_i16.size)
                    offset_sec += dur
                finally:
                    del audio_f32

            speaker_turns: list[dict[str, Any]] = []
            diar_sec = 0.0
            if want_diarize and diar_pcm16_chunks and all_words:
                speaker_turns, diar_sec = _run_speaker_diarization(diar_pcm16_chunks, all_words)

            total_sec = time.perf_counter() - job_started
            extract_sec = max(0.0, total_sec - decode_sec - diar_sec)
            rtf = round(decode_sec / offset_sec, 3) if offset_sec > 0 else 0.0

            full_text = " ".join(all_texts).strip()
            sys.stdout.write(
                json.dumps(
                    {
                        "ok": True,
                        "reqId": req_id,
                        "text": full_text,
                        "words": all_words,
                        "speaker_turns": speaker_turns,
                        "durationSec": round(offset_sec, 3),
                        "metrics": {
                            "extractSec": round(extract_sec, 2),
                            "decodeSec": round(decode_sec, 2),
                            "diarSec": round(diar_sec, 2),
                            "totalSec": round(total_sec, 2),
                            "rtf": rtf,
                            "runtime": "onnxruntime",
                            "threads": threads_int,
                            "chunks": total_chunks,
                        },
                    }
                )
                + "\n"
            )
            sys.stdout.flush()
        except BrokenPipeError:
            return 0
        except Exception as exc:
            try:
                sys.stdout.write(
                    json.dumps({"ok": False, "reqId": req_id, "error": str(exc)}) + "\n"
                )
                sys.stdout.flush()
            except BrokenPipeError:
                return 0
        finally:
            diar_pcm16_chunks.clear()
            gc.collect()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
