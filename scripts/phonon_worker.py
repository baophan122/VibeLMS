import atexit
from contextlib import contextmanager
import gc
import importlib.util
import json
import os
import queue
import signal
import subprocess
import sys
import threading
import time

try:
    import fcntl
except ImportError:  # Windows / non-POSIX
    fcntl = None  # type: ignore[assignment]

# Cap CPU threads BEFORE importing numpy / fermion so BLAS, OpenMP, and PyTorch
# thread pools initialize with the exact configured thread count and passive wait policy.
_cpu_threads = (
    os.environ.get("PHONON_CPU_THREADS")
    or os.environ.get("FERMION_CPU_THREADS")
    or str(min(2, max(1, os.cpu_count() or 2)))
)
os.environ.setdefault("FERMION_DEVICE", "cpu")
os.environ["FERMION_CPU_THREADS"] = _cpu_threads
os.environ.setdefault("OMP_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OPENBLAS_NUM_THREADS", _cpu_threads)
os.environ.setdefault("MKL_NUM_THREADS", _cpu_threads)
os.environ.setdefault("TORCH_NUM_THREADS", _cpu_threads)
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")

import numpy as np

# Run ASR at slightly lower OS scheduling priority on POSIX so the Node.js web
# server remains responsive while ASR still uses all allocated vCPUs at 100%.
if hasattr(os, "nice"):
    try:
        os.nice(10)
    except OSError:
        pass

from fermion import transcribe as fermion_transcribe
from fermion._speech import backends as fermion_backends
from fermion._speech import fetch as fermion_fetch

SAMPLE_RATE = 16000
BYTES_PER_SAMPLE = 4  # float32 (pcm_f32le)

_diar_thread_lock = threading.Lock()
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


def _parse_chunk_sec(raw, fallback: int = 420) -> int:
    try:
        if raw is None or isinstance(raw, bool):
            val = fallback
        else:
            val = int(float(str(raw).strip()))
    except Exception:
        val = fallback
    return max(60, min(900, val))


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
    if not (val == val):  # NaN check
        return default
    return max(lo, min(hi, val))


def _resolve_diar_models() -> tuple[str, str] | None:
    """Resolve baked pyannote segmentation INT8 and English WeSpeaker embedding models."""
    if not _parse_env_bool("DIAR_ENABLED", True):
        return None
    model_dir = (os.environ.get("DIAR_MODEL_DIR") or "/opt/diar-models").strip()
    if not model_dir or not os.path.isdir(model_dir):
        return None

    seg_candidates = (
        os.path.join(model_dir, "sherpa-onnx-pyannote-segmentation-3-0", "model.int8.onnx"),
        os.path.join(model_dir, "sherpa-onnx-pyannote-segmentation-3-0", "model.onnx"),
        os.path.join(model_dir, "model.int8.onnx"),
    )
    seg_path = next((p for p in seg_candidates if os.path.isfile(p)), None)
    emb_path = os.path.join(model_dir, "wespeaker_en_voxceleb_resnet34_LM.onnx")
    if not seg_path or not os.path.isfile(emb_path):
        return None
    return seg_path, emb_path


def _is_diarization_available() -> bool:
    if _resolve_diar_models() is None:
        return False
    try:
        return importlib.util.find_spec("sherpa_onnx") is not None
    except Exception:
        return False


@contextmanager
def _acquire_diarization_lock():
    """Cross-worker exclusive lock so at most 1 diarization pass runs at a time
    when PHONON_CONCURRENCY >= 2, preventing 2x transient RAM bursts."""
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


