#!/usr/bin/env python3
"""
Phase 2 VPS Benchmark Harness for Cohere Transcribe 2.0 Nano (INT8 ONNX via `onnx-asr`).

Runs completely isolated (e.g. inside /tmp/cohere-bench-venv) without touching
production /opt/phonon-venv or /app/data. Evaluates the 4 hard cutover gates for
a 3 vCPU Xeon Platinum 8272CL (Cascade Lake, AVX-512 VNNI) / 6 GB RAM VPS:

  Gate 1 (Speed):      CPU RTF (decode_sec / audio_sec) <= 0.25 on 2 threads
  Gate 2 (Memory):     Peak RSS (VmHWM / ru_maxrss) <= 1331 MB (1.3 GB)
  Gate 3 (Timestamps): Word/token timestamp coverage >= 90%, monotonic alignment,
                       tail drift <= 150 ms vs Phonon baseline (when provided),
                       plus clean vs verbatim filler comparison
  Gate 4 (Shadowing):  Warm 5s clip decode median <= 1.5s
"""

from __future__ import annotations

import argparse
import json
import os
import platform
import re
import statistics
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, TYPE_CHECKING

if TYPE_CHECKING:
    import numpy as np

# Configure CPU thread caps BEFORE importing numpy / onnxruntime.
def _preconfigure_threads() -> int:
    threads = 2
    for idx, arg in enumerate(sys.argv[1:]):
        if arg == "--threads" and idx + 2 < len(sys.argv):
            try:
                threads = max(1, min(8, int(sys.argv[idx + 2])))
            except ValueError:
                pass
        elif arg.startswith("--threads="):
            try:
                threads = max(1, min(8, int(arg.split("=", 1)[1])))
            except ValueError:
                pass
    t_str = str(threads)
    os.environ["OMP_NUM_THREADS"] = t_str
    os.environ["OPENBLAS_NUM_THREADS"] = t_str
    os.environ["MKL_NUM_THREADS"] = t_str
    os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
    return threads


_PRECONFIGURED_THREADS = _preconfigure_threads()

try:
    import resource
except ImportError:  # Windows
    resource = None  # type: ignore[assignment]

SAMPLE_RATE = 16000
GATE_MAX_RTF = 0.25
GATE_MAX_RSS_MB = 1331.0
GATE_MAX_TAIL_DRIFT_MS = 150.0
GATE_MIN_TS_COVERAGE = 0.90
GATE_MAX_SHADOWING_SEC = 1.5

FILLER_RE = re.compile(r"\b(?:um+|uh+|er+|erm+|hmm+|mm+|ah+)\b", re.IGNORECASE)


def get_peak_rss_mb() -> float:
    """Return exact peak resident set size (MiB) via Linux /proc/self/status VmHWM,
    falling back to resource.getrusage ru_maxrss."""
    status_path = Path("/proc/self/status")
    if status_path.is_file():
        try:
            for line in status_path.read_text(encoding="utf-8", errors="replace").splitlines():
                if line.startswith("VmHWM:"):
                    parts = line.split()
                    if len(parts) >= 2:
                        return round(float(parts[1]) / 1024.0, 2)
        except OSError:
            pass
    if resource is not None:
        max_rss = float(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
        # macOS reports bytes; Linux reports KiB
        divisor = (1024.0 * 1024.0) if sys.platform == "darwin" else 1024.0
        return round(max_rss / divisor, 2)
    return 0.0


def load_audio_mono_16k(media_path: str, max_sec: float | None = None) -> np.ndarray:
    """Decode any audio/video file to mono 16 kHz float32 PCM via ffmpeg (or soundfile fallback)."""
    import numpy as np

    ffmpeg_bin = os.environ.get("FFMPEG_BIN", "ffmpeg")
    cmd = [
        ffmpeg_bin,
        "-hide_banner",
        "-loglevel",
        "error",
        "-threads",
        "1",
        "-i",
        media_path,
        "-vn",
        "-sn",
        "-dn",
        "-af",
        "aresample=async=1:first_pts=0",
        "-ac",
        "1",
        "-ar",
        str(SAMPLE_RATE),
    ]
    if max_sec is not None and max_sec > 0:
        cmd.extend(["-t", f"{max_sec:.3f}"])
    cmd.extend(["-f", "f32le", "-acodec", "pcm_f32le", "pipe:1"])

    try:
        proc = subprocess.run(cmd, capture_output=True, check=True)
        audio = np.frombuffer(proc.stdout, dtype="<f4").copy()
        if audio.size > 0:
            return audio
    except FileNotFoundError:
        pass
    except subprocess.CalledProcessError as exc:
        err = exc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"ffmpeg failed decoding {media_path}: {err}") from exc

    # Fallback: soundfile for raw WAV/FLAC when ffmpeg is unavailable
    import soundfile as sf

    data, sr = sf.read(media_path, dtype="float32", always_2d=True)
    mono = data.mean(axis=1)
    if sr != SAMPLE_RATE:
        raise RuntimeError(
            f"ffmpeg is required to resample {sr} Hz media to {SAMPLE_RATE} Hz"
        )
    if max_sec is not None and max_sec > 0:
        mono = mono[: int(max_sec * SAMPLE_RATE)]
    return np.ascontiguousarray(mono, dtype=np.float32)