def _run_speaker_diarization(
    pcm16_chunks: list[np.ndarray],
) -> tuple[list[dict], float]:
    """Lazy-load sherpa-onnx OfflineSpeakerDiarization, run on buffered 16 kHz mono audio
    (single-pass up to 30 min, 15-min windows for longer clips up to DIAR_MAX_AUDIO_SEC),
    then release the model and buffers immediately so idle RAM returns to 0 MB."""
    if not pcm16_chunks:
        return [], 0.0

    models = _resolve_diar_models()
    if models is None:
        return [], 0.0
    seg_model, emb_model = models

    try:
        import sherpa_onnx
    except Exception as exc:
        sys.stderr.write(f"[DIAR] sherpa_onnx unavailable: {exc}\n")
        sys.stderr.flush()
        return [], 0.0

    num_threads = _parse_env_int("DIAR_NUM_THREADS", min(2, int(_cpu_threads)), 1, 4)
    threshold = _parse_env_float("DIAR_CLUSTER_THRESHOLD", 0.55, 0.2, 0.95)
    single_pass_limit_samples = _parse_env_int("DIAR_SINGLE_PASS_MAX_SEC", 1800, 300, 3600) * SAMPLE_RATE
    window_samples = _parse_env_int("DIAR_WINDOW_SEC", 900, 300, 1800) * SAMPLE_RATE

    started = time.perf_counter()
    turns: list[dict] = []
    diarizer = None
    full_i16 = None

    try:
        with _acquire_diarization_lock():
            config = sherpa_onnx.OfflineSpeakerDiarizationConfig(
                segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
                    pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(
                        model=seg_model,
                    ),
                    num_threads=num_threads,
                    debug=False,
                    provider="cpu",
                ),
                embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(
                    model=emb_model,
                    num_threads=num_threads,
                    debug=False,
                    provider="cpu",
                ),
                clustering=sherpa_onnx.FastClusteringConfig(
                    num_clusters=-1,
                    threshold=threshold,
                ),
                min_duration_on=0.3,
                min_duration_off=0.5,
            )
            if not config.validate():
                sys.stderr.write("[DIAR] Invalid sherpa-onnx diarization config; skipping.\n")
                sys.stderr.flush()
                return [], 0.0

            diarizer = sherpa_onnx.OfflineSpeakerDiarization(config)
            full_i16 = (
                pcm16_chunks[0]
                if len(pcm16_chunks) == 1
                else np.concatenate(pcm16_chunks)
            )
            pcm16_chunks.clear()
            total_samples = int(full_i16.size)
            if total_samples < int(0.5 * SAMPLE_RATE):
                return [], 0.0

            if total_samples <= single_pass_limit_samples:
                audio_f32 = full_i16.astype(np.float32) * (1.0 / 32768.0)
                del full_i16
                full_i16 = None
                try:
                    result = diarizer.process(audio_f32).sort_by_start_time()
                    for seg in result:
                        s_val = max(0.0, float(seg.start))
                        e_val = max(s_val, float(seg.end))
                        if e_val > s_val:
                            turns.append(
                                {
                                    "start": round(s_val, 3),
                                    "end": round(e_val, 3),
                                    "speaker": int(seg.speaker),
                                }
                            )
                    del result
                finally:
                    del audio_f32
            else:
                offset_samples = 0
                while offset_samples < total_samples:
                    end_samples = min(total_samples, offset_samples + window_samples)
                    if end_samples - offset_samples < int(0.5 * SAMPLE_RATE):
                        break
                    offset_sec = float(offset_samples) / float(SAMPLE_RATE)
                    audio_f32 = full_i16[offset_samples:end_samples].astype(np.float32) * (
                        1.0 / 32768.0
                    )
                    try:
                        result = diarizer.process(audio_f32).sort_by_start_time()
                        for seg in result:
                            s_val = max(0.0, float(seg.start)) + offset_sec
                            e_val = max(s_val, float(seg.end) + offset_sec)
                            if e_val > s_val:
                                turns.append(
                                    {
                                        "start": round(s_val, 3),
                                        "end": round(e_val, 3),
                                        "speaker": int(seg.speaker),
                                    }
                                )
                        del result
                    finally:
                        del audio_f32
                    offset_samples = end_samples
                del full_i16
                full_i16 = None
    except Exception as exc:
        sys.stderr.write(f"[DIAR] Speaker diarization failed (graceful fallback): {exc}\n")
        sys.stderr.flush()
        return [], round(time.perf_counter() - started, 2)
    finally:
        pcm16_chunks.clear()
        if full_i16 is not None:
            del full_i16
        if diarizer is not None:
            del diarizer
        gc.collect()

    return turns, round(time.perf_counter() - started, 2)


def _extract_attr_or_key(obj, name: str, default=None):
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _normalize_words(raw_words, offset_sec: float):
    out = []
    if not raw_words:
        return out
    for w in raw_words:
        text = str(
            _extract_attr_or_key(w, "text", "") or _extract_attr_or_key(w, "word", "") or ""
        ).strip()
        if not text:
            continue
        start = _extract_attr_or_key(w, "start", None)
        end = _extract_attr_or_key(w, "end", None)
        if start is None:
            start = _extract_attr_or_key(w, "start_time", 0.0)
        if end is None:
            end = _extract_attr_or_key(w, "end_time", start)
        try:
            s_val = max(0.0, float(start)) + offset_sec
            e_val = max(s_val, float(end) + offset_sec)
        except Exception:
            continue
        out.append({"text": text, "start": round(s_val, 3), "end": round(e_val, 3)})
    return out


def _load_speech_model(model_name: str):
    repo, profile_key, pin, local_dir = fermion_transcribe._resolve(model_name)
    engine_kind = fermion_backends.resolve_for("`fermion transcribe`", pin)
    fermion_backends.require_engine_for(engine_kind, pin.get("backend", ""))
    model_dir = (
        local_dir if local_dir is not None else fermion_fetch.ensure(repo, profile_key, pin)
    )
    return fermion_backends.load(
        engine_kind,
        model_dir,
        profile=profile_key,
        backend=pin["backend"],
        quiet=True,
    )


def _parse_transcript_result(result, offset_sec: float, chunk_dur: float):
    if hasattr(result, "triple"):
        text, _decode_s, _audio_s = result.triple()
        text = str(text or "").strip()
    elif isinstance(result, tuple):
        text = str(result[0] or "").strip()
    elif isinstance(result, str):
        text = result.strip()
    else:
        text = str(_extract_attr_or_key(result, "text", "") or "").strip()

    timed = getattr(result, "timed", True)
    raw_words = _extract_attr_or_key(result, "words", None) if timed else None
    words = _normalize_words(raw_words, offset_sec)
    if not text and words:
        text = " ".join(w["text"] for w in words).strip()
    elif text and not words and chunk_dur > 0:
        words = [
            {
                "text": text,
                "start": round(offset_sec, 3),
                "end": round(offset_sec + chunk_dur, 3),
            }
        ]
    return text, words


def _transcribe_array_chunk(speech, audio_f32: np.ndarray, offset_sec: float, chunk_dur: float):
    if hasattr(speech, "transcribe_array_detailed"):
        result = speech.transcribe_array_detailed(audio_f32)
        return _parse_transcript_result(result, offset_sec, chunk_dur)

    # Fallback if an older/custom backend only exposes file-based transcribe
    import tempfile
    import wave

    pcm16 = np.clip(audio_f32, -1.0, 1.0)
    pcm16 = (pcm16 * 32767.0).astype("<i2")
    with tempfile.NamedTemporaryFile(prefix="vibelms-asr-", suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SAMPLE_RATE)
            wf.writeframes(pcm16.tobytes())
        if hasattr(speech, "transcribe_detailed"):
            result = speech.transcribe_detailed(wav_path)
        else:
            result = speech.transcribe(wav_path)
        return _parse_transcript_result(result, offset_sec, chunk_dur)
    finally:
        try:
            os.unlink(wav_path)
        except OSError:
            pass


def _stream_audio_chunks(
    input_path: str,
    chunk_sec: int,
    stop_event: threading.Event | None = None,
):
    """Stream 16 kHz mono float32 PCM directly from ffmpeg stdout in bounded
    in-memory chunks, avoiding temporary WAV disk I/O and soundfile re-reads."""
    ffmpeg_bin = os.environ.get("FFMPEG_BIN", "ffmpeg")
    chunk_samples = _parse_chunk_sec(chunk_sec, 420) * SAMPLE_RATE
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

    model_name = (
        sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PHONON_MODEL_NAME", "phonon-2.5-en")
    )
    default_chunk_sec = _parse_chunk_sec(os.environ.get("PHONON_CHUNK_SEC"), 420)

    load_started = time.perf_counter()
    speech = _load_speech_model(model_name)
    load_sec = round(time.perf_counter() - load_started, 2)

    desc = {}
    if hasattr(speech, "describe"):
        try:
            desc = speech.describe() or {}
        except Exception:
            desc = {}

    diar_available = _is_diarization_available()
    diar_max_samples = _parse_env_int("DIAR_MAX_AUDIO_SEC", 3600, 60, 7200) * SAMPLE_RATE

    try:
        sys.stdout.write(
            json.dumps(
                {
                    "ready": True,
                    "model": model_name,
                    "loadSec": load_sec,
                    "runtime": desc.get("runtime"),
                    "threads": desc.get("threads"),
                    "tier": (desc.get("packed") or {}).get("tier") if isinstance(desc.get("packed"), dict) else None,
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
            if not audio_path or not os.path.isfile(audio_path):
                raise FileNotFoundError("Media file not found")
            if os.path.getsize(audio_path) <= 0:
                raise ValueError("Media file is empty")

            job_started = time.perf_counter()
            decode_sec = 0.0
            all_texts = []
            all_words = []
            offset_sec = 0.0
            buffered_diar_samples = 0

            for audio_f32 in _iter_prefetched_chunks(audio_path, chunk_sec):
                try:
                    dur = float(audio_f32.size) / float(SAMPLE_RATE)
                    if dur <= 0.05:
                        continue
                    t0 = time.perf_counter()
                    chunk_text, chunk_words = _transcribe_array_chunk(
                        speech, audio_f32, offset_sec, dur
                    )
                    decode_sec += time.perf_counter() - t0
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

            speaker_turns: list[dict] = []
            diar_sec = 0.0
            if want_diarize and diar_pcm16_chunks:
                speaker_turns, diar_sec = _run_speaker_diarization(diar_pcm16_chunks)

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
                            "runtime": desc.get("runtime"),
                            "threads": desc.get("threads"),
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