def extract_active_short_clip(audio: np.ndarray, clip_sec: float = 5.0) -> np.ndarray:
    """Pick an active 5-second speech slice from `audio` for warm shadowing latency checks."""
    import numpy as np

    target_samples = int(clip_sec * SAMPLE_RATE)
    if audio.size <= target_samples:
        return audio.copy()

    # Scan in 0.5s windows for the first speech-energy window above RMS 0.015
    step = SAMPLE_RATE // 2
    max_scan = min(audio.size - target_samples, 60 * SAMPLE_RATE)
    best_start = 0
    best_rms = 0.0
    for start in range(0, max(1, max_scan), step):
        window = audio[start : start + target_samples]
        rms = float(np.sqrt(np.mean(window * window)))
        if rms >= 0.015:
            return window.copy()
        if rms > best_rms:
            best_rms = rms
            best_start = start
    return audio[best_start : best_start + target_samples].copy()


def _extract_segment_words(seg: Any) -> list[dict[str, Any]]:
    """Convert an onnx-asr TimestampedSegmentResult into absolute word/token timing dicts."""
    seg_start = float(getattr(seg, "start", 0.0) or 0.0)
    seg_end = float(getattr(seg, "end", seg_start) or seg_start)
    tokens = getattr(seg, "tokens", None) or []
    starts = getattr(seg, "timestamps", None) or []
    ends = getattr(seg, "end_timestamps", None) or []

    if not tokens or not starts:
        return []

    # onnx-asr TimestampedSegmentResult stores token timestamps relative to segment start
    # (verify via first timestamp < seg_start + 0.5 when seg_start > 1.0).
    max_tok_t = max(float(t) for t in starts)
    is_relative = seg_start >= 1.0 and max_tok_t <= (seg_end - seg_start) + 1.5
    offset = seg_start if is_relative else 0.0

    words: list[dict[str, Any]] = []
    cur_text = ""
    cur_start: float | None = None
    cur_end: float | None = None

    for idx, raw_tok in enumerate(tokens):
        tok = str(raw_tok)
        if not tok:
            continue
        t_start = float(starts[idx]) + offset if idx < len(starts) else seg_start
        if idx < len(ends):
            t_end = float(ends[idx]) + offset
        elif idx + 1 < len(starts):
            t_end = max(t_start, float(starts[idx + 1]) + offset)
        else:
            t_end = max(t_start, seg_end)

        starts_new_word = tok.startswith((" ", "\u2581")) or cur_start is None
        piece = tok.lstrip(" \u2581")
        if not piece:
            continue

        if starts_new_word and cur_text:
            words.append(
                {
                    "text": cur_text,
                    "start": round(cur_start, 3),
                    "end": round(max(cur_start, cur_end or cur_start), 3),
                }
            )
            cur_text = piece
            cur_start = t_start
            cur_end = t_end
        else:
            cur_text += piece
            if cur_start is None:
                cur_start = t_start
            cur_end = max(cur_end or t_start, t_end)

    if cur_text and cur_start is not None:
        words.append(
            {
                "text": cur_text,
                "start": round(cur_start, 3),
                "end": round(max(cur_start, cur_end or cur_start), 3),
            }
        )
    return words


def _count_fillers(text: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    for match in FILLER_RE.findall(text):
        key = match.lower()
        counts[key] = counts.get(key, 0) + 1
    return counts


def _run_phonon_baseline(
    phonon_python: str,
    worker_script: str,
    media_path: str,
    threads: int,
) -> dict[str, Any] | None:
    """Run current production phonon_worker.py in an isolated subprocess so PyTorch RSS
    never contaminates Cohere Nano's VmHWM measurement."""
    if not os.path.isfile(phonon_python) or not os.path.isfile(worker_script):
        return None

    env = os.environ.copy()
    env["PHONON_CPU_THREADS"] = str(threads)
    env["FERMION_CPU_THREADS"] = str(threads)
    env["OMP_NUM_THREADS"] = str(threads)
    env["OMP_WAIT_POLICY"] = "PASSIVE"
    env["DIAR_ENABLED"] = "0"

    proc = subprocess.Popen(
        [phonon_python, worker_script, "phonon-2.5-en"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        env=env,
    )
    try:
        assert proc.stdout is not None and proc.stdin is not None
        ready_line = proc.stdout.readline()
        if not ready_line:
            return None
        ready_msg = json.loads(ready_line)
        if not ready_msg.get("ready"):
            return None

        req = json.dumps({"reqId": "bench-1", "audioPath": media_path, "diarize": False}) + "\n"
        proc.stdin.write(req)
        proc.stdin.flush()

        resp_line = proc.stdout.readline()
        if not resp_line:
            return None
        resp = json.loads(resp_line)
        if not resp.get("ok"):
            return None
        return resp
    finally:
        try:
            if proc.stdin:
                proc.stdin.close()
        except Exception:
            pass
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


def _compute_tail_drift_ms(
    cohere_words: list[dict[str, Any]],
    phonon_words: list[dict[str, Any]],
    audio_sec: float,
) -> float | None:
    """Estimate timestamp drift (ms) near the tail of the recording by matching
    identical normalized tokens in the final 15% of the audio (or final 25 words)."""
    if not cohere_words or not phonon_words:
        return None

    def norm(w: str) -> str:
        return re.sub(r"[^a-z0-9']+", "", w.lower())

    tail_cutoff = max(0.0, audio_sec * 0.85)
    c_tail = [w for w in cohere_words if w["start"] >= tail_cutoff] or cohere_words[-25:]
    p_tail = [w for w in phonon_words if w["start"] >= tail_cutoff] or phonon_words[-25:]

    diffs_ms: list[float] = []
    p_by_norm: dict[str, list[float]] = {}
    for w in p_tail:
        k = norm(w["text"])
        if len(k) >= 3:
            p_by_norm.setdefault(k, []).append(float(w["end"]))

    for w in c_tail:
        k = norm(w["text"])
        candidates = p_by_norm.get(k)
        if not candidates:
            continue
        nearest = min(candidates, key=lambda t: abs(t - float(w["end"])))
        diff = abs(nearest - float(w["end"])) * 1000.0
        if diff <= 5000.0:
            diffs_ms.append(diff)

    if diffs_ms:
        return round(statistics.median(diffs_ms), 1)

    # Fallback: compare final word end timestamps directly
    return round(abs(float(cohere_words[-1]["end"]) - float(phonon_words[-1]["end"])) * 1000.0, 1)


def _format_markdown_table(report: dict[str, Any]) -> str:
    gates = report["gates"]
    lines = [
        "",
        "## Cohere Transcribe 2.0 Nano (INT8 ONNX) VPS Benchmark Summary",
        "",
        f"- **Host:** `{report['host']['machine']}` ({report['host']['cpuCount']} logical CPUs, threads=`{report['config']['threads']}`)",
        f"- **Model:** `{report['config']['model']}` (`quantization={report['config']['quantization']}`, `language={report['config']['language']}`)",
        f"- **Audio:** `{report['audio']['path']}` ({report['audio']['durationSec']:.1f}s)",
        "",
        "| Gate | Target | Measured | Status |",
        "| :--- | :--- | :--- | :---: |",
        f"| **Gate 1: CPU Speed (RTF)** | `<= {GATE_MAX_RTF:.2f}` on {report['config']['threads']} threads | `{report['fullRun']['rtf']:.3f}` ({report['fullRun']['decodeSec']:.2f}s / {report['audio']['durationSec']:.1f}s) | **{gates['gate1_speed']}** |",
        f"| **Gate 2: Peak Memory (RSS)** | `<= {GATE_MAX_RSS_MB:.0f} MB` (`1.3 GB`) | `{report['memory']['peakRssMb']:.1f} MB` | **{gates['gate2_memory']}** |",
        f"| **Gate 3: Timestamps & Alignment** | Coverage `>= 90%`, tail drift `<= {GATE_MAX_TAIL_DRIFT_MS:.0f} ms` | Coverage `{report['timestamps']['coveragePct']:.1f}%`, monotonic=`{report['timestamps']['monotonic']}`, tail drift=`{report['timestamps']['tailDriftMs'] if report['timestamps']['tailDriftMs'] is not None else 'N/A (no Phonon baseline)'}` ms | **{gates['gate3_timestamps']}** |",
        f"| **Gate 4: Warm 5s Shadowing** | Median `<= {GATE_MAX_SHADOWING_SEC:.2f}s` | Median `{report['shadowing']['medianSec']:.3f}s` (min `{report['shadowing']['minSec']:.3f}s`, max `{report['shadowing']['maxSec']:.3f}s`) | **{gates['gate4_shadowing']}** |",
        "",
        f"- **Clean vs Verbatim Check ({report['verbatimComparison']['clipSec']:.1f}s slice):** clean fillers=`{report['verbatimComparison']['cleanFillerTotal']}`, verbatim fillers=`{report['verbatimComparison']['verbatimFillerTotal']}` (`{report['verbatimComparison']['verbatimFillers']}`)",
    ]
    if report.get("phononBaseline"):
        pb = report["phononBaseline"]
        lines.append(
            f"- **Phonon 2.5 Baseline (subprocess):** decode=`{pb['decodeSec']:.2f}s`, RTF=`{pb['rtf']:.3f}`, words=`{pb['wordCount']}`"
        )
    lines.append(f"- **Overall Recommendation:** **{report['overallVerdict']}**")
    lines.append("")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Benchmark onnx-asr Cohere Transcribe 2.0 Nano INT8 on CPU VPS."
    )
    parser.add_argument("audio", help="Path to target audio or video file (e.g. 5-min IELTS or 20-min video)")
    parser.add_argument("--short-audio", default=None, help="Optional 5-second clip for warm shadowing benchmark")
    parser.add_argument("--model", default="istupakov/cohere-transcribe-2.0-nano-onnx", help="onnx-asr model ID")
    parser.add_argument("--quantization", default="int8", help="ONNX quantization variant (default: int8)")
    parser.add_argument("--language", default="en", help="Target language code (default: en)")
    parser.add_argument("--threads", type=int, default=_PRECONFIGURED_THREADS, help="CPU threads (default: 2)")
    parser.add_argument("--shadow-runs", type=int, default=3, help="Number of timed warm 5s runs (default: 3)")
    parser.add_argument("--compare-phonon", action="store_true", help="Also run phonon-2.5-en subprocess baseline")
    parser.add_argument("--phonon-python", default="/opt/phonon-venv/bin/python3", help="Path to Phonon venv python3")
    parser.add_argument(
        "--phonon-worker",
        default=str(Path(__file__).resolve().parent / "phonon_worker.py"),
        help="Path to scripts/phonon_worker.py",
    )
    parser.add_argument("--output", default="/tmp/cohere-bench-report.json", help="JSON report output path")
    args = parser.parse_args()

    media_path = os.path.abspath(args.audio)
    if not os.path.isfile(media_path):
        sys.stderr.write(f"Error: media file not found: {media_path}\n")
        return 2

    import onnxruntime as rt
    import onnx_asr

    sess_opts = rt.SessionOptions()
    sess_opts.intra_op_num_threads = args.threads
    sess_opts.inter_op_num_threads = 1
    sess_opts.execution_mode = rt.ExecutionMode.ORT_SEQUENTIAL
    sess_opts.enable_cpu_mem_arena = False
    sess_opts.enable_mem_pattern = False

    vad_opts = rt.SessionOptions()
    vad_opts.intra_op_num_threads = 1
    vad_opts.inter_op_num_threads = 1
    vad_opts.execution_mode = rt.ExecutionMode.ORT_SEQUENTIAL
    vad_opts.enable_cpu_mem_arena = False
    vad_opts.enable_mem_pattern = False

    print(f"[bench] Decoding media to 16 kHz mono float32: {media_path}", flush=True)
    audio = load_audio_mono_16k(media_path)
    audio_sec = float(audio.size) / float(SAMPLE_RATE)
    if audio_sec < 1.0:
        sys.stderr.write("Error: media file contains less than 1 second of audio.\n")
        return 2

    if args.short_audio:
        short_clip = load_audio_mono_16k(os.path.abspath(args.short_audio), max_sec=5.0)
    else:
        short_clip = extract_active_short_clip(audio, clip_sec=5.0)
    short_sec = float(short_clip.size) / float(SAMPLE_RATE)

    print(
        f"[bench] Loading model={args.model} quantization={args.quantization} threads={args.threads}...",
        flush=True,
    )
    load_t0 = time.perf_counter()
    vad = onnx_asr.load_vad("silero", sess_options=vad_opts)
    base_model = onnx_asr.load_model(
        args.model,
        quantization=args.quantization,
        sess_options=sess_opts,
    )
    direct_ts = base_model.with_timestamps()
    vad_ts = base_model.with_vad(vad).with_timestamps()
    load_sec = round(time.perf_counter() - load_t0, 2)
    print(f"[bench] Model + Silero VAD loaded in {load_sec:.2f}s (RSS={get_peak_rss_mb():.1f} MB)", flush=True)

    # Gate 4: Warm 5-second shadowing latency
    print(f"[bench] Running warm-up + {args.shadow_runs}x {short_sec:.1f}s shadowing runs...", flush=True)
    _ = direct_ts.recognize(short_clip, sample_rate=SAMPLE_RATE, language=args.language, verbatim=False)
    shadow_times: list[float] = []
    shadow_sample_text = ""
    for _ in range(max(1, args.shadow_runs)):
        t0 = time.perf_counter()
        res_short = direct_ts.recognize(
            short_clip,
            sample_rate=SAMPLE_RATE,
            language=args.language,
            verbatim=False,
        )
        shadow_times.append(round(time.perf_counter() - t0, 3))
        shadow_sample_text = str(getattr(res_short, "text", "") or "").strip()

    shadow_median = round(statistics.median(shadow_times), 3)

    # Gate 1: Full-file VAD + word-timestamp decode
    print(f"[bench] Running full-file VAD + timestamp decode ({audio_sec:.1f}s)...", flush=True)
    full_t0 = time.perf_counter()
    segments_out = list(
        vad_ts.recognize(
            audio,
            sample_rate=SAMPLE_RATE,
            language=args.language,
            verbatim=False,
        )
    )
    decode_sec = round(time.perf_counter() - full_t0, 3)
    rtf = round(decode_sec / audio_sec, 4)

    full_text_parts: list[str] = []
    cohere_words: list[dict[str, Any]] = []
    for seg in segments_out:
        seg_text = str(getattr(seg, "text", "") or "").strip()
        if seg_text:
            full_text_parts.append(seg_text)
        cohere_words.extend(_extract_segment_words(seg))

    full_text = " ".join(full_text_parts).strip()
    total_text_words = len(re.findall(r"\S+", full_text))
    timed_words = len(cohere_words)
    coverage = min(1.0, (timed_words / total_text_words)) if total_text_words > 0 else 0.0
    monotonic = all(
        cohere_words[i]["start"] >= cohere_words[i - 1]["start"] - 0.05
        for i in range(1, len(cohere_words))
    )

    # Clean vs Verbatim filler check on up to first 60s
    verbatim_samples = min(audio.size, 60 * SAMPLE_RATE)
    verbatim_slice = audio[:verbatim_samples]
    verbatim_clip_sec = float(verbatim_slice.size) / float(SAMPLE_RATE)
    clean_slice_text = " ".join(
        str(getattr(s, "text", "") or "").strip()
        for s in vad_ts.recognize(
            verbatim_slice, sample_rate=SAMPLE_RATE, language=args.language, verbatim=False
        )
    ).strip()
    verbatim_slice_text = " ".join(
        str(getattr(s, "text", "") or "").strip()
        for s in vad_ts.recognize(
            verbatim_slice, sample_rate=SAMPLE_RATE, language=args.language, verbatim=True
        )
    ).strip()
    clean_fillers = _count_fillers(clean_slice_text)
    verbatim_fillers = _count_fillers(verbatim_slice_text)

    # Record Cohere Nano Peak RSS BEFORE any optional Phonon subprocess
    peak_rss_mb = get_peak_rss_mb()

    # Optional Phonon 2.5 subprocess baseline comparison
    phonon_baseline: dict[str, Any] | None = None
    tail_drift_ms: float | None = None
    if args.compare_phonon:
        print(f"[bench] Running Phonon 2.5 baseline subprocess for comparison...", flush=True)
        p_resp = _run_phonon_baseline(args.phonon_python, args.phonon_worker, media_path, args.threads)
        if p_resp is not None:
            p_words = p_resp.get("words") or []
            p_metrics = p_resp.get("metrics") or {}
            tail_drift_ms = _compute_tail_drift_ms(cohere_words, p_words, audio_sec)
            phonon_baseline = {
                "decodeSec": float(p_metrics.get("decodeSec", 0.0)),
                "totalSec": float(p_metrics.get("totalSec", 0.0)),
                "rtf": float(p_metrics.get("rtf", 0.0)),
                "wordCount": len(p_words),
                "textPreview": str(p_resp.get("text", ""))[:400],
            }
        else:
            print("[bench] Warning: Phonon baseline unavailable; skipping baseline diff.", flush=True)

    gate1_pass = rtf <= GATE_MAX_RTF
    gate2_pass = peak_rss_mb <= GATE_MAX_RSS_MB
    gate3_ts_ok = coverage >= GATE_MIN_TS_COVERAGE and monotonic
    gate3_drift_ok = True if tail_drift_ms is None else (tail_drift_ms <= GATE_MAX_TAIL_DRIFT_MS)
    gate3_pass = gate3_ts_ok and gate3_drift_ok
    gate4_pass = shadow_median <= GATE_MAX_SHADOWING_SEC

    all_passed = gate1_pass and gate2_pass and gate3_pass and gate4_pass

    report: dict[str, Any] = {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "host": {
            "platform": platform.platform(),
            "machine": platform.machine(),
            "python": platform.python_version(),
            "cpuCount": os.cpu_count(),
        },
        "config": {
            "model": args.model,
            "quantization": args.quantization,
            "language": args.language,
            "threads": args.threads,
            "ompWaitPolicy": os.environ.get("OMP_WAIT_POLICY"),
        },
        "audio": {
            "path": media_path,
            "durationSec": round(audio_sec, 2),
            "shortClipSec": round(short_sec, 2),
        },
        "loadSec": load_sec,
        "fullRun": {
            "decodeSec": decode_sec,
            "rtf": rtf,
            "segmentCount": len(segments_out),
            "textWordCount": total_text_words,
            "timedWordCount": timed_words,
            "textPreview": full_text[:400],
        },
        "memory": {
            "peakRssMb": peak_rss_mb,
            "limitMb": GATE_MAX_RSS_MB,
        },
        "timestamps": {
            "coveragePct": round(coverage * 100.0, 1),
            "monotonic": monotonic,
            "tailDriftMs": tail_drift_ms,
            "maxDriftMs": GATE_MAX_TAIL_DRIFT_MS,
            "lastWordEndSec": cohere_words[-1]["end"] if cohere_words else None,
        },
        "shadowing": {
            "runsSec": shadow_times,
            "medianSec": shadow_median,
            "minSec": min(shadow_times),
            "maxSec": max(shadow_times),
            "sampleText": shadow_sample_text[:200],
        },
        "verbatimComparison": {
            "clipSec": round(verbatim_clip_sec, 1),
            "cleanFillerTotal": sum(clean_fillers.values()),
            "verbatimFillerTotal": sum(verbatim_fillers.values()),
            "cleanFillers": clean_fillers,
            "verbatimFillers": verbatim_fillers,
            "cleanPreview": clean_slice_text[:300],
            "verbatimPreview": verbatim_slice_text[:300],
        },
        "phononBaseline": phonon_baseline,
        "gates": {
            "gate1_speed": "PASS" if gate1_pass else "FAIL",
            "gate2_memory": "PASS" if gate2_pass else "FAIL",
            "gate3_timestamps": (
                "PASS"
                if (gate3_pass and tail_drift_ms is not None)
                else ("PASS (no baseline)" if gate3_pass else "FAIL")
            ),
            "gate4_shadowing": "PASS" if gate4_pass else "FAIL",
        },
        "overallVerdict": "GO (all gates passed)" if all_passed else "HOLD (one or more gates failed)",
    }

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = out_path.with_suffix(".json.tmp")
    tmp_out.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp_out.replace(out_path)

    print(_format_markdown_table(report), flush=True)
    print(f"[bench] JSON report saved to: {out_path}", flush=True)
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
